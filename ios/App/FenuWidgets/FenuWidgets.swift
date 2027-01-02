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

#if !TABCHECK_WIDGET_RENDER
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
#endif

private struct FenuLegacyWidgets: WidgetBundle {
    var body: some Widget {
        FenuLeftToSpendWidget()
        FenuSpendingDaysWidget()
        FenuComingUpWidget()
    }
}

@available(iOS 16.0, *)
private struct FenuAccessoryWidgets: WidgetBundle {
    var body: some Widget {
        FenuLeftToSpendWidget()
        FenuSpendingDaysWidget()
        FenuComingUpWidget()
        FenuStageTwoWidget()
        FenuCaptureAccessory()
    }
}

@available(iOS 16.1, *)
private struct FenuModernWidgets: WidgetBundle {
    var body: some Widget {
        FenuAccessoryWidgets().body
    }
}

// MARK: - TabCheck v13 Shared Widgets (1:1 parity with in-app Today Cards)

// MARK: - TabCheck widgets

enum TabCheckWidgetLayout {
    case small
    case medium
}

struct TabCheckPalette {
    let primary: Color
    let secondary: Color
    let track: Color
    let card: Color
}

enum TabCheckTokens {
    static let lime = rgb(0xCCF545)
    static let onLime = rgb(0x0E0E10)
    static let amber = rgb(0xF5C518)
    static let vermilion = rgb(0xE8430F)
    static let overBudget = fenuOverBudget
    static let cobalt = rgb(0x2563EB)

    static let lightBackground = rgb(0xFFFFFF)
    static let lightCard = rgb(0xF4F4EF)
    static let darkBackground = rgb(0x111114)
    static let darkCard = rgb(0x1C1C21)
    static let darkInk = rgb(0xF5F5F7)

    static let deepLink = URL(string: "fenu://today?view=cards")!

    static func rgb(_ hex: UInt32, alpha: Double = 1) -> Color {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        return Color(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }

    static func palette(_ scheme: ColorScheme) -> TabCheckPalette {
        if scheme == .dark {
            return TabCheckPalette(
                primary: darkInk,
                secondary: darkInk.opacity(0.6),
                track: darkInk.opacity(0.12),
                card: darkCard
            )
        }
        return TabCheckPalette(
            primary: onLime,
            secondary: onLime.opacity(0.6),
            track: onLime.opacity(0.08),
            card: lightCard
        )
    }

    /// Snapshot percentages are 0...100. Change here if the payload becomes 0...1.
    static func fraction(_ pct: Double) -> CGFloat {
        let safe: Double = pct.isFinite ? pct : 0
        return CGFloat(min(max(safe, 0), 100) / 100.0)
    }
}

enum TabCheckMoney {
    private static let whole: NumberFormatter = make(digits: 0)
    private static let cents: NumberFormatter = make(digits: 2)

    private static func make(digits: Int) -> NumberFormatter {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.locale = Locale.current
        f.minimumFractionDigits = digits
        f.maximumFractionDigits = digits
        return f
    }

    static func string(_ value: Double, cents showCents: Bool = false, negative: Bool = false) -> String {
        let f = showCents ? cents : whole
        let body = f.string(from: NSNumber(value: value)) ?? "\(value)"
        return negative ? "\u{2212}" + body : body
    }
}

// MARK: Modifiers

private struct TabCheckInset: ViewModifier {
    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .padding(14)
        }
    }
}

private struct TabCheckSurface: ViewModifier {
    let color: Color

    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content
                .modifier(TabCheckInset())
                .containerBackground(color, for: .widget)
        } else {
            content
                .modifier(TabCheckInset())
                .background(color.ignoresSafeArea())
        }
    }
}

private extension View {
    func tabCheckInset() -> some View { modifier(TabCheckInset()) }
    func tabCheckSurface(_ color: Color) -> some View { modifier(TabCheckSurface(color: color)) }
}

