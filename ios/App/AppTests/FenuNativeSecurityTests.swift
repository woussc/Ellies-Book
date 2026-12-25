import Foundation
import Network
import XCTest

final class FenuNativeSecurityTests: XCTestCase {
    func testRepeatedUnauthenticatedRequestsDoNotBurnRateAllowance() {
        let window = RecordingRateWindow(limit: 60)
        let expiresAt = Date().addingTimeInterval(60 * 60)
        let token = "valid-connector-token"

        for _ in 0..<80 {
            let missing = FenuMcpAccessGate.admission(
                authorization: nil,
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            )
            XCTAssertEqual(missing, .unauthorized)

            let wrong = FenuMcpAccessGate.admission(
                authorization: "Bearer not-the-token",
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            )
            XCTAssertEqual(wrong, .unauthorized)
        }

        XCTAssertEqual(window.consumedCount, 0, "Unauthenticated requests must not consume the connector rate allowance")

        let allowed = FenuMcpAccessGate.admission(
            authorization: "Bearer \(token)",
            expectedBearer: "Bearer \(token)",
            tokenExpiresAt: expiresAt,
            consumeRateAllowance: window.consumeRateAllowance
        )
        XCTAssertEqual(allowed, .allowed)
        XCTAssertEqual(window.consumedCount, 1)
    }

    func testAuthenticatedRequestsStillHitTheRateLimit() {
        let window = RecordingRateWindow(limit: 2)
        let expiresAt = Date().addingTimeInterval(60 * 60)
        let token = "valid-connector-token"

        XCTAssertEqual(
            FenuMcpAccessGate.admission(
                authorization: "Bearer \(token)",
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            ),
            .allowed
        )
        XCTAssertEqual(
            FenuMcpAccessGate.admission(
                authorization: "Bearer \(token)",
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            ),
            .allowed
        )
        XCTAssertEqual(
            FenuMcpAccessGate.admission(
                authorization: "Bearer \(token)",
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            ),
            .rateLimited
        )
        XCTAssertEqual(
            FenuMcpAccessGate.admission(
                authorization: nil,
                expectedBearer: "Bearer \(token)",
                tokenExpiresAt: expiresAt,
                consumeRateAllowance: window.consumeRateAllowance
            ),
            .unauthorized
        )
    }

    func testRedirectResponseIsNotFollowedAndFailsClosed() async throws {
        let server = try RedirectProbeServer()
        defer { server.stop() }

        var request = URLRequest(url: server.startURL)
        request.httpMethod = "POST"
        request.httpBody = Data("receipt".utf8)

        do {
            let result = try await FenuDirectSession.boundedResponse(for: request)
            XCTFail("A 3xx redirect must fail closed instead of resolving as success; got status \(result.status) body \(String(data: result.body, encoding: .utf8) ?? "")")
        } catch {
            let nsError = error as NSError
            XCTAssertEqual(nsError.domain, "FenuNativePlugin")
            XCTAssertEqual(nsError.code, 4)
        }

        XCTAssertEqual(server.requestedPaths, ["/start"], "The redirect destination must not be requested")
        XCTAssertFalse(server.requestedPaths.contains("/dest"))
    }

    func testConstantTimeEqualsAcceptsEqualRejectsDifferentLengthAndByte() {
        XCTAssertTrue(FenuMcpAccessGate.constantTimeEquals("Bearer same-token", "Bearer same-token"))
        XCTAssertFalse(FenuMcpAccessGate.constantTimeEquals("Bearer same-token", "Bearer other-token"))
        XCTAssertFalse(FenuMcpAccessGate.constantTimeEquals("short", "much-longer-value"))
    }

