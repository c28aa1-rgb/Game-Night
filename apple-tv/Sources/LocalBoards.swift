import SwiftUI
import AVFoundation

struct SecretBoard: View {
    @State private var board = CodeBoard(words: Media.list("words"))
    @State private var keyVisible = true
    @State private var selected: Int?

    var body: some View {
        VStack(spacing: 24) {
            HStack {
                Text("Red   \(board.left("r"))").plate(.red.opacity(0.64))
                Spacer()
                Text(board.result ?? (board.redTurn ? "Red’s turn" : "Blue’s turn")).display(58)
                Spacer()
                Text("Blue   \(board.left("b"))").plate(.blue.opacity(0.64))
            }
            if keyVisible {
                if let qr = Lobby.code(board.keyURL) {
                    Image(uiImage: qr).interpolation(.none).resizable().frame(width: 382, height: 382)
                        .padding(36).background(.white, in: RoundedRectangle(cornerRadius: 20))
                }
                Tag("Board " + board.number + "   /   Spymasters only")
                Text("Both spymasters scan the key. Everyone else looks at the TV.")
                Button("Show the board") { keyVisible = false }
            } else {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 20), count: 5), spacing: 18) {
                    ForEach(board.words.indices, id: \.self) { i in
                        let up = board.seen.contains(i) || board.result != nil
                        Button { selected = i } label: {
                            HStack {
                                Text(String(i + 1)).font(.system(size: 21, weight: .medium))
                                Text(board.words[i]).display(31).lineLimit(1)
                            }
                            .frame(maxWidth: .infinity, minHeight: 90)
                            .foregroundStyle(up ? Color.white : Color.ink)
                            .background(up ? shade(board.owners[i]) : Color.paper)
                        }.buttonStyle(.card).disabled(up)
                    }
                }
                HStack {
                    if board.result == nil {
                        Button("End turn") { board.pass() }
                        Button("Key QR") { keyVisible = true }
                    }
                    Button("New board") { board = CodeBoard(words: Media.list("words")); keyVisible = true }
                }
            }
        }
        .confirmationDialog("Reveal this word?", isPresented: Binding(get: { selected != nil }, set: { if !$0 { selected = nil } }),
                            titleVisibility: .visible, presenting: selected) { index in
            Button("Reveal " + board.words[index]) { board.reveal(index) }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func shade(_ owner: String) -> Color {
        switch owner {
        case "r": return .red
        case "b": return .blue
        case "x": return .black
        default: return .gray
        }
    }
}

struct DraftBoard: View {
    @State private var roster = ""
    @State private var count = 2
    @State private var groups = [[String]]()
    @State private var shown = 0
    @State private var deal = 0
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var names: [String] {
        roster.split(separator: ",").map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }
    func shuffle() {
        shown = 0
        groups = teams(names, count: count)
        deal += 1
    }
    var body: some View {
        VStack(spacing: 34) {
            if groups.isEmpty {
                Tag("Build the roster")
                Text("Who’s playing?").display(88)
                TextField("Enter names separated by commas", text: $roster).frame(maxWidth: 1250)
                HStack {
                    ForEach(2...4, id: \.self) { n in
                        Button((count == n ? "✓  " : "") + "\(n) teams") { count = n }
                    }
                }
                HStack {
                    Button("Use sample names") { roster = "Sam, Jules, Noor, Kit, Devon, Riley, Alex, Cam" }
                    Button("Draft \(names.count) players") { shuffle() }.disabled(names.count < count || names.count > 24)
                }
                if names.count > 24 { Text("Use up to 24 names.") }
            } else {
                HStack(alignment: .top, spacing: 32) {
                    ForEach(groups.indices, id: \.self) { i in
                        VStack(spacing: 12) {
                            Tag("Team \(i + 1)")
                            ForEach(groups[i].indices, id: \.self) { j in
                                Text(groups[i][j]).display(37).lineLimit(1)
                                    .opacity(j * groups.count + i < shown ? 1 : 0)
                            }
                        }.frame(maxWidth: .infinity).plate([Color.pink, .blue, .green, .orange][i].opacity(0.36))
                    }
                }
                HStack {
                    Button("Shuffle again") { shuffle() }
                    Button("Edit roster") { groups = [] }
                }
            }
        }
        .task(id: deal) {
            guard !groups.isEmpty else { return }
            if reduced { shown = names.count; return }
            for i in 1...names.count {
                try? await Task.sleep(nanoseconds: 200_000_000)
                guard !Task.isCancelled else { return }
                withAnimation(.spring(duration: 0.32)) { shown = i }
            }
        }
    }
}

struct Songbook: View {
    @State private var current: SingAlong?
    @State private var player: AVAudioPlayer?
    @State private var paused = false
    @State private var error = false
    @State private var queue: [SingAlong] = []
    @Environment(\.scenePhase) private var phase

    private var book: [SingAlong] {
        guard let url = Media.file("Sing/book", "json"), let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([SingAlong].self, from: data)) ?? []
    }

    private func start(_ song: SingAlong) {
        player?.stop()
        paused = false
        error = false
        guard let path = Media.file("Sing/" + song.id, "m4a"),
              let next = try? AVAudioPlayer(contentsOf: path) else { error = true; return }
        try? AVAudioSession.sharedInstance().setCategory(.playback)
        try? AVAudioSession.sharedInstance().setActive(true)
        if next.play() { current = song; player = next } else { error = true }
    }
    private func toggle() {
        guard let player else { return }
        if paused { paused = !player.play() } else { player.pause(); paused = true }
    }
    private func finish() {
        player?.stop()
        player = nil
        current = nil
    }

    var body: some View {
        VStack(spacing: 40) {
            if let song = current, let player {
                Tag(song.title)
                TimelineView(.periodic(from: .now, by: 0.08)) { _ in
                    let time = player.currentTime
                    let index = song.line(at: time)
                    VStack(spacing: 30) {
                        Text(index < 0 ? "Ready?  " + String(Int(ceil(song.step - time))) : song.lines[index])
                            .display(82).foregroundStyle(Color.gold)
                        Text(index + 1 < song.lines.count ? song.lines[index + 1] : "Take a bow!").display(54)
                        ProgressView(value: time, total: max(player.duration, 1)).tint(.cherry)
                    }.frame(maxWidth: 1400)
                }
                HStack {
                    Button(paused ? "Resume" : "Pause", action: toggle)
                    Button("Restart") { start(song) }
                    Button("Finish song", action: finish)
                }
                .onPlayPauseCommand(perform: toggle)
                .task(id: song.id) {
                    while !Task.isCancelled {
                        try? await Task.sleep(nanoseconds: 300_000_000)
                        if !Task.isCancelled && !paused && self.player?.isPlaying == false { finish(); return }
                    }
                }
            } else {
                Tag("Sing along   /   Pass the mic")
                Text("Choose your next song").display(76)
                ForEach(book) { song in
                    Button(song.title) { queue.append(song) }.disabled(queue.count >= 12)
                }
                if !queue.isEmpty {
                    Text(queue.map(\.title).joined(separator: "   •   ")).font(.system(size: 28)).lineLimit(2)
                    HStack {
                        Button("Start next song") { start(queue.removeFirst()) }
                        Button("Clear queue") { queue.removeAll() }
                    }
                }
            }
            if error { Text("This track couldn’t play. Choose another song.") }
        }
        .onChange(of: phase) { status in if status == .background && !paused { toggle() } }
        .onDisappear { player?.stop() }
    }
}
