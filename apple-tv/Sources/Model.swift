import Foundation

enum Game: String, CaseIterable, Identifiable {
    case hitster, quiplash, mafia, codenames
    case hues = "hues-cues", wavelength, chameleon, herd = "herd-mentality"
    case dixit, bureau = "secret-hitler", draft, karaoke
    var id: String { rawValue }
    var title: String { info.0 }
    var players: String { info.1 }
    var subtitle: String { info.2 }
    var info: (String, String, String) {
        switch self {
        case .hitster: return ("Hitster", "1–10", "Concert classics")
        case .quiplash: return ("Quiplash", "3–12", "Write the punchline")
        case .dixit: return ("Dixit", "3–8", "Find the story")
        case .bureau: return ("Secret Hitler", "5–10", "Trust the right team")
        case .mafia: return ("Mafia", "5–12", "Find the Mafia")
        case .codenames: return ("Codenames", "4+", "Give one-word clues")
        case .hues: return ("Hues & Cues", "2–10", "Find a shade in 480 colors")
        case .wavelength: return ("Wavelength", "4+", "Think on the same scale")
        case .chameleon: return ("Chameleon", "4–12", "Spot the impostor")
        case .herd: return ("Herd Mentality", "4–12", "Think like the majority")
        case .karaoke: return ("Karaoke", "1+", "Sing along on TV")
        case .draft: return ("Draft Night", "2+", "Shuffle into teams")
        }
    }
    var local: Bool { [.draft, .karaoke, .codenames].contains(self) }
    var classic: Bool { [.mafia, .hues, .wavelength, .chameleon, .herd].contains(self) }
    var registration: String {
        if self == .hitster { return "concert_tv" }
        if self == .wavelength { return "create_room" }
        return classic ? "register_tv" : "screen"
    }
    var reset: String {
        if self == .hitster || self == .wavelength { return "return_to_lobby" }
        if self == .herd { return "reset_to_lobby" }
        if self == .chameleon { return "end_game" }
        return classic ? "reset_game" : "lobby"
    }
    var scope: String { self == .hitster ? "" : "/" + id + "," }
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

    mutating func replaceCurrent(with replacement: Song) {
        guard track != nil, correct == nil else { return }
        remaining[0] = replacement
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
        let alive: Bool?
        let revealedRole, revealedRoleLabel, pinColour: String?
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
    let extra: PublicBoard?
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

    static func decode(_ data: Data, game: Game) throws -> Room {
        if !game.classic { return try JSONDecoder().decode(Room.self, from: data) }
        // Normalize the common header and roster. Leave game-specific fields
        // together, e.g. Wavelength's array of scores and Mafia's team winner.
        guard let raw = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CocoaError(.coderReadCorrupt)
        }
        var header = raw.filter { ["code", "phase", "hostId"].contains($0.key) }
        var board = raw
        let roster = raw["players"] as? [[String: Any]] ?? []
        header["players"] = roster.map { player -> [String: Any] in
            var member = player
            member["pinColour"] = (player["colour"] as? [String: Any])?["hex"]
            return member
        }
        board["players"] = nil
        header["round"] = raw["roundNo"] ?? raw["turnNo"] ?? raw["cycle"]
        if raw["paused"] as? Bool != true {
            header["remaining"] = raw["msLeft"] ?? raw["guessRemainingMs"]
        }
        if game == .chameleon {
            header["scores"] = raw["scores"]
            board["champion"] = raw["winner"]
        }
        if game == .wavelength {
            board["teamScores"] = raw["scores"]
            board["winningTeam"] = raw["winner"]
        }
        if game == .mafia { board["mafiaWinner"] = raw["winner"] }
        header["extra"] = board
        return try JSONDecoder().decode(Room.self, from: JSONSerialization.data(withJSONObject: header))
    }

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


struct PublicBoard: Decodable {
    struct Seat: Decodable { let clueConnected, guessConnected: Bool }
    struct Prompt: Decodable { let low, high: String }
    struct Question: Decodable { let text: String }
    struct Group: Decodable, Identifiable {
        struct Reply: Decodable { let playerName: String }
        let id, canonical: String
        let answers: [Reply]
    }
    struct Result: Decodable { let caught, guessCorrect: Bool? }
    struct ColorID: Decodable { let name: String }
    struct Person: Decodable { let name: String; let colour: ColorID?; let roleLabel: String? }
    struct Beat: Decodable { let id: Int; let kind: String; let victim: Person? }
    struct Verdict: Decodable { let side: String; let roster: [Person] }
    struct Discussion: Decodable { let spotlightId: String? }
    struct Cell: Decodable {
        let row: String
        let col: Int
        let playerId: String?
        var label: String { row + String(col) }
    }
    struct Reveal: Decodable {
        struct Delta: Decodable { let playerId: String; let points: Int }
        let targetIndex, points, clueGiverPoints: Int?
        let deltas: [Delta]?
        let target: Cell?
    }
    let activeSpeakerId, accusedId, guessingPlayerId, category, targetWord, champion: String?
    let grid: [String]?
    let votesIn, submissionsIn, aliveCount, voteNeeded, cycle: Int?
    let paused, reviewPending: Bool?
    let discussion: Discussion?
    let beat: Beat?
    let mafiaWinner: Verdict?
    let currentQuestion: Question?
    let groups: [Group]?
    let roundResult: Result?
    let winnerIds, runoffCandidates: [String]?
    let pinkCowHolderId: String?
    let teams: [Seat]?
    let prompt: Prompt?
    let teamScores: [Int]?
    let activeTeam, positions, markerIndex, winningTeam: Int?
    let clueGiverName, clueGiverId, activeGuesserId, winnerId: String?
    var clueWords: Int { cycle == 1 ? 2 : 1 }
    let guesses: [[Cell]]?
    let reveal: Reveal?
}

struct CodeBoard {
    let words: [String]
    let owners: [String]
    let number = String(Int.random(in: 1000...9999))
    private(set) var redTurn: Bool
    private(set) var seen = Set<Int>()
    private(set) var result: String?
    var keyURL: String { "https://c28aa1-rgb.github.io/Game-Night/hub/spy.html#" + number + "-" + owners.joined() }

