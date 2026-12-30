import Foundation
#if canImport(AppIntents)
import AppIntents
#endif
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

func fenuDecodeScopedBlockId(_ value: String) -> (bookId: String, blockId: String)? {
    guard let separator = value.firstIndex(of: "|") else { return nil }
    return (
        bookId: String(value[..<separator]),
        blockId: String(value[value.index(after: separator)...])
    )
}

struct FenuBlockOption: Hashable {
    var id: String
    var title: String
    var subtitle: String
}

func fenuBlockOptions() -> [FenuBlockOption] {
    guard let snapshot = FenuWidgetSnapshot.stored() else { return [] }
    let bookId = snapshot.bookId ?? ""
    return snapshot.widgetBlocks.filter(\.pulled).map { block in
        FenuBlockOption(id: "\(bookId)|\(block.id)", title: block.title, subtitle: block.ownerName)
    }
}

@available(iOS 17.0, *)
struct SelectFenuBlockIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose budget block"
    static var description = IntentDescription("Show one card pulled out in TabCheck.")

    @Parameter(title: "Block", optionsProvider: FenuBlockOptionsProvider())
    var block: String

    struct FenuBlockOptionsProvider: DynamicOptionsProvider {
        func results() async throws -> IntentItemCollection<String> {
            let options = fenuBlockOptions()
            let items = options.map { option in
                IntentItem(
                    option.id,
                    title: LocalizedStringResource(stringLiteral: option.title),
                    subtitle: LocalizedStringResource(stringLiteral: option.subtitle)
                )
            }
            return IntentItemCollection(sections: [IntentItemSection(items: items)])
        }

        func defaultResult() async -> String? {
            let value = fenuBlockOptions().first?.id ?? ""
            return value
        }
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
