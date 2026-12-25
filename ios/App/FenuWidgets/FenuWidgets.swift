import ActivityKit
import AppIntents
import CoreText
import SwiftUI
import WidgetKit


private extension View {
    @ViewBuilder
    func fenuWidgetBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(.background, for: .widget)
        } else {
            background(Color(.systemBackground))
        }
    }
}

struct FenuWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: FenuWidgetSnapshot?
}

struct FenuWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> FenuWidgetEntry {
        FenuWidgetEntry(date: .now, snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (FenuWidgetEntry) -> Void) {
        completion(currentEntry())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FenuWidgetEntry>) -> Void) {
        completion(Timeline(entries: [currentEntry()], policy: .after(Date().addingTimeInterval(30 * 60))))
    }

    private func currentEntry() -> FenuWidgetEntry {
        var snapshot = FenuWidgetSnapshot.stored()
        if let projectId = snapshot?.bookId, let period = snapshot?.periodId,
           let count = snapshot?.toCheckCount,
           let incoming = try? FenuIntakeStore.pendingCount(projectId: projectId, period: period) {
            snapshot?.toCheckCount = count + incoming
        }
        return FenuWidgetEntry(date: .now, snapshot: snapshot)
    }
}

private extension Color {
    init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let value = UInt64(hex.dropFirst(), radix: 16) else { return nil }
        self.init(
            red: Double((value >> 16) & 0xff) / 255,
            green: Double((value >> 8) & 0xff) / 255,
            blue: Double(value & 0xff) / 255
        )
    }
}

private func widgetMoney(_ value: Double, currency: String) -> String {
    value.formatted(.currency(code: currency))
}

private func stageColor(_ stage: String) -> Color {
    switch stage {
    case "planned": return .purple
    case "committed": return .blue
    case "paid": return .green
    case "left": return .teal
    default: return .secondary
    }
}

private func stageIcon(_ stage: String) -> String {
    switch stage {
    case "planned": return "sparkles"
    case "committed": return "clock"
    case "paid": return "checkmark.circle"
    case "entries": return "list.bullet"
    case "left": return "circle.lefthalf.filled"
    default: return "square.grid.2x2"
    }
}

private func blockBackground(_ block: FenuWidgetBlock) -> Color {
    if let custom = Color(hex: block.color) { return custom.opacity(0.17) }
    switch block.kind {
    case "home": return Color(red: 0.914, green: 0.945, blue: 1.0)
    case "everyday": return Color(red: 0.867, green: 0.957, blue: 0.984)
    case "travel": return Color(red: 0.937, green: 0.902, blue: 1.0)
    case "together": return Color(red: 0.976, green: 0.902, blue: 0.949)
    case "category": return Color(red: 0.929, green: 0.941, blue: 0.98)
    default: return Color(.secondarySystemBackground)
    }
}

private func blockInk(_ block: FenuWidgetBlock) -> Color {
    switch block.kind {
    case "home": return Color(red: 0.157, green: 0.373, blue: 0.737)
    case "everyday": return Color(red: 0.102, green: 0.42, blue: 0.525)
    case "travel": return Color(red: 0.451, green: 0.259, blue: 0.71)
    case "together": return Color(red: 0.62, green: 0.231, blue: 0.486)
    case "category": return Color(red: 0.267, green: 0.325, blue: 0.518)
    default: return .primary
    }
}

private struct FenuStageLabel: View {
    let stage: String
    let title: String

    var body: some View {
        Label(title, systemImage: stageIcon(stage))
            .font(.caption2.weight(.semibold))
            .foregroundStyle(stageColor(stage))
            .lineLimit(1)
    }
}

private struct FenuBlockEntries: View {
    let block: FenuWidgetBlock
    let currency: String
    let rows: Int

    var body: some View {
        if !block.entries.isEmpty {
            VStack(alignment: .leading, spacing: 5) {
                ForEach(Array(block.entries.prefix(rows).enumerated()), id: \.offset) { _, entry in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Image(systemName: stageIcon(entry.status))
                            .font(.caption2)
                            .foregroundStyle(stageColor(entry.status))
                        Text(entry.description)
                            .font(.caption)
                            .lineLimit(1)
                            .minimumScaleFactor(0.75)
                        Spacer(minLength: 4)
                        Text(widgetMoney(entry.amount, currency: currency))
                            .font(.caption.weight(.semibold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.65)
                    }
                }
            }
        }
    }
}

