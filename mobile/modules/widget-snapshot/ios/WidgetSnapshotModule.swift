import ExpoModulesCore
import WidgetKit

public class WidgetSnapshotModule: Module {
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("WidgetSnapshot")
    Events("onLink")

    OnCreate { WatchLink.shared.start() }

    // The file and its format are read by widgets/Agenda.swift. nil deletes it.
    Function("write") { (json: String?) in
      guard let file = SnapshotFile.url else { return }
      let old = try? String(contentsOf: file, encoding: .utf8)
      // Also when the write fails: the watch gets what the file then says.
      defer { WatchLink.shared.snapshotChanged(from: old, to: json) }
      if let json {
        // Readable while the phone is locked, for the Lock Screen widgets.
        try Data(json.utf8).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      } else if FileManager.default.fileExists(atPath: file.path) {
        try FileManager.default.removeItem(at: file)
      }
      WidgetCenter.shared.reloadAllTimelines()
    }

    // The screen a Siri request asked for (widgets/Shortcuts.swift), handed over once.
    Function("takeLink") { () -> String? in
      let link = UserDefaults.standard.string(forKey: "intentLink")
      UserDefaults.standard.removeObject(forKey: "intentLink")
      return link
    }

    OnStartObserving { [weak self] in
      self?.observer = NotificationCenter.default.addObserver(forName: Notification.Name("intentLink"), object: nil, queue: .main) { _ in
        self?.sendEvent("onLink")
      }
    }

    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }
  }
}