private extension FenuTabCheckLeftToSpend {
    var tcUpdatedDate: Date {
        // Accept seconds or milliseconds.
        let seconds: TimeInterval = updatedAt > 100_000_000_000 ? updatedAt / 1000.0 : updatedAt
        return Date(timeIntervalSince1970: seconds)
    }

    func liveDaysLeft(on date: Date) -> Int {
        guard let periodEnd, periodEnd.count >= 10 else { return daysLeft }
        let parts = periodEnd.split(separator: "-")
        guard parts.count == 3, let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]) else { return daysLeft }
        var comps = DateComponents()
        comps.year = y
        comps.month = m
        comps.day = d
        let calendar = Calendar.current
        guard let end = calendar.date(from: comps) else { return daysLeft }
        let startOfToday = calendar.startOfDay(for: date)
        let startOfEnd = calendar.startOfDay(for: end)
        let delta = calendar.dateComponents([.day], from: startOfToday, to: startOfEnd).day ?? daysLeft
        return max(0, delta + 1)
    }
}

// MARK: Shared components

struct TabCheckMoneyText: View {
    let amount: Double
    var size: CGFloat = 12
    var weight: Font.Weight = .semibold
    var color: Color = .primary
    var negative: Bool = false
    var cents: Bool = false

    @Environment(\.redactionReasons) var redactionReasons

    var body: some View {
        Text(display)
            .font(.system(size: size, weight: weight))
            .monospacedDigit()
            .foregroundColor(color)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }

    private var display: String {
        if redactionReasons.contains(.privacy) { return "\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}" }
        return TabCheckMoney.string(amount, cents: cents, negative: negative)
    }
}

struct TabCheckPaceTrack: View {
    let usedPct: Double
    let elapsedPct: Double
    var fill: Color = TabCheckTokens.vermilion
    var track: Color = Color.gray.opacity(0.2)
    var tick: Color = .primary
    var height: CGFloat = 8

    var body: some View {
        GeometryReader { geo in
            let w: CGFloat = geo.size.width
            let used: CGFloat = TabCheckTokens.fraction(usedPct)
            let elapsed: CGFloat = TabCheckTokens.fraction(elapsedPct)
            let fillW: CGFloat = min(w, max(used * w, used > 0 ? height : 0))
            let tickX: CGFloat = min(max(elapsed * w - 1, 0), max(w - 2, 0))
            ZStack(alignment: .leading) {
                Capsule().fill(track).frame(height: height)
                Capsule().fill(fill).frame(width: fillW, height: height)
                Rectangle()
                    .fill(tick)
                    .frame(width: 2, height: height + 6)
                    .offset(x: tickX)
            }
            .frame(width: w, height: geo.size.height, alignment: .leading)
        }
        .frame(height: height + 6)
    }
}

struct TabCheckStartPill: View {
    let layout: TabCheckWidgetLayout

    private var pill: some View {
        Text("Start")
            .font(.system(size: 12, weight: .bold))
            .foregroundColor(TabCheckTokens.onLime)
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .background(Capsule().fill(TabCheckTokens.amber))
    }

    var body: some View {
        // Link is only interactive in medium+; small relies on widgetURL.
        if layout == .medium {
            Link(destination: TabCheckTokens.deepLink) { pill }
        } else {
            pill
        }
    }
}

// MARK: Left to spend

struct TabCheckLeftToSpendView: View {
    let data: FenuTabCheckLeftToSpend
    var layout: TabCheckWidgetLayout = .small
    var now: Date = Date()

    @Environment(\.colorScheme) var scheme

    enum Mode { case empty, over, normal }

    static func mode(for d: FenuTabCheckLeftToSpend) -> Mode {
        if !d.budgetSet { return .empty }
        return d.overBudget ? .over : .normal
    }

