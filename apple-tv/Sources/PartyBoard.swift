import SwiftUI

struct PartyBoard: View {
    @EnvironmentObject var model: Session
    let game: Game
    let room: Room
    private var ready: Int { room.ready?.count ?? 0 }

    var body: some View {
        VStack(spacing: 26) {
            if room.phase == "end" {
                Tag("Final results")
                if game == .bureau {
                    Text(room.dark == 3 ? "Blackout wins" : "The Bureau wins").display(100)
                    Text("Agents   ·   " + (room.spies ?? []).map(room.name).joined(separator: ", "))
                } else {
                    Text((room.winners ?? []).map(room.name).joined(separator: " + ")).display(88).lineLimit(2)
                    standings
                }
                Button("Return to lobby") { model.lobby() }
            } else {
                switch game {
                case .quiplash: comedy
                case .dixit: gallery
                case .bureau: bureau
                case .hitster: EmptyView()
                }
            }
        }
    }

    private var standings: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3)) {
            ForEach(room.players.sorted { (room.scores?[$0.id] ?? 0) > (room.scores?[$1.id] ?? 0) }) { player in
                HStack {
                    Text(player.name).lineLimit(1).minimumScaleFactor(0.5)
                    Spacer()
                    if let gain = room.points?[player.id] { Text("+\(gain)").foregroundStyle(Color.gold) }
                    Text(String(room.scores?[player.id] ?? 0)).bold()
                }.font(.system(size: 30)).plate()
            }
        }
    }

    @ViewBuilder private var comedy: some View {
        let encore = room.round == 2
        let reveal = room.phase == "reveal"
        Tag(encore ? "Encore   /   Double votes" : room.phase == "write" ? "Opening act"
            : "Face-off \((room.index ?? 0) + 1) of \(room.count ?? 0)")
        Text(room.prompt ?? "Write two punchlines").display(encore ? 46 : 62).lineLimit(3)
        if let line = room.callback { Text("“\(line)”").italic().lineLimit(2).minimumScaleFactor(0.6) }
        if room.phase == "write" {
            Text("Check your phone. Make the room laugh.")
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4)) {
                ForEach(room.players) { player in
                    let sent = room.ready?.contains(player.id) == true
                    Text((sent ? "✓  " : "") + player.name).display(34).lineLimit(1)
                        .foregroundStyle(sent ? Color.ink : Color.paper)
                        .frame(maxWidth: .infinity).plate(sent ? Color.gold : Color.ink.opacity(0.7))
                }
            }
        } else if let options = room.options?.lines {
            let columns = min(max(1, options.count), encore ? 4 : 2)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 24), count: columns), spacing: 20) {
                ForEach(options.indices, id: \.self) { index in
                    let answer = options[index]
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text(String("ABCDEFGHIJKL".dropFirst(index).prefix(1))).bold()
                            Spacer()
                            if answer.won == true { Text(room.sweep ? "★ QUIPLASH!" : "★ WINNER").bold() }
                        }
                        Text(answer.line).font(.system(size: encore ? 32 : 51, weight: .black, design: .rounded))
                            .lineLimit(encore ? 2 : 5).minimumScaleFactor(0.55)
                            .frame(maxWidth: .infinity, minHeight: encore ? 66 : 192, alignment: .leading)
                        if reveal {
                            Text("\(room.name(answer.author))   ·   \(answer.votes ?? 0) votes   +\(answer.points ?? 0)")
                                .bold().lineLimit(1).minimumScaleFactor(0.55)
                        }
                    }
                    .font(.system(size: encore ? 24 : 32)).foregroundStyle(Color.ink)
                    .plate(answer.won == true ? Color.gold : Color.paper)
                }
            }
            if reveal && !options.contains(where: { $0.won == true }) {
                Tag(ready == 0 ? "No votes" : "It’s a tie!")
            }
        }
        if !reveal { Tag("\(ready) / \(room.total ?? 0)  " + (room.phase == "write" ? "ready" : "votes   •   Vote on your phone")) }
    }

    @ViewBuilder private var gallery: some View {
        let reveal = room.phase == "reveal"
        Tag("Storyteller   /   " + room.name(room.teller))
        Text(room.phase == "clue" ? "Choose a painting and give a clue" : "“" + (room.clue ?? "") + "”")
            .display(62).lineLimit(2)
        if let cards = room.gallery, !cards.isEmpty && (reveal || room.phase == "guess") {
            let columns = (cards.count + 1) / 2
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(278)), count: columns), spacing: 20) {
                ForEach(cards.indices, id: \.self) { index in
                    let card = cards[index]
                    let owner = room.choices?.first { $0.value == card }?.key
                    let story = reveal && owner == room.teller
                    VStack(spacing: 6) {
                        Media.artwork("Cards/\(card)").scaledToFit().frame(width: 238, height: 238)
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(story ? Color.gold : Color.clear, lineWidth: 6))
                        Text(label(card, index, owner, story)).display(25).lineLimit(1)
                            .foregroundStyle(story ? Color.gold : Color.paper)
                    }
                }
            }
        }
        if !reveal {
            let selecting = room.phase == "guess"
            Text(selecting ? "Find the story and the mirage." : room.phase == "decoy" ? "Pick a lookalike on your phone." : "The storyteller goes first.")
            Tag("\(ready) / \(room.players.count - (selecting ? 1 : 0)) ready")
        } else {
            Text("★ Story   •   Round points beside each painter").font(.system(size: 26))
        }
    }

    private func label(_ card: Int, _ index: Int, _ owner: String?, _ story: Bool) -> String {
        if room.mirage == card { return "Mirage" }
        guard let owner else { return String(index + 1) }
        return (story ? "★ " : "") + room.name(owner) + "  +\(room.points?[owner] ?? 0)"
    }

    private var bureau: some View {
        let director = room.name(room.director), agent = room.name(room.operator)
        let prompts = ["brief": "Read your private briefing", "nominate": director + " nominates an operator",
                       "ballot": "Approve " + agent + "?", "signal": agent + " sends advice",
                       "route": director + " chooses a channel"]
        let results = ["light": "District secured", "dark": "Power cut", "rejected": "Nomination rejected",
                       "deadlock": "Deadlock! Power cut", "missed": "Decision skipped"]
        return VStack(spacing: 42) {
            HStack(spacing: 36) {
                Text("Bureau     \(room.light ?? 0) / 3").plate()
                Text("Blackout     \(room.dark ?? 0) / 3").plate(.cherry.opacity(0.6))
            }
            Text(prompts[room.phase] ?? results[room.result ?? ""] ?? "Awaiting orders").display(90)
            if room.phase == "brief" || room.phase == "ballot" {
                Tag("\(ready) of \(room.players.count) responses")
            }
            if room.director != nil {
                Text("Director   ·   " + director + "       Operator   ·   " + agent).plate()
            }
            Tag(room.phase == "report" ? "Host continues on their phone" : "Check your phone")
        }
    }
}
