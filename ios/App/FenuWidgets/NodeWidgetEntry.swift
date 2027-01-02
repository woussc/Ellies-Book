import SwiftUI
import WidgetKit

// Left to spend widget, one family per Board node size (contract section 4.3).
// `pill`, `strip` and `full` have no widget. `isWidgetable()` in app/book/node-model.mjs
// is the source of truth on the web side.

/// Mirrors `NodeSize` in app/book/node-model.mjs.
enum FenuNodeSize: String, CaseIterable {
    case circle, pill, s2x2, m4x2, l4x4, strip, full

    /// The WidgetKit family for this node size, or nil when the size produces no widget.
    @available(iOSApplicationExtension 16.0, *)
    var widgetFamily: WidgetFamily? {
        switch self {
        case .circle: return .accessoryCircular
        case .s2x2: return .systemSmall
        case .m4x2: return .systemMedium
        case .l4x4: return .systemLarge
        case .pill, .strip, .full: return nil
        }
    }
}

/// Font names are the PostScript names of the bundled --font-hero and --font-base faces.
/// `Font.custom` falls back to the system font when a face is not in the widget bundle.
@available(iOSApplicationExtension 16.0, *)
enum FenuNodeFont {
    // Provisional until fonts/README.md from the fonts lane lists the final PostScript names.
    static let heroName = "MontreuxGrotesk-Medium"
    static let baseName = "TTNorms-Regular"

    static func hero(_ size: CGFloat) -> Font {
        .custom(heroName, size: size, relativeTo: .largeTitle)
    }

    static func base(_ size: CGFloat, relativeTo style: Font.TextStyle = .body) -> Font {
        .custom(baseName, size: size, relativeTo: style)
    }
}

@available(iOSApplicationExtension 16.0, *)
private extension View {
    @ViewBuilder
    func fenuNodeBackground(_ color: Color) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            containerBackground(color, for: .widget)
        } else {
            background(color)
        }
    }
}

@available(iOSApplicationExtension 16.0, *)
struct FenuNodeLeftToSpendEntryView: View {
    let entry: FenuWidgetEntry

    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    /// Minimum size of the + tap target in medium and large.
    static let plusSide: CGFloat = 44

    private var snapshot: FenuWidgetSnapshot? { entry.snapshot }

    private var figures: FenuWidgetFigures? {
        snapshot?.blocks?.first { $0.id == "budget/overview" }?.figures
    }

    /// `FenuWidgetFigures.left`. nil shows an em dash.
    private var left: Double? { figures?.left }
    private var isOver: Bool { (left ?? 0) < 0 }

    private func money(_ value: Double) -> String {
        snapshot?.money(value) ?? "\(value)"
    }

    private var heroText: String {
        guard let left else { return "—" }
        return money(abs(left))
    }

    private var title: String { isOver ? "Over by" : "Left to spend" }

    private var surface: Color {
        if isOver { return fenuOverBudget }
        return scheme == .dark ? TabCheckTokens.darkCard : TabCheckTokens.lime
    }

    private var ink: Color {
        if isOver { return fenuOnOverBudget }
        return scheme == .dark ? TabCheckTokens.darkInk : TabCheckTokens.onLime
    }

    private var inkSoft: Color {
        isOver ? fenuOnOverBudget.opacity(0.88) : ink.opacity(0.7)
    }

    private var heroColor: Color {
        (!isOver && scheme == .dark) ? TabCheckTokens.lime : ink
    }

    var body: some View {
        Group {
            switch family {
            case .accessoryCircular:
                circular
            case .systemSmall:
                small
            case .systemLarge:
                large
            default:
                medium
            }
        }
        .privacySensitive()
    }