    init(words: [String], red: Bool = Bool.random()) {
        self.words = Array(words.shuffled().prefix(25))
        redTurn = red
        let codes = String(repeating: "r", count: red ? 9 : 8) + String(repeating: "b", count: red ? 8 : 9)
        owners = (codes + "nnnnnnnx").map(String.init).shuffled()
    }
    func left(_ side: String) -> Int {
        owners.indices.filter { owners[$0] == side && !seen.contains($0) }.count
    }
    mutating func pass() { if result == nil { redTurn.toggle() } }
    mutating func reveal(_ i: Int) {
        guard result == nil, words.indices.contains(i), seen.insert(i).inserted else { return }
        if owners[i] == "x" { result = redTurn ? "Assassin! Blue wins" : "Assassin! Red wins" }
        else if left("r") == 0 { result = "Red wins!" }
        else if left("b") == 0 { result = "Blue wins!" }
        else if owners[i] != (redTurn ? "r" : "b") { pass() }
    }
}

struct DraftBatch: Decodable {
    let id: String
    let names: [String]
    static let capacity = 24

    static func parse(_ roster: String) -> [String] {
        roster.components(separatedBy: CharacterSet(charactersIn: ",;\n\t\r"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    func add(to roster: inout String) -> [String: String] {
        var entries = Self.parse(roster)
        var seen = Set(entries.map { $0.lowercased() })
        let start = entries.count
        for name in names {
            guard entries.count < Self.capacity else { break }
            if seen.insert(name.lowercased()).inserted { entries.append(name) }
        }
        if entries.count > start { roster = entries.joined(separator: ", ") }
        return ["id": id, "added": String(entries.count - start), "full": entries.count >= Self.capacity ? "yes" : "no"]
    }
}

func teams(_ names: [String], count: Int) -> [[String]] {
    guard (2...4).contains(count), names.count >= count else { return [] }
    var result = Array(repeating: [String](), count: count)
    for (i, name) in names.shuffled().enumerated() { result[i % count].append(name) }
    return result
}

struct SingAlong: Decodable, Identifiable {
    let id, title: String
    let step: Double
    let lines: [String]
    func line(at time: Double) -> Int { max(-1, min(lines.count - 1, Int(time / step) - 1)) }
}
