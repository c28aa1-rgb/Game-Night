import Foundation

@main
struct UpdateCheck {
    static func main() throws {
        let output = URL(fileURLWithPath: "_apple-tv", isDirectory: true)
        let manifest = try Data(contentsOf: output.appendingPathComponent("current.json"))
        let release = try JSONDecoder().decode(Release.self, from: manifest)
        let body = try Data(contentsOf: output.appendingPathComponent("content.json"))
        let folder = try Updates.stage(body, release: release)
        defer { try? FileManager.default.removeItem(at: folder) }
        let stored = try String(contentsOf: folder.appendingPathComponent("revision"), encoding: .utf8)
        precondition(stored == release.revision)
        for game in Game.allCases {
            let path = folder.appendingPathComponent(game.id + ".jpg")
            let expected = output.appendingPathComponent("GameNightTV/Assets/" + game.id + ".jpg")
            precondition(FileManager.default.contentsEqual(atPath: path.path, andPath: expected.path))
        }
        do {
            _ = try Updates.stage(Data(body.dropLast()), release: release)
            fatalError("Accepted a damaged download")
        } catch let error as URLError where error.code == .cannotDecodeContentData {}
    }
}
