import Foundation

/// What the app last saved for the widgets, Siri and the Apple Watch: lib/widget-snapshot.ts writes it, through
/// modules/widget-snapshot, which also sends it to the watch. There it lands in the watch's own copy of the group folder.
/// Foundation only, so check.swift can run it on a Mac.
struct Agenda: Codable {
  struct Item: Codable, Hashable {
    var title: String
    var start: Date
    var end: Date
    var allDay: Bool
    /// The booking to open; nil for an event synced from a calendar.
    var booking: String?
    /// The event type or the calendar, then a call link or a place in words. Only the watch shows these.
    var detail: String?
    var link: String?
    var place: String?
  }
  struct Slot: Codable, Hashable {
    var start: Date
    var end: Date
  }

  var savedAt: Date
  /// The account's time zone, which the app shows every time in.
  var zone: String
  /// Today's and tomorrow's agenda, without the calendars hidden in the app.
  var items: [Item]
  /// Open times from the server, inside working hours. nil when a calendar stopped syncing, so nobody can know them.
  var free: [Slot]?
  /// The end of the last day `free` covers.
  var freeThrough: Date

  static let group = "group.app.timeiq"
  static let file = "widget-snapshot.json"

  /// nil when signed out, or before the app first saves one.
  static func load() -> Agenda? {
    guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
          let data = try? Data(contentsOf: folder.appendingPathComponent(file)) else { return nil }
    return decode(data)
  }

  static func decode(_ data: Data) -> Agenda? {
    let decoder = JSONDecoder()
    decoder.dateDecodingStrategy = .millisecondsSince1970
    return try? decoder.decode(Agenda.self, from: data)
  }

  // MARK: Freshness

  /// A day after the last save this stops claiming anything: bookings made since then are unknown here.
  var expires: Date { savedAt.addingTimeInterval(24 * 3600) }
  func isStale(at now: Date) -> Bool { now >= expires }

  /// Every moment what a widget shows changes, ending with "out of date".
  func moments(from now: Date) -> [Date] {
    let edges = items.flatMap { [$0.start, $0.end] }
      + (free ?? []).flatMap { [$0.start, $0.end.addingTimeInterval(-Self.shortest), $0.end] }
      + [calendar.startOfDay(for: now.addingTimeInterval(24 * 3600)), calendar.startOfDay(for: now.addingTimeInterval(48 * 3600))]
    return [now] + Set(edges + [expires]).filter { $0 > now && $0 <= expires }.sorted()
  }

  // MARK: What to show

  /// The shortest opening worth showing, the same as the server's.
  static let shortest: TimeInterval = 30 * 60

  /// What is left of today, timed items first.
  func today(at now: Date) -> [Item] {
    let midnight = calendar.startOfDay(for: calendar.startOfDay(for: now).addingTimeInterval(30 * 3600))
    return items.filter { $0.end > now && $0.start < midnight }
      .sorted { ($0.allDay ? 1 : 0, $0.start) < ($1.allDay ? 1 : 0, $1.start) }
  }

  /// The next timed event to start, today or later.
  func next(at now: Date) -> Item? {
    items.filter { !$0.allDay && $0.start > now }.min { $0.start < $1.start }
  }

  /// The next opening with at least `length` left. One already under way starts now.
  func nextFree(at now: Date, length: TimeInterval = shortest) -> Slot? {
    guard !isStale(at: now) else { return nil }
    return (free ?? []).lazy.map { Slot(start: max($0.start, now), end: $0.end) }
      .first { $0.end.timeIntervalSince($0.start) >= length }
  }

  // MARK: Words

  var timeZone: TimeZone { TimeZone(identifier: zone) ?? .current }
  var calendar: Calendar {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = timeZone
    return c
  }

  /// English in the phone region's formats, with the phone's 12 or 24-hour clock, like LOCALE in lib/time.ts.
  static var locale: Locale = {
    var c = Locale.Components(locale: .current)
    c.languageComponents = Locale.Language.Components(languageCode: .english)
    c.calendar = .gregorian
    c.numberingSystem = Locale.NumberingSystem("latn")
    c.hourCycle = Locale.current.hourCycle
    return Locale(components: c)
  }()

  func time(_ d: Date) -> String {
    d.formatted(Date.FormatStyle(date: .omitted, time: .shortened, locale: Self.locale, calendar: calendar, timeZone: timeZone))
  }

  func range(_ start: Date, _ end: Date) -> String {
    // The system style adds both dates as soon as the end is another day, even midnight.
    guard calendar.isDate(start, inSameDayAs: end) else { return "\(time(start)) – \(time(end))" }
    return (start..<max(start, end)).formatted(Date.IntervalFormatStyle(date: .omitted, time: .shortened, locale: Self.locale, calendar: calendar, timeZone: timeZone))
  }

