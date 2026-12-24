import SwiftUI
import WidgetKit

struct AgendaEntry: TimelineEntry {
  let date: Date
  let agenda: Agenda?

  var stale: Bool { agenda?.isStale(at: date) ?? false }
  /// The agenda while it can still be trusted.
  var current: Agenda? { stale ? nil : agenda }

  /// Where a tap goes when the widget has nothing more exact.
  var link: URL { URL(string: current != nil && current?.free == nil ? "timeiq://calendars" : "timeiq:///")! }
}

struct AgendaProvider: TimelineProvider {
  // Also what iOS shows, redacted, while the phone is locked: sample data, never the person's own.
  func placeholder(in context: Context) -> AgendaEntry { AgendaEntry(date: .now, agenda: .sample) }

  func getSnapshot(in context: Context, completion: @escaping (AgendaEntry) -> Void) {
    completion(AgendaEntry(date: .now, agenda: context.isPreview ? .sample : .load()))
  }

  // The whole day is laid out ahead, so it advances without the app. The last entry says it is out of date,
  // and stays until the app saves again and reloads the widgets.
  func getTimeline(in context: Context, completion: @escaping (Timeline<AgendaEntry>) -> Void) {
    let now = Date.now
    let agenda = Agenda.load()
    let dates = agenda?.moments(from: now) ?? [now]
    completion(Timeline(entries: dates.map { AgendaEntry(date: $0, agenda: agenda) }, policy: .never))
  }
}

extension Agenda {
  /// For the widget gallery.
  static var sample: Agenda {
    let now = Date.now
    let hour = Calendar.current.dateInterval(of: .hour, for: now)?.end ?? now
    let at = { (h: Double) in hour.addingTimeInterval(h * 3600) }
    return Agenda(
      savedAt: now, zone: TimeZone.current.identifier,
      items: [
        Item(title: "Intro call", start: at(0), end: at(0.5), allDay: false, booking: "sample"),
        Item(title: "Lunch with Dana", start: at(0.5), end: at(1.5), allDay: false),
        Item(title: "School pickup", start: at(3), end: at(3.5), allDay: false),
      ],
      free: [Slot(start: at(1.5), end: at(3))], freeThrough: at(48)
    )
  }
}