private struct FenuComparisonChart: View {
    let rows: [FenuWidgetComparisonRow]
    let currency: String
    let limit: Int

    var body: some View {
        let shown = Array(rows.prefix(limit))
        if !shown.isEmpty {
            VStack(alignment: .leading, spacing: 7) {
                ForEach(Array(shown.enumerated()), id: \.offset) { _, row in
                    VStack(alignment: .leading, spacing: 3) {
                        HStack {
                            Text(row.label).font(.caption2).lineLimit(1)
                            Spacer(minLength: 6)
                            Text(widgetMoney(row.amount, currency: currency)).font(.caption2.weight(.semibold)).lineLimit(1)
                        }
                        GeometryReader { proxy in
                            let maxAmount = max(shown.map(\.amount).max() ?? 0, 0.01)
                            ZStack(alignment: .leading) {
                                Capsule().fill(Color(.systemGray5))
                                Capsule().fill(stageColor(row.stage))
                                    .frame(width: max(3, proxy.size.width * CGFloat(row.amount / maxAmount)))
                            }
                        }
                        .frame(height: 6)
                    }
                }
            }
        }
    }
}

private func fenuHistoryDay(_ value: String) -> TimeInterval? {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withFullDate]
    return formatter.date(from: value)?.timeIntervalSince1970
}

