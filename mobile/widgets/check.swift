// Checks Agenda.swift and WatchMessage.swift on a Mac, no simulator needed: scripts/ci-local.sh mobile runs it.
import Foundation

@main
struct Check {
  static func main() {
    setenv("TZ", "America/New_York", 1)
    let iso = ISO8601DateFormatter()
    let at = { (s: String) in iso.date(from: s)! } // New York is UTC-5 here
    let ms = { (s: String) in String(Int(at(s).timeIntervalSince1970 * 1000)) }
    // The shape lib/widget-snapshot.ts writes. Thursday Dec 24, saved at 8:02 AM.
    let json = """
    {"savedAt":\(ms("2026-12-24T13:02:00Z")),"zone":"America/New_York","freeThrough":\(ms("2026-12-31T05:00:00Z")),
     "items":[{"title":"Holiday","start":\(ms("2026-12-24T05:00:00Z")),"end":\(ms("2026-12-25T05:00:00Z")),"allDay":true},
              {"title":"Intro","start":\(ms("2026-12-24T16:00:00Z")),"end":\(ms("2026-12-24T16:30:00Z")),"allDay":false,"booking":"b1"},
              {"title":"Friday","start":\(ms("2026-12-25T14:00:00Z")),"end":\(ms("2026-12-25T15:00:00Z")),"allDay":false}],
     "free":[{"start":\(ms("2026-12-24T18:30:00Z")),"end":\(ms("2026-12-24T19:15:00Z"))},
             {"start":\(ms("2026-12-25T15:00:00Z")),"end":\(ms("2026-12-25T17:00:00Z"))}]}
    """
    Agenda.locale = Locale(identifier: "en_US")
    var a = Agenda.decode(Data(json.utf8))!
    let same = { (got: String, want: String) in
      let plain = got.replacingOccurrences(of: "\u{202f}", with: " ").replacingOccurrences(of: "\u{2009}", with: " ")
      precondition(plain == want, "got \"\(plain)\", want \"\(want)\"")
    }

    // Today only, timed items before all-day ones, finished ones gone, tomorrow's once it is tomorrow.
    precondition(a.today(at: at("2026-12-24T14:00:00Z")).map(\.title) == ["Intro", "Holiday"])
    precondition(a.today(at: at("2026-12-24T16:30:00Z")).map(\.title) == ["Holiday"])
    precondition(a.today(at: at("2026-12-25T05:00:00Z")).map(\.title) == ["Friday"])

    // The next opening: later, under way, and skipped once under half an hour is left.
    precondition(a.nextFree(at: at("2026-12-24T14:00:00Z"))!.start == at("2026-12-24T18:30:00Z"))
    precondition(a.nextFree(at: at("2026-12-24T18:40:00Z"))!.start == at("2026-12-24T18:40:00Z"))
    precondition(a.nextFree(at: at("2026-12-24T18:46:00Z"))!.start == at("2026-12-25T15:00:00Z"))

    // What's next and how long until then: only events yet to start, tomorrow's too, and never an all-day one.
    let intro = a.items[1]
    precondition(a.next(at: at("2026-12-24T14:00:00Z")) == intro)
    precondition(a.next(at: intro.start)?.title == "Friday" && a.next(at: at("2026-12-25T14:00:00Z")) == nil)
    same(a.countdown(intro, at: at("2026-12-24T14:55:00Z")), "In 1 hr, 5 min")
    same(a.countdown(intro, at: intro.start - 30), "In 1 min")
    same(a.countdown(intro, at: intro.start + 60), "Ends in 29 min")

    // The orange block: later today, tomorrow, under way.
    let block = { (s: String) in let b = a.freeBlock(at: at(s)); return "\(b.label) | \(b.value) | \(b.slot != nil)" }
    same(block("2026-12-24T14:00:00Z"), "Free | 1:30 – 2:15 PM | true")
    same(block("2026-12-24T20:00:00Z"), "Free · Tomorrow | 10:00 AM – 12:00 PM | true")
    same(block("2026-12-24T18:30:00Z"), "Free now | Until 2:15 PM | true")

    // A day after the save nothing is claimed, and the timeline ends on that moment.
    let expiry = at("2026-12-25T13:02:00Z")
    precondition(!a.isStale(at: expiry - 1) && a.isStale(at: expiry) && a.nextFree(at: expiry) == nil)
    let moments = a.moments(from: at("2026-12-24T14:00:00Z"))
    precondition(moments.last == expiry && moments == moments.sorted() && moments.contains(at("2026-12-25T05:00:00Z")))
    precondition(a.moments(from: expiry + 60) == [expiry + 60])

    // Siri: only openings of a full hour count, and an answer it can't know is never made up.
    same(Agenda.nextFreeHour(a, at: at("2026-12-24T13:30:00Z")), "Your next free hour is tomorrow at 10:00 AM. You're free until 12:00 PM.")
    same(Agenda.nextFreeHour(a, at: at("2026-12-24T15:30:00Z")), "Your next free hour is tomorrow at 10:00 AM. You're free until 12:00 PM. As of 8:02 AM.")
    same(Agenda.nextFreeHour(a, at: expiry), "TimeIQ last updated Thu, Dec 24 at 8:02 AM, so I can't tell. Open TimeIQ to refresh it.")
    same(Agenda.nextFreeHour(nil, at: expiry), "Open TimeIQ and sign in, then ask again.")
    a.free = []
    same(Agenda.nextFreeHour(a, at: a.savedAt), "You have no free hour through Wed, Dec 30.")
    same(block("2026-12-24T14:00:00Z"), "No free time | Through Wed, Dec 30 | false")
    a.free = nil
    same(Agenda.nextFreeHour(a, at: a.savedAt), "One of your calendars stopped syncing, so I can't tell when you're free. Open TimeIQ to fix it.")
    same(block("2026-12-24T14:00:00Z"), "Free time unknown | Calendar not syncing | false")

    same(a.range(at("2026-12-24T18:30:00Z"), at("2026-12-24T20:00:00Z")), "1:30 – 3:00 PM")
    same(a.range(at("2026-12-25T03:30:00Z"), at("2026-12-25T05:00:00Z")), "10:30 PM – 12:00 AM")

    same(a.asOf(at("2026-12-25T12:00:00Z")), "As of Thu 8:02 AM")

    // The account's zone, not the phone's; and the region's clock.
    a.zone = "Europe/London"
    Agenda.locale = Locale(identifier: "en_GB")
    same(a.time(a.savedAt), "13:02")
    precondition(a.zoneNote(at: a.savedAt) == "London")

    // MARK: Phone to watch

    // It survives the dictionary WatchConnectivity carries, and a clear is a message without a snapshot.
    let sent = WatchMessage(sent: 100, snapshot: json)
    precondition(WatchMessage(sent.dictionary)?.snapshot == json && WatchMessage([:]) == nil)
    let clear = WatchMessage(sent: 90, snapshot: nil)
    precondition(WatchMessage(clear.dictionary)!.snapshot == nil && clear.dictionary.count == 1)

    // Newer wins, whichever channel it took. The phone's latest word being a clear always counts, and so does
    // anything after the clock was set back.
    precondition(sent.replaces(99, inContext: false, at: 101) && !sent.replaces(100, inContext: true, at: 101))
    precondition(!clear.replaces(100, inContext: false, at: 101) && clear.replaces(100, inContext: true, at: 101))
    precondition(sent.replaces(5000, inContext: false, at: 101))

    // News wakes the watch face: a new event, an opening that ends earlier, a calendar that stopped, a sign-out, a sign-in.
    let news = { (new: String?, old: String?, s: String) in WatchMessage.isNews(new, after: old, at: at(s)) }
    let nine = "2026-12-24T14:00:00Z"
    precondition(!news(json, json, nine) && !news(nil, nil, nine))
    precondition(news(nil, json, nine) && news(json, nil, nine))
    precondition(news(json.replacingOccurrences(of: "Intro", with: "Moved"), json, nine))
    precondition(news(json.replacingOccurrences(of: ms("2026-12-24T19:15:00Z"), with: ms("2026-12-24T19:00:00Z")), json, nine))
    precondition(news(json.replacingOccurrences(of: "\"free\":", with: "\"was\":"), json, nine))
    // Not news: a finished event dropped from the list, an opening under way starting later, the week moving on a day.
    let later = json.replacingOccurrences(of: ms("2026-12-24T13:02:00Z"), with: ms("2026-12-24T18:40:00Z"))
      .replacingOccurrences(of: ms("2026-12-24T18:30:00Z"), with: ms("2026-12-24T18:45:00Z"))
      .replacingOccurrences(of: ms("2026-12-31T05:00:00Z"), with: ms("2027-01-01T05:00:00Z"))
      .replacingOccurrences(of: "{\"title\":\"Intro\",\"start\":\(ms("2026-12-24T16:00:00Z")),\"end\":\(ms("2026-12-24T16:30:00Z")),\"allDay\":false,\"booking\":\"b1\"},", with: "")
    precondition(later.contains("Intro") == false && !news(later, json, "2026-12-24T18:40:00Z"))
    print("widget checks passed")
  }
}
