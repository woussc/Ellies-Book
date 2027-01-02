import AppIntents
import Foundation

@available(iOS 17.0, *)
struct FenuRoomLeftCategoryOptions: DynamicOptionsProvider {
    func results() async throws -> IntentItemCollection<String> {
        let items = FenuWidgetSnapshot.stored().map { snapshot in
            (snapshot.categories ?? []).map { category in
                IntentItem(Self.key(for: category, in: snapshot),
                           title: LocalizedStringResource(stringLiteral: category.name))
            }
        } ?? []
        return IntentItemCollection(sections: [IntentItemSection(items: items)])
    }

    static func key(for category: FenuIntentCategory, in snapshot: FenuWidgetSnapshot) -> String {
        fenuCategoryKey([snapshot.bookId ?? "", snapshot.periodId ?? "", category.id])
    }
}

private func fenuCategoryKey(_ parts: [String]) -> String {
    parts.map { "\($0.utf8.count):\($0)" }.joined()
}

@available(iOS 17.0, *)
struct FenuRoomLeftIntent: AppIntent {
    static var title: LocalizedStringResource = "Get Left to spend"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Category (optional)", optionsProvider: FenuRoomLeftCategoryOptions())
    var category: String?

    func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
        let answer = try fenuRoomLeftAnswer(categoryKey: category)
        return .result(value: answer, dialog: "\(answer)")
    }
}

@available(iOS 17.0, *)
struct FenuShortcutCategory: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "TabCheck category"
    static let defaultQuery = FenuShortcutCategoryQuery()

    let id: String
    let name: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

@available(iOS 17.0, *)
struct FenuShortcutCategoryQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [FenuShortcutCategory] {
        guard let snapshot = FenuWidgetSnapshot.stored() else { return [] }
        return identifiers.compactMap { id in
            snapshot.categories?.first { Self.matches(id, category: $0, in: snapshot) }
                .map { FenuShortcutCategory(id: id, name: $0.name) }
        }
    }

    func suggestedEntities() async throws -> [FenuShortcutCategory] { suggestedCategories() }

    func entities(matching string: String) async throws -> [FenuShortcutCategory] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines)
        return suggestedCategories().filter {
            $0.name.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare(query) == .orderedSame
        }
    }

    private func suggestedCategories() -> [FenuShortcutCategory] {
        guard let snapshot = FenuWidgetSnapshot.stored() else { return [] }
        return (snapshot.categories ?? []).map {
            FenuShortcutCategory(id: Self.key(for: $0, in: snapshot), name: $0.name)
        }
    }

    private static func key(for category: FenuIntentCategory, in snapshot: FenuWidgetSnapshot) -> String {
        fenuCategoryKey([snapshot.bookId ?? "", category.id])
    }

    static func matches(_ id: String, category: FenuIntentCategory, in snapshot: FenuWidgetSnapshot) -> Bool {
        if id == key(for: category, in: snapshot) { return true }
        let project = fenuCategoryKey([snapshot.bookId ?? ""])
        let suffix = fenuCategoryKey([category.id])
        guard id.hasPrefix(project), id.hasSuffix(suffix),
              id.utf8.count > project.utf8.count + suffix.utf8.count else { return false }
        let formerPeriod = id.dropFirst(project.count).dropLast(suffix.count)
        guard let colon = formerPeriod.firstIndex(of: ":") else { return false }
        return formerPeriod[..<colon] == String(formerPeriod[formerPeriod.index(after: colon)...].utf8.count)
    }
}

@available(iOS 17.0, *)
struct FenuCategoryRoomLeftIntent: AppIntent {
    static var title: LocalizedStringResource = "Get category Left to spend"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Category", requestValueDialog: "Which category?")
    var category: FenuShortcutCategory

    func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
        let answer = try fenuRoomLeftAnswer(categoryKey: category.id, isShortcutCategory: true)
        return .result(value: answer, dialog: "\(answer)")
    }
}

@available(iOS 17.0, *)
private func fenuRoomLeftAnswer(categoryKey: String?, isShortcutCategory: Bool = false) throws -> String {
    guard let snapshot = FenuWidgetSnapshot.stored() else { throw FenuIntakeError.noProject }
    let name: String
    let left: Double?
    if let categoryKey {
        guard let result = snapshot.categories?.first(where: {
            isShortcutCategory
                ? FenuShortcutCategoryQuery.matches(categoryKey, category: $0, in: snapshot)
                : FenuRoomLeftCategoryOptions.key(for: $0, in: snapshot) == categoryKey
        })
        else { throw FenuIntakeError.ambiguous }
        name = result.name
        left = result.left
    } else {
        name = "the whole budget"
        left = snapshot.budgetSet ? snapshot.remaining : nil
    }
    let scope = "\(snapshot.bookName) · \(snapshot.period)"
    if let left {
        let value = snapshot.money(abs(left))
        return left < 0 ? "\(name) is over by \(value). \(scope)." : "Left to spend in \(name): \(value). \(scope)."
    } else {
        return "Left to spend is not set for \(name). \(scope)."
    }
}

