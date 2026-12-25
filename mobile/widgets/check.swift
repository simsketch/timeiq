// Checks Agenda.swift on a Mac, no simulator needed (from mobile/):
//   swiftc -parse-as-library widgets/Agenda.swift widgets/check.swift -o /tmp/widget-check && /tmp/widget-check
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

    // A day after the save nothing is claimed, and the timeline ends on that moment.
    let expiry = at("2026-12-25T13:02:00Z")
    precondition(!a.isStale(at: expiry - 1) && a.isStale(at: expiry) && a.nextFree(at: expiry) == nil)
    let moments = a.moments(from: at("2026-12-24T14:00:00Z"))
    precondition(moments.last == expiry && moments == moments.sorted() && moments.contains(at("2026-12-25T05:00:00Z")))
    precondition(a.moments(from: expiry + 60) == [expiry + 60])

    // Siri: only openings of a full hour count, and an answer it can't know is never made up.
    same(Agenda.nextFreeHour(a, at: at("2026-12-24T13:30:00Z")), "Your next free hour is tomorrow at 10:00 AM. You're free until 12:00 PM.")
    same(Agenda.nextFreeHour(a, at: at("2026-12-24T15:30:00Z")), "Your next free hour is tomorrow at 10:00 AM. You're free until 12:00 PM. As of 8:02 AM.")
    same(Agenda.nextFreeHour(a, at: expiry), "TimeIQ last updated Thu, Dec 24 at 8:02 AM, so I can't tell. Open the app to refresh it.")
    same(Agenda.nextFreeHour(nil, at: expiry), "Open TimeIQ and sign in, then ask again.")
    a.free = []
    same(Agenda.nextFreeHour(a, at: a.savedAt), "You have no free hour through Wed, Dec 30.")
    a.free = nil
    same(Agenda.nextFreeHour(a, at: a.savedAt), "One of your calendars stopped syncing, so I can't tell when you're free. Open TimeIQ to fix it.")

    same(a.range(at("2026-12-24T18:30:00Z"), at("2026-12-24T20:00:00Z")), "1:30 – 3:00 PM")
    same(a.range(at("2026-12-25T03:30:00Z"), at("2026-12-25T05:00:00Z")), "10:30 PM – 12:00 AM")

    same(a.asOf(at("2026-12-25T12:00:00Z")), "As of Thu 8:02 AM")

    // The account's zone, not the phone's; and the region's clock.
    a.zone = "Europe/London"
    Agenda.locale = Locale(identifier: "en_GB")
    same(a.time(a.savedAt), "13:02")
    precondition(a.zoneNote(at: a.savedAt) == "London")
    print("widget checks passed")
  }
}
