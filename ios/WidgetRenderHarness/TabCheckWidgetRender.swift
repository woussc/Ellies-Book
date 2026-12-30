import SwiftUI
import UIKit

@main
struct TabCheckWidgetRenderApp: App {
    var body: some Scene {
        WindowGroup {
            Color.clear
                .onAppear {
                    Task { @MainActor in
                        do {
                            try TabCheckWidgetRender.run()
                        } catch {
                            TabCheckWidgetRender.writeFailure(error)
                        }
                        exit(0)
                    }
                }
        }
    }
}

@MainActor
enum TabCheckWidgetRender {
    static let small = CGSize(width: 158, height: 158)
    static let medium = CGSize(width: 338, height: 158)
    static let inset: CGFloat = 16

    static func run() throws {
        try assertMonthLayouts()
        let output = try outputDirectory()
        let decemberNow = date(2026, 12, 30)
        let augustNow = date(2026, 8, 20)

        for scheme in [ColorScheme.light, .dark] {
            let suffix = scheme == .dark ? "dark" : "light"
            try write(
                spendingDaysView(decemberFixture(), now: decemberNow, scheme: scheme),
                size: medium,
                name: "spending-days-2026-12-\(suffix).png",
                to: output
            )
            try write(
                spendingDaysView(augustFixture(), now: augustNow, scheme: scheme),
                size: medium,
                name: "spending-days-2026-08-\(suffix).png",
                to: output
            )
            try write(
                leftToSpendView(normalFixture(), layout: .small, scheme: scheme, now: decemberNow),
                size: small,
                name: "left-to-spend-small-normal-\(suffix).png",
                to: output
            )
            try write(
                leftToSpendView(overFixture(), layout: .small, scheme: scheme, now: decemberNow),
                size: small,
                name: "left-to-spend-small-over-\(suffix).png",
                to: output
            )
            try write(
                leftToSpendView(normalFixture(), layout: .medium, scheme: scheme, now: decemberNow),
                size: medium,
                name: "left-to-spend-medium-normal-\(suffix).png",
                to: output
            )
            try write(
                leftToSpendView(overFixture(), layout: .medium, scheme: scheme, now: decemberNow),
                size: medium,
                name: "left-to-spend-medium-over-\(suffix).png",
                to: output
            )
        }

        try "ok\n".write(to: output.appendingPathComponent("status.txt"), atomically: true, encoding: .utf8)
    }

    static func writeFailure(_ error: Error) {
        guard let output = try? outputDirectory() else { return }
        try? "error: \(error)\n".write(to: output.appendingPathComponent("status.txt"), atomically: true, encoding: .utf8)
    }

    private static func outputDirectory() throws -> URL {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let output = docs.appendingPathComponent("widget-renders", isDirectory: true)
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        return output
    }

    private static func assertMonthLayouts() throws {
        let calendar = Calendar(identifier: .gregorian)
        for year in 2024...2028 {
            for month in 1...12 {
                var comps = DateComponents()
                comps.year = year
                comps.month = month
                comps.day = 1
                guard let first = calendar.date(from: comps),
                      let range = calendar.range(of: .day, in: .month, for: first) else {
                    throw RenderError.layout("Could not build \(year)-\(month)")
                }
                let weekday = calendar.component(.weekday, from: first)
                let lead = (weekday + 5) % 7
                let days = Array(range)
                let cells = TabCheckSpendingDaysLayout.cells(startWeekdayMon0: lead, dayNumbers: days)
                let ids = cells.map(\.id)
                guard Set(ids).count == ids.count else {
                    throw RenderError.layout("Duplicate cell ids in \(year)-\(month)")
                }
                let dayIds = ids.filter { $0.hasPrefix("day-") }
                let expected = days.map { "day-\($0)" }
                guard dayIds == expected else {
                    throw RenderError.layout("Incomplete day cells in \(year)-\(month)")
                }
                guard ids[7 + lead] == "day-1" else {
                    throw RenderError.layout("Day 1 is in the wrong column in \(year)-\(month)")
                }
            }
        }

        let december = TabCheckSpendingDaysLayout.cells(startWeekdayMon0: 1, dayNumbers: Array(1...31))
        guard december.contains(where: { $0.id == "day-1" }),
              december.contains(where: { $0.id == "day-6" }),
              december.contains(where: { $0.id == "day-7" }),
              december.contains(where: { $0.id == "day-31" }) else {
            throw RenderError.layout("December 2026 is missing day cells")
        }
        let augustLead = TabCheckSpendingDaysLayout.lead(startWeekdayMon0: 5)
        let augustRows = Int(ceil(Double(augustLead + 31) / 7.0))
        guard augustRows == 6 else {
            throw RenderError.layout("August 2026 should need six week rows")
        }
    }