    func testAdmissionRejectsExpiredEvenWithCorrectToken() {
        let window = RecordingRateWindow(limit: 60)
        let token = "valid-connector-token"
        let expired = FenuMcpAccessGate.admission(
            authorization: "Bearer \(token)",
            expectedBearer: "Bearer \(token)",
            tokenExpiresAt: Date().addingTimeInterval(-1),
            consumeRateAllowance: window.consumeRateAllowance
        )
        XCTAssertEqual(expired, .unauthorized)
        XCTAssertEqual(window.consumedCount, 0)
        let empty = FenuMcpAccessGate.admission(
            authorization: "Bearer ",
            expectedBearer: "Bearer ",
            tokenExpiresAt: Date().addingTimeInterval(60),
            consumeRateAllowance: window.consumeRateAllowance
        )
        XCTAssertEqual(empty, .unauthorized)
    }

    func testHostCheckAllowsLoopbackAlways() {
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("127.0.0.1:8765", port: 8765, allowLan: false, lanAddress: "192.168.1.8", deviceName: nil), .ok)
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("localhost:8765", port: 8765, allowLan: false, lanAddress: nil, deviceName: nil), .ok)
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("[::1]:8765", port: 8765, allowLan: false, lanAddress: nil, deviceName: nil), .ok)
    }

    func testHostCheckRejectsLanIPInDeviceOnlyMode() {
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("192.168.1.8:8765", port: 8765, allowLan: false, lanAddress: "192.168.1.8", deviceName: nil), .forbidden)
    }

    func testHostCheckAllowsLanIPInLanMode() {
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("192.168.1.8:8765", port: 8765, allowLan: true, lanAddress: "192.168.1.8", deviceName: nil), .ok)
    }

    func testHostCheckRejectsMissingWith400Semantics() {
        XCTAssertEqual(FenuMcpAccessGate.hostCheck(nil, port: 8765, allowLan: true, lanAddress: "192.168.1.8", deviceName: nil), .missing)
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("", port: 8765, allowLan: false, lanAddress: nil, deviceName: nil), .missing)
    }

    func testHostCheckRejectsEvilHostAndWrongPort() {
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("evil.example:8765", port: 8765, allowLan: true, lanAddress: "192.168.1.8", deviceName: nil), .forbidden)
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("127.0.0.1:9999", port: 8765, allowLan: false, lanAddress: nil, deviceName: nil), .forbidden)
        XCTAssertEqual(FenuMcpAccessGate.hostCheck("127.0.0.1:8765,evil", port: 8765, allowLan: false, lanAddress: nil, deviceName: nil), .forbidden)
    }

    func testConnectionPolicyCapsAtEightAndFourPerHost() {
        XCTAssertTrue(FenuMcpConnectionPolicy.admit(total: 7, forHost: 3))
        XCTAssertFalse(FenuMcpConnectionPolicy.admit(total: 8, forHost: 1))
        XCTAssertFalse(FenuMcpConnectionPolicy.admit(total: 3, forHost: 4))
    }

    func testTokenIs32BytesAndEachIssueDiffers() throws {
        let first = try FenuMcpTokenIssuer.issue(scope: "read")
        let second = try FenuMcpTokenIssuer.issue(scope: "read")
        XCTAssertNotEqual(first.value, second.value)
        let decoded = Data(base64Encoded: first.value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/") + "==")
        XCTAssertEqual(decoded?.count, 32)
    }

    func testTokenLifetimeIsOneHour() throws {
        let now = Date()
        let issued = try FenuMcpTokenIssuer.issue(scope: "propose", now: now)
        XCTAssertEqual(issued.expiresAt.timeIntervalSince(now), 3600, accuracy: 0.5)
        XCTAssertEqual(FenuMcpTokenIssuer.lifetime, 3600)
    }

    func testFailedStartClearsShouldRunAndToken() {
        var life = FenuMcpLifecycle()
        life.markStarting()
        life.token = "secret"
        life.tokenExpiresAt = Date().addingTimeInterval(3600)
        life.failStart()
        XCTAssertFalse(life.shouldRun)
        XCTAssertFalse(life.starting)
        XCTAssertFalse(life.running)
        XCTAssertEqual(life.token, "")
        XCTAssertEqual(life.port, 0)
    }

    func testResumeDoesNothingAfterFailedStart() {
        var life = FenuMcpLifecycle()
        life.failStart()
        XCTAssertEqual(life.resumeAction(), .none)
    }

    func testResumeAfterExpiryStops() {
        var life = FenuMcpLifecycle()
        life.markReady(port: 8765)
        life.running = false
        life.token = "abc"
        life.tokenExpiresAt = Date().addingTimeInterval(-5)
        XCTAssertEqual(life.resumeAction(), .stop)
    }

    func testRotateInvalidatesOldToken() {
        var life = FenuMcpLifecycle()
        life.markReady(port: 8765)
        life.token = "old-token"
        life.rotate(token: "new-token", expiresAt: Date().addingTimeInterval(3600))
        XCTAssertEqual(life.token, "new-token")
        XCTAssertNotEqual(life.token, "old-token")
        XCTAssertFalse(FenuMcpAccessGate.constantTimeEquals("Bearer old-token", "Bearer \(life.token)"))
    }

    func testValidateRejectsUnsafeAiRequests() {
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "http://api.x.ai", method: "POST", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://u:p@h", method: "POST", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "file:///tmp/x", method: "POST", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "DELETE", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "POST", headers: ["Host": "evil"], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "POST", headers: ["Cookie": "a=b"], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "POST", headers: ["content-type": 12], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "POST", headers: ["authorization": "Bearer a\r\nb"], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "https://api.x.ai/v1", method: "POST", headers: [:], body: String(repeating: "a", count: 1_048_577)))
    }

    func testValidateAcceptsLocalHttpAndAnthropicHeaders() throws {
        XCTAssertNoThrow(try FenuAIRequestPolicy.validate(url: "http://192.168.1.5:11434", method: "POST", headers: ["content-type": "application/json"], body: "{}"))
        XCTAssertNoThrow(try FenuAIRequestPolicy.validate(url: "http://localhost", method: "POST", headers: [:], body: "{}"))
        XCTAssertNoThrow(try FenuAIRequestPolicy.validate(url: "http://[::1]", method: "POST", headers: [:], body: "{}"))
        XCTAssertNoThrow(try FenuAIRequestPolicy.validate(url: "https://x.local", method: "POST", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "http://10.0.0.999", method: "POST", headers: [:], body: "{}"))
        XCTAssertThrowsError(try FenuAIRequestPolicy.validate(url: "http://172.32.0.1", method: "POST", headers: [:], body: "{}"))
        XCTAssertNoThrow(try FenuAIRequestPolicy.validate(
            url: "https://api.anthropic.com/v1/messages",
            method: "POST",
            headers: ["content-type": "application/json", "x-api-key": "k", "anthropic-version": "2023-06-01"],
            body: "{}"
        ))
    }

    func testDescribeMapsProviderFailuresWithoutLeakingUrls() {
        let cases: [(Error, String)] = [
            (URLError(.timedOut), "AI_TIMEOUT"),
            (URLError(.notConnectedToInternet), "AI_OFFLINE"),
            (URLError(.cannotFindHost), "AI_HOST_NOT_FOUND"),
            (URLError(.cannotConnectToHost), "AI_CANNOT_CONNECT"),
            (URLError(.serverCertificateUntrusted), "AI_TLS"),
            (URLError(.cancelled), "AI_CANCELLED"),
            (NSError(domain: "FenuNativePlugin", code: 3), "AI_RESPONSE_TOO_LARGE"),
            (NSError(domain: "FenuNativePlugin", code: 4), "AI_REDIRECT"),
            (NSError(domain: "Other", code: 1), "AI_FAILED"),
        ]
        for (error, code) in cases {
            let described = FenuAIRequestPolicy.describe(error)
            XCTAssertEqual(described.code, code)
            XCTAssertFalse(described.message.lowercased().contains("http"))
        }
    }

    func testSuccessfulProviderResponseStillResolves() async throws {
        let server = try RedirectProbeServer()
        defer { server.stop() }

        var request = URLRequest(url: server.successURL)
        request.httpMethod = "POST"
        let result = try await FenuDirectSession.boundedResponse(for: request)
        XCTAssertEqual(result.status, 200)
        XCTAssertEqual(String(data: result.body, encoding: .utf8), "PROVIDER-OK")
    }
}

