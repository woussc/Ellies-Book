import Foundation
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

enum FenuWidgetStore {
    static let appGroup = "group.com.woussc.elliesbook.shared"
    static let snapshotKey = "fenu.widget.snapshot"
}

/// Opens the add-spend (quick add) sheet. The Left to spend widget and the app share this URL.
let fenuAddSpendURL = URL(string: "fenu://add-spend")!

/// Over-budget colour. Mirrors `--tc-over-budget` (#C81E32) in tabcheck-tokens.css.
/// This is the only place the value is written in Swift.
let fenuOverBudget = Color(.sRGB, red: 200 / 255, green: 30 / 255, blue: 50 / 255)

/// Text and glyphs on `fenuOverBudget`. Mirrors `--tc-on-over-budget` (#FFFFFF).
let fenuOnOverBudget = Color.white

/// Visible stage labels. Mirrors `STAGE_LABELS` in app/book/money-types.mjs.
/// Snapshot fields and codes keep their code names (for example `committed`).
let fenuStageLabels: [String: String] = [
    "planned": "Planned",
    "committed": "Still to pay",
    "paid": "Paid",
    "expected": "Expected",
    "received": "Received",
    "draft": "Draft",
    "approved": "Approved",
]

func fenuStageLabel(_ code: String) -> String {
    fenuStageLabels[code.lowercased()] ?? code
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
    var widgetBookName: String?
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
    var periodId: String?
    var periodDates: FenuPeriodDates?
    var toCheckCount: Int?
    var categories: [FenuIntentCategory]?
    var openBills: [FenuIntentBill]?
    var tabcheckWidgets: FenuTabCheckWidgets?

    func category(named name: String) -> FenuIntentCategory? {
        let query = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty, let categories else { return nil }
        if let exact = categories.first(where: { $0.id == name }) { return exact }
        let matches = categories.filter { $0.name.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare(query) == .orderedSame }
        return matches.count == 1 ? matches.first : nil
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

struct FenuPeriodDates: Codable, Hashable {
    var startDate: String?
    var endDate: String?

    func includes(_ date: String) -> Bool {
        if let startDate, let endDate { return startDate <= date && date <= endDate }
        return startDate == nil && endDate == nil
    }
}

struct FenuIntentCategory: Codable, Hashable {
    var id: String
    var name: String
    var left: Double?
}

struct FenuIntentBill: Codable, Hashable {
    var id: String
    var description: String
    var openCents: Int
}

// ActivityKit types stay so launch cleanup can end activities started by an earlier TestFlight build.
// ActivityKit finds those leftover activities by this original attributes type and content-state shape.
// Nothing in the current app starts or updates a Live Activity.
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

// MARK: - TabCheck v13 Widget Snapshot Models

struct FenuTabCheckLeftToSpend: Codable, Hashable {
    var left: Double
    var budget: Double
    var paid: Double
    var committed: Double
    var planned: Double
    var used: Double
    var usedPct: Double
    var dailyAllowance: Double
    var daysLeft: Int
    var elapsedPct: Double
    var overBudget: Bool
    var budgetSet: Bool
    var periodLabel: String
    var periodEndLabel: String
    var periodEnd: String?
    var updatedAt: TimeInterval
}

struct FenuTabCheckSpendingDay: Codable, Hashable {
    var day: Int
    var iso: String
    var amount: Double
    var level: Int
    var isToday: Bool
    var isFuture: Bool
}

struct FenuTabCheckSpendingDays: Codable, Hashable {
    var monthLabel: String
    var year: Int
    var month: Int
    var daysInMonth: Int
    var startWeekdayMon0: Int
    var todayDay: Int?
    var elapsedDays: Int
    var daysWithSpending: Int
    var maxDaySpend: Double
    var days: [FenuTabCheckSpendingDay]
}

struct FenuTabCheckComingUpItem: Codable, Hashable {
    var id: String
    var date: String
    var dateLabel: String
    var description: String
    var amount: Double
    var status: String
    var categoryId: String
    var categoryName: String
}

struct FenuTabCheckComingUp: Codable, Hashable {
    var totalAmount: Double
    var untilLabel: String
    var items: [FenuTabCheckComingUpItem]
}

struct FenuTabCheckWidgets: Codable, Hashable {
    var leftToSpend: FenuTabCheckLeftToSpend
    var spendingDays: FenuTabCheckSpendingDays
    var comingUp: FenuTabCheckComingUp
    var toCheckCount: Int
}
