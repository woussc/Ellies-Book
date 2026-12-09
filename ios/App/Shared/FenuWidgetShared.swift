import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

enum FenuWidgetStore {
    static let appGroup = "group.com.woussc.elliesbook.shared"
    static let snapshotKey = "fenu.widget.snapshot"
}


struct FenuWidgetEntryItem: Codable, Hashable {
    var description: String
    var amount: Double
    var status: String
    var date: String
    var category: String
    var note: Bool
}

struct FenuWidgetFigures: Codable, Hashable {
    var approved: Double?
    var planned: Double
    var paid: Double
    var committed: Double
    var exposure: Double
    var left: Double?
    var count: Int
}

struct FenuWidgetComparisonRow: Codable, Hashable {
    var label: String
    var amount: Double
    var stage: String
}

struct FenuWidgetHistoryPoint: Codable, Hashable {
    var date: String
    var amount: Double
}

struct FenuWidgetHistory: Codable, Hashable {
    var start: String
    var end: String
    var amount: Double
    var points: [FenuWidgetHistoryPoint]
}

struct FenuWidgetRing: Codable, Hashable {
    var amount: Double
    var basis: Double
}

struct FenuWidgetBlock: Codable, Hashable {
    var id: String
    var owner: String
    var ownerName: String
    var section: String
    var title: String
    var label: String
    var amount: Double
    var amountLabel: String?
    var count: Int
    var display: String
    var kind: String
    var color: String
    var pulled: Bool
    var overBudget: Bool
    var overAmount: Double
    var figures: FenuWidgetFigures
    var entries: [FenuWidgetEntryItem]
    var comparison: [FenuWidgetComparisonRow]
    var history: FenuWidgetHistory?
    var ring: FenuWidgetRing?
    var webSpan: Int
}

struct FenuWidgetSnapshot: Codable, Hashable {
    var bookId: String?
    var bookName: String
    var period: String
    var currency: String
    var budgetSet: Bool
    var remaining: Double
    var paid: Double
    var committed: Double
    var planned: Double
    var committedCount: Int
    var updatedAt: TimeInterval
    var blocks: [FenuWidgetBlock]?

    var state: FenuActivityContentState {
        FenuActivityContentState(
            remaining: remaining,
            paid: paid,
            committed: committed,
            committedCount: committedCount,
            budgetSet: budgetSet,
            updatedAt: updatedAt
        )
    }

    static func decode(json: String) -> FenuWidgetSnapshot? {
        guard let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(FenuWidgetSnapshot.self, from: data)
    }

    static func stored() -> FenuWidgetSnapshot? {
        guard let json = UserDefaults(suiteName: FenuWidgetStore.appGroup)?.string(forKey: FenuWidgetStore.snapshotKey) else { return nil }
        return decode(json: json)
    }

    func money(_ value: Double) -> String {
        value.formatted(.currency(code: currency))
    }

    var compactRemaining: String {
        budgetSet ? money(remaining) : "Not set"
    }

    var updatedDate: Date {
        Date(timeIntervalSince1970: updatedAt)
    }

    var widgetBlocks: [FenuWidgetBlock] {
        blocks ?? []
    }
}

// ActivityKit types compile into both the app and widget-extension modules.
// The system matches them by their shape when the live activity is rendered.
#if canImport(ActivityKit)
struct FenuActivityContentState: Codable, Hashable {
    var remaining: Double
    var paid: Double
    var committed: Double
    var committedCount: Int
    var budgetSet: Bool
    var updatedAt: TimeInterval
}

@available(iOS 16.1, *)
struct FenuActivityAttributes: ActivityAttributes {
    typealias ContentState = FenuActivityContentState

    var bookName: String
    var period: String
    var currency: String

    init(bookName: String, period: String, currency: String) {
        self.bookName = bookName
        self.period = period
        self.currency = currency
    }
}
#endif
