import SwiftUI
import WidgetKit

struct MarelleEntry: TimelineEntry {
    let date: Date
    /// nil tant que l’application n’a rien transmis (jamais ouverte, ou déconnectée).
    let streak: Int?
    let doneToday: Bool
}

struct MarelleProvider: TimelineProvider {
    // Les Marelles changent à minuit, heure de Paris.
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Paris")!
        return calendar
    }

    private func day(_ date: Date) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
    }

    private func entry(at date: Date) -> MarelleEntry {
        guard let shared = SharedStreak.load() else {
            return MarelleEntry(date: date, streak: nil, doneToday: false)
        }
        let yesterday = calendar.date(byAdding: .day, value: -1, to: date)!
        return MarelleEntry(
            date: date,
            streak: shared.lastActivityOn >= day(yesterday) ? shared.streak : 0,
            doneToday: shared.lastActivityOn == day(date)
        )
    }

    func placeholder(in context: Context) -> MarelleEntry {
        MarelleEntry(date: .now, streak: 7, doneToday: false)
    }

    func getSnapshot(in context: Context, completion: @escaping (MarelleEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : entry(at: .now))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MarelleEntry>) -> Void) {
        // Les deux prochains minuits : la Marelle redevient « à faire », puis la série retombe.
        let today = calendar.startOfDay(for: .now)
        let midnights = (1...2).map { calendar.date(byAdding: .day, value: $0, to: today)! }
        let entries = ([Date.now] + midnights).map(entry(at:))
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

private let blue = Color(red: 0x25 / 255, green: 0x46 / 255, blue: 0xd2 / 255)
private let green = Color(red: 0x17 / 255, green: 0x80 / 255, blue: 0x50 / 255)

struct MarelleWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: MarelleEntry

    private var status: String {
        if entry.streak == nil { return "Ouvre Marelle" }
        return entry.doneToday ? "Marelle faite" : "Marelle à faire"
    }

    private var days: String {
        let count = entry.streak ?? 0
        return count > 1 ? "jours de série" : "jour de série"
    }

    private var symbol: String {
        entry.doneToday ? "checkmark.circle.fill" : "flame.fill"
    }

    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: symbol)
                    Text(entry.streak.map(String.init) ?? "–").font(.headline)
                }
            }
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Label(status, systemImage: symbol).font(.headline)
                if let streak = entry.streak {
                    Text("\(streak) \(days)")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 4) {
                Image(systemName: symbol)
                    .font(.title2)
                    .foregroundStyle(entry.doneToday ? green : .orange)
                Spacer(minLength: 0)
                Text(entry.streak.map(String.init) ?? "–")
                    .font(.system(size: 44, weight: .bold, design: .rounded))
                Text(days).font(.caption).foregroundStyle(.secondary)
                Text(status)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(entry.doneToday ? green : blue)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        }
    }
}

@main
struct MarelleWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MarelleWidget", provider: MarelleProvider()) { entry in
            MarelleWidgetView(entry: entry)
                .containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("Ma Marelle")
        .description("Ta série et la Marelle du jour.")
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular])
    }
}