    static func surface(for d: FenuTabCheckLeftToSpend, scheme: ColorScheme) -> Color {
        switch mode(for: d) {
        case .empty: return TabCheckTokens.palette(scheme).card
        case .over: return TabCheckTokens.overBudget
        case .normal: return scheme == .dark ? TabCheckTokens.darkCard : TabCheckTokens.lime
        }
    }

    private var mode: Mode { Self.mode(for: data) }
    private var palette: TabCheckPalette { TabCheckTokens.palette(scheme) }

    private var ink: Color {
        switch mode {
        case .over: return .white
        case .normal: return scheme == .dark ? TabCheckTokens.darkInk : TabCheckTokens.onLime
        case .empty: return palette.primary
        }
    }
    // White at 62% on the over-budget colour is about 2.9:1. 88% white is 4.68:1.
    private var inkSoft: Color {
        if mode == .over { return Color.white.opacity(0.88) }
        return ink.opacity(0.62)
    }
    private var heroColor: Color { (mode == .normal && scheme == .dark) ? TabCheckTokens.lime : ink }
    private var trackColor: Color { ink.opacity(mode == .over ? 0.28 : 0.14) }
    private var fillColor: Color { mode == .over ? Color.white : TabCheckTokens.vermilion }
    private var isStale: Bool { now.timeIntervalSince(data.tcUpdatedDate) > 86_400 }

    var body: some View {
        Group {
            if mode == .empty {
                emptyBody
            } else if layout == .small {
                smallBody
            } else {
                mediumBody
            }
        }
    }

    // Pieces

    private func caption(_ text: String) -> some View {
        Text(text)
            .font(.system(size: 11, weight: .semibold))
            .foregroundColor(inkSoft)
            .lineLimit(1)
    }

    private func hero(size: CGFloat) -> some View {
        TabCheckMoneyText(
            amount: mode == .over ? abs(data.left) : data.left,
            size: size,
            weight: .bold,
            color: heroColor,
            negative: mode == .over
        )
    }

    private var track: some View {
        TabCheckPaceTrack(
            usedPct: data.usedPct,
            elapsedPct: data.elapsedPct,
            fill: fillColor,
            track: trackColor,
            tick: ink,
            height: 8
        )
    }

    @ViewBuilder
    private var subline: some View {
        if mode == .over {
            HStack(spacing: 3) {
                Text("of").font(.system(size: 11)).foregroundColor(inkSoft)
                TabCheckMoneyText(amount: data.budget, size: 11, color: ink)
                Text("budget").font(.system(size: 11)).foregroundColor(inkSoft)
            }
        } else {
            HStack(spacing: 3) {
                TabCheckMoneyText(amount: data.dailyAllowance, size: 11, color: ink)
                Text("/day \u{00B7} \(data.liveDaysLeft(on: now))d left")
                    .font(.system(size: 11))
                    .monospacedDigit()
                    .foregroundColor(inkSoft)
                    .lineLimit(1)
            }
        }
    }

    @ViewBuilder
    private var footer: some View {
        if isStale {
            HStack(spacing: 0) {
                Text("Updated ")
                Text(data.tcUpdatedDate, format: .dateTime.month(.abbreviated).day())
            }
            .font(.system(size: 10))
            .foregroundColor(inkSoft)
            .lineLimit(1)
        } else {
            Text("Ends \(data.periodEndLabel)")
                .font(.system(size: 10))
                .foregroundColor(inkSoft)
                .lineLimit(1)
        }
    }

    private func stat<V: View>(_ label: String, @ViewBuilder _ value: () -> V) -> some View {
        HStack(spacing: 4) {
            Text(label).font(.system(size: 11)).foregroundColor(inkSoft).lineLimit(1)
            Spacer(minLength: 2)
            value()
        }
    }

    // Layouts

