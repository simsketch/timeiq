import Foundation

/// The widget snapshot on its way to the Apple Watch. The phone (WatchLink.swift) and the watch (watch/PhoneLink.swift)
/// both compile this file. Foundation only, so widgets/check.swift can run it on a Mac.
struct WatchMessage {
  /// When the phone sent it, in seconds since 1970. The two channels it travels in can arrive in either order.
  var sent: Double = Date().timeIntervalSince1970
  /// The JSON lib/widget-snapshot.ts wrote, or nil to clear the watch: signed out, account deleted or session ended.
  var snapshot: String?

  var dictionary: [String: Any] {
    var d: [String: Any] = ["sent": sent]
    d["snapshot"] = snapshot
    return d
  }

  /// On the watch: whether this replaces what it last took. A clear in the application context always does, since that
  /// channel only holds the phone's latest word. A `last` ahead of the clock means the clock was set back.
  func replaces(_ last: Double, inContext: Bool, at now: Double) -> Bool {
    sent > last || last > now || (inContext && snapshot == nil)
  }

  /// On the phone: whether the watch face has to hear of this right away, out of about 50 wake-ups a day.
  /// Time passing (an event over, a day added at the far end) isn't news: the watch works that out itself.
  static func isNews(_ new: String?, after old: String?, at now: Date) -> Bool {
    guard let a = old.flatMap(Snapshot.init), let b = new.flatMap(Snapshot.init) else { return old != new }
    let ms = now.timeIntervalSince1970 * 1000
    let lastDay = min(a.savedAt, b.savedAt) + 48 * 3_600_000
    let lastFree = min(a.freeThrough, b.freeThrough)
    let items = { (s: Snapshot) in Set(s.items.filter { $0.end > ms && $0.start < lastDay }) }
    // Ends only: the server moves the start of an opening under way, and drops it once little is left.
    let free = { (s: Snapshot) in s.free.map { Set($0.map(\.end).filter { $0 >= ms + 45 * 60_000 && $0 <= lastFree }) } }
    return items(a) != items(b) || free(a) != free(b)
  }

  private struct Snapshot: Decodable {
    struct Span: Decodable, Hashable {
      var title: String?
      var start: Double
      var end: Double
    }
    var savedAt: Double
    var items: [Span]
    var free: [Span]?
    var freeThrough: Double

    init?(_ json: String) {
      guard let s = try? JSONDecoder().decode(Self.self, from: Data(json.utf8)) else { return nil }
      self = s
    }
  }
}

extension WatchMessage {
  init?(_ dictionary: [String: Any]) {
    guard let sent = dictionary["sent"] as? Double else { return nil }
    self.init(sent: sent, snapshot: dictionary["snapshot"] as? String)
  }
}
