import Expo
import ExpoModulesCore
import React

/// Expo starts JavaScript when a scene connects, and iOS can launch a closed app in the background without one.
/// Then lib/background.ts would never run, and iOS would count the wake-up as wasted.
/// https://github.com/expo/expo/issues/52878: delete this module once Expo starts it itself.
public class BackgroundLaunchSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // A scene connects within a fraction of a second when there is one; one that comes later shows its screen in the same JavaScript.
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
      guard let factory = (UIApplication.shared.delegate as? ExpoReactNativeFactoryProvider)?.reactNativeFactory else { return }
      // Does nothing when JavaScript is already running.
      factory.rootViewFactory.initializeReactHost(
        launchOptions: nil,
        bundleConfiguration: factory.bundleConfiguration,
        devMenuConfiguration: factory.devMenuConfiguration ?? .default() ?? RCTDevMenuConfiguration())
    }
    return false
  }
}
