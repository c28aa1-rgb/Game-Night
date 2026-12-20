import SwiftUI
import CoreImage.CIFilterBuiltins

extension Color {
    static let ink = Color(red: 0.06, green: 0.045, blue: 0.105)
    static let paper = Color(red: 1, green: 0.956, blue: 0.84)
    static let gold = Color(red: 1, green: 0.77, blue: 0.18)
    static let cherry = Color(red: 0.98, green: 0.2, blue: 0.29)
}

extension View {
    func display(_ size: CGFloat = 72) -> some View {
        font(.system(size: size, weight: .black, design: .rounded))
            .minimumScaleFactor(0.48).multilineTextAlignment(.center)
    }
    func plate(_ color: Color = .white.opacity(0.09)) -> some View {
        padding(22).background(color, in: RoundedRectangle(cornerRadius: 25))
    }
}

struct Tag: View {
    let label: String
    init(_ label: String) { self.label = label }
    var body: some View {
        Text(label.uppercased()).font(.system(size: 25, weight: .black, design: .rounded))
            .tracking(3).foregroundStyle(Color.gold).lineLimit(1).minimumScaleFactor(0.6)
    }
}

@main
struct GameNight: App {
    @StateObject private var model = Session()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Stage().environmentObject(model).preferredColorScheme(.dark)
                .onChange(of: phase) { value in model.sceneChanged(value) }
        }
    }
}

