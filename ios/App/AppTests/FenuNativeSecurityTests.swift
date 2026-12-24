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
