import Foundation

enum Game: String, CaseIterable, Identifiable {
    case hitster, quiplash, dixit, bureau = "secret-hitler"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .hitster: return "Hitster"
        case .quiplash: return "Quiplash"
        case .dixit: return "Dixit"
        case .bureau: return "Secret Hitler"
        }
    }
    var players: String {
        switch self {
        case .hitster: return "1–10"
        case .quiplash: return "3–12"
        case .dixit: return "3–8"
        case .bureau: return "5–10"
        }
    }
    var subtitle: String {
        switch self {
        case .hitster: return "Concert classics"
        case .quiplash: return "Write the punchline"
        case .dixit: return "Find the story"
        case .bureau: return "Trust the right team"
        }
    }
    var scope: String { self == .hitster ? "" : "/" + id + "," }
    var registration: String { self == .hitster ? "concert_tv" : "screen" }
    func join(_ code: String) -> String {
        "https://c28aa1-rgb.github.io/Game-Night/" + id + "/play/?room=" + code
    }
}

struct Song: Codable, Identifiable, Equatable {
    let id, title, artist: String
    let year: Int
}

// Remote-only listening round. The first card is the free anchor, as on the server.
struct TimelineRound {
    private(set) var timeline: [Song]
    private(set) var remaining: [Song]
    private(set) var correct: Bool?
    private(set) var finished = false
    let count: Int
    var track: Song? { remaining.first }
    var score: Int { timeline.count - 1 }

    init?(deck: [Song]) {
        guard let first = deck.first, deck.count >= 2 else { return nil }
        timeline = [first]
        remaining = Array(deck.dropFirst())
        count = remaining.count
    }

    func gapName(_ i: Int) -> String {
        if i == 0 { return "Before \(timeline[0].year)" }
        if i == timeline.count { return "After \(timeline[i - 1].year)" }
        return "\(timeline[i - 1].year) – \(timeline[i].year)"
    }

    mutating func choose(_ index: Int) {
        guard let card = track, correct == nil, (0...timeline.count).contains(index) else { return }
        let fits = (index == 0 || timeline[index - 1].year <= card.year)
            && (index == timeline.count || card.year <= timeline[index].year)
        correct = fits
        if fits { timeline.insert(card, at: index) }
    }

    mutating func advance() {
        guard correct != nil else { return }
        remaining.removeFirst()
        correct = nil
        finished = remaining.isEmpty
    }
}

struct Room: Decodable {
    struct Player: Decodable, Identifiable {
        let id, name: String
        let connected: Bool
        let score: Int?
        let timeline: [Song]?
    }
    struct Answer: Decodable {
        let line: String
        let author: String?
        let votes, points: Int?
        let won: Bool?
    }
    struct Reveal: Decodable {
        struct Card: Decodable { let title, artist: String; let year: Int }
        let card: Card
        let placerName: String
        let correct: Bool
    }
    struct Winner: Decodable { let name: String; let tiedWith: [String]? }
    struct Claim: Decodable { let playerName: String }
    struct Verdict: Decodable { let playerName: String; let success: Bool }
    let code, phase: String
    let players: [Player]
    let host, hostId: String?
    let round, turn, remaining, total, index, count: Int?
    let match, prompt, callback: String?
    let scores, points: [String: Int]?
    let ready, winners: [String]?
    // The writing phase of the existing server sends false instead of a ballot.
    struct Ballot: Decodable {
        let lines: [Answer]
        init(from decoder: Decoder) throws {
            let value = try decoder.singleValueContainer()
            if (try? value.decode(Bool.self)) == false { lines = [] }
            else { lines = try value.decode([Answer].self) }
        }
    }
    let options: Ballot?
    let gallery: [Int]?
    let choices: [String: Int]?
    let mirage: Int?
    let clue, teller: String?
    let director, `operator`, result: String?
    let light, dark: Int?
    let spies: [String]?
    let lastReveal: Reveal?
    let winner: Winner?
    let currentPlayerId, placerId: String?
    let stealClaim: Claim?
    let stealOutcome: Verdict?
    let stealClockStarted, playbackFailed: Bool?
    let stealOpensInMs, placementInMs, stealDeadlineInMs, revealRemainingMs: Int?

    func name(_ id: String?) -> String { players.first { $0.id == id }?.name ?? "—" }
    var sweep: Bool {
        phase == "reveal" && round == 1 && (total ?? 0) > 0 && options?.lines.count == 2
            && options?.lines.contains { $0.won == true && $0.votes == total } == true
    }
    var countdown: Int? {
        switch phase {
        case "revealing": return revealRemainingMs
        case "steal_choosing": return stealDeadlineInMs
        case "playing", "steal_placing": return placementInMs ?? stealOpensInMs
        default: return remaining
        }
    }
}

struct Ticket: Codable, Equatable {
    let code, key: String
}

// The server uses Socket.IO v4 over Engine.IO v4. Only the JSON screen
// events are needed. Never accept a packet from another game namespace.
enum Wire {
    enum Message {
        case open, ping, connected, closed
        case event(String, Data)
        case reply(Int, Data)
    }

    static func emit(_ name: String, _ args: [String: String], game: Game, ack: Int? = nil) throws -> String {
        let json = try JSONSerialization.data(withJSONObject: [name, args] as [Any])
        return "42" + game.scope + (ack.map { String($0) } ?? "") + String(decoding: json, as: UTF8.self)
    }

    static func parse(_ raw: String, game: Game) -> Message? {
        if raw == "2" { return .ping }
        if raw.hasPrefix("0{") { return .open }
        if raw == "1" { return .closed }
        let prefix = String(raw.prefix(2))
        var body = raw.dropFirst(2)
        guard body.hasPrefix(game.scope) else { return nil }
        body = body.dropFirst(game.scope.count)
        if body.first == "/" { return nil }
        switch prefix {
        case "40": return .connected
        case "41", "44": return .closed
        case "42", "43":
            let number = body.prefix { $0.isNumber }
            let data = Data(body.dropFirst(number.count).utf8)
            guard let array = try? JSONSerialization.jsonObject(with: data) as? [Any] else { return nil }
            let payload: Any = array.dropFirst(prefix == "42" ? 1 : 0).first ?? [:]
            guard let encoded = try? JSONSerialization.data(withJSONObject: payload, options: .fragmentsAllowed) else { return nil }
            if prefix == "43", let id = Int(number) { return .reply(id, encoded) }
            if prefix == "42", let event = array.first as? String { return .event(event, encoded) }
            return nil
        default: return nil
        }
    }
}
