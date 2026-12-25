import WatchConnectivity

/// The file the app saves for the widgets, Siri and the watch.
enum SnapshotFile {
  static var url: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.app.timeiq")?.appendingPathComponent("widget-snapshot.json")
  }
}

/// Keeps the paired Apple Watch on the widgets' snapshot, never the session token. It always sends what the file says
/// at that moment, and no file clears the watch. So a sign-out while the watch is off, out of reach or being set up
/// still gets there: iOS holds the latest application context until the watch can take it.
final class WatchLink: NSObject, WCSessionDelegate {
  static let shared = WatchLink()
  private static let wokenKey = "watchWokenAt"

  /// News that came before the session was ready.
  private var waiting = false

  func start() {
    guard WCSession.isSupported() else { return } // iPad
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  /// The face is woken for news, and otherwise every six hours so it doesn't run out of date on a quiet day.
  func snapshotChanged(from old: String?, to new: String?) {
    let quiet = Date().timeIntervalSince1970 - UserDefaults.standard.double(forKey: Self.wokenKey) > 6 * 3600
    send(waking: WatchMessage.isNews(new, after: old, at: Date()) || (quiet && new != nil))
  }

  /// What the watch should have now, or nil when that can't be told.
  private var current: [String: Any]? {
    guard let file = SnapshotFile.url else { return nil }
    let snapshot = try? String(contentsOf: file, encoding: .utf8)
    // There but unreadable, before the phone's first unlock: that isn't a sign-out.
    if snapshot == nil, FileManager.default.fileExists(atPath: file.path) { return nil }
    return WatchMessage(snapshot: snapshot).dictionary
  }

  private func send(waking: Bool = false) {
    DispatchQueue.main.async { [self] in
      guard WCSession.isSupported() else { return }
      let session = WCSession.default
      waiting = waiting || waking
      guard session.activationState == .activated, let message = current else { return }
      // Reaches the watch when iOS sees fit, and wakes the watch app for it.
      try? session.updateApplicationContext(message)
      // With TimeIQ on the watch face, news also takes the fast lane: 50 a day, then an ordinary transfer.
      let hurry = waiting && session.isComplicationEnabled
      waiting = false
      guard hurry else { return }
      session.outstandingUserInfoTransfers.forEach { $0.cancel() }
      session.transferCurrentComplicationUserInfo(message)
      UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: Self.wokenKey)
    }
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { send() }
  /// The watch app was just installed, or another watch paired.
  func sessionWatchStateDidChange(_ session: WCSession) { send() }
  /// The opened watch app asks for the latest, which starts this app in the background if need be. It is the second
  /// chance for a clear that iOS refused to queue, as it does while it thinks the watch app isn't installed.
  func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
    DispatchQueue.main.async { replyHandler(self.current ?? [:]) }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  /// Switched to another watch: activating again sends it the current snapshot.
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}
