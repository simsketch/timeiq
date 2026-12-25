import SwiftUI
import WatchConnectivity
import WidgetKit

/// Takes the snapshot the phone sends (modules/widget-snapshot/ios/WatchLink.swift) and keeps it in the watch's own
/// group folder, where the complications and Siri read it through Agenda.load(), as the phone's widgets do.
@MainActor
final class PhoneLink: NSObject, ObservableObject {
  static let shared = PhoneLink()
  @Published private(set) var agenda = Agenda.load()

  private let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Agenda.group)
  private var lastFile: URL? { folder?.appendingPathComponent("last-message") }

  func start() {
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  /// Woken in the background for a delivery: stay up until it is all here.
  func finishReceiving() async {
    for _ in 0..<50 where WCSession.default.activationState != .activated || WCSession.default.hasContentPending {
      try? await Task.sleep(for: .milliseconds(200))
    }
  }

  /// Gets the phone's latest word once the app is open and the phone in reach, whichever comes last.
  /// Never in the background, where every delivery would ask for another.
  func ask() {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable, WKApplication.shared().applicationState == .active else { return }
    session.sendMessage(["ask": true], replyHandler: { reply in
      let message = WatchMessage(reply)
      Task { @MainActor in self.take(message, inContext: true) }
    })
  }

  private func take(_ message: WatchMessage?, inContext: Bool = false) {
    guard let message, let folder, let lastFile else { return }
    let last = (try? String(contentsOf: lastFile, encoding: .utf8)).flatMap(Double.init) ?? 0
    guard message.replaces(last, inContext: inContext, at: Date.now.timeIntervalSince1970) else { return }
    let file = folder.appendingPathComponent(Agenda.file)
    do {
      if let snapshot = message.snapshot {
        // Readable while the watch is locked, for the complications.
        try Data(snapshot.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      } else if FileManager.default.fileExists(atPath: file.path) {
        try FileManager.default.removeItem(at: file)
      }
      try Data(String(message.sent).utf8).write(to: lastFile, options: .atomic)
    } catch {
      return // not counted as taken, so the next start tries the context again
    }
    agenda = .load()
    WidgetCenter.shared.reloadAllTimelines()
  }
}

extension PhoneLink: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    let message = WatchMessage(session.receivedApplicationContext)
    Task { @MainActor in
      take(message)
      ask()
    }
  }

  nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
    Task { @MainActor in ask() }
  }

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    let message = WatchMessage(context)
    Task { @MainActor in take(message, inContext: true) }
  }

  nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
    let message = WatchMessage(userInfo)
    Task { @MainActor in take(message) }
  }
}