    // MARK: circle -> accessoryCircular (whole widget is the tap target)

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text(isOver ? "Over" : "Left")
                    .font(FenuNodeFont.base(10, relativeTo: .caption2))
                Text(compactHero)
                    .font(FenuNodeFont.hero(15))
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
            }
            .padding(4)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(title) \(heroText). Add spend")
        .widgetURL(fenuAddSpendURL)
        .fenuNodeBackground(.clear)
    }

    private var compactHero: String {
        guard let left, let snapshot else { return "—" }
        if #available(iOS 18.0, *) {
            return abs(left).formatted(.currency(code: snapshot.currency).notation(.compactName))
        }
        return abs(left).formatted(.currency(code: snapshot.currency).precision(.fractionLength(0)))
    }

    // MARK: s2x2 -> systemSmall (whole widget is the tap target)

    private var small: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(FenuNodeFont.base(13, relativeTo: .footnote))
                .foregroundColor(inkSoft)
                .lineLimit(1)
            hero(size: 30)
            Spacer(minLength: 0)
            HStack {
                Spacer(minLength: 0)
                // Decorative. systemSmall has one tap target, the widgetURL on the whole widget.
                plusGlyph
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(title) \(heroText). Add spend")
        .widgetURL(fenuAddSpendURL)
        .fenuNodeBackground(surface)
    }

    // MARK: m4x2 -> systemMedium (+ is its own Link)

    private var medium: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(FenuNodeFont.base(13, relativeTo: .footnote))
                    .foregroundColor(inkSoft)
                    .lineLimit(1)
                hero(size: 34)
                Spacer(minLength: 0)
                stageLine("paid")
                stageLine("committed")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            plusLink
        }
        .widgetURL(TabCheckTokens.deepLink)
        .fenuNodeBackground(surface)
    }

    // MARK: l4x4 -> systemLarge (+ is its own Link)

    private var large: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title)
                        .font(FenuNodeFont.base(14, relativeTo: .footnote))
                        .foregroundColor(inkSoft)
                        .lineLimit(1)
                    hero(size: 44)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                plusLink
            }
            VStack(alignment: .leading, spacing: 4) {
                stageLine("planned")
                stageLine("committed")
                stageLine("paid")
            }
            Divider().overlay(inkSoft.opacity(0.4))
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array((snapshot?.categories ?? []).prefix(4)), id: \.id) { category in
                    HStack {
                        Text(category.name)
                            .font(FenuNodeFont.base(13, relativeTo: .footnote))
                            .foregroundColor(ink)
                            .lineLimit(1)
                        Spacer(minLength: 8)
                        Text(category.left.map { money($0) } ?? "—")
                            .font(FenuNodeFont.base(13, relativeTo: .footnote))
                            .monospacedDigit()
                            .foregroundColor(inkSoft)
                            .lineLimit(1)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .widgetURL(TabCheckTokens.deepLink)
        .fenuNodeBackground(surface)
    }

    // MARK: pieces

    private func hero(size: CGFloat) -> some View {
        Text(heroText)
            .font(FenuNodeFont.hero(size))
            .foregroundColor(heroColor)
            .minimumScaleFactor(0.5)
            .lineLimit(1)
    }

    /// One stage line. The visible label comes from `fenuStageLabels` ("Still to pay" for `committed`).
    @ViewBuilder
    private func stageLine(_ code: String) -> some View {
        let value: Double? = {
            switch code {
            case "planned": return figures?.planned
            case "committed": return figures?.committed
            case "paid": return figures?.paid
            default: return nil
            }
        }()
        HStack(spacing: 4) {
            Text(fenuStageLabel(code))
                .foregroundColor(inkSoft)
            Spacer(minLength: 4)
            Text(value.map { money($0) } ?? "—")
                .monospacedDigit()
                .foregroundColor(ink)
        }
        .font(FenuNodeFont.base(12, relativeTo: .caption))
        .lineLimit(1)
    }

    private var plusFill: Color { isOver ? fenuOnOverBudget : ink }
    private var plusInk: Color { isOver ? fenuOverBudget : surface }

    private var plusGlyph: some View {
        Image(systemName: "plus")
            .font(.system(size: 18, weight: .semibold))
            .foregroundColor(plusInk)
            .frame(width: 32, height: 32)
            .background(Circle().fill(plusFill))
    }

    /// A Link works in systemMedium and systemLarge. The frame is at least 44x44pt.
    private var plusLink: some View {
        Link(destination: fenuAddSpendURL) {
            Image(systemName: "plus")
                .font(.system(size: 22, weight: .semibold))
                .foregroundColor(plusInk)
                .frame(width: Self.plusSide, height: Self.plusSide)
                .background(Circle().fill(plusFill))
        }
        .frame(width: Self.plusSide, height: Self.plusSide)
        .accessibilityLabel("Add spend")
    }
}
