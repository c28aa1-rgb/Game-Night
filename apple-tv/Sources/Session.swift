import SwiftUI
import AVFoundation
import UIKit

enum Media {
    static var active = Updates.saved()
    static func file(_ name: String, _ ext: String) -> URL? {
        if let file = active?.appendingPathComponent(name + "." + ext),
           FileManager.default.fileExists(atPath: file.path) { return file }
        let parts = name.split(separator: "/")
        guard let file = parts.last else { return nil }
        let directory = (["Assets"] + parts.dropLast().map(String.init)).joined(separator: "/")
        return Bundle.main.url(forResource: String(file), withExtension: ext, subdirectory: directory)
    }
    static func artwork(_ name: String) -> Image {
        if let path = file(name, name == "logo" ? "png" : "jpg"), let image = UIImage(contentsOfFile: path.path) {
            return Image(uiImage: image).resizable()
        }
        return Image(systemName: "music.note").resizable()
    }
    static func list(_ name: String) -> [String] {
        guard let url = file(name, "json"), let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([String].self, from: data)) ?? []
    }
    static var colors: [String] { list("colors") }
    static var deck: [Song] {
        guard let url = file("Music/deck", "json"), let data = try? Data(contentsOf: url),
              let songs = try? JSONDecoder().decode([Song].self, from: data) else { return [] }
        return songs
    }
}

@MainActor
final class Session: ObservableObject {
    @Published var game: Game?
    @Published var updateLabel = "Apple TV   /   12 games"
    private var checking = false