@available(iOS 17.0, *)
struct FenuLogSpendIntent: AppIntent {
    static var title: LocalizedStringResource = "Draft a spend"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Description", requestValueDialog: "What was the spend?")
    var description: String
    @Parameter(title: "Amount", requestValueDialog: "How much did you spend?")
    var amount: Double
    @Parameter(title: "Category")
    var category: String?

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let snapshot = FenuWidgetSnapshot.stored() else { throw FenuIntakeError.noProject }
        var draft = try FenuIncomingDraft.destination(kind: "log-spend", snapshot: snapshot)
        draft.date = try fenuDraftDate(in: snapshot)
        let title = description.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, title.utf16.count <= 100 else { throw FenuIntakeError.unavailable }
        if let category {
            guard let match = snapshot.category(named: category) else { throw FenuIntakeError.ambiguous }
            draft.categoryId = match.id
        }
        draft.description = title
        draft.cents = try fenuCents(amount)
        let price = snapshot.money(amount)
        try await requestConfirmation(result: .result(dialog: "Save \(title), \(price), to To check in \(snapshot.bookName), \(snapshot.period)? Nothing enters your ledger."))
        try FenuIntakeStore.enqueue(draft)
        return .result(dialog: "Draft in To check.")
    }
}

@available(iOS 17.0, *)
struct FenuPartPaymentIntent: AppIntent {
    static var title: LocalizedStringResource = "Draft a part payment"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Bill", requestValueDialog: "Which open bill?")
    var bill: String
    @Parameter(title: "Amount", requestValueDialog: "How much did you pay?")
    var amount: Double

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let snapshot = FenuWidgetSnapshot.stored() else { throw FenuIntakeError.noProject }
        var draft = try FenuIncomingDraft.destination(kind: "part-payment", snapshot: snapshot)
        draft.date = try fenuDraftDate(in: snapshot)
        let query = bill.trimmingCharacters(in: .whitespacesAndNewlines)
        let matches = snapshot.openBills?.filter { $0.description.caseInsensitiveCompare(query) == .orderedSame } ?? []
        guard matches.count == 1, let target = matches.first else { throw FenuIntakeError.ambiguous }
        let cents = try fenuCents(amount)
        guard cents <= target.openCents else { throw FenuIntakeError.bill }
        draft.entryId = target.id
        draft.description = target.description
        draft.openCents = target.openCents
        draft.cents = cents
        let price = snapshot.money(amount)
        let remaining = snapshot.money(Double(target.openCents - cents) / 100)
        try await requestConfirmation(result: .result(dialog: "Draft \(price) paid toward \(target.description) in \(snapshot.bookName), \(snapshot.period)? \(remaining) would remain open if approved. No money will be sent."))
        try FenuIntakeStore.enqueue(draft)
        return .result(dialog: "Draft in To check.")
    }
}

@available(iOS 17.0, *)
struct FenuAppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: FenuRoomLeftIntent(), phrases: ["How much room is left in \(.applicationName)", "Get room left in \(.applicationName)", "What is left to spend in \(.applicationName)", "How much is left to spend in \(.applicationName)", "Left to spend in \(.applicationName)"],
                    shortTitle: "Left to spend", systemImageName: "chart.pie")
        AppShortcut(intent: FenuCategoryRoomLeftIntent(), phrases: ["How much room left in \(\.$category) in \(.applicationName)", "How much room is left in \(\.$category) in \(.applicationName)", "What is left to spend in \(\.$category) in \(.applicationName)", "How much is left to spend in \(\.$category) in \(.applicationName)"],
                    shortTitle: "Category left to spend", systemImageName: "chart.pie")
        AppShortcut(intent: FenuLogSpendIntent(), phrases: ["Draft a spend in \(.applicationName)"],
                    shortTitle: "Draft a spend", systemImageName: "plus.circle")
        AppShortcut(intent: FenuPartPaymentIntent(), phrases: ["Draft a part payment in \(.applicationName)"],
                    shortTitle: "Draft a part payment", systemImageName: "doc.badge.plus")
    }
}

private func fenuCents(_ amount: Double) throws -> Int {
    let scaled = amount * 100
    guard scaled.isFinite, scaled.rounded() >= 1, scaled.rounded() <= 9_007_199_254_740_991,
          abs(scaled - scaled.rounded()) < 0.0001 else { throw FenuIntakeError.invalidAmount }
    return Int(scaled.rounded())
}

private func fenuDraftDate(in snapshot: FenuWidgetSnapshot) throws -> String {
    guard let periodDates = snapshot.periodDates else { throw FenuIntakeError.noProject }
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.dateFormat = "yyyy-MM-dd"
    let today = formatter.string(from: Date())
    guard periodDates.includes(today) else { throw FenuIntakeError.outsidePeriod(snapshot.period) }
    return today
}
