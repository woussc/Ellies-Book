import ActivityKit
import AppIntents
import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        if #available(iOS 17.0, *) {
            FenuAppShortcuts.updateAppShortcutParameters()
        }
        FenuRetiredLiveActivityCleanup.endRetiredLiveActivitiesOnceOnLaunch()
        return true
    }

    /// Custom-scheme URLs, including `fenu://add-spend` from the Left to spend widget, go to
    /// Capacitor. Its App plugin raises `appUrlOpen` in JS, which opens quick add. Every other
    /// `fenu://` URL takes the same path, so nothing is swallowed here.
    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        FenuMcpServer.shared.pauseForBackground()
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        FenuMcpServer.shared.resumeIfNeeded()
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// Live Activities are retired: nothing starts or updates them.
/// If an earlier TestFlight build left one showing, launch ends it immediately.
/// ActivityKit can only find those leftover activities through the original
/// attributes type, so `FenuActivityAttributes` stays for this cleanup.
enum FenuRetiredLiveActivityCleanup {
    static func endRetiredLiveActivitiesOnceOnLaunch() {
        guard #available(iOS 16.1, *) else { return }
        Task {
            for activity in Activity<FenuActivityAttributes>.activities {
                await activity.end(dismissalPolicy: .immediate)
            }
        }
    }
}
