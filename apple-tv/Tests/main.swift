import Foundation

precondition(Game.allCases.suffix(2).elementsEqual([.draft, .karaoke]))

let music = URL(fileURLWithPath: "apple-tv/Assets/Music", isDirectory: true)
let data = try Data(contentsOf: music.appendingPathComponent("deck.json"))
let deck = try JSONDecoder().decode([Song].self, from: data)
precondition(Set(deck.map(\.id)).count == 14)
for song in deck {
    let path = music.appendingPathComponent(song.id + ".m4a")
    let clip = try Data(contentsOf: path)
    precondition(clip.count > 50000 && String(decoding: clip[4..<8], as: UTF8.self) == "ftyp")
}
for _ in 0..<100 {
    var game = TimelineRound(deck: deck.shuffled())!
    while let song = game.track {
        let slot = game.timeline.filter { $0.year < song.year }.count
        game.choose(-1)
        precondition(game.correct == nil)
        game.choose(slot)
        game.choose(slot)
        precondition(game.correct == true)
        game.advance()
    }
    precondition(game.finished && game.score == 13 && game.timeline == deck.sorted { $0.year < $1.year })
}
var miss = TimelineRound(deck: deck)!
miss.choose(0)
precondition(miss.correct == false && miss.score == 0)
miss.advance()
precondition(miss.track == deck[2])

for game in Game.allCases where !game.local {
    let wire = try Wire.emit(game.registration, [:], game: game, ack: 1)
    precondition(wire == "42" + game.scope + "1[\"\(game.registration)\",{}]")
    guard case .reply(1, let payload) = Wire.parse("43" + game.scope + "1[{\"code\":\"TEST\",\"key\":\"tv-only\"}]", game: game)
        else { fatalError("Bad acknowledgement") }
    let ticket = try JSONDecoder().decode(Ticket.self, from: payload)
    precondition(ticket.code == "TEST")
    precondition(game.join(ticket.code).hasSuffix("/\(game.id)/play/?room=TEST"))
    if case .ping = Wire.parse("2", game: game) {} else { fatalError("Bad heartbeat") }
    let packet = "42" + game.scope + "[\"state\",{\"phase\":\"lobby\",\"code\":\"TEST\",\"players\":[]}]"
    guard case .event("state", let state) = Wire.parse(packet, game: game) else { fatalError("Bad state") }
    let room = try JSONDecoder().decode(Room.self, from: state)
    precondition(room.phase == "lobby")
    for other in Game.allCases where other != game {
        precondition(Wire.parse(packet, game: other) == nil)
    }
}
print("Passed 100 complete rounds, wrong and duplicate guesses, 14 media checks and nine room protocols.")

