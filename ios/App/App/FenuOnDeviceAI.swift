import Capacitor
import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Apple's on-device language model for onboarding chat. Nothing leaves the iPhone.
///
/// The FoundationModels import is compile-guarded so Xcode SDKs older than iOS 26 still build.
/// Availability comes from the system model at runtime, not from a device list.
/// L6 registers this plugin in NativeBridgeViewController.
@objc(FenuOnDeviceAI)
public class FenuOnDeviceAI: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FenuOnDeviceAI"
    public let jsName = "FenuOnDeviceAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "availability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "respond", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
    ]

    private static let maxPromptCharacters = 4000
    private var running: [String: Task<Void, Never>] = [:]

    /// "available" only when the system model reports it can answer right now.
    static func currentAvailability() -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            if case .available = SystemLanguageModel.default.availability { return "available" }
        }
        #endif
        return "unsupported"
    }

    @objc func availability(_ call: CAPPluginCall) {
        call.resolve(["status": Self.currentAvailability()])
    }

    @objc func respond(_ call: CAPPluginCall) {
        guard let requestId = call.getString("requestId"), !requestId.isEmpty,
              let prompt = call.getString("prompt"), !prompt.isEmpty,
              prompt.count <= Self.maxPromptCharacters else {
            call.reject("Write a shorter message and try again.")
            return
        }
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *), Self.currentAvailability() == "available" {
            start(call, requestId: requestId, prompt: prompt, instructions: call.getString("instructions"))
            return
        }
        #endif
        call.reject("On-device AI is not available on this iPhone.")
    }

    @objc func cancel(_ call: CAPPluginCall) {
        if let requestId = call.getString("requestId") {
            running[requestId]?.cancel()
            running[requestId] = nil
        }
        call.resolve()
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    private func start(_ call: CAPPluginCall, requestId: String, prompt: String, instructions: String?) {
        let task = Task { [weak self] in
            do {
                let session = instructions.map { LanguageModelSession(instructions: $0) } ?? LanguageModelSession()
                var sent = 0
                var latest = ""
                // Each snapshot holds the whole reply so far. Send only the new tail.
                for try await snapshot in session.streamResponse(to: prompt) {
                    latest = snapshot.content
                    if latest.count > sent {
                        let tail = String(latest.dropFirst(sent))
                        sent = latest.count
                        self?.notifyListeners("chunk", data: ["requestId": requestId, "text": tail])
                    }
                }
                self?.running[requestId] = nil
                call.resolve(["text": latest])
            } catch is CancellationError {
                self?.running[requestId] = nil
                call.reject("Stopped.")
            } catch {
                self?.running[requestId] = nil
                call.reject("The on-device model could not answer. Try again.")
            }
        }
        running[requestId] = task
    }
    #endif
}
