import EventKit
import ExpoModulesCore
import UIKit

/// What expo-calendar leaves out: the invite UID (it tells apart copies of one meeting)
/// and a signal when a calendar changes.
public class DeviceCalendarModule: Module {
  // Kept alive: iOS reports changes only to an app that holds a store.
  private lazy var store = EKEventStore()
  private var observer: NSObjectProtocol?
  private var hasRead = false

  public func definition() -> ModuleDefinition {
    Name("DeviceCalendar")
    Events("onChange")

    OnStartObserving {
      _ = self.store
      self.observer = NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: nil, queue: nil) { [weak self] _ in
        self?.sendEvent("onChange")
      }
    }

    OnStopObserving {
      self.observer.map(NotificationCenter.default.removeObserver)
      self.observer = nil
    }

    /// Now and then iOS still says "not determined" to the store that asked, just after someone
    /// allows access. Asking through a new one corrects that, with no second prompt. The property
    /// keeps the new store alive; iOS drops the question if its store goes away.
    AsyncFunction("confirmAccess") { (promise: Promise) in
      guard #available(iOS 17.0, *) else { return promise.resolve() }
      self.store = EKEventStore()
      self.store.requestFullAccessToEvents { _, _ in promise.resolve() }
    }

    /// Asks iOS to fetch newer events from the accounts behind the calendars; onChange follows if there are any.
    AsyncFunction("refreshSources") {
      self.store.refreshSourcesIfNecessary()
    }

    /// Whether iOS lets the app update in the background: Background App Refresh is on and Low Power Mode is off.
    AsyncFunction("canUpdateInBackground") { () -> Bool in
      UIApplication.shared.backgroundRefreshStatus == .available && !ProcessInfo.processInfo.isLowPowerModeEnabled
    }.runOnQueue(.main)

    /// Busy events between two times (ms), oldest first, repeats included.
    AsyncFunction("listEvents") { (calendarIds: [String], start: Double, end: Double) -> [[String: Any?]] in
      if !self.hasRead {
        self.store.reset()  // a store made before permission was given stays empty
        self.hasRead = true
      }
      let calendars = self.store.calendars(for: .event).filter { calendarIds.contains($0.calendarIdentifier) }
      // An empty list would mean every calendar, and no events would clear the ones TimeIQ already has.
      guard !calendars.isEmpty else { throw CalendarsUnavailable() }
      let range = self.store.predicateForEvents(
        withStart: Date(timeIntervalSince1970: start / 1000), end: Date(timeIntervalSince1970: end / 1000), calendars: calendars)
      return self.store.events(matching: range)
        .filter(Self.isBusy)
        .sorted { $0.startDate < $1.startDate }
        .map(Self.record)
    }
  }

  private final class CalendarsUnavailable: Exception, @unchecked Sendable {
    override var reason: String { "The chosen calendars can't be read right now" }
  }

  private static func isBusy(_ event: EKEvent) -> Bool {
    if event.availability == .free || event.status == .canceled { return false }
    let me = event.hasAttendees ? event.attendees?.first { $0.isCurrentUser } : nil
    return me?.participantStatus != .declined
  }

  private static func record(_ event: EKEvent) -> [String: Any?] {
    // An all-day event has dates, so it goes out as midnight UTC of its first day and of the day after its last.
    let start = event.isAllDay ? utcMidnight(event.startDate) : event.startDate!
    let end = event.isAllDay ? utcMidnight(event.endDate.addingTimeInterval(-1)).addingTimeInterval(86400) : event.endDate!
    // A changed repeat of a series carries "/RID=…" after the series' UID.
    let uid = event.calendarItemExternalIdentifier?.components(separatedBy: "/RID=").first
    return [
      "uid": uid.map(clip),
      "title": event.title.map(clip),
      "start": start.timeIntervalSince1970 * 1000,
      "end": end.timeIntervalSince1970 * 1000,
      "allDay": event.isAllDay,
      "texts": [event.url?.absoluteString, event.location, event.notes].compactMap { $0 },
    ]
  }

  private static func utcMidnight(_ date: Date) -> Date {
    let day = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
    var utc = Calendar(identifier: .gregorian)
    utc.timeZone = TimeZone(identifier: "UTC")!
    return utc.date(from: day)!
  }

  /// The API takes 500 characters; cut between code points so none is split.
  private static func clip(_ text: String) -> String {
    String(String.UnicodeScalarView(text.unicodeScalars.prefix(500)))
  }
}
