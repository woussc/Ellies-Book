import CryptoKit
import Foundation
import Security

enum FenuMcpAdmission: Equatable {
    case allowed
    case unauthorized
    case rateLimited
}

enum FenuMcpHostCheck: Equatable {
    case ok
    case missing
    case forbidden
}

enum FenuMcpResumeAction: Equatable {
    case none
    case bind
    case stop
}

enum FenuMcpAccessGate {
    /// Bearer-token validation runs before the connector rate allowance is consumed.
    static func admission(
        authorization: String?,
        expectedBearer: String,
        tokenExpiresAt: Date,
        now: Date = Date(),
        consumeRateAllowance: () -> Bool
    ) -> FenuMcpAdmission {
        let tokenMatches = constantTimeEquals(authorization ?? "", expectedBearer)
        let unexpired = now < tokenExpiresAt
        let nonempty = expectedBearer != "Bearer " && !expectedBearer.isEmpty
        let accepted = tokenMatches && unexpired && nonempty
        guard accepted else {
            return .unauthorized
        }
        guard consumeRateAllowance() else {
            return .rateLimited
        }
        return .allowed
    }

    static func constantTimeEquals(_ a: String, _ b: String) -> Bool {
        let x = Array(SHA256.hash(data: Data(a.utf8)))
        let y = Array(SHA256.hash(data: Data(b.utf8)))
        var d: UInt8 = 0
        for i in 0..<32 { d |= x[i] ^ y[i] }
        return d == 0
    }

    static func hostCheck(
        _ host: String?,
        port: UInt16,
        allowLan: Bool,
        lanAddress: String?,
        deviceName: String?
    ) -> FenuMcpHostCheck {
        guard let host, !host.isEmpty else { return .missing }
        if host.rangeOfCharacter(from: .whitespacesAndNewlines) != nil { return .forbidden }
        if host.contains("@") || host.contains("/") || host.contains(",") { return .forbidden }
        var normalized = host.lowercased()
        if normalized.hasSuffix(".") { normalized.removeLast() }
        let expectedPort = String(port)
        guard let colon = normalized.lastIndex(of: ":") else { return .forbidden }
        let name = String(normalized[..<colon])
        let givenPort = String(normalized[normalized.index(after: colon)...])
        guard givenPort == expectedPort, !name.isEmpty else { return .forbidden }
        var allowed: Set<String> = ["127.0.0.1", "localhost", "[::1]"]
        if allowLan, let lanAddress, !lanAddress.isEmpty {
            allowed.insert(lanAddress.lowercased())
        }
        if let deviceName {
            let localName = deviceName.lowercased()
            if localName.hasSuffix(".local") { allowed.insert(localName) }
        }
        return allowed.contains(name) ? .ok : .forbidden
    }
}

enum FenuMcpConnectionPolicy {
    static func admit(total: Int, forHost: Int) -> Bool {
        total < 8 && forHost < 4
    }
}

enum FenuMcpTokenIssuer {
    static let lifetime: TimeInterval = 3600

    static func issue(scope: String, now: Date = Date()) throws -> (value: String, scope: String, expiresAt: Date) {
        var bytes = [UInt8](repeating: 0, count: 32)
        let status = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        guard status == errSecSuccess else {
            throw NSError(domain: NSOSStatusErrorDomain, code: Int(status))
        }
        let value = Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return (value, scope, now.addingTimeInterval(lifetime))
    }
}

struct FenuMcpLifecycle: Equatable {
    var shouldRun = false
    var starting = false
    var running = false
    var port = 0
    var token = ""
    var tokenExpiresAt = Date.distantPast

    mutating func markStarting() {
        starting = true
    }

    mutating func markReady(port: Int) {
        starting = false
        shouldRun = true
        running = true
        self.port = port
    }

    mutating func failStart() {
        shouldRun = false
        starting = false
        running = false
        port = 0
        token = ""
        tokenExpiresAt = Date.distantPast
    }

    func resumeAction(now: Date = Date()) -> FenuMcpResumeAction {
        guard shouldRun, !running, !starting else { return .none }
        if token.isEmpty || now >= tokenExpiresAt { return .stop }
        return .bind
    }

    mutating func stop() {
        failStart()
    }

    mutating func rotate(token: String, expiresAt: Date) {
        self.token = token
        self.tokenExpiresAt = expiresAt
    }
}
