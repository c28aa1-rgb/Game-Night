import SwiftUI

extension Color {
    init(hex: String?) {
        let rgb = UInt64((hex ?? "").dropFirst(), radix: 16) ?? 0xffffff
        self.init(red: Double(rgb >> 16) / 255, green: Double((rgb >> 8) & 255) / 255,
                  blue: Double(rgb & 255) / 255)
    }
}

struct RoomBoards: View {
    let game: Game
    let room: Room
    let board: PublicBoard
    var finished: Bool { room.phase == "game_over" }

    var body: some View {
        VStack(spacing: 22) {
            if board.paused == true { Tag("Paused") }
            switch game {
            case .wavelength: wave
            case .hues: hues
            case .chameleon: chameleon
            case .herd: herd
            case .mafia: mafia
            default: EmptyView()
            }
        }
    }

    var wave: some View {
        let points = board.teamScores ?? [0, 0]
        let scale = Double(max(1, (board.positions ?? 61) - 1))
        let marker = Double(board.markerIndex ?? 30) / scale
        return VStack(spacing: 50) {
            HStack(spacing: 38) {
                ForEach(points.indices, id: \.self) { team in
                    Text("Team \(team + 1)     \(points[team])").display(44)
                        .plate(team == 0 ? .pink.opacity(0.6) : .blue.opacity(0.6))
                }
            }
            if let winner = board.winningTeam {
                Text("Team \(winner + 1) wins!").display(86)
            } else {
                Tag("Team \((board.activeTeam ?? 0) + 1)   /   " + (room.phase == "clue" ? "Give a clue" : room.phase == "guess" ? "Move the marker" : "Reveal"))
            }
            HStack {
                Text(board.prompt?.low ?? "")
                Spacer(minLength: 70)
                Text(board.prompt?.high ?? "")
            }.display(53).lineLimit(2)
            GeometryReader { proxy in
                let width = proxy.size.width
                ZStack(alignment: .leading) {
                    Capsule().fill(LinearGradient(colors: [.pink, .purple, .blue], startPoint: .leading, endPoint: .trailing))
                    if let target = board.reveal?.targetIndex {
                        // The server scores the two ends as adjacent.
                        ZStack(alignment: .leading) {
                            ForEach([15, 9, 3], id: \.self) { diameter in
                                ForEach(-1...1, id: \.self) { wrap in
                                    let center = CGFloat(target) / CGFloat(scale) + CGFloat(wrap)
                                    let span = width * CGFloat(diameter) / CGFloat(scale)
                                    Rectangle().fill(diameter == 15 ? Color.orange : diameter == 9 ? Color.gold : Color.green)
                                        .frame(width: span)
                                        .offset(x: width * center - span / 2)
                                }
                            }
                        }.frame(width: width, alignment: .leading).clipShape(Capsule())
                    }
                    ForEach(0..<61, id: \.self) { i in
                        Rectangle().fill(.white.opacity(0.55)).frame(width: 3, height: i % 5 == 0 ? 70 : 32)
                            .offset(x: width * CGFloat(i) / 60)
                    }
                    Capsule().fill(.white).frame(width: 17, height: 208)
                        .shadow(radius: 8).offset(x: width * marker - 8)
                        .animation(.easeOut(duration: 0.14), value: marker)
                }.frame(height: 144)
            }.frame(height: 150).padding(.horizontal, 55)
            if let result = board.reveal {
                Text("+\(result.points ?? 0) points").display(62)
            }
        }
    }

    var mafia: some View {
        let directions = ["intro": "Welcome to the city", "night_intro": "Everyone, close your eyes",
            "night_mafia": "Mafia, choose a target", "night_detective": "Detective, investigate",
            "night_doctor": "Doctor, choose someone to protect", "morning": "The city wakes",
            "discussion": "Discuss your suspicions", "voting": "Cast your votes", "elimination": "The verdict",
            "revenge": "The Vigilante decides"]
        return VStack(spacing: 30) {
            Tag("\(board.aliveCount ?? 0) alive    /    \(board.votesIn ?? 0) votes    /    \(board.voteNeeded ?? 0) needed")
            if let verdict = board.mafiaWinner {
                Text(verdict.side == "town" ? "Town wins" : "Mafia wins").display(91)
            } else {
                Text(directions[room.phase] ?? "Check your phone").display(75)
                if let victim = board.beat?.victim { Text(victim.name + " is out").foregroundStyle(Color.gold) }
                if let id = board.discussion?.spotlightId { Text(room.name(id) + " has the floor") }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 16) {
                ForEach(room.players) { p in
                    VStack(spacing: 10) {
                        Text(p.name).display(38).lineLimit(1)
                        Text(board.mafiaWinner?.roster.first { $0.name == p.name }?.roleLabel ?? p.revealedRoleLabel
                             ?? (p.connected ? "In play" : "Away")).font(.system(size: 26))
                    }.frame(maxWidth: .infinity).plate(Color(hex: p.pinColour).opacity(0.34))
                        .opacity(p.alive == false && !finished ? 0.46 : 1)
                }
            }
        }
    }

