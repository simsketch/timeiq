import AppIntents

// Compiled into the iPhone app and the watch app themselves: Siri only finds App Shortcuts there.

struct NextFreeHourIntent: AppIntent {
  static let title: LocalizedStringResource = "What's my next free hour?"
  static let description = IntentDescription("Says when you next have an hour free, from your calendars and working hours.")

  func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
    let answer = Agenda.nextFreeHour(.load(), at: .now)
    return .result(value: answer, dialog: "\(answer)")
  }
}

// The share sheet is on the phone.
#if os(iOS)
struct ShareAvailabilityIntent: AppIntent {
  static let title: LocalizedStringResource = "Share my availability"
  static let description = IntentDescription("Opens your open times as text and an image, ready to send.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    // Kept until the app's JavaScript asks for it, which on a cold start is after this runs. See modules/widget-snapshot.
    // The time makes each request a new address, so asking again reopens the sheet.
    UserDefaults.standard.set("/availability?share=\(Int(Date.now.timeIntervalSince1970))", forKey: "intentLink")
    NotificationCenter.default.post(name: Notification.Name("intentLink"), object: nil)
    return .result()
  }
}
#endif

struct TimeIQShortcuts: AppShortcutsProvider {
  // Apple requires the app's name in every phrase.
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: NextFreeHourIntent(),
      phrases: [
        "What's my next free hour in \(.applicationName)",
        "What's my next free hour on \(.applicationName)",
        "When am I free in \(.applicationName)",
        "Ask \(.applicationName) for my next free hour",
        "Next free hour in \(.applicationName)",
      ],
      shortTitle: "Next free hour",
      systemImageName: "clock"
    )
    #if os(iOS)
    AppShortcut(
      intent: ShareAvailabilityIntent(),
      phrases: [
        "Share my availability with \(.applicationName)",
        "Share my availability in \(.applicationName)",
        "Share my \(.applicationName) availability",
        "Send my open times with \(.applicationName)",
      ],
      shortTitle: "Share availability",
      systemImageName: "square.and.arrow.up"
    )
    #endif
  }
}
