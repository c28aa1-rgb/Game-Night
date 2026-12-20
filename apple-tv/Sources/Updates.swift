import Foundation
import CryptoKit

struct Release: Codable {
    let build: Int
    let revision: String
}

// Only data files can come from Pages. A different native build needs Xcode.
enum Updates {
    static let site = "https://c28aa1-rgb.github.io/Game-Night/apple-tv/"
    static let bundled: Release? = {
        guard let url = Bundle.main.url(forResource: "release", withExtension: "json", subdirectory: "Assets"),
              let bytes = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Release.self, from: bytes)
    }()
    static let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("GameNightMedia", isDirectory: true)
    static var savedKey: String { "media-" + (bundled?.revision ?? "") }

    static func saved() -> URL? {
        guard let id = UserDefaults.standard.string(forKey: savedKey), UUID(uuidString: id) != nil else { return nil }
        let folder = cache.appendingPathComponent(id)
        return FileManager.default.fileExists(atPath: folder.appendingPathComponent("revision").path) ? folder : nil
    }

    static func get(_ path: String, limit: Int) async throws -> Data {
        let url = URL(string: site + path)!
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= limit else {
            throw URLError(.badServerResponse)
        }
        return data
    }

    static func download(_ release: Release) async throws -> URL {
        let body = try await get("content.json?v=" + release.revision, limit: 40_000_000)
        return try stage(body, release: release)
    }

    static func stage(_ body: Data, release: Release) throws -> URL {
        let hash = SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()
        guard hash == release.revision else { throw URLError(.cannotDecodeContentData) }
        let files = try JSONDecoder().decode([String: Data].self, from: body)
        let deck = try JSONDecoder().decode([Song].self, from: files["Music/deck.json"] ?? Data())
        let book = try JSONDecoder().decode([SingAlong].self, from: files["Sing/book.json"] ?? Data())
        let words = try JSONDecoder().decode([String].self, from: files["words.json"] ?? Data())
        let colors = try JSONDecoder().decode([String].self, from: files["colors.json"] ?? Data())
        guard words.count >= 25, colors.count == 480, deck.count >= 2, !book.isEmpty,
              deck.allSatisfy({ files["Music/" + $0.id + ".m4a"] != nil }),
              book.allSatisfy({ $0.step > 0 && !$0.lines.isEmpty && files["Sing/" + $0.id + ".m4a"] != nil }),
              Game.allCases.allSatisfy({ files[$0.id + ".jpg"] != nil }) else { throw URLError(.badServerResponse) }

        let folder = cache.appendingPathComponent(UUID().uuidString)
        do {
            for (name, bytes) in files {
                try Task.checkCancellation()
                guard !bytes.isEmpty, name.range(of: #"^([A-Za-z0-9_-]+/)?[A-Za-z0-9_-]+\.(jpg|png|mp3|m4a|json)$"#,
                                                 options: .regularExpression) != nil else { throw URLError(.badURL) }
                let target = folder.appendingPathComponent(name)
                try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
                try bytes.write(to: target)
            }
            try release.revision.write(to: folder.appendingPathComponent("revision"), atomically: true, encoding: .utf8)
            return folder
        } catch {
            try? FileManager.default.removeItem(at: folder)
            throw error
        }
    }
}