private struct FenuHistoryChart: View {
    let history: FenuWidgetHistory
    let currency: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            GeometryReader { proxy in
                let points = history.points
                let maximum = max(points.map(\.amount).max() ?? 0, 0.01)
                let start = fenuHistoryDay(history.start)
                let end = fenuHistoryDay(history.end)
                let span = start.flatMap { start in end.map { max($0 - start, 1) } }
                Path { path in
                    for (index, point) in points.enumerated() {
                        let position = start.flatMap { start in span.flatMap { span in fenuHistoryDay(point.date).map { ($0 - start) / span } } }
                        let x = points.count == 1 ? proxy.size.width / 2 : position.map { proxy.size.width * CGFloat(min(max($0, 0), 1)) } ?? proxy.size.width * CGFloat(index) / CGFloat(points.count - 1)
                        let y = proxy.size.height * (1 - CGFloat(point.amount / maximum))
                        if index == 0 { path.move(to: CGPoint(x: x, y: y)) }
                        else { path.addLine(to: CGPoint(x: x, y: y)) }
                    }
                }
                .stroke(Color.green, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
            .frame(height: 44)
            HStack {
                Text(history.start).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                Spacer()
                Text(widgetMoney(history.amount, currency: currency)).font(.caption2.weight(.semibold)).lineLimit(1)
                Spacer()
                Text(history.end).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
}

private struct FenuRingChart: View {
    let ring: FenuWidgetRing
    let currency: String

    var body: some View {
        HStack(spacing: 10) {
            ZStack {
                Circle().stroke(Color(.systemGray5), lineWidth: 7)
                Circle()
                    .trim(from: 0, to: min(max(ring.amount / max(ring.basis, 0.01), 0), 1))
                    .stroke(Color.teal, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text(widgetMoney(ring.amount, currency: currency))
                    .font(.caption.weight(.bold))
                    .minimumScaleFactor(0.55)
                    .lineLimit(1)
                    .padding(8)
            }
            .frame(width: 62, height: 62)
            VStack(alignment: .leading, spacing: 2) {
                Text("left to spend").font(.caption2).foregroundStyle(.secondary)
                Text("of \(widgetMoney(ring.basis, currency: currency))").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }
}

private struct FenuFigures: View {
    let block: FenuWidgetBlock
    let currency: String

    var body: some View {
        HStack(spacing: 10) {
            figure("Planned", block.figures.planned, "planned")
            figure("To pay", block.figures.committed, "committed")
            figure("Paid", block.figures.paid, "paid")
        }
    }

    private func figure(_ title: String, _ amount: Double, _ stage: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            FenuStageLabel(stage: stage, title: title)
            Text(widgetMoney(amount, currency: currency))
                .font(.caption.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct FenuBlockCard: View {
    let block: FenuWidgetBlock
    let currency: String
    var detail: Int = 1
    var showsOpenCount: Int = 0

    var body: some View {
        VStack(alignment: .leading, spacing: detail == 0 ? 5 : 8) {
            HStack(alignment: .top, spacing: 7) {
                Image(systemName: stageIcon(block.section))
                    .font(detail == 0 ? .caption : .subheadline)
                    .foregroundStyle(blockInk(block))
                VStack(alignment: .leading, spacing: 1) {
                    Text(block.title)
                        .font(detail == 0 ? .caption.weight(.semibold) : .subheadline.weight(.semibold))
                        .lineLimit(1)
                    if detail > 0 {
                        Text(block.ownerName)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 4)
                if block.pulled && detail > 0 {
                    Image(systemName: "arrow.up.forward.square")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            Text(block.section == "entries" ? "\(block.count) \(block.count == 1 ? "entry" : "entries")" : (block.amountLabel ?? widgetMoney(block.amount, currency: currency)))
                .font((detail == 0 ? Font.title3 : Font.system(.title, design: .rounded)).weight(.bold))
                .minimumScaleFactor(0.55)
                .lineLimit(1)

            HStack(spacing: 5) {
                if block.section != "entries" {
                    Text("\(block.count) \(block.count == 1 ? "entry" : "entries")")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                if block.overBudget {
                    Label("Over by \(widgetMoney(block.overAmount, currency: currency))", systemImage: "exclamationmark.triangle.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.red)
                        .lineLimit(1)
                }
            }

            if detail > 1 {
                content
            }
            if detail > 0 {
                FenuBlockEntries(block: block, currency: currency, rows: detail == 1 ? 1 : 2)
            }
            Spacer(minLength: 0)
            if showsOpenCount > 1 {
                Text("+\(showsOpenCount - 1) more open \(showsOpenCount == 2 ? "card" : "cards")")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(.secondary)
            }
        }
        .padding(detail == 0 ? 10 : 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(blockBackground(block))
        .clipShape(RoundedRectangle(cornerRadius: detail == 0 ? 14 : 18, style: .continuous))
    }

    @ViewBuilder
    private var content: some View {
        switch block.display {
        case "comparison":
            FenuComparisonChart(rows: block.comparison, currency: currency, limit: detail == 1 ? 2 : 3)
        case "history":
            if let history = block.history {
                FenuHistoryChart(history: history, currency: currency)
            } else {
                FenuFigures(block: block, currency: currency)
            }
        case "ring":
            if let ring = block.ring {
                FenuRingChart(ring: ring, currency: currency)
            } else {
                FenuFigures(block: block, currency: currency)
            }
        default:
            FenuFigures(block: block, currency: currency)
        }
    }
}

private func fenuWidgetLink(_ block: FenuWidgetBlock) -> URL {
    var allowed = CharacterSet.urlPathAllowed
    allowed.remove(charactersIn: "/")
    let id = block.id.addingPercentEncoding(withAllowedCharacters: allowed) ?? block.id
    return URL(string: "fenu://board/\(id)") ?? URL(string: "fenu://board")!
}

@available(iOSApplicationExtension 17.0, *)
struct RefreshFenuWidgetsIntent: AppIntent {
    static var title: LocalizedStringResource = "Refresh budget blocks"
    static var description = IntentDescription("Reloads the visible TabCheck widgets from the latest shared book snapshot.")

    func perform() async throws -> some IntentResult {
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuHomeWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuBlockWidget")
        return .result()
    }
}

private struct FenuWidgetActionPill: View {
    let title: String
    let systemImage: String

    var body: some View {
        Label(title, systemImage: systemImage)
            .font(.caption2.weight(.semibold))
            .lineLimit(1)
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(Color(.secondarySystemBackground), in: Capsule())
    }
}

private struct FenuWidgetActionIcons: View {
    let block: FenuWidgetBlock

    var body: some View {
        HStack(spacing: 8) {
            Link(destination: fenuWidgetLink(block)) {
                Image(systemName: "arrow.up.forward.square")
                    .accessibilityLabel("Open card")
            }
            Link(destination: URL(string: "fenu://ask-ai")!) {
                Image(systemName: "sparkles")
                    .accessibilityLabel("Ask AI")
            }
            if #available(iOSApplicationExtension 17.0, *) {
                Button(intent: RefreshFenuWidgetsIntent()) {
                    Image(systemName: "arrow.clockwise")
                        .accessibilityLabel("Refresh widgets")
                }
                .buttonStyle(.plain)
            }
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(.primary)
        .padding(7)
        .background(.ultraThinMaterial, in: Capsule())
        .padding(6)
    }
}

private struct FenuWidgetActions: View {
    let block: FenuWidgetBlock

    var body: some View {
        HStack(spacing: 8) {
            Link(destination: fenuWidgetLink(block)) {
                FenuWidgetActionPill(title: "Open", systemImage: "arrow.up.forward.square")
            }
            Link(destination: URL(string: "fenu://ask-ai")!) {
                FenuWidgetActionPill(title: "Ask AI", systemImage: "sparkles")
            }
            Spacer(minLength: 0)
            if #available(iOSApplicationExtension 17.0, *) {
                Button(intent: RefreshFenuWidgetsIntent()) {
                    FenuWidgetActionPill(title: "Refresh", systemImage: "arrow.clockwise")
                }
                .buttonStyle(.plain)
            }
        }
        .foregroundStyle(.primary)
    }
}

struct FenuHomeWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: FenuWidgetSnapshot?
    var selectedBlockId: String? = nil
    var singleBlock = false

    var body: some View {
        if let snapshot {
            content(snapshot)
        } else {
            empty
        }
    }

    private func blocks(_ snapshot: FenuWidgetSnapshot) -> [FenuWidgetBlock] {
        let all = snapshot.widgetBlocks
        if let selectedBlockId {
            guard let scoped = fenuDecodeScopedBlockId(selectedBlockId) else { return [] }
            let bookId = scoped.bookId
            let blockId = scoped.blockId
            guard bookId == (snapshot.bookId ?? ""),
                  let selected = all.first(where: { $0.id == blockId && $0.pulled }) else { return [] }
            return [selected]
        }
        let pulled = all.filter(\.pulled)
        let preferred = pulled.isEmpty ? all.filter { !$0.pulled } : pulled
        return singleBlock ? Array(preferred.prefix(1)) : preferred
    }

    @ViewBuilder
    private func content(_ snapshot: FenuWidgetSnapshot) -> some View {
        let blocks = blocks(snapshot)
        if let first = blocks.first {
            switch family {
            case .systemMedium:
                medium(snapshot, blocks: blocks, first: first)
            case .systemLarge:
                large(snapshot, blocks: blocks)
            default:
                small(snapshot, blocks: blocks, first: first)
            }
        } else {
            empty
        }
    }

    private func small(_ snapshot: FenuWidgetSnapshot, blocks: [FenuWidgetBlock], first: FenuWidgetBlock) -> some View {
        FenuBlockCard(block: first, currency: snapshot.currency, detail: 0, showsOpenCount: blocks.count)
            .padding(8)
            .widgetURL(widgetLink(first))
            .fenuWidgetBackground()
    }

    private func medium(_ snapshot: FenuWidgetSnapshot, blocks: [FenuWidgetBlock], first: FenuWidgetBlock) -> some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                Link(destination: widgetLink(first)) {
                    FenuBlockCard(block: first, currency: snapshot.currency, detail: 1, showsOpenCount: blocks.count == 1 ? 0 : blocks.count - 1)
                }
                if blocks.count > 1 {
                    Link(destination: widgetLink(blocks[1])) {
                        FenuBlockCard(block: blocks[1], currency: snapshot.currency, detail: 1)
                    }
                }
            }
            if blocks.count == 1 {
                FenuWidgetActions(block: first)
            }
        }
        .padding(10)
        .overlay(alignment: .bottomTrailing) {
            if blocks.count > 1 {
                FenuWidgetActionIcons(block: first)
            }
        }
        .fenuWidgetBackground()
    }

    private func large(_ snapshot: FenuWidgetSnapshot, blocks: [FenuWidgetBlock]) -> some View {
        let shown = Array(blocks.prefix(4))
        return VStack(spacing: 10) {
            HStack(spacing: 10) {
                cardLink(shown[0], snapshot: snapshot)
                if shown.count > 1 { cardLink(shown[1], snapshot: snapshot) }
            }
            if shown.count > 2 {
                HStack(spacing: 10) {
                    cardLink(shown[2], snapshot: snapshot)
                    if shown.count > 3 { cardLink(shown[3], snapshot: snapshot) }
                }
            } else if shown.count == 1 {
                Spacer(minLength: 0)
            }
            FenuWidgetActions(block: shown[0])
        }
        .padding(10)
        .fenuWidgetBackground()
    }

    private func cardLink(_ block: FenuWidgetBlock, snapshot: FenuWidgetSnapshot) -> some View {
        Link(destination: widgetLink(block)) {
            FenuBlockCard(block: block, currency: snapshot.currency, detail: 2)
        }
    }

    private func widgetLink(_ block: FenuWidgetBlock) -> URL {
        fenuWidgetLink(block)
    }

    private var empty: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("TabCheck", systemImage: "book.closed")
                .font(.headline)
            Text("Open TabCheck once, or pull this card out again.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding()
        .fenuWidgetBackground()
    }
}


@available(iOSApplicationExtension 17.0, *)
struct FenuConfiguredWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: FenuWidgetSnapshot?
    let selectedBlockId: String?
}

@available(iOSApplicationExtension 17.0, *)
struct FenuBlockWidgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> FenuConfiguredWidgetEntry {
        FenuConfiguredWidgetEntry(date: .now, snapshot: nil, selectedBlockId: nil)
    }

    func snapshot(for configuration: SelectFenuBlockIntent, in context: Context) async -> FenuConfiguredWidgetEntry {
        FenuConfiguredWidgetEntry(date: .now, snapshot: FenuWidgetSnapshot.stored(), selectedBlockId: configuration.block.isEmpty ? nil : configuration.block)
    }

    func timeline(for configuration: SelectFenuBlockIntent, in context: Context) async -> Timeline<FenuConfiguredWidgetEntry> {
        let entry = FenuConfiguredWidgetEntry(date: .now, snapshot: FenuWidgetSnapshot.stored(), selectedBlockId: configuration.block.isEmpty ? nil : configuration.block)
        return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60)))
    }
}

@available(iOSApplicationExtension 17.0, *)
struct FenuBlockWidget: Widget {
    let kind = "FenuBlockWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: SelectFenuBlockIntent.self, provider: FenuBlockWidgetProvider()) { entry in
            FenuHomeWidgetEntryView(snapshot: entry.snapshot, selectedBlockId: entry.selectedBlockId, singleBlock: true)
        }
        .configurationDisplayName("Budget block")
        .description("Place one budget card from TabCheck on your Home Screen.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

struct FenuHomeWidget: Widget {
    let kind = "FenuHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FenuWidgetProvider()) { entry in
            FenuHomeWidgetEntryView(snapshot: entry.snapshot)
        }
        .configurationDisplayName("Budget blocks")
        .description("See the budget cards you pulled out in TabCheck.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

private let fenuCaptureURL = URL(string: "fenu://capture")!
private let fenuToCheckURL = URL(string: "fenu://to-check")!

private enum FenuStageTwoStyle {
    static let cream = Color(hex: "#FDFCF7")!
    static let ink = Color(hex: "#26362D")!
    static let muted = Color(hex: "#53645B")!
    static let line = Color(hex: "#D6DDD3")!
    static let orange = Color(hex: "#F77930")!

    private static let registerFonts: Void = {
        for name in ["manrope-variable", "plex-mono-500"] {
            if let url = Bundle.main.url(forResource: name, withExtension: "ttf") {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
    }()

    static func label(_ size: CGFloat) -> Font {
        _ = registerFonts
        return .custom("Manrope-Regular", size: size).weight(.bold)
    }

    static func money(_ size: CGFloat) -> Font {
        _ = registerFonts
        return .custom("IBMPlexMono-Medium", size: size)
    }

    static func header(for snapshot: FenuWidgetSnapshot?, medium: Bool) -> String {
        guard let snapshot else { return "TabCheck" }
        let book = snapshot.widgetBookName ?? snapshot.bookName
        guard medium else { return book }
        let period = snapshot.period
        let month = if let match = period.range(of: #"^\d{4}-(0[1-9]|1[0-2])$"#, options: .regularExpression),
                       let index = Int(period[match].suffix(2)) {
            DateFormatter().monthSymbols[index - 1] + " budget"
        } else {
            period
        }
        return "\(book) · \(month)"
    }
}

@available(iOSApplicationExtension 16.0, *)
private struct FenuStageTwoStatus: View {
    let snapshot: FenuWidgetSnapshot?
    var compact = false

    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 1 : 2) {
            Text(snapshot.map { $0.budgetSet && $0.remaining < 0 } == true ? "Over by" : "Left to spend")
                .font(FenuStageTwoStyle.label(compact ? 12 : 13))
                .foregroundStyle(compact ? Color.primary : FenuStageTwoStyle.muted)
            Text(snapshot.map { $0.budgetSet ? $0.money(abs($0.remaining)) : "Not set" } ?? "—")
                .font(FenuStageTwoStyle.money(compact ? 17 : 22))
                .minimumScaleFactor(0.65)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
        .privacySensitive()
    }
}

@available(iOSApplicationExtension 16.0, *)
struct FenuStageTwoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FenuStageTwoWidget", provider: FenuWidgetProvider()) { entry in
            FenuStageTwoHomeView(snapshot: entry.snapshot)
        }
        .configurationDisplayName("Left to spend & Capture")
        .description("See left to spend and open Capture from the Home Screen.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@available(iOSApplicationExtension 16.0, *)
private struct FenuStageTwoHomeView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: FenuWidgetSnapshot?
    private var medium: Bool { family == .systemMedium }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Image("FenuWidgetMark").resizable().scaledToFit()
                    .frame(width: 18, height: 18)
                    .accessibilityHidden(true)
                Text(FenuStageTwoStyle.header(for: snapshot, medium: medium))
                    .font(FenuStageTwoStyle.label(12))
                    .foregroundStyle(FenuStageTwoStyle.muted)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            if medium {
                HStack(spacing: 12) {
                    FenuStageTwoStatus(snapshot: snapshot)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Rectangle().fill(FenuStageTwoStyle.line).frame(width: 1)
                        .accessibilityHidden(true)
                    Link(destination: fenuToCheckURL) {
                        HStack(spacing: 4) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("To check").font(FenuStageTwoStyle.label(13))
                                    .foregroundStyle(FenuStageTwoStyle.muted)
                                Text(snapshot?.toCheckCount.map { String($0) } ?? "—")
                                    .font(FenuStageTwoStyle.money(20))
                                    .privacySensitive()
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.forward").font(.system(size: 10, weight: .semibold))
                                .accessibilityHidden(true)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                Link(destination: fenuCaptureURL) { captureLabel }
            } else {
                FenuStageTwoStatus(snapshot: snapshot)
                Spacer(minLength: 4)
                captureLabel
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .foregroundStyle(FenuStageTwoStyle.ink)
        .modifier(FenuHomeCapturePadding())
        .widgetURL(medium ? nil : fenuCaptureURL)
    }

    private var captureLabel: some View {
        Label("Capture", systemImage: "plus")
            .font(FenuStageTwoStyle.label(15))
            .padding(.horizontal, 16)
            .frame(maxWidth: medium ? nil : .infinity)
            .frame(minHeight: 44)
            .background(FenuStageTwoStyle.orange, in: RoundedRectangle(cornerRadius: 12))
    }
}

@available(iOSApplicationExtension 16.0, *)
private struct FenuHomeCapturePadding: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            content.containerBackground(FenuStageTwoStyle.cream, for: .widget)
        } else {
            content.padding(16).background(FenuStageTwoStyle.cream)
        }
    }
}

@available(iOSApplicationExtension 16.0, *)
struct FenuCaptureAccessory: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FenuCaptureAccessory", provider: FenuWidgetProvider()) { entry in
            FenuLockCaptureView(snapshot: entry.snapshot)
        }
        .configurationDisplayName("TabCheck Lock Screen")
        .description("See left to spend or open Capture from the Lock Screen.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular])
    }
}

@available(iOSApplicationExtension 16.0, *)
private struct FenuLockCaptureView: View {
    @Environment(\.widgetFamily) private var family
    let snapshot: FenuWidgetSnapshot?

    var body: some View {
        Group {
            if family == .accessoryCircular {
                ZStack {
                    AccessoryWidgetBackground()
                    Circle().strokeBorder(.primary.opacity(0.38), lineWidth: 1)
                    Image(systemName: "plus").font(.system(size: 22, weight: .regular))
                }
                .accessibilityLabel("Capture")
            } else {
                ZStack(alignment: .leading) {
                    let frame = RoundedRectangle(cornerRadius: 12)
                    frame.fill(.primary.opacity(0.10))
                    frame.strokeBorder(.primary.opacity(0.38), lineWidth: 1)
                    VStack(alignment: .leading, spacing: 1) {
                        FenuStageTwoStatus(snapshot: snapshot, compact: true)
                        if let count = snapshot?.toCheckCount {
                            Text("\(count) to check").font(FenuStageTwoStyle.label(12)).privacySensitive()
                        }
                    }
                    .padding(.horizontal, 9)
                }
            }
        }
        .fenuWidgetBackground()
        .widgetURL(family == .accessoryCircular ? fenuCaptureURL : fenuToCheckURL)
    }
}

@available(iOSApplicationExtension 16.1, *)
struct FenuLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FenuActivityAttributes.self) { context in
            HStack(spacing: 14) {
                Image(systemName: "book.closed.fill")
                    .font(.title2)
                    .foregroundStyle(.blue)
                VStack(alignment: .leading, spacing: 4) {
                    Text(context.attributes.bookName)
                        .font(.headline)
                        .lineLimit(1)
                    Text(context.state.budgetSet ? "\(money(context.state.remaining, currency: context.attributes.currency)) left" : "Budget not set")
                        .font(.subheadline.weight(.semibold))
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 4) {
                    Text("\(context.state.committedCount) to pay")
                        .font(.caption.weight(.medium))
                    Text(money(context.state.committed, currency: context.attributes.currency))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
            .activityBackgroundTint(Color(.systemBackground))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.attributes.bookName, systemImage: "book.closed.fill")
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.budgetSet ? money(context.state.remaining, currency: context.attributes.currency) : "Not set")
                        .font(.headline)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        Label("Paid \(money(context.state.paid, currency: context.attributes.currency))", systemImage: "checkmark.circle")
                        Spacer()
                        Label("\(context.state.committedCount) to pay", systemImage: "clock")
                    }
                    .font(.caption)
                }
            } compactLeading: {
                Image(systemName: "book.closed.fill")
                    .foregroundStyle(.blue)
            } compactTrailing: {
                Text(context.state.budgetSet ? compactMoney(context.state.remaining) : "—")
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
            } minimal: {
                Image(systemName: context.state.committedCount != 0 ? "clock.badge.exclamationmark" : "checkmark.circle")
                    .foregroundStyle(context.state.committedCount != 0 ? .blue : .green)
            }
        }
    }

    private func money(_ value: Double, currency: String) -> String {
        value.formatted(.currency(code: currency))
    }

    private func compactMoney(_ value: Double) -> String {
        value.formatted(.number.notation(.compactName))
    }
}

@main
struct FenuWidgets {
    @MainActor static func main() {
        if #available(iOS 16.1, *) {
            FenuModernWidgets.main()
        } else if #available(iOS 16.0, *) {
            FenuAccessoryWidgets.main()
        } else {
            FenuLegacyWidgets.main()
        }
    }
}

private struct FenuLegacyWidgets: WidgetBundle {
    var body: some Widget { FenuHomeWidget() }
}

@available(iOS 16.0, *)
private struct FenuAccessoryWidgets: WidgetBundle {
    var body: some Widget {
        FenuHomeWidget()
        FenuStageTwoWidget()
        FenuCaptureAccessory()
    }
}

@available(iOS 16.1, *)
private struct FenuModernWidgets: WidgetBundle {
    var body: some Widget {
        FenuAccessoryWidgets().body
        if #available(iOS 17.0, *) {
            FenuBlockWidget()
        }
        FenuLiveActivityWidget()
    }
}