    private var smallBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            caption(mode == .over ? "Over budget" : "Left to spend")
            Spacer(minLength: 2)
            hero(size: 34)
            Spacer(minLength: 6)
            track
            Spacer(minLength: 5)
            subline
            if isStale {
                footer.padding(.top, 2)
            }
        }
    }

    private var mediumBody: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                caption(mode == .over ? "Over budget \u{00B7} \(data.periodLabel)" : "Left to spend \u{00B7} \(data.periodLabel)")
                Spacer(minLength: 2)
                hero(size: 44)
                Spacer(minLength: 8)
                track
                Spacer(minLength: 6)
                footer
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(alignment: .leading, spacing: 8) {
                stat("Budget") { TabCheckMoneyText(amount: data.budget, size: 12, color: ink) }
                stat("Used") { TabCheckMoneyText(amount: data.used, size: 12, color: ink) }
                stat("Per day") {
                    if mode == .over {
                        Text("\u{2014}").font(.system(size: 12)).foregroundColor(inkSoft)
                    } else {
                        TabCheckMoneyText(amount: data.dailyAllowance, size: 12, color: ink)
                    }
                }
                stat("Days left") {
                    Text("\(data.liveDaysLeft(on: now))")
                        .font(.system(size: 12, weight: .semibold))
                        .monospacedDigit()
                        .foregroundColor(ink)
                }
            }
            .frame(width: 112, alignment: .leading)
        }
    }

    private var emptyBody: some View {
        VStack(alignment: .leading, spacing: 0) {
            caption("Left to spend")
            Spacer(minLength: 4)
            Text("No budget")
                .font(.system(size: layout == .small ? 20 : 26, weight: .bold))
                .foregroundColor(ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if layout == .medium {
                Text("Set a budget to see what's left.")
                    .font(.system(size: 12))
                    .foregroundColor(inkSoft)
                    .padding(.top, 2)
            }
            Spacer(minLength: 6)
            HStack {
                TabCheckStartPill(layout: layout)
                Spacer(minLength: 0)
            }
        }
    }
}

// MARK: Spending days

enum TabCheckSpendingDaysLayout {
    struct Cell: Identifiable, Hashable {
        enum Kind: Hashable {
            case weekday(Int)
            case blank(Int)
            case day(Int)
        }

        let id: String
        let kind: Kind
    }

    static func lead(startWeekdayMon0: Int) -> Int {
        min(max(startWeekdayMon0, 0), 6)
    }

    static func cells(startWeekdayMon0: Int, dayNumbers: [Int]) -> [Cell] {
        let blanks = lead(startWeekdayMon0: startWeekdayMon0)
        var cells: [Cell] = (0..<7).map { Cell(id: "weekday-\($0)", kind: .weekday($0)) }
        cells.append(contentsOf: (0..<blanks).map { Cell(id: "blank-\($0)", kind: .blank($0)) })
        cells.append(contentsOf: dayNumbers.map { Cell(id: "day-\($0)", kind: .day($0)) })
        return cells
    }
}

struct TabCheckSpendingDaysView: View {
    let data: FenuTabCheckSpendingDays
    var now: Date = Date()

    @Environment(\.colorScheme) var scheme