    @ViewBuilder var chameleon: some View {
        let revealed = room.phase == "reveal" || finished
        if revealed {
            Text(room.name(room.players.first { $0.revealedRole == "chameleon" }?.id) + " was the Chameleon").display(62)
            Tag("Secret word   /   " + (board.targetWord ?? ""))
            if let id = board.champion { Text(room.name(id) + " wins!").display(68) }
            else { Text(board.roundResult?.caught != true ? "Escaped undetected" :
                         board.roundResult?.guessCorrect == true ? "Guessed correctly" : "Caught by the group") }
            roster
        } else {
            Tag(board.category ?? "Find the Chameleon")
            Group {
                switch room.phase {
                case "clue": Text(room.name(board.activeSpeakerId) + " gives a clue")
                case "voting": Text("Vote on your phone   ·   \(board.votesIn ?? 0) in")
                case "runoff": Text("Runoff   ·   " + (board.runoffCandidates ?? []).map(room.name).joined(separator: ", "))
                case "tally": Text("Accused   ·   " + room.name(board.accusedId))
                case "chameleon_guess": Text(room.name(board.guessingPlayerId) + " gets one guess")
                default: Text("Check your role in private")
                }
            }.display(56).lineLimit(2)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 5), spacing: 12) {
                ForEach(board.grid ?? [], id: \.self) { word in
                    Text(word).display(34).lineLimit(2).frame(maxWidth: .infinity, minHeight: 60)
                        .plate(Color.green.opacity(0.23))
                }
            }
        }
    }

    @ViewBuilder var herd: some View {
        if finished {
            Tag("Winner")
            Text((board.winnerIds ?? []).map(room.name).joined(separator: " + ")).display(84)
            roster
        } else {
            Text(board.currentQuestion?.text ?? "Think like the herd").display(65).lineLimit(3)
            if room.phase == "reveal" {
                let groups = board.groups ?? []
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: groups.count > 6 ? 4 : 3)) {
                    ForEach(groups) { group in
                        VStack {
                            Text(group.canonical).display(35).lineLimit(2)
                            Text(group.answers.map(\.playerName).joined(separator: ", "))
                                .font(.system(size: 23)).lineLimit(2).minimumScaleFactor(0.5)
                        }.frame(maxWidth: .infinity).plate()
                    }
                }
            } else {
                Tag(room.phase == "review" ? (board.reviewPending == true ? "Grouping answers" : "Host is checking answers")
                    : "\(board.submissionsIn ?? 0) of \(room.players.count) answers in")
            }
            roster
        }
    }

    var roster: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 10) {
            ForEach(room.players) { player in
                HStack {
                    Text(player.name).lineLimit(1).minimumScaleFactor(0.5)
                    Spacer()
                    if player.id == board.pinkCowHolderId { Text("🐄") }
                    Text(String(room.scores?[player.id] ?? player.score ?? 0)).foregroundStyle(Color.gold)
                }.display(30).plate(player.id == board.pinkCowHolderId ? Color.pink.opacity(0.55) : Color.white.opacity(0.08))
            }
        }
    }

    @ViewBuilder var hues: some View {
        if finished { Text(room.name(board.winnerId) + " wins!").display(82); roster }
        else {
            HStack {
                Tag("Clue giver   /   " + (board.clueGiverName ?? "—"))
                Spacer()
                switch room.phase {
                case "guess": Text(room.name(board.activeGuesserId) + " is guessing")
                case "pick_target": Text("Pick a secret color on your phone")
                case "reveal": Text("Target   " + (board.reveal?.target?.label ?? ""))
                default: Text(board.clueWords == 2 ? "Give a two-word clue" : "Give a one-word clue")
                }
            }
            ColorBoard(room: room, board: board)
            HStack {
                ForEach(room.players) { p in
                    let points = board.clueGiverId == p.id ? board.reveal?.clueGiverPoints :
                        board.reveal?.deltas?.first { $0.playerId == p.id }?.points
                    VStack {
                        Circle().fill(Color(hex: p.pinColour)).frame(width: 24, height: 24)
                        Text(p.name).lineLimit(1).minimumScaleFactor(0.5)
                        Text(String(p.score ?? 0) + (points.map { "  +\($0)" } ?? "")).foregroundStyle(Color.gold)
                    }.frame(maxWidth: .infinity)
                }
            }.font(.system(size: 26, weight: .bold))
        }
    }
}

struct ColorBoard: View {
    let room: Room
    let board: PublicBoard
    private static let letters = Array("ABCDEFGHIJKLMNOP").map(String.init)
    var body: some View {
        let pins = (board.guesses ?? []).flatMap { $0 }
        Canvas { context, size in
            let w = size.width / 31, h = size.height / 17
            let cells = Media.colors
            for column in 1...30 {
                context.draw(Text(String(column)).font(.system(size: 20)), at: CGPoint(x: w * (CGFloat(column) + 0.5), y: h / 2))
            }
            for (row, letter) in Self.letters.enumerated() {
                let y = CGFloat(row + 1) * h
                context.draw(Text(letter).font(.system(size: 20)), at: CGPoint(x: w / 2, y: y + h / 2))
                for column in 1...30 {
                    let index = row * 30 + column - 1
                    guard index < cells.count else { continue }
                    let rect = CGRect(x: CGFloat(column) * w, y: y, width: w - 1, height: h - 1)
                    context.fill(Path(rect), with: .color(Color(hex: cells[index])))
                }
            }
            for cell in pins + [board.reveal?.target].compactMap({ $0 }) {
                guard let row = Self.letters.firstIndex(of: cell.row) else { continue }
                let rect = CGRect(x: CGFloat(cell.col) * w, y: CGFloat(row + 1) * h, width: w, height: h)
                if let id = cell.playerId {
                    let pin = Path(ellipseIn: rect.insetBy(dx: (w - h * 0.75) / 2, dy: h / 8))
                    context.fill(pin, with: .color(Color(hex: room.players.first { $0.id == id }?.pinColour)))
                    context.stroke(pin, with: .color(.black), lineWidth: 3)
                    context.stroke(pin, with: .color(.white), lineWidth: 1)
                } else {
                    context.stroke(Path(rect), with: .color(.black), lineWidth: 10)
                    context.stroke(Path(rect), with: .color(.white), lineWidth: 5)
                }
            }
        }
    }
}
