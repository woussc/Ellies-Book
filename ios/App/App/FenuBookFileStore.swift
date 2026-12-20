import Foundation

enum FenuBookFileStoreError: Error, Equatable {
    case emptyPayload
    case corruptPayload
    case invalidJSON
}

struct FenuBookFileStore {
    let directory: URL

    var fileURL: URL {
        directory.appendingPathComponent("book.json", isDirectory: false)
    }

    init(directory: URL) {
        self.directory = directory
    }

    init() throws {
        let support = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        self.directory = support.appendingPathComponent("Fenu", isDirectory: true)
    }

    func read() throws -> String? {
        let url = fileURL
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        let data = try Data(contentsOf: url)
        if data.isEmpty { throw FenuBookFileStoreError.emptyPayload }
        guard let text = String(data: data, encoding: .utf8) else {
            throw FenuBookFileStoreError.corruptPayload
        }
        try Self.validate(text)
        return text
    }

    func write(_ json: String) throws {
        try Self.validate(json)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        guard let data = json.data(using: .utf8) else {
            throw FenuBookFileStoreError.corruptPayload
        }
        try data.write(to: fileURL, options: .atomic)
    }

    static func validate(_ json: String) throws {
        let trimmed = json.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { throw FenuBookFileStoreError.emptyPayload }
        guard let data = trimmed.data(using: .utf8) else {
            throw FenuBookFileStoreError.corruptPayload
        }
        do {
            _ = try JSONSerialization.jsonObject(with: data)
        } catch {
            throw FenuBookFileStoreError.invalidJSON
        }
    }
}
