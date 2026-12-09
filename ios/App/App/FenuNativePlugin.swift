import ActivityKit
import Capacitor
import Foundation
import Security
import UIKit
import UserNotifications
import WidgetKit

private enum FenuKeychain {
    static let service = "com.woussc.elliesbook.ai-providers"

    static func save(_ secret: String, account: String) throws {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var item = query
        item[kSecValueData as String] = Data(secret.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    }

    static func read(account: String) throws -> String? {
        var query = baseQuery(account: account)
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
        return String(data: data, encoding: .utf8)
    }

    static func delete(account: String) {
        SecItemDelete(baseQuery(account: account) as CFDictionary)
    }

    private static func baseQuery(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}

@objc(FenuNativePlugin)
public class FenuNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FenuNativePlugin"
    public let jsName = "FenuNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
    ]

    @objc func saveSecret(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty,
              let secret = call.getString("secret"), !secret.isEmpty else {
            call.reject("A connection id and key are required.")
            return
        }
        do {
            try FenuKeychain.save(secret, account: id)
            call.resolve()
        } catch {
            call.reject("Could not save the connection key in the Keychain.", nil, error)
        }
    }

    @objc func deleteSecret(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            call.reject("A connection id is required.")
            return
        }
        FenuKeychain.delete(account: id)
        call.resolve()
    }

    @objc func request(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString),
              let body = call.getString("body"),
              let secretId = call.getString("secretId"),
              let authHeader = call.getString("authHeader") else {
            call.reject("The provider request is incomplete.")
            return
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 45
        request.httpBody = Data(body.utf8)
        let headers = call.getObject("headers") ?? [:]
        for (key, value) in headers {
            if let text = value as? String { request.setValue(text, forHTTPHeaderField: key) }
        }
        if let secret = try? FenuKeychain.read(account: secretId), !secret.isEmpty {
            request.setValue((call.getString("authPrefix") ?? "") + secret, forHTTPHeaderField: authHeader)
        }

        URLSession.shared.dataTask(with: request) { data, response, error in
            if let error {
                call.reject("Could not reach this provider.", nil, error)
                return
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            call.resolve(["status": status, "body": text])
        }.resume()
    }

    @objc func setBadge(_ call: CAPPluginCall) {
        let count = max(0, call.getInt("count") ?? 0)
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.badge]) { granted, error in
            if let error {
                call.reject("Could not ask for badge permission.", nil, error)
                return
            }
            if #available(iOS 16.0, *) {
                Task {
                    do {
                        try await center.setBadgeCount(count)
                        call.resolve(["granted": granted])
                    } catch {
                        call.reject("Could not update the app badge.", nil, error)
                    }
                }
            } else {
                DispatchQueue.main.async {
                    UIApplication.shared.applicationIconBadgeNumber = count
                    call.resolve(["granted": granted])
                }
            }
        }
    }

    @objc func syncSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let data = json.data(using: .utf8),
              let snapshot = FenuWidgetSnapshot.decode(json: json) else {
            call.reject("A valid budget snapshot is required.")
            return
        }
        UserDefaults(suiteName: FenuWidgetStore.appGroup)?.set(json, forKey: FenuWidgetStore.snapshotKey)
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuHomeWidget")
        if #available(iOS 16.1, *) {
            let state = snapshot.state
            Task {
                for activity in Activity<FenuActivityAttributes>.activities {
                    await activity.update(using: state)
                }
            }
        }
        _ = data
        call.resolve()
    }

    @objc func startLiveActivity(_ call: CAPPluginCall) {
        guard #available(iOS 16.1, *) else {
            call.reject("Live Activities need iOS 16.1 or later.")
            return
        }
        guard let json = call.getString("json"), let snapshot = FenuWidgetSnapshot.decode(json: json) else {
            call.reject("A valid budget snapshot is required.")
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            call.reject("Live Activities are turned off for this app in Settings.")
            return
        }
        let attributes = FenuActivityAttributes(bookName: snapshot.bookName, period: snapshot.period, currency: snapshot.currency)
        let state = snapshot.state
        Task {
            do {
                var updatedId: String?
                for activity in Activity<FenuActivityAttributes>.activities {
                    let current = activity.attributes
                    if current.bookName == attributes.bookName && current.period == attributes.period && current.currency == attributes.currency {
                        await activity.update(using: state)
                        updatedId = activity.id
                    } else {
                        await activity.end(dismissalPolicy: .immediate)
                    }
                }
                if let updatedId {
                    call.resolve(["id": updatedId, "updated": true])
                } else {
                    let activity = try Activity<FenuActivityAttributes>.request(attributes: attributes, contentState: state, pushType: nil)
                    call.resolve(["id": activity.id, "updated": false])
                }
            } catch {
                call.reject("Could not start the Live Activity.", nil, error)
            }
        }
    }

    @objc func stopLiveActivity(_ call: CAPPluginCall) {
        guard #available(iOS 16.1, *) else {
            call.resolve(["stopped": false])
            return
        }
        Task {
            for activity in Activity<FenuActivityAttributes>.activities {
                await activity.end(dismissalPolicy: .immediate)
            }
            call.resolve(["stopped": true])
        }
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        var liveActivities = false
        if #available(iOS 16.1, *) {
            liveActivities = ActivityAuthorizationInfo().areActivitiesEnabled
        }
        call.resolve([
            "secureKeychain": true,
            "widgets": true,
            "badge": true,
            "liveActivities": liveActivities,
            "adaptiveWideLayout": true,
        ])
    }
}