let frames = try JSONDecoder().decode([String: [String]].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
for game in Game.allCases where !game.local {
    var ticket: Ticket?
    var state: Room?
    var song: String?
    var phases = Set<String>()
    var clueLengths = Set<Int>()
    for frame in frames[game.id] ?? [] {
        switch Wire.parse(frame, game: game) {
        case .reply(1, let payload):
            if game.classic {
                let value = try JSONSerialization.jsonObject(with: payload) as! [String: Any]
                ticket = Ticket(code: value["code"] as! String, key: "")
            } else { ticket = try JSONDecoder().decode(Ticket.self, from: payload) }
        case .event("state", let payload), .event("game_state", let payload):
            let decoded = try Room.decode(payload, game: game)
            state = decoded
            phases.insert(decoded.phase)
            if game == .hues, decoded.phase == "clue", let extra = decoded.extra { clueLengths.insert(extra.clueWords) }
            if game == .wavelength && decoded.phase == "guess" { precondition(decoded.extra?.reveal == nil) }
            if game == .chameleon && decoded.phase == "clue" { precondition(decoded.extra?.targetWord == nil) }
        case .event("song_started", let payload):
            song = try JSONDecoder().decode([String: String].self, from: payload)["track"]
        default: break
        }
    }
    guard let room = state, ticket?.code == room.code, (game.classic ? room.phase == "lobby" : room.phase == (game == .hitster ? "game_over" : "end")) else { fatalError("No live game") }
    if game.classic { precondition(phases.contains(game == .mafia ? "voting" : "reveal")) }
    if game == .hues { precondition(clueLengths == [1, 2]) }
    if game == .chameleon { precondition(game.reset == "end_game") }
    if game == .hitster { precondition(deck.contains { $0.id == song }) }
    print(game.title, game == .wavelength ? 4 : room.players.count, phases.sorted())
}

let names = (1...40).map(String.init)
for count in 2...4 {
    for size in count...24 {
        let groups = teams(Array(names.prefix(size)), count: count)
        precondition(Set(groups.flatMap { $0 }) == Set(names.prefix(size)))
        precondition(groups.count == count && groups[0].count - groups.last!.count <= 1)
    }
}
for red in [true, false] {
    var game = CodeBoard(words: names, red: red)
    precondition(Set(game.words).count == 25 && game.left(red ? "r" : "b") == 9)
    var lost = game
    lost.reveal(game.owners.firstIndex(of: "x")!)
    precondition(lost.result == (red ? "Assassin! Blue wins" : "Assassin! Red wins"))
    let neutral = game.owners.firstIndex(of: "n")!
    game.reveal(neutral)
    game.reveal(neutral)
    precondition(game.redTurn != red)
    for i in game.owners.indices where game.owners[i] == (red ? "b" : "r") { game.reveal(i) }
    precondition(game.result == (red ? "Blue wins!" : "Red wins!"))
}
let sing = URL(fileURLWithPath: "apple-tv/Assets/Sing", isDirectory: true)
let songs = try JSONDecoder().decode([SingAlong].self, from: Data(contentsOf: sing.appendingPathComponent("book.json")))
precondition(songs.count == 4)
for song in songs {
    precondition(song.line(at: 0) == -1 && song.line(at: song.step) == 0)
    precondition(song.line(at: 500) == song.lines.count - 1)
    let audio = try Data(contentsOf: sing.appendingPathComponent(song.id + ".m4a"))
    precondition(String(decoding: audio[4..<8], as: UTF8.self) == "ftyp")
}
print("Passed Codenames, Draft Night and Karaoke checks.")

var roster = "Alix, Robin"
let incoming = DraftBatch(id: "test", names: ["alix", "Kit", "Kit", "Zoë"])
let added = incoming.add(to: &roster)
precondition(added["added"] == "2" && roster == "Alix, Robin, Kit, Zoë")
let duplicate = incoming.add(to: &roster)
precondition(duplicate["added"] == "0")
let limit = DraftBatch(id: "large", names: names).add(to: &roster)
precondition(limit["added"] == "20" && limit["full"] == "yes" && DraftBatch.parse(roster).count == 24)
let draftPacket = try Wire.emit(Game.draft.registration, [:], game: .draft, ack: 1)
precondition(draftPacket == "42/draft,1[\"screen\",{}]")
print("Draft phone entry, duplicate filtering and capacity passed.")
var draftURL: URL?
var namesReceived: DraftBatch?
for frame in frames["draft"] ?? [] {
    switch Wire.parse(frame, game: .draft) {
    case .event("pair", let payload):
        let fields = try JSONDecoder().decode([String: String].self, from: payload)
        draftURL = URL(string: fields["link"] ?? "")
    case .event("names", let payload):
        namesReceived = try JSONDecoder().decode(DraftBatch.self, from: payload)
    default: break
    }
}
precondition(draftURL?.path.hasSuffix("/draft/phone.html") == true && draftURL?.fragment?.count == 24)
precondition(namesReceived?.names == ["Riley", "Zoë"])
var manualSong: Song?
var manualRoom: Room?
for frame in frames["catalog"] ?? [] {
    switch Wire.parse(frame, game: .hitster) {
    case .event("song_started", let payload):
        manualSong = try JSONDecoder().decode([String: Song].self, from: payload)["song"]
    case .event("game_state", let payload):
        manualRoom = try Room.decode(payload, game: .hitster)
    default: break
    }
}
precondition(manualSong?.id.hasPrefix("card-") == true && manualRoom?.phase == "game_over")
print("Real phone submissions and ten-player TV songbook playback requests decoded.")
