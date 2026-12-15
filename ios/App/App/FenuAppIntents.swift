import AppIntents
import Foundation

@available(iOS 17.0, *)
struct FenuCategoryEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Fenu category"
    static var defaultQuery = FenuCategoryQuery()

    let id: String
    let name: String
    let categoryId: String

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    init(snapshot: FenuWidgetSnapshot, category: FenuIntentCategory) {
        self.id = [snapshot.bookId ?? "", snapshot.periodId ?? "", category.id].map { "\($0.utf8.count):\($0)" }.joined()
        self.name = category.name
        self.categoryId = category.id
    }
}

@available(iOS 17.0, *)
struct FenuCategoryQuery: EntityStringQuery {
    func entities(for identifiers: [String]) async throws -> [FenuCategoryEntity] {
        return Self.entities().filter { identifiers.contains($0.id) }
    }

    func entities(matching string: String) async throws -> [FenuCategoryEntity] {
        let query = string.trimmingCharacters(in: .whitespacesAndNewlines)
        return Self.entities().filter { $0.name.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare(query) == .orderedSame }
    }

    func suggestedEntities() async throws -> [FenuCategoryEntity] { Self.entities() }

    private static func entities() -> [FenuCategoryEntity] {
        guard let snapshot = FenuWidgetSnapshot.stored() else { return [] }
        return (snapshot.categories ?? []).map { FenuCategoryEntity(snapshot: snapshot, category: $0) }
    }
}

@available(iOS 17.0, *)
struct FenuRoomLeftIntent: AppIntent {
    static var title: LocalizedStringResource = "Get Room left"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Category", requestValueDialog: "Which category?")
    var category: FenuCategoryEntity

    func perform() async throws -> some IntentResult & ProvidesDialog & ReturnsValue<String> {
        guard let snapshot = FenuWidgetSnapshot.stored() else { throw FenuIntakeError.noProject }
        guard let result = snapshot.categories?.first(where: { FenuCategoryEntity(snapshot: snapshot, category: $0).id == category.id })
        else { throw FenuIntakeError.ambiguous }
        let scope = "\(snapshot.bookName) · \(snapshot.period)"
        let value = result.left.map { snapshot.money(abs($0)) }
        let answer: String
        if let value, let left = result.left {
            answer = left < 0 ? "\(result.name) is over by \(value). \(scope)." : "\(value) left in \(result.name). \(scope)."
        } else {
            answer = "Room left is not set for \(result.name). \(scope)."
        }
        return .result(value: answer, dialog: "\(answer)")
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
        AppShortcut(intent: FenuRoomLeftIntent(), phrases: ["How much room is left in \(\.$category) in \(.applicationName)", "Get room left in \(.applicationName)"],
                    shortTitle: "Room left", systemImageName: "chart.pie")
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