    private let weekdays: [String] = ["M", "T", "W", "T", "F", "S", "S"]
    private let steps: [Double] = [0.28, 0.5, 0.75, 1.0]
    private let columns: [GridItem] = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)

    private var palette: TabCheckPalette { TabCheckTokens.palette(scheme) }

    private func step(_ d: FenuTabCheckSpendingDay) -> Int {
        guard d.amount > 0 else { return 0 }
        return min(max(d.level, 1), 4)
    }

    private var todayDay: Int {
        let calendar = Calendar.current
        let month = calendar.component(.month, from: now)
        let year = calendar.component(.year, from: now)
        if year == data.year && month == data.month {
            return calendar.component(.day, from: now)
        }
        return data.todayDay ?? 0
    }

    private var viewingCurrentMonth: Bool {
        let calendar = Calendar.current
        return calendar.component(.year, from: now) == data.year
            && calendar.component(.month, from: now) == data.month
    }

    private func isToday(_ d: FenuTabCheckSpendingDay) -> Bool {
        viewingCurrentMonth ? d.day == todayDay : d.isToday
    }
    private func isFuture(_ d: FenuTabCheckSpendingDay) -> Bool {
        viewingCurrentMonth ? d.day > todayDay : d.isFuture
    }

    @ViewBuilder
    private func dayCell(_ d: FenuTabCheckSpendingDay) -> some View {
        let s = step(d)
        let fill: Color = s == 0
            ? palette.track
            : TabCheckTokens.vermilion.opacity(steps[s - 1])
        let numberColor: Color = s >= 3 ? Color.white : palette.secondary
        ZStack {
            RoundedRectangle(cornerRadius: 3, style: .continuous).fill(fill)
            Text("\(d.day)")
                .font(.system(size: 8, weight: .medium))
                .monospacedDigit()
                .foregroundColor(numberColor)
        }
        .frame(height: 14)
        .overlay(
            RoundedRectangle(cornerRadius: 3, style: .continuous)
                .stroke(isToday(d) ? palette.primary : Color.clear, lineWidth: 1.5)
        )
        .opacity(isFuture(d) ? 0.35 : 1)
    }

    private var grid: some View {
        let cells = TabCheckSpendingDaysLayout.cells(
            startWeekdayMon0: data.startWeekdayMon0,
            dayNumbers: data.days.map(\.day)
        )
        let daysByNumber = Dictionary(data.days.map { ($0.day, $0) }, uniquingKeysWith: { first, _ in first })
        return LazyVGrid(columns: columns, spacing: 2) {
            ForEach(cells) { item in
                switch item.kind {
                case .weekday(let i):
                    Text(weekdays[i])
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundColor(palette.secondary)
                        .frame(height: 12)
                case .blank:
                    Color.clear.frame(height: 14)
                case .day(let number):
                    if let day = daysByNumber[number] {
                        dayCell(day)
                    }
                }
            }
        }
    }

    private var legend: some View {
        HStack(spacing: 3) {
            Text("Less").font(.system(size: 9)).foregroundColor(palette.secondary)
            ForEach(0..<4, id: \.self) { i in
                RoundedRectangle(cornerRadius: 2, style: .continuous)
                    .fill(TabCheckTokens.vermilion.opacity(steps[i]))
                    .frame(width: 9, height: 9)
            }
            Text("More").font(.system(size: 9)).foregroundColor(palette.secondary)
        }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            grid.frame(maxWidth: .infinity)

            VStack(alignment: .leading, spacing: 2) {
                Text(data.monthLabel)
                    .font(.system(size: 13, weight: .bold))
                    .foregroundColor(palette.primary)
                    .lineLimit(1)
                Spacer(minLength: 2)
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text("\(data.daysWithSpending)")
                        .font(.system(size: 30, weight: .bold))
                        .monospacedDigit()
                        .foregroundColor(palette.primary)
                    Text("of \(todayDay)")
                        .font(.system(size: 12, weight: .medium))
                        .monospacedDigit()
                        .foregroundColor(palette.secondary)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                Text("days with spending")
                    .font(.system(size: 10))
                    .foregroundColor(palette.secondary)
                    .lineLimit(1)
                Spacer(minLength: 4)
                legend
            }
            .frame(width: 104, alignment: .leading)
        }
    }
}

// MARK: Coming up

struct TabCheckComingUpView: View {
    let data: FenuTabCheckComingUp

    @Environment(\.colorScheme) var scheme

    private var palette: TabCheckPalette { TabCheckTokens.palette(scheme) }

    private func dotColor(_ status: String) -> Color {
        status.lowercased() == "committed" ? TabCheckTokens.amber : TabCheckTokens.cobalt
    }