  /// "Thu 24"
  func day(_ d: Date) -> String {
    d.formatted(Date.FormatStyle(locale: Self.locale, calendar: calendar, timeZone: timeZone).weekday(.abbreviated).day())
  }

  /// "Wed, Dec 30"
  func date(_ d: Date) -> String {
    d.formatted(Date.FormatStyle(locale: Self.locale, calendar: calendar, timeZone: timeZone).weekday(.abbreviated).month(.abbreviated).day())
  }

  /// "Mon"
  func weekday(_ d: Date) -> String {
    d.formatted(Date.FormatStyle(locale: Self.locale, calendar: calendar, timeZone: timeZone).weekday(.abbreviated))
  }

  /// nil today, then "Tomorrow", then "Mon".
  func dayName(_ d: Date, at now: Date) -> String? {
    let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: d)).day ?? 0
    if days == 0 { return nil }
    return days == 1 ? "Tomorrow" : weekday(d)
  }

  /// "In 42 min" before an event, "Ends in 12 min" during it.
  func countdown(_ item: Item, at now: Date) -> String {
    let started = item.start <= now
    let minutes = ((started ? item.end : item.start).timeIntervalSince(now) / 60).rounded(.up)
    let left = Duration.seconds(minutes * 60).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated).locale(Self.locale))
    return (started ? "Ends in " : "In ") + left
  }

  /// The free time block's two lines, and whether there is an opening to paint orange.
  func freeBlock(at now: Date) -> (label: String, value: String, slot: Slot?) {
    guard let slot = nextFree(at: now) else {
      return free == nil ? ("Free time unknown", "Calendar not syncing", nil)
        : ("No free time", "Through \(date(freeThrough.addingTimeInterval(-1)))", nil)
    }
    if slot.start == now { return ("Free now", "Until \(time(slot.end))", slot) }
    return (["Free", dayName(slot.start, at: now)].compactMap { $0 }.joined(separator: " · "), range(slot.start, slot.end), slot)
  }

  /// "As of 8:02 AM", or "As of Wed 8:02 AM" once that was another day.
  func asOf(_ now: Date) -> String {
    let day = calendar.isDate(savedAt, inSameDayAs: now) ? "" : weekday(savedAt) + " "
    return "As of \(day)\(time(savedAt))"
  }

  /// "London" when the account's clock differs from the phone's, or nil.
  func zoneNote(at now: Date) -> String? {
    timeZone.secondsFromGMT(for: now) == TimeZone.current.secondsFromGMT(for: now) ? nil
      : zone.split(separator: "/").last.map { $0.replacingOccurrences(of: "_", with: " ") }
  }

  /// Where the person signs in and refreshes this. The watch only shows what the phone sends.
  #if os(watchOS)
  static let app = "TimeIQ on your iPhone"
  #else
  static let app = "TimeIQ"
  #endif

  /// Siri's answer to "What's my next free hour?". No event titles: it can be spoken on a locked phone or watch.
  static func nextFreeHour(_ agenda: Agenda?, at now: Date) -> String {
    guard let a = agenda else { return "Open \(app) and sign in, then ask again." }
    if a.isStale(at: now) { return "TimeIQ last updated \(a.date(a.savedAt)) at \(a.time(a.savedAt)), so I can't tell. Open \(app) to refresh it." }
    guard a.free != nil else { return "One of your calendars stopped syncing, so I can't tell when you're free. Open \(app) to fix it." }
    let zone = a.zoneNote(at: now).map { " \($0) time" } ?? ""
    let asOf = now.timeIntervalSince(a.savedAt) > 3600 ? " \(a.asOf(now))\(zone)." : ""
    guard let slot = a.nextFree(at: now, length: 3600) else {
      return "You have no free hour through \(a.date(a.freeThrough.addingTimeInterval(-1)))." + asOf
    }
    if slot.start == now { return "You're free now until \(a.time(slot.end))\(zone)." + asOf }
    let day = a.dayName(slot.start, at: now) == nil ? "today" : a.dayName(slot.start, at: now) == "Tomorrow" ? "tomorrow"
      : "on " + slot.start.formatted(Date.FormatStyle(locale: locale, calendar: a.calendar, timeZone: a.timeZone).weekday(.wide))
    return "Your next free hour is \(day) at \(a.time(slot.start))\(zone). You're free until \(a.time(slot.end))." + asOf
  }
}