    func refreshLibrary() async {
        guard game == nil, !checking, let bundled = Updates.bundled else { return }
        checking = true
        defer { checking = false }
        do {
            let bytes = try await Updates.get("current.json", limit: 2048)
            let release = try JSONDecoder().decode(Release.self, from: bytes)
            guard game == nil, !Task.isCancelled, release.build >= bundled.build else { return }
            if release.build > bundled.build {
                updateLabel = "New app available   /   Update with Xcode"
                return
            }
            let current = Media.active.flatMap { try? String(contentsOf: $0.appendingPathComponent("revision"), encoding: .utf8) }
            guard release.revision != (current ?? bundled.revision),
                  release.revision.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return }
            let previous = Media.active
            let next = try await Updates.download(release)
            guard game == nil, !Task.isCancelled else {
                try? FileManager.default.removeItem(at: next)
                return
            }
            Media.active = next
            UserDefaults.standard.set(next.lastPathComponent, forKey: Updates.savedKey)
            updateLabel = "Apple TV   /   Library updated"
            if let previous { try? FileManager.default.removeItem(at: previous) }
        } catch { /* The included library works offline. */ }
    }

    @Published var localID = UUID()
    func restartLocal() { silence(); localID = UUID() }
    @Published var room: Room?
    @Published var practice: TimelineRound?
    @Published var message: String?
    @Published var playbackIssue = false
    @Published var playing = false
    @Published var received = Date()
    private var link: Connection?
    private var player: AVAudioPlayer?
    private var host: AVAudioPlayer?
    private var confirmation: Task<Void, Never>?
    private var track: String?
    private var lastTurn: String?
    private var wasBackgrounded = false

    func open(_ selected: Game) {
        leave()
        game = selected
        guard !selected.local else { return }
        let connection = Connection(selected)
        link = connection
        connection.onStatus = { [weak self] status in
            self?.message = status
            if status != nil { self?.silence() }
        }
        connection.onMessage = { [weak self] event, payload in
            self?.handle(event, payload)
        }
        connection.open()
    }

    func leave() {
        link?.close()
        link = nil
        silence()
        game = nil
        room = nil
        practice = nil
        message = nil
        lastTurn = nil
        wasBackgrounded = false
    }

    func sceneChanged(_ phase: ScenePhase) {
        if phase == .background {
            lastTurn = nil
            wasBackgrounded = true
            link?.close()
            silence()
        } else if phase == .active && wasBackgrounded {
            wasBackgrounded = false
            if practice != nil { replay() } else { link?.open() }
        }
    }

    func startPractice() {
        leave()
        game = .hitster
        guard let round = TimelineRound(deck: Media.deck.shuffled()) else {
            message = "Missing music. Rebuild with the Assets folder."
            return
        }
        practice = round
        replay()
    }

    func choose(_ gap: Int) { practice?.choose(gap) }

    func next() {
        practice?.advance()
        if practice?.finished == true { silence() } else { replay() }
    }

    func replay() {
        if let id = practice?.track?.id ?? track { startMusic(id) }
    }

    func retry() { link?.open() }
    func lobby() { if let game { link?.send(game.reset, ack: true) } }
    func fresh() {
        guard let game else { return }
        if game.classic { open(game) }
        else { link?.send(game == .hitster ? "new_room" : "fresh", ack: true) }
    }

    private func handle(_ event: String, _ data: Data) {
        switch event {
        case "game_state", "state":
            guard let game, let state = try? Room.decode(data, game: game) else {
                message = "This room uses a newer game format. Update the TV app."
                link?.close()
                silence()
                return
            }
            received = Date()
            room = state
            if game == .quiplash { announce(state) }
            if game == .mafia, let beat = state.extra?.beat {
                let id = state.code + String(beat.id)
                if lastTurn != id {
                    lastTurn = id
                    host?.stop()
                    let suffix = beat.victim?.colour?.name ?? "0"
                    host = audio("House/" + beat.kind + "-" + suffix)
                }
                if state.extra?.paused == true { host?.pause() }
                else if let host, !host.isPlaying && host.currentTime > 0 && host.currentTime < host.duration { host.play() }
            }
            if state.phase == "lobby" || (state.phase == "game_over" && game != .mafia) { silence() }
        case "song_started":
            if let id = (try? JSONDecoder().decode([String: String].self, from: data))?["track"] { startMusic(id) }
        case "stop_music": silence()
        default: break
        }
    }

    private func silence() {
        confirmation?.cancel()
        player?.stop()
        host?.stop()
        player = nil
        host = nil
        track = nil
        playbackIssue = false
        playing = false
    }

    private func audio(_ path: String, ext: String = "mp3", loop: Bool = false, volume: Float = 1) -> AVAudioPlayer? {
        guard let url = Media.file(path, ext) else { return nil }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
            let sound = try AVAudioPlayer(contentsOf: url)
            sound.currentTime = 0
            sound.numberOfLoops = loop ? -1 : 0
            sound.volume = volume
            sound.prepareToPlay()
            return sound.play() ? sound : nil
        } catch { return nil }
    }

    private func startMusic(_ id: String) {
        silence()
        track = id
        guard Media.deck.contains(where: { $0.id == id }),
              let sound = audio("Music/" + id, ext: "m4a", loop: true) else {
            failed(id)
            return
        }
        player = sound
        // Wait for the playback clock to move, not just AVAudioPlayer.play().
        confirmation = Task { [weak self] in
            for _ in 0..<60 {
                try? await Task.sleep(nanoseconds: 50_000_000)
                guard !Task.isCancelled, let self, self.player === sound else { return }
                if sound.isPlaying && sound.currentTime > 0 {
                    self.playing = true
                    self.link?.send("playback_started", args: ["track": id])
                    return
                }
            }
            self?.failed(id)
        }
    }

    private func failed(_ id: String) {
        player?.stop()
        playbackIssue = true
        link?.send("playback_failed", args: ["track": id])
    }

    private func announce(_ state: Room) {
        let turn = (state.match ?? "") + ":" + String(state.turn ?? 0)
        guard lastTurn != turn else { return }
        lastTurn = turn
        silence()
        let cue: String?
        switch state.phase {
        case "write":
            player = audio("Show/late-set", loop: true, volume: 0.25)
            cue = state.round == 2 ? "encore" : "write-b"
        case "vote" where state.index == 0: cue = state.round == 2 ? "final-vote" : "vote"
        case "reveal" where state.sweep: cue = state.total == 1 ? "one" : "sweep"
        case "end": cue = state.winners?.count == 1 ? "end" : "shared"
        default: cue = nil
        }
        if let cue { host = audio("Show/" + cue) }
    }
}