    private func marker(_ item: FenuTabCheckComingUpItem, first: Bool, last: Bool) -> some View {
        VStack(spacing: 0) {
            Rectangle().fill(palette.primary.opacity(0.18)).frame(width: 1.5).opacity(first ? 0 : 1)
            Circle().fill(dotColor(item.status)).frame(width: 7, height: 7)
            Rectangle().fill(palette.primary.opacity(0.18)).frame(width: 1.5).opacity(last ? 0 : 1)
        }
        .frame(width: 8)
    }

    private func row(_ item: FenuTabCheckComingUpItem, index: Int, count: Int) -> some View {
        HStack(spacing: 8) {
            Text(item.dateLabel)
                .font(.system(size: 10, weight: .semibold))
                .monospacedDigit()
                .foregroundColor(palette.secondary)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(width: 46, alignment: .leading)
            marker(item, first: index == 0, last: index == count - 1)
            VStack(alignment: .leading, spacing: 1) {
                Text(item.description)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(palette.primary)
                    .lineLimit(1)
                Text(fenuStageLabel(item.status))
                    .font(.system(size: 10))
                    .foregroundColor(palette.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            TabCheckMoneyText(amount: item.amount, size: 12, color: palette.primary)
        }
        .frame(height: 32)
    }

    var body: some View {
        let items: [FenuTabCheckComingUpItem] = Array(data.items.prefix(3))
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text("Coming up")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(palette.primary)
                Spacer(minLength: 4)
                if !items.isEmpty {
                    TabCheckMoneyText(amount: data.totalAmount, size: 12, color: palette.primary)
                    Text("by \(data.untilLabel)")
                        .font(.system(size: 11))
                        .foregroundColor(palette.secondary)
                        .lineLimit(1)
                }
            }
            if items.isEmpty {
                Text("Nothing coming up")
                    .font(.system(size: 13))
                    .foregroundColor(palette.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(items.enumerated()), id: \.element.id) { pair in
                        row(pair.element, index: pair.offset, count: items.count)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

// MARK: Entry views

private func tabCheckWidgets(_ s: FenuWidgetSnapshot) -> FenuTabCheckWidgets? { s.tabcheckWidgets }
private func tabCheckWidgets(_ s: FenuWidgetSnapshot?) -> FenuTabCheckWidgets? { s?.tabcheckWidgets }

private extension FenuWidgetEntry {
    var tcData: FenuTabCheckWidgets? { tabCheckWidgets(snapshot) }
}

private struct FenuTabCheckWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> FenuWidgetEntry {
        FenuWidgetEntry(date: .now, snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (FenuWidgetEntry) -> Void) {
        completion(currentEntry(at: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FenuWidgetEntry>) -> Void) {
        let now = Date()
        var entries = [currentEntry(at: now)]
        let calendar = Calendar.current
        if let midnight = calendar.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0, second: 0), matchingPolicy: .nextTime) {
            entries.append(currentEntry(at: midnight))
            completion(Timeline(entries: entries, policy: .after(midnight)))
        } else {
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(30 * 60))))
        }
    }

    private func currentEntry(at date: Date) -> FenuWidgetEntry {
        var snapshot = FenuWidgetSnapshot.stored()
        if let projectId = snapshot?.bookId, let period = snapshot?.periodId,
           let count = snapshot?.toCheckCount,
           let incoming = try? FenuIntakeStore.pendingCount(projectId: projectId, period: period) {
            snapshot?.toCheckCount = count + incoming
        }
        return FenuWidgetEntry(date: date, snapshot: snapshot)
    }
}

private struct TabCheckPlaceholderView: View {
    let title: String
    @Environment(\.colorScheme) var scheme

    var body: some View {
        let p = TabCheckTokens.palette(scheme)
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 11, weight: .semibold))
                .foregroundColor(p.secondary)
            Spacer(minLength: 0)
            Text("Open TabCheck to sync")
                .font(.system(size: 13, weight: .medium))
                .foregroundColor(p.primary)
        }
    }
}

