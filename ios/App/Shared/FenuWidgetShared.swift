import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

enum FenuWidgetStore {
    static let appGroup = "group.com.woussc.elliesbook.shared"
    static let snapshotKey = "fenu.widget.snapshot"
}

struct FenuWidgetSnapshot: Codable, Hashable {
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