struct Stage: View {
    @EnvironmentObject var model: Session
    @State private var menu = false
    @State private var picking = false
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body: some View {
        ZStack {
            Color.ink.ignoresSafeArea()
            RadialGradient(colors: [.cherry.opacity(0.36), .clear], center: .topLeading,
                           startRadius: 0, endRadius: 1250).ignoresSafeArea()
            if let game = model.game {
                if game != .hitster {
                    GeometryReader { proxy in
                        Media.artwork(game.id + "-stage").scaledToFill()
                            .frame(width: proxy.size.width, height: proxy.size.height).clipped()
                    }
                    .opacity(0.36).ignoresSafeArea().allowsHitTesting(false)
                }
                VStack(spacing: 32) {
                    HStack(spacing: 28) {
                        Text(game.title).display(47)
                        if let room = model.room {
                            Tag(room.code)
                            if let round = room.round, round > 0 { Tag("Round \(round)") }
                        }
                        Spacer()
                        if let milliseconds = model.room?.countdown, milliseconds > 0 {
                            Countdown(deadline: model.received.addingTimeInterval(Double(milliseconds) / 1000))
                        }
                        Button("Game menu") { menu = true }
                    }
                    Group {
                        if let notice = model.message {
                            VStack(spacing: 36) {
                                Text(notice).display(55)
                                HStack {
                                    Button("Retry") { model.retry() }
                                    if game == .hitster { Button("Play offline") { model.startPractice() } }
                                    Button("Game Night") { model.leave() }
                                }
                            }
                        } else if let round = model.practice {
                            ListeningRound(round: round)
                        } else if let room = model.room {
                            if room.phase == "lobby" { Lobby(game: game, room: room) }
                            else if game == .hitster { MusicBoard(room: room) }
                            else { PartyBoard(game: game, room: room) }
                        } else { ProgressView() }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .onExitCommand { menu = true }
                .confirmationDialog("Game menu", isPresented: $menu, titleVisibility: .visible) {
                    if model.practice != nil {
                        Button("Restart round") { model.startPractice() }
                    } else if model.room != nil && model.message == nil {
                        Button("Return to lobby") { model.lobby() }
                        Button("New lobby") { model.fresh() }
                    }
                    Button("Return to Game Night") { model.leave() }
                    Button("Cancel", role: .cancel) {}
                }
            } else {
                Library { selection in
                    if selection == .hitster { picking = true } else { model.open(selection) }
                }
                .confirmationDialog("Hitster  •  Concert classics", isPresented: $picking, titleVisibility: .visible) {
                    Button("Play with Siri Remote · Offline") { model.startPractice() }
                    Button("Host with phones · 2–10 players") { model.open(.hitster) }
                    Button("Cancel", role: .cancel) {}
                }
            }
        }
        .foregroundStyle(Color.paper)
        .animation(reduced ? nil : .easeOut(duration: 0.25), value: model.game)
    }
}

struct Library: View {
    let select: (Game) -> Void
    @FocusState private var focus: Game?
    var body: some View {
        VStack(spacing: 36) {
            HStack {
                Media.artwork("logo").scaledToFit().frame(width: 540, height: 135)
                Spacer()
                Tag("Apple TV   /   Living room")
            }
            HStack(spacing: 54) {
                ForEach(Game.allCases) { game in
                    VStack(alignment: .leading, spacing: 16) {
                        Button { select(game) } label: {
                            Media.artwork(game.id).scaledToFit().aspectRatio(16/9, contentMode: .fit)
                                .clipShape(RoundedRectangle(cornerRadius: 20))
                        }
                        .buttonStyle(.card)
                        .focused($focus, equals: game)
                        Text(game.title).display(36).padding(.top, 14)
                        Text(game.subtitle).font(.system(size: 26, weight: .medium))
                            .opacity(0.8).lineLimit(1).minimumScaleFactor(0.65)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 46)
            HStack(spacing: 22) {
                Image(systemName: focus == nil || focus == .hitster ? "speaker.wave.2.fill" : "qrcode")
                Text((focus ?? .hitster).players + " players").bold()
                Text("•").foregroundStyle(Color.gold)
                Text((focus ?? .hitster) == .hitster
                     ? "Music plays on your TV. Use the remote or join with phones."
                     : "Scan the code with your phones. The first player hosts.")
            }
            .font(.system(size: 29, weight: .medium)).plate()
        }
    }
}

struct Countdown: View {
    let deadline: Date
    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.25)) { context in
            let seconds = max(0, Int(ceil(deadline.timeIntervalSince(context.date))))
            if seconds > 0 {
                Text("\(seconds)s").monospacedDigit().bold()
                    .foregroundStyle(seconds <= 5 ? Color.cherry : Color.gold)
            }
        }
    }
}

struct Lobby: View {
    let game: Game
    let room: Room
    var body: some View {
        HStack(spacing: 90) {
            VStack(spacing: 24) {
                Media.artwork(game.id).scaledToFit().frame(width: 630).clipShape(RoundedRectangle(cornerRadius: 25))
                HStack(spacing: 32) {
                    if let image = Self.code(game.join(room.code)) {
                        Image(uiImage: image).interpolation(.none).resizable().frame(width: 206, height: 206)
                            .padding(20).background(.white, in: RoundedRectangle(cornerRadius: 18))
                    }
                    VStack(alignment: .leading) {
                        Tag("Scan to join")
                        Text(room.code).tracking(6).display(92)
                    }
                }
                Text("c28aa1-rgb.github.io/Game-Night/").font(.system(size: 27, weight: .medium))
            }
            VStack(alignment: .leading, spacing: 28) {
                Tag("\(room.players.count) here   /   \(game == .hitster ? "2–10" : game.players) players")
                Text(room.players.isEmpty ? "Who’s playing?" : "You’re in!").display(72)
                LazyVGrid(columns: [.init(.flexible()), .init(.flexible())], spacing: 12) {
                    ForEach(room.players) { player in
                        HStack {
                            Text(player.name).bold().lineLimit(1).minimumScaleFactor(0.5)
                            Spacer()
                            if !player.connected { Image(systemName: "wifi.slash") }
                            else if (room.host ?? room.hostId) == player.id {
                                Image(systemName: "crown.fill").foregroundStyle(Color.gold)
                            }
                        }.font(.system(size: 30)).plate()
                    }
                }
                Text(room.players.isEmpty ? "The first player to join hosts on their phone."
                     : room.name(room.host ?? room.hostId) + " starts the game on their phone.")
                    .font(.system(size: 30)).opacity(0.86)
            }
        }
    }

    static func code(_ link: String) -> UIImage? {
        let qr = CIFilter.qrCodeGenerator()
        qr.message = Data(link.utf8)
        qr.correctionLevel = "M"
        guard let output = qr.outputImage?.transformed(by: .init(scaleX: 9, y: 9)),
              let cg = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}
