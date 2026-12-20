import Foundation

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

for game in Game.allCases {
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
print("Passed 100 complete rounds, wrong and duplicate guesses, 14 media checks and four room protocols.")

let frames = try JSONDecoder().decode([String: [String]].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
for game in Game.allCases {
    var ticket: Ticket?
    var state: Room?
    var song: String?
    for frame in frames[game.id] ?? [] {
        switch Wire.parse(frame, game: game) {
        case .reply(1, let payload): ticket = try JSONDecoder().decode(Ticket.self, from: payload)
        case .event("state", let payload), .event("game_state", let payload):
            state = try JSONDecoder().decode(Room.self, from: payload)
        case .event("song_started", let payload):
            song = try JSONDecoder().decode([String: String].self, from: payload)["track"]
        default: break
        }
    }
    guard let room = state, ticket?.code == room.code, room.phase == (game == .hitster ? "game_over" : "end") else { fatalError("No live game") }
    if game == .hitster { precondition(deck.contains { $0.id == song }) }
    print(game.title, room.players.count, room.phase)
}
