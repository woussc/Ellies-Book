import ActivityKit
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
        completion(FenuWidgetEntry(date: .now, snapshot: FenuWidgetSnapshot.stored()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FenuWidgetEntry>) -> Void) {
        let entry = FenuWidgetEntry(date: .now, snapshot: FenuWidgetSnapshot.stored())
        completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60))))
    }
}

struct FenuHomeWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FenuWidgetEntry

    var body: some View {
        if let snapshot = entry.snapshot {
            switch family {
            case .systemMedium:
                medium(snapshot)
            default:
                small(snapshot)
            }
        } else {
            empty
        }
    }

    private func small(_ snapshot: FenuWidgetSnapshot) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(snapshot.bookName, systemImage: "book.closed")
                .font(.caption.weight(.semibold))
                .lineLimit(1)
            Text(snapshot.compactRemaining)
                .font(.title2.weight(.bold))
                .minimumScaleFactor(0.65)
                .lineLimit(1)
            Text(snapshot.budgetSet ? "left in \(snapshot.period)" : "budget not set")
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Spacer(minLength: 0)
            HStack(spacing: 5) {
                Image(systemName: snapshot.committedCount != 0 ? "clock.badge.exclamationmark" : "checkmark.circle")
                Text(snapshot.committedCount != 0 ? "\(snapshot.committedCount) to pay" : "All paid")
            }
            .font(.caption.weight(.medium))
            .foregroundStyle(snapshot.committedCount != 0 ? Color.blue : Color.green)
        }
        .padding()
        .fenuWidgetBackground()
    }

    private func medium(_ snapshot: FenuWidgetSnapshot) -> some View {
        HStack(spacing: 16) {
            VStack(alignment: .leading, spacing: 7) {
                Label(snapshot.bookName, systemImage: "book.closed")
                    .font(.caption.weight(.semibold))
                    .lineLimit(1)
                Text(snapshot.compactRemaining)
                    .font(.system(.title, design: .rounded).weight(.bold))
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                Text(snapshot.budgetSet ? "left in \(snapshot.period)" : "budget not set")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text("Updated \(snapshot.updatedDate.formatted(date: .omitted, time: .shortened))")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 8) {
                amount("Paid", snapshot.money(snapshot.paid), "checkmark.circle", .green)
                amount("To pay", snapshot.money(snapshot.committed), "clock", .blue)
                amount("Planned", snapshot.money(snapshot.planned), "sparkles", .purple)
            }
        }
        .padding()
        .fenuWidgetBackground()
    }

    private func amount(_ label: String, _ value: String, _ icon: String, _ color: Color) -> some View {
        VStack(alignment: .trailing, spacing: 2) {
            Label(label, systemImage: icon)
                .labelStyle(.titleAndIcon)
                .font(.caption2)
                .foregroundStyle(color)
            Text(value)
                .font(.caption.weight(.semibold))
                .lineLimit(1)
        }
    }

    private var empty: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Fenu", systemImage: "book.closed")
                .font(.headline)
            Text("Open Fenu once to place your budget here.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding()
        .fenuWidgetBackground()
    }
}

struct FenuHomeWidget: Widget {
    let kind = "FenuHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: FenuWidgetProvider()) { entry in
            FenuHomeWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Budget snapshot")
        .description("See room left, paid spending and bills still to pay.")
        .supportedFamilies([.systemSmall, .systemMedium])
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
struct FenuWidgets: WidgetBundle {
    var body: some Widget {
        FenuHomeWidget()
        if #available(iOSApplicationExtension 16.1, *) {
            FenuLiveActivityWidget()
        }
    }
}
