import SwiftUI

struct Turntable: View {
    @EnvironmentObject private var model: Session
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body: some View {
        ZStack {
            Circle().fill(Color.ink).shadow(color: .cherry.opacity(0.5), radius: 38)
            ForEach(0..<14) { i in
                Circle().stroke(Color.paper.opacity(0.12), lineWidth: 2).padding(CGFloat(i * 9 + 8))
            }
            Circle().trim(from: 0.05, to: 0.32)
                .stroke(LinearGradient(colors: [.clear, Color.paper.opacity(0.25), .clear], startPoint: .topLeading,
                                       endPoint: .bottomTrailing), lineWidth: 90).padding(54)
            Circle().fill(Color.cherry).padding(134)
            Circle().fill(Color.gold).padding(150)
            Circle().fill(Color.ink).padding(189)
            Capsule().fill(Color.paper).frame(width: 42, height: 8).offset(y: -37)
        }
        .frame(width: 400, height: 400)
        .rotationEffect(.degrees(model.playing && !reduced ? 360 : 0))
        .animation(model.playing && !reduced ? .linear(duration: 4).repeatForever(autoreverses: false) : nil,
                   value: model.playing)
        .accessibilityHidden(true)
    }
}

struct ListeningRound: View {
    @EnvironmentObject var model: Session
    let round: TimelineRound
    var body: some View {
        VStack(spacing: 32) {
            if round.finished {
                Tag("Concert classics   /   Final score")
                Text("\(round.score) of \(round.count)").display(146)
                Text("Correct placements").font(.title2)
                HStack {
                    Button("Play again") { model.startPractice() }
                    Button("Game Night") { model.leave() }
                }
            } else if let song = round.track {
                Tag("Concert classics    /    \(round.count - round.remaining.count + 1) of \(round.count)    /    \(round.score) correct")
                HStack(spacing: 100) {
                    Turntable().scaleEffect(round.timeline.count > 9 ? 0.77 : 1)
                        .frame(height: round.timeline.count > 9 ? 316 : 400)
                    VStack(spacing: 20) {
                        if let correct = round.correct {
                            Tag(correct ? "Right on time!" : "Not quite")
                            Text(String(song.year)).display(128).foregroundStyle(Color.gold)
                            Text(song.title).display(66)
                            Text(song.artist).font(.title3)
                        } else {
                            Text("Where does this piece fit?").display(72)
                            Text("Choose a spot on the timeline.").font(.title3)
                            if round.timeline.count == 1 {
                                let first = round.timeline[0]
                                Text("\(String(first.year))   ·   \(first.title)").bold().foregroundStyle(Color.gold)
                            }
                        }
                        if model.playbackIssue { Text("Audio unavailable. Try replaying the track.").foregroundStyle(Color.gold) }
                    }.frame(width: 890)
                }
                if round.correct != nil {
                    Button(round.remaining.count == 1 ? "Final score" : "Next song") { model.next() }
                } else {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 22), count: min(5, round.timeline.count + 1)), spacing: 16) {
                        ForEach(0...round.timeline.count, id: \.self) { gap in
                            Button { model.choose(gap) } label: {
                                Text(round.gapName(gap)).font(.system(size: 30, weight: .bold))
                                    .frame(maxWidth: .infinity).lineLimit(1).minimumScaleFactor(0.7)
                            }
                        }
                    }
                }
                Button("Replay from start") { model.replay() }.font(.system(size: 28))
            }
        }
        .onPlayPauseCommand { model.replay() }
    }
}

struct MusicBoard: View {
    @EnvironmentObject var model: Session
    let room: Room
    var headline: String {
        switch room.phase {
        case "turn_intro": return room.name(room.currentPlayerId) + " is up"
        case "steal_choosing": return (room.stealClaim?.playerName ?? "Someone") + " goes for the steal"
        case "steal_verdict":
            guard let verdict = room.stealOutcome else { return "Time’s up" }
            return verdict.playerName + (verdict.success ? " stole it!" : " missed it!")
        default: return room.name(room.placerId) + " is placing"
        }
    }
    var body: some View {
        VStack(spacing: 34) {
            if let winner = room.winner, room.phase == "game_over" {
                Tag("Final score")
                Text(winner.tiedWith?.joined(separator: " + ") ?? winner.name + " wins!").display(105)
                Button("Return to lobby") { model.lobby() }
            } else {
                HStack(spacing: 95) {
                    Turntable()
                    VStack(spacing: 20) {
                        if let reveal = room.lastReveal, room.phase == "revealing" {
                            Tag(reveal.placerName + (reveal.correct ? " got it right!" : " missed it"))
                            Text(String(reveal.card.year)).display(136).foregroundStyle(Color.gold)
                            Text(reveal.card.title).display(63)
                            Text(reveal.card.artist)
                        } else {
                            Tag("Concert classics")
                            Text(headline).display(78).lineLimit(2)
                            if room.phase == "playing" || room.phase == "steal_placing" {
                                if model.playbackIssue || room.playbackFailed == true {
                                    Button("Retry playback") { model.replay() }
                                } else if room.stealClockStarted != true {
                                    Text("Starting music…")
                                } else if room.placementInMs != nil {
                                    Text("Place the song before time runs out!")
                                } else if let delay = room.stealOpensInMs {
                                    TimelineView(.periodic(from: .now, by: 0.25)) { tick in
                                        let open = tick.date.timeIntervalSince(model.received) * 1000 >= Double(delay)
                                        Text(open ? "Stealing is open" : "Stealing opens after the countdown")
                                    }
                                }
                            }
                        }
                    }.frame(width: 900)
                }
                if let cards = room.players.first(where: { $0.id == room.placerId })?.timeline {
                    HStack {
                        ForEach(cards) { card in
                            Text(String(card.year)).display(38).plate(Color.cherry.opacity(0.55))
                        }
                    }
                }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: min(5, max(1, room.players.count)))) {
                ForEach(room.players) { player in
                    HStack {
                        Text(player.name).lineLimit(1).minimumScaleFactor(0.5)
                        Spacer()
                        Text(String(player.score ?? 0)).bold().foregroundStyle(Color.gold)
                    }.font(.system(size: 29)).plate()
                }
            }
        }
    }
}