    private static func spendingDaysView(_ data: FenuTabCheckSpendingDays, now: Date, scheme: ColorScheme) -> some View {
        TabCheckSpendingDaysView(data: data, now: now)
            .padding(inset)
            .frame(width: medium.width, height: medium.height, alignment: .topLeading)
            .background(scheme == .dark ? Color(red: 0.067, green: 0.067, blue: 0.078) : Color.white)
            .environment(\.colorScheme, scheme)
    }

    private static func leftToSpendView(
        _ data: FenuTabCheckLeftToSpend,
        layout: TabCheckWidgetLayout,
        scheme: ColorScheme,
        now: Date
    ) -> some View {
        let size = layout == .small ? small : medium
        return TabCheckLeftToSpendView(data: data, layout: layout, now: now)
            .padding(inset)
            .frame(width: size.width, height: size.height, alignment: .topLeading)
            .background(TabCheckLeftToSpendView.surface(for: data, scheme: scheme))
            .environment(\.colorScheme, scheme)
    }

    private static func write(_ view: some View, size: CGSize, name: String, to directory: URL) throws {
        let renderer = ImageRenderer(content: view)
        renderer.scale = 3
        renderer.proposedSize = ProposedViewSize(width: size.width, height: size.height)
        guard let image = renderer.uiImage, let data = image.pngData() else {
            throw RenderError.render("ImageRenderer produced no PNG for \(name)")
        }
        try data.write(to: directory.appendingPathComponent(name))
    }

    private static func date(_ year: Int, _ month: Int, _ day: Int) -> Date {
        var comps = DateComponents()
        comps.year = year
        comps.month = month
        comps.day = day
        comps.hour = 12
        return Calendar(identifier: .gregorian).date(from: comps) ?? Date()
    }

    private static func decemberFixture() -> FenuTabCheckSpendingDays {
        monthFixture(year: 2026, month: 12, label: "December", today: 30, spend: [1: 42, 3: 18, 30: 65])
    }

    private static func augustFixture() -> FenuTabCheckSpendingDays {
        monthFixture(year: 2026, month: 8, label: "August", today: 20, spend: [1: 12, 8: 40, 15: 22, 20: 9])
    }

    private static func monthFixture(
        year: Int,
        month: Int,
        label: String,
        today: Int,
        spend: [Int: Double]
    ) -> FenuTabCheckSpendingDays {
        let calendar = Calendar(identifier: .gregorian)
        var comps = DateComponents()
        comps.year = year
        comps.month = month
        comps.day = 1
        let first = calendar.date(from: comps)!
        let count = calendar.range(of: .day, in: .month, for: first)!.count
        let lead = (calendar.component(.weekday, from: first) + 5) % 7
        let maxSpend = spend.values.max() ?? 0
        let days = (1...count).map { day -> FenuTabCheckSpendingDay in
            let amount = spend[day] ?? 0
            let level: Int
            if amount <= 0 || maxSpend <= 0 {
                level = 0
            } else {
                level = min(4, max(1, Int(ceil((amount / maxSpend) * 4))))
            }
            return FenuTabCheckSpendingDay(
                day: day,
                iso: String(format: "%04d-%02d-%02d", year, month, day),
                amount: amount,
                level: level,
                isToday: day == today,
                isFuture: day > today
            )
        }
        return FenuTabCheckSpendingDays(
            monthLabel: label,
            year: year,
            month: month,
            daysInMonth: count,
            startWeekdayMon0: lead,
            todayDay: today,
            elapsedDays: today,
            daysWithSpending: spend.count,
            maxDaySpend: maxSpend,
            days: days
        )
    }

    private static func normalFixture() -> FenuTabCheckLeftToSpend {
        FenuTabCheckLeftToSpend(
            left: 842,
            budget: 2400,
            paid: 980,
            committed: 578,
            planned: 210,
            used: 1558,
            usedPct: 64.9,
            dailyAllowance: 48,
            daysLeft: 18,
            elapsedPct: 42,
            overBudget: false,
            budgetSet: true,
            periodLabel: "December",
            periodEndLabel: "31 Dec",
            periodEnd: "2026-12-31",
            updatedAt: date(2026, 12, 30).timeIntervalSince1970
        )
    }

    private static func overFixture() -> FenuTabCheckLeftToSpend {
        FenuTabCheckLeftToSpend(
            left: -186,
            budget: 2400,
            paid: 1980,
            committed: 606,
            planned: 210,
            used: 2586,
            usedPct: 107.8,
            dailyAllowance: 0,
            daysLeft: 18,
            elapsedPct: 42,
            overBudget: true,
            budgetSet: true,
            periodLabel: "December",
            periodEndLabel: "31 Dec",
            periodEnd: "2026-12-31",
            updatedAt: date(2026, 12, 30).timeIntervalSince1970
        )
    }
}

enum RenderError: Error, CustomStringConvertible {
    case layout(String)
    case render(String)

    var description: String {
        switch self {
        case .layout(let message), .render(let message):
            return message
        }
    }
}
