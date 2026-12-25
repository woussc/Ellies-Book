import Foundation
import WidgetKit

enum FenuIntakeError: LocalizedError {
    case noProject, unavailable, tooLarge, invalidAmount, ambiguous, bill, outsidePeriod(String)

    var errorDescription: String? {
        switch self {
        case .noProject: return "Open a project in TabCheck before using this action."
        case .unavailable: return "This source could not be saved to To check."
        case .tooLarge: return "This source is too large for To check."
        case .invalidAmount: return "Enter a valid amount in cents."
        case .ambiguous: return "That name did not match one item in the open project."
        case .bill: return "Enter an amount up to the open balance."
        case .outsidePeriod(let period): return "Today is outside \(period) — open TabCheck to add this."
        }
    }
}

struct FenuIncomingDraft: Encodable {
    let version = 1
    let id = UUID().uuidString.lowercased()
    let projectId: String
    let period: String
    let kind: String
    var format: String? = nil
    var name: String? = nil
    var text: String? = nil
    var attached: Bool? = nil
    var description: String? = nil
    var cents: Int? = nil
    var date: String? = nil
    var categoryId: String? = nil
    var entryId: String? = nil
    var openCents: Int? = nil

    static func destination(kind: String, snapshot: FenuWidgetSnapshot) throws -> Self {
        guard let projectId = snapshot.bookId, !projectId.isEmpty,
              let period = snapshot.periodId, !period.isEmpty else { throw FenuIntakeError.noProject }
        return Self(projectId: projectId, period: period, kind: kind)
    }
}

enum FenuIntakeStore {
    static let maximumAttachmentBytes = 20 * 1024 * 1024

    private struct PendingIndexEntry: Codable {
        let projectId: String
        let period: String
    }

    static func enqueue(_ draft: FenuIncomingDraft, attachment: Data? = nil) throws {
        let inbox = try directory()
        let pending = inbox.appendingPathComponent(draft.id).appendingPathExtension("json")
        let original = inbox.appendingPathComponent(draft.id).appendingPathExtension("source")
        let index = inbox.appendingPathComponent(draft.id).appendingPathExtension("pending")
        if let attachment {
            guard attachment.count <= maximumAttachmentBytes else { throw FenuIntakeError.tooLarge }
            try attachment.write(to: original, options: [.atomic, .completeFileProtection])
        }
        do {
            let entry = PendingIndexEntry(projectId: draft.projectId, period: draft.period)
            try JSONEncoder().encode(entry).write(to: index, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            try JSONEncoder().encode(draft).write(to: pending, options: [.atomic, .completeFileProtection])
        } catch {
            try? remove(index)
            if attachment != nil { try? FileManager.default.removeItem(at: original) }
            throw error
        }
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuStageTwoWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuCaptureAccessory")
    }

    static func pending() throws -> [[String: Any]] {
        let items = try FileManager.default.contentsOfDirectory(at: directory(), includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
        return items.compactMap { file in
            guard let data = try? Data(contentsOf: file),
                  let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  value["id"] as? String == file.deletingPathExtension().lastPathComponent else { return nil }
            return value
        }
    }

    static func acknowledge(_ id: String) throws {
        let payload = try file(id, extension: "json")
        try remove(payload)
        try remove(payload.deletingPathExtension().appendingPathExtension("pending"))
    }

    static func pendingCount(projectId: String, period: String) throws -> Int {
        let items = try FileManager.default.contentsOfDirectory(at: directory(), includingPropertiesForKeys: nil)
        return items.filter { index in
            guard index.pathExtension == "pending",
                  let data = try? Data(contentsOf: index),
                  let entry = try? JSONDecoder().decode(PendingIndexEntry.self, from: data),
                  entry.projectId == projectId, entry.period == period else { return false }
            let payload = index.deletingPathExtension().appendingPathExtension("json")
            return FileManager.default.fileExists(atPath: payload.path)
        }.count
    }

    static func source(_ id: String) throws -> Data {
        try Data(contentsOf: file(id, extension: "source"), options: .mappedIfSafe)
    }

    static func discardSource(_ id: String) throws {
        try remove(file(id, extension: "source"))
    }

    private static func file(_ id: String, extension suffix: String) throws -> URL {
        guard let uuid = UUID(uuidString: id) else { throw FenuIntakeError.unavailable }
        return try directory().appendingPathComponent(uuid.uuidString.lowercased()).appendingPathExtension(suffix)
    }

    private static func remove(_ file: URL) throws {
        do { try FileManager.default.removeItem(at: file) }
        catch let error as NSError where error.domain == NSCocoaErrorDomain && error.code == NSFileNoSuchFileError { return }
    }

    private static func directory() throws -> URL {
        guard let group = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: FenuWidgetStore.appGroup)
        else { throw FenuIntakeError.unavailable }
        var inbox = group.appendingPathComponent("IncomingDrafts", isDirectory: true)
        try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
        var attributes = URLResourceValues()
        attributes.isExcludedFromBackup = true
        try inbox.setResourceValues(attributes)
        return inbox
    }
}