private struct FenuLeftToSpendEntryView: View {
    let entry: FenuWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var body: some View {
        if #available(iOSApplicationExtension 16.0, *) {
            #if TABCHECK_WIDGET_RENDER
            pacedBody
            #else
            // NodeWidgetEntry.swift draws all four node families and owns the add-spend taps.
            FenuNodeLeftToSpendEntryView(entry: entry)
            #endif
        } else {
            pacedBody
        }
    }

    /// iOS 15 has no accessory families, so it keeps the approved small and medium pace view.
    private var pacedBody: some View {
        let layout: TabCheckWidgetLayout = family == .systemSmall ? .small : .medium
        return Group {
            if let d = entry.tcData?.leftToSpend {
                TabCheckLeftToSpendView(data: d, layout: layout, now: entry.date)
                    .tabCheckSurface(TabCheckLeftToSpendView.surface(for: d, scheme: scheme))
            } else {
                TabCheckPlaceholderView(title: "Left to spend")
                    .tabCheckInset()
                    .fenuWidgetBackground()
            }
        }
        .privacySensitive()
        .widgetURL(TabCheckTokens.deepLink)
    }
}

private struct FenuSpendingDaysEntryView: View {
    let entry: FenuWidgetEntry

    var body: some View {
        Group {
            if let d = entry.tcData?.spendingDays {
                TabCheckSpendingDaysView(data: d, now: entry.date)
                    .tabCheckInset()
                    .fenuWidgetBackground()
            } else {
                TabCheckPlaceholderView(title: "Spending days")
                    .tabCheckInset()
                    .fenuWidgetBackground()
            }
        }
        .privacySensitive()
        .widgetURL(TabCheckTokens.deepLink)
    }
}

private struct FenuComingUpEntryView: View {
    let entry: FenuWidgetEntry

    var body: some View {
        Group {
            if let d = entry.tcData?.comingUp {
                TabCheckComingUpView(data: d)
                    .tabCheckInset()
                    .fenuWidgetBackground()
            } else {
                TabCheckPlaceholderView(title: "Coming up")
                    .tabCheckInset()
                    .fenuWidgetBackground()
            }
        }
        .privacySensitive()
        .widgetURL(TabCheckTokens.deepLink)
    }
}

// MARK: Widgets

/// Left to spend follows the Board node sizes 1:1: circle, s2x2, m4x2 and l4x4 (see `FenuNodeSize`).
/// iOS 15 has no accessory families, so it keeps small and medium.
private func fenuLeftToSpendFamilies() -> [WidgetFamily] {
    if #available(iOSApplicationExtension 16.0, *) {
        return [.accessoryCircular, .systemSmall, .systemMedium, .systemLarge]
    }
    return [.systemSmall, .systemMedium]
}

struct FenuLeftToSpendWidget: Widget {
    let kind: String = "FenuLeftToSpendWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FenuTabCheckWidgetProvider()) { entry in
            FenuLeftToSpendEntryView(entry: entry)
        }
        .configurationDisplayName("Left to spend")
        .description("What's left in your budget. Tap + to add a spend.")
        .supportedFamilies(fenuLeftToSpendFamilies())
    }
}

struct FenuSpendingDaysWidget: Widget {
    let kind: String = "FenuSpendingDaysWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FenuTabCheckWidgetProvider()) { entry in
            FenuSpendingDaysEntryView(entry: entry)
        }
        .configurationDisplayName("Spending days")
        .description("A calendar heatmap of this month's spending.")
        .supportedFamilies([.systemMedium])
    }
}

struct FenuComingUpWidget: Widget {
    let kind: String = "FenuComingUpWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FenuTabCheckWidgetProvider()) { entry in
            FenuComingUpEntryView(entry: entry)
        }
        .configurationDisplayName("Coming up")
        .description("Planned spends and bills that are still to pay.")
        .supportedFamilies([.systemMedium])
    }
}