private final class RecordingRateWindow {
    private let limit: Int
    private var requestTimes: [Date] = []
    private(set) var consumedCount = 0

    init(limit: Int) {
        self.limit = limit
    }

    func consumeRateAllowance() -> Bool {
        consumedCount += 1
        let cutoff = Date().addingTimeInterval(-60)
        requestTimes = requestTimes.filter { $0 > cutoff }
        guard requestTimes.count < limit else { return false }
        requestTimes.append(Date())
        return true
    }
}

private final class RedirectProbeServer {
    private(set) var startURL = URL(string: "http://127.0.0.1/start")!
    private(set) var successURL = URL(string: "http://127.0.0.1/ok")!
    private var destURL = URL(string: "http://127.0.0.1/dest")!
    private let listener: NWListener
    private let queue = DispatchQueue(label: "fenu.redirect.probe")
    private let lock = NSLock()
    private var paths: [String] = []

    var requestedPaths: [String] {
        lock.lock()
        defer { lock.unlock() }
        return paths
    }

    init() throws {
        let listener = try NWListener(using: .tcp, on: .any)
        self.listener = listener
        let ready = DispatchSemaphore(value: 0)
        var startError: Error?
        listener.stateUpdateHandler = { state in
            switch state {
            case .ready:
                ready.signal()
            case .failed(let error):
                startError = error
                ready.signal()
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }
        listener.start(queue: queue)
        guard ready.wait(timeout: .now() + 5) == .success else {
            throw NSError(domain: "FenuNativeSecurityTests", code: 1, userInfo: [NSLocalizedDescriptionKey: "The redirect probe server did not start."])
        }
        if let startError { throw startError }
        guard let port = listener.port?.rawValue else {
            throw NSError(domain: "FenuNativeSecurityTests", code: 2, userInfo: [NSLocalizedDescriptionKey: "The redirect probe server has no port."])
        }
        startURL = URL(string: "http://127.0.0.1:\(port)/start")!
        successURL = URL(string: "http://127.0.0.1:\(port)/ok")!
        destURL = URL(string: "http://127.0.0.1:\(port)/dest")!
    }

    func stop() {
        listener.cancel()
    }

    private func handle(_ connection: NWConnection) {
        connection.start(queue: queue)
        connection.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] data, _, _, _ in
            guard let self, let data, let request = String(data: data, encoding: .utf8) else {
                connection.cancel()
                return
            }
            let path = Self.path(from: request)
            self.lock.lock()
            self.paths.append(path)
            self.lock.unlock()

            let response: String
            switch path {
            case "/start":
                response = "HTTP/1.1 302 Found\r\nLocation: \(self.destURL.absoluteString)\r\nContent-Length: 13\r\nConnection: close\r\n\r\nredirect-body"
            case "/dest":
                response = "HTTP/1.1 200 OK\r\nContent-Length: 19\r\nConnection: close\r\n\r\nDESTINATION-REACHED"
            case "/ok":
                response = "HTTP/1.1 200 OK\r\nContent-Length: 11\r\nConnection: close\r\n\r\nPROVIDER-OK"
            default:
                response = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            }
            connection.send(content: Data(response.utf8), completion: .contentProcessed { _ in
                connection.cancel()
            })
        }
    }

    private static func path(from request: String) -> String {
        let first = request.split(separator: "\r\n", maxSplits: 1, omittingEmptySubsequences: false).first ?? ""
        let parts = first.split(separator: " ")
        guard parts.count >= 2 else { return "/" }
        return String(parts[1])
    }
}
