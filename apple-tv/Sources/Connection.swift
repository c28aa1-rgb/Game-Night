import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

@MainActor
final class Connection {
    let game: Game
    private let endpoint = URL(string: "wss://game-night-qnpb.onrender.com/socket.io/?EIO=4&transport=websocket")!
    private var socket: URLSessionWebSocketTask?
    private var reader: Task<Void, Never>?
    private var deadline: Task<Void, Never>?
    private var ticket: Ticket?
    private var attempts = 0
    var onMessage: (String, Data) -> Void = { _, _ in }
    var onStatus: (String?) -> Void = { _ in }

    private let registration: String
    init(_ game: Game, registration: String? = nil) {
        self.game = game
        self.registration = registration ?? game.registration
    }

    func close() {
        pulse?.cancel()
        deadline?.cancel()
        reader?.cancel()
        socket?.cancel(with: .goingAway, reason: nil)
        socket = nil
    }

    func open() {
        close()
        onStatus(attempts > 0 ? "Reconnecting…" : "Opening the room…")
        let ws = URLSession.shared.webSocketTask(with: endpoint)
        socket = ws
        ws.resume()
        watch(ws, seconds: 70, message: "The game server is still waking up.")
        reader = Task { [weak self] in
            do {
                while !Task.isCancelled {
                    let packet = try await ws.receive()
                    guard let self, self.socket === ws else { return }
                    if case .string(let raw) = packet, let message = Wire.parse(raw, game: self.game) {
                        try await self.handle(message, ws)
                    }
                }
            } catch {
                self?.retry(ws)
            }
        }
    }

    private func watch(_ ws: URLSessionWebSocketTask, seconds: UInt64, message: String) {
        deadline?.cancel()
        deadline = Task { [weak self] in
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
            guard let self, !Task.isCancelled, self.socket === ws else { return }
            self.close()
            self.onStatus(message)
        }
    }

    private func retry(_ ws: URLSessionWebSocketTask) {
        guard socket === ws else { return }
        close()
        attempts += 1
        guard attempts <= 3 else { onStatus("Connection lost. Check your network and retry."); return }
        onStatus("Reconnecting…")
        reader = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if !Task.isCancelled { self?.open() }
        }
    }

    private func handle(_ message: Wire.Message, _ ws: URLSessionWebSocketTask) async throws {
        switch message {
        case .open:
            try await ws.send(.string("40" + game.scope))
        case .ping:
            try await ws.send(.string("3"))
            if ticket != nil && deadline == nil { heartbeat(ws) }
        case .closed:
            retry(ws)
        case .connected:
            let args = ticket.map { ["code": $0.code, "key": $0.key] } ?? [:]
            let event = game == .wavelength && ticket != nil ? "watch_room" : registration
            let packet = try Wire.emit(event, args, game: game, ack: 1)
            watch(ws, seconds: 10, message: game == .hitster
                  ? "The server needs the Apple TV music update. Remote play works offline."
                  : "The server did not open a room. Try again.")
            try await ws.send(.string(packet))
        case .reply(let id, let data):
            if game.classic, id == 1,
               let fields = try JSONSerialization.jsonObject(with: data) as? [String: Any],
               fields["error"] == nil, let code = fields["code"] as? String ?? ticket?.code {
                ticket = Ticket(code: code, key: "")
                attempts = 0
                deadline?.cancel()
                deadline = nil
                onStatus(nil)
                heartbeat(ws)
            } else if let reply = try? JSONDecoder().decode(Ticket.self, from: data) {
                ticket = reply
                attempts = 0
                deadline?.cancel()
                deadline = nil
                onStatus(nil)
                heartbeat(ws)
            } else if let error = (try? JSONDecoder().decode([String: String].self, from: data))?["error"] {
                if id == 1 { ticket = nil }
                close()
                onStatus(error)
            }
        case .event(let name, let data):
            if name == "concert_room" {
                ticket = try JSONDecoder().decode(Ticket.self, from: data)
                open()
            } else if name == "room_closed", game.classic,
                      let code = (try? JSONDecoder().decode([String: String].self, from: data))?["code"] {
                ticket = Ticket(code: code, key: "")
                open()
            } else if name == "room_closed" || name == "seat_taken" {
                ticket = nil
                close()
                onStatus("This room closed. Open another room to play.")
            } else {
                onMessage(name, data)
            }
        }
    }

    private var pulse: Task<Void, Never>?
    private func heartbeat(_ ws: URLSessionWebSocketTask) {
        pulse?.cancel()
        pulse = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 50_000_000_000)
            if !Task.isCancelled { self?.retry(ws) }
        }
    }

    func send(_ name: String, args: [String: String] = [:], ack: Bool = false) {
        guard let ws = socket, let packet = try? Wire.emit(name, args, game: game, ack: ack ? 2 : nil) else { return }
        Task { [weak self] in
            do { try await ws.send(.string(packet)) }
            catch { self?.retry(ws) }
        }
    }
}
