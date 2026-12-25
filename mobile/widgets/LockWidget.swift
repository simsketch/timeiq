import SwiftUI
import WidgetKit

// Readable on a locked phone, so it shows times only and never an event title.

@main
struct LockWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "TimeIQLock", provider: AgendaProvider()) { entry in
      LockView(entry: entry)
        .containerBackground(.clear, for: .widget)
        .widgetURL(entry.link)
    }
    .configurationDisplayName("Next free time")
    .description("When you're next free, and what's left today. No event names.")
    .supportedFamilies([.accessoryRectangular, .accessoryInline, .accessoryCircular])
  }
}

struct LockView: View {
  @Environment(\.widgetFamily) private var family
  let entry: AgendaEntry

  var body: some View {
    let slot = entry.current?.nextFree(at: entry.date)
    switch family {
    case .accessoryInline: Label(free(slot, short: true), systemImage: slot == nil ? "calendar" : "clock")
    case .accessoryCircular: circle(slot)
    default:
      VStack(alignment: .leading, spacing: 1) {
        // The start alone beats a whole range too small to read.
        ViewThatFits(in: .horizontal) {
          Text(free(slot))
          Text(free(slot, short: true))
        }
        .font(.headline)
        .widgetAccentable()
        ForEach(details, id: \.self) { Text($0).font(.caption) }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
  }

  private func free(_ slot: Agenda.Slot?, short: Bool = false) -> String {
    guard let agenda = entry.agenda else { return "Open TimeIQ" }
    if entry.stale { return "Out of date" }
    guard agenda.free != nil else { return "Free time unknown" }
    guard let slot else { return "No free time" }
    if slot.start == entry.date { return "Free until \(agenda.time(slot.end))" }
    let day = agenda.dayName(slot.start, at: entry.date) == nil ? "" : agenda.weekday(slot.start) + " "
    return "Free \(day)" + (short ? agenda.time(slot.start) : agenda.range(slot.start, slot.end))
  }

  private var details: [String] {
    guard let old = entry.agenda else { return ["to see your day here"] }
    guard let agenda = entry.current else { return ["Updated \(old.date(old.savedAt))", "Open TimeIQ to refresh"] }
    let items = agenda.today(at: entry.date)
    guard let next = items.first else { return ["Nothing else today", agenda.asOf(entry.date)] }
    let busy = next.allDay ? "All-day event" : "Busy \(agenda.range(next.start, next.end))"
    return [busy, [items.count > 1 ? "\(items.count - 1) more" : nil, agenda.asOf(entry.date)].compactMap { $0 }.joined(separator: " · ")]
  }

  private func circle(_ slot: Agenda.Slot?) -> some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        if let agenda = entry.current, let slot {
          let isNow = slot.start == entry.date
          Text(isNow ? "Free to" : agenda.dayName(slot.start, at: entry.date) == nil ? "Free" : agenda.weekday(slot.start)).font(.caption2)
          Text(agenda.time(isNow ? slot.end : slot.start)).font(.headline).widgetAccentable()
        } else {
          Image(systemName: entry.stale ? "arrow.clockwise" : "calendar").font(.headline)
          Text(entry.stale ? "Old" : entry.agenda == nil ? "Open" : entry.current?.free == nil ? "Fix" : "Full").font(.caption2)
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.5)
      .padding(4)
    }
    .accessibilityElement()
    .accessibilityLabel(free(slot))
  }
}
