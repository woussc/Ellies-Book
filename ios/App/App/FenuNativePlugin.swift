import ActivityKit
import Capacitor
import Darwin
import Foundation
import Network
import Security
import UIKit
import UniformTypeIdentifiers
import UserNotifications
import WidgetKit

private struct FenuMcpToken {
    let value: String
    let scope: String
    let expiresAt: Date
}

private enum FenuKeychain {
    static let service = "com.woussc.elliesbook.secure"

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

    static func connectorToken(scope: String) throws -> FenuMcpToken {
        let issued = try FenuMcpTokenIssuer.issue(scope: scope)
        return FenuMcpToken(value: issued.value, scope: issued.scope, expiresAt: issued.expiresAt)
    }

    private static func baseQuery(account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }
}


private struct FenuHttpRequest {
    var method: String
    var path: String
    var headers: [String: String]
    var body: String
    var hostCount: Int
}

func fenuLocalIpAddress() -> String? {
    var address: String?
    var interfaces: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&interfaces) == 0 else { return nil }
    var cursor = interfaces
    while let interface = cursor {
        let flags = Int32(interface.pointee.ifa_flags)
        let family = interface.pointee.ifa_addr.pointee.sa_family
        let name = String(cString: interface.pointee.ifa_name)
        if family == UInt8(AF_INET), (flags & IFF_UP) == IFF_UP, (flags & IFF_LOOPBACK) == 0, name.hasPrefix("en") {
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(interface.pointee.ifa_addr, socklen_t(interface.pointee.ifa_addr.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                address = String(cString: host)
                break
            }
        }
        cursor = interface.pointee.ifa_next
    }
    freeifaddrs(interfaces)
    return address
}

final class FenuMcpServer {
    static let shared = FenuMcpServer()

    private let queue = DispatchQueue(label: "com.woussc.elliesbook.mcp")
    private let preferredPort: UInt16 = 8765
    private var listener: NWListener?
    private let connectionsLock = NSLock()
    private var connections: [ObjectIdentifier: NWConnection] = [:]
    private var token = ""
    private var tokenScope = "read"
    private var tokenExpiresAt = Date.distantPast
    private var requestTimes: [Date] = []
    private var failedAuthTimes: [Date] = []
    private var connectionHosts: [ObjectIdentifier: String] = [:]
    private var connectionDeadlines: [ObjectIdentifier: DispatchWorkItem] = [:]
    private var expiryTimer: DispatchSourceTimer?
    private var allowProposals = false
    private var allowNotes = false
    private(set) var running = false
    private(set) var allowLan = false
    private(set) var port = 0
    private(set) var shouldRun = false
    private(set) var starting = false
    private var backgroundTask: UIBackgroundTaskIdentifier = .invalid
    var evaluator: ((String, @escaping (String?) -> Void) -> Void)?

    private init() {
        FenuKeychain.delete(account: "mcp-connector")
    }

    func start(allowLan: Bool, allowProposals: Bool, allowNotes: Bool, completion: @escaping (Result<Int, Error>) -> Void) {
        pause()
        starting = true
        self.allowLan = allowLan
        self.allowProposals = allowProposals
        self.allowNotes = allowNotes
        do {
            try issueToken()
            try bind(completion: completion)
        } catch {
            abortStart()
            completion(.failure(error))
        }
    }

    private func issueToken() throws {
        let requestedScope = (allowProposals ? "propose" : "read") + (allowNotes ? "+notes" : "")
        let issuedToken = try FenuKeychain.connectorToken(scope: requestedScope)
        token = issuedToken.value
        tokenScope = issuedToken.scope
        tokenExpiresAt = issuedToken.expiresAt
        armExpiryTimer()
    }

    private func bind(completion: ((Result<Int, Error>) -> Void)?) throws {
        if allowLan, fenuLocalIpAddress() == nil {
            throw NSError(domain: "FenuMcpServer", code: 5, userInfo: [NSLocalizedDescriptionKey: "Connect to Wi-Fi first to share with other devices."])
        }
        let parameters = NWParameters.tcp
        if allowLan {
            parameters.requiredInterfaceType = .wifi
        } else {
            parameters.requiredInterfaceType = .loopback
        }
        guard let endpointPort = NWEndpoint.Port(rawValue: preferredPort) else {
            throw NSError(domain: "FenuMcpServer", code: 1, userInfo: [NSLocalizedDescriptionKey: "The MCP port is invalid."])
        }
        let listener = try NWListener(using: parameters, on: endpointPort)
        self.listener = listener
        var finished = false
        starting = true
        listener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                guard !finished else { return }
                finished = true
                self.starting = false
                self.shouldRun = true
                self.running = true
                self.port = Int(listener.port?.rawValue ?? self.preferredPort)
                completion?(.success(self.port))
            case .failed(let error):
                if finished {
                    self.stop()
                    return
                }
                finished = true
                self.abortStart()
                completion?(.failure(error))
            case .cancelled:
                if self.shouldRun && finished {
                    self.stop()
                } else {
                    self.running = false
                }
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }
        listener.start(queue: queue)
    }

    private func abortStart() {
        shouldRun = false
        starting = false
        running = false
        port = 0
        token = ""
        tokenExpiresAt = Date.distantPast
        cancelExpiryTimer()
        pause()
    }

    private func pause() {
        cancelExpiryTimer()
        listener?.cancel()
        listener = nil
        connectionsLock.lock()
        let activeConnections = Array(connections.values)
        connections.removeAll()
        connectionHosts.removeAll()
        let deadlines = Array(connectionDeadlines.values)
        connectionDeadlines.removeAll()
        connectionsLock.unlock()
        for item in deadlines { item.cancel() }
        for connection in activeConnections {
            connection.cancel()
        }
        running = false
        port = 0
    }

    func stop() {
        shouldRun = false
        starting = false
        endBackgroundTask()
        pause()
        token = ""
        tokenExpiresAt = Date.distantPast
        FenuKeychain.delete(account: "mcp-connector")
    }

    func rotate() throws {
        guard running, shouldRun else {
            throw NSError(domain: "FenuMcpServer", code: 6, userInfo: [NSLocalizedDescriptionKey: "Start the connector before making new connection details."])
        }
        try issueToken()
    }

    func setupText() -> String {
        let host = allowLan ? (fenuLocalIpAddress() ?? "127.0.0.1") : "127.0.0.1"
        let payload: [String: Any] = [
            "url": running ? "http://\(host):\(port)/mcp" : "",
            "transport": "streamable-http",
            "headers": ["Authorization": "Bearer \(token)"],
            "access": tokenScope,
            "expiresAt": ISO8601DateFormatter().string(from: tokenExpiresAt),
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys]),
              let text = String(data: data, encoding: .utf8) else { return "" }
        return text
    }

    private func armExpiryTimer() {
        cancelExpiryTimer()
        let timer = DispatchSource.makeTimerSource(queue: queue)
        let delay = max(0, tokenExpiresAt.timeIntervalSinceNow)
        timer.schedule(deadline: .now() + delay)
        timer.setEventHandler { [weak self] in
            self?.stop()
        }
        expiryTimer = timer
        timer.resume()
    }

    private func cancelExpiryTimer() {
        expiryTimer?.cancel()
        expiryTimer = nil
    }

    func pauseForBackground() {
        guard shouldRun else {
            pause()
            return
        }
        guard backgroundTask == .invalid else { return }
        backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "Fenu MCP connector") { [weak self] in
            self?.pause()
            self?.endBackgroundTask()
        }
        if backgroundTask == .invalid { pause() }
    }

    func resumeIfNeeded() {
        endBackgroundTask()
        guard shouldRun, !running, !starting else { return }
        guard Date() < tokenExpiresAt, !token.isEmpty else {
            stop()
            return
        }
        do {
            try bind(completion: nil)
            armExpiryTimer()
        } catch {
            stop()
        }
    }

    private func endBackgroundTask() {
        guard backgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(backgroundTask)
        backgroundTask = .invalid
    }

    var statusToken: String {
        token
    }

    var statusScope: String {
        tokenScope
    }

    var statusTokenExpiresAt: Date {
        tokenExpiresAt
    }

    private func consumeRateAllowance() -> Bool {
        let cutoff = Date().addingTimeInterval(-60)
        requestTimes = requestTimes.filter { $0 > cutoff }
        guard requestTimes.count < 60 else { return false }
        requestTimes.append(Date())
        return true
    }

    private func consumeFailedAuthAllowance() -> Bool {
        let cutoff = Date().addingTimeInterval(-60)
        failedAuthTimes = failedAuthTimes.filter { $0 > cutoff }
        guard failedAuthTimes.count < 10 else { return false }
        failedAuthTimes.append(Date())
        return true
    }

    private func bodyRequestsProposalCapability(_ body: String) -> Bool {
        let proposalNames: Set<String> = ["list_proposals", "get_proposal", "create_board_proposal", "create_receipt_draft"]
        func inspect(_ value: Any) -> Bool {
            if let object = value as? [String: Any] {
                if let name = object["name"] as? String, proposalNames.contains(name) { return true }
                return object.values.contains(where: inspect)
            }
            if let array = value as? [Any] { return array.contains(where: inspect) }
            return false
        }
        guard let data = body.data(using: .utf8),
              let payload = try? JSONSerialization.jsonObject(with: data) else { return false }
        return inspect(payload)
    }

    private func remoteHost(for connection: NWConnection) -> String {
        if case .hostPort(let host, _) = connection.endpoint {
            return "\(host)"
        }
        return "unknown"
    }

    private func handle(_ connection: NWConnection) {
        let id = ObjectIdentifier(connection)
        let host = remoteHost(for: connection)
        connectionsLock.lock()
        let forHost = connectionHosts.values.filter { $0 == host }.count
        let admitted = FenuMcpConnectionPolicy.admit(total: connections.count, forHost: forHost)
        if admitted {
            connections[id] = connection
            connectionHosts[id] = host
        }
        connectionsLock.unlock()
        guard admitted else {
            connection.cancel()
            return
        }
        let deadline = DispatchWorkItem { [weak self] in
            connection.cancel()
            self?.removeConnection(id)
        }
        connectionsLock.lock()
        connectionDeadlines[id] = deadline
        connectionsLock.unlock()
        queue.asyncAfter(deadline: .now() + 10, execute: deadline)
        connection.stateUpdateHandler = { [weak self] state in
            if case .cancelled = state {
                self?.removeConnection(id)
            } else if case .failed = state {
                self?.removeConnection(id)
            }
        }
        connection.start(queue: queue)
        receive(connection, buffer: Data())
    }

    private func removeConnection(_ id: ObjectIdentifier) {
        connectionsLock.lock()
        connections.removeValue(forKey: id)
        connectionHosts.removeValue(forKey: id)
        let deadline = connectionDeadlines.removeValue(forKey: id)
        connectionsLock.unlock()
        deadline?.cancel()
    }

    private func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) { [weak self] data, _, isComplete, error in
            guard let self else {
                connection.cancel()
                return
            }
            var next = buffer
            if let data { next.append(data) }
            if let request = self.parseRequest(next) {
                self.connectionsLock.lock()
                self.connectionDeadlines[ObjectIdentifier(connection)]?.cancel()
                self.connectionsLock.unlock()
                self.handleRequest(request, connection: connection)
            } else if error != nil || isComplete || next.count > 256 * 1024 {
                self.respond(connection, status: 400, body: self.errorBody("Incomplete MCP HTTP request."), contentType: "application/json")
            } else {
                self.receive(connection, buffer: next)
            }
        }
    }

    private func parseRequest(_ data: Data) -> FenuHttpRequest? {
        let terminator = Data([13, 10, 13, 10])
        guard let headerRange = data.range(of: terminator) else { return nil }
        let headerEnd = headerRange.lowerBound
        guard let headerText = String(data: data.prefix(headerEnd), encoding: .utf8) else { return nil }
        var lines = headerText.components(separatedBy: "\r\n")
        guard let first = lines.first else { return nil }
        let parts = first.split(separator: " ", omittingEmptySubsequences: true)
        guard parts.count >= 2 else { return nil }
        lines.removeFirst()
        var headers: [String: String] = [:]
        var hostCount = 0
        for line in lines {
            guard let colon = line.firstIndex(of: ":") else { continue }
            let name = line[..<colon].trimmingCharacters(in: .whitespaces).lowercased()
            let value = line[line.index(after: colon)...].trimmingCharacters(in: .whitespaces)
            if name == "host" { hostCount += 1 }
            headers[name] = value
        }
        let length = Int(headers["content-length"] ?? "0") ?? 0
        let bodyStart = headerEnd + terminator.count
        guard length >= 0, length <= 256 * 1024, data.count >= bodyStart + length else { return nil }
        let bodyData = data.subdata(in: bodyStart..<(bodyStart + length))
        return FenuHttpRequest(
            method: String(parts[0]).uppercased(),
            path: String(parts[1]),
            headers: headers,
            body: String(data: bodyData, encoding: .utf8) ?? "",
            hostCount: hostCount
        )
    }

    private func handleRequest(_ request: FenuHttpRequest, connection: NWConnection) {
        if request.hostCount > 1 {
            respond(connection, status: 400, body: errorBody("Duplicate Host headers are not allowed."), contentType: "application/json")
            return
        }
        switch FenuMcpAccessGate.hostCheck(
            request.headers["host"],
            port: port == 0 ? preferredPort : (UInt16(exactly: port) ?? preferredPort),
            allowLan: allowLan,
            lanAddress: fenuLocalIpAddress(),
            deviceName: ProcessInfo.processInfo.hostName
        ) {
        case .missing:
            respond(connection, status: 400, body: errorBody("A Host header is required."), contentType: "application/json")
            return
        case .forbidden:
            respond(connection, status: 403, body: errorBody("This address isn't allowed for the TabCheck connector."), contentType: "application/json")
            return
        case .ok:
            break
        }
        guard request.path == "/mcp" else {
            respond(connection, status: 404, body: errorBody("Unknown TabCheck endpoint."), contentType: "application/json")
            return
        }
        if request.method == "GET" {
            respond(connection, status: 405, body: nil, contentType: nil)
            return
        }
        guard request.method == "POST" else {
            respond(connection, status: 405, body: errorBody("Use POST for MCP messages."), contentType: "application/json")
            return
        }
        if request.headers["origin"] != nil {
            respond(connection, status: 403, body: errorBody("Browser origins are not allowed to use the local MCP connector."), contentType: "application/json")
            return
        }
        switch FenuMcpAccessGate.admission(authorization: request.headers["authorization"], expectedBearer: "Bearer \(token)", tokenExpiresAt: tokenExpiresAt, consumeRateAllowance: { self.consumeRateAllowance() }) {
        case .unauthorized:
            if !consumeFailedAuthAllowance() {
                respond(connection, status: 429, body: errorBody("MCP rate limit exceeded. Wait before sending more requests."), contentType: "application/json")
                return
            }
            respond(connection, status: 401, body: errorBody("Unauthorized or expired MCP connection."), contentType: "application/json")
            return
        case .rateLimited:
            respond(connection, status: 429, body: errorBody("MCP rate limit exceeded. Wait before sending more requests."), contentType: "application/json")
            return
        case .allowed:
            break
        }
        if !tokenScope.contains("propose") && bodyRequestsProposalCapability(request.body) {
            respond(connection, status: 403, body: errorBody("This MCP token is read-only. Restart the connector with proposal access to create review drafts."), contentType: "application/json")
            return
        }
        if let accept = request.headers["accept"], !accept.contains("application/json") && !accept.contains("*/*") {
            respond(connection, status: 400, body: errorBody("MCP clients must accept application/json responses."), contentType: "application/json")
            return
        }
        guard let evaluator else {
            respond(connection, status: 503, body: errorBody("TabCheck is still starting its MCP connector."), contentType: "application/json")
            return
        }
        evaluator(request.body) { [weak self] outcome in
            guard let self else {
                connection.cancel()
                return
            }
            guard let outcome,
                  let outcomeData = outcome.data(using: .utf8),
                  let object = try? JSONSerialization.jsonObject(with: outcomeData) as? [String: Any],
                  object["ok"] as? Bool == true else {
                self.respond(connection, status: 503, body: self.errorBody("The current TabCheck book is not ready for MCP."), contentType: "application/json")
                return
            }
            if object["missing"] as? Bool == true {
                self.respond(connection, status: 503, body: self.errorBody("The current TabCheck book is not ready for MCP."), contentType: "application/json")
                return
            }
            guard let response = object["response"] as? String else {
                self.respond(connection, status: 202, body: nil, contentType: nil)
                return
            }
            self.respond(connection, status: 200, body: Data(response.utf8), contentType: "application/json")
        }
    }

    private func errorBody(_ message: String) -> Data {
        let object: [String: Any] = [
            "jsonrpc": "2.0",
            "id": NSNull(),
            "error": ["code": -32600, "message": message],
        ]
        return (try? JSONSerialization.data(withJSONObject: object)) ?? Data(message.utf8)
    }

    private func respond(_ connection: NWConnection, status: Int, body: Data?, contentType: String?) {
        let phrases = [200: "OK", 202: "Accepted", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 429: "Too Many Requests", 500: "Internal Server Error", 503: "Service Unavailable"]
        var head = "HTTP/1.1 \(status) \(phrases[status] ?? "Response")\r\nConnection: close\r\nContent-Length: \(body?.count ?? 0)\r\n"
        if let contentType { head += "Content-Type: \(contentType)\r\n" }
        head += "\r\n"
        var packet = Data(head.utf8)
        if let body { packet.append(body) }
        connection.send(content: packet, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }
}

@objc(FenuNativePlugin)
public class FenuNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FenuNativePlugin"
    public let jsName = "FenuNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setBadge", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listIncomingDrafts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acknowledgeIncomingDraft", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readIncomingSource", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discardIncomingSource", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLiveActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startMcp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopMcp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getMcpStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rotateMcp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyMcpSetup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteSecret", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readBookFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeBookFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "aiRequest", returnType: CAPPluginReturnPromise),
    ]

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
        let previous = FenuWidgetSnapshot.stored()
        UserDefaults(suiteName: FenuWidgetStore.appGroup)?.set(json, forKey: FenuWidgetStore.snapshotKey)
        if #available(iOS 17.0, *),
           previous?.bookId != snapshot.bookId || previous?.periodId != snapshot.periodId ||
           previous?.categories.map({ $0.map { [$0.id, $0.name] } }) != snapshot.categories.map({ $0.map { [$0.id, $0.name] } }) {
            FenuAppShortcuts.updateAppShortcutParameters()
        }
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuHomeWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuBlockWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuStageTwoWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuCaptureAccessory")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuLeftToSpendWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuSpendingDaysWidget")
        WidgetCenter.shared.reloadTimelines(ofKind: "FenuComingUpWidget")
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

    @objc func listIncomingDrafts(_ call: CAPPluginCall) {
        do { call.resolve(["drafts": try FenuIntakeStore.pending()]) }
        catch { call.reject("Could not read native drafts.", nil, error) }
    }

    @objc func acknowledgeIncomingDraft(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("A draft ID is required."); return }
        do { try FenuIntakeStore.acknowledge(id); call.resolve() }
        catch { call.reject("Could not acknowledge a native draft.", nil, error) }
    }

    @objc func readIncomingSource(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("A draft ID is required."); return }
        do { call.resolve(["base64": try FenuIntakeStore.source(id).base64EncodedString()]) }
        catch { call.reject("Could not open the shared original.", nil, error) }
    }

    @objc func discardIncomingSource(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("A draft ID is required."); return }
        do { try FenuIntakeStore.discardSource(id); call.resolve() }
        catch { call.reject("Could not discard the shared original.", nil, error) }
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

    private static func jsonStringLiteral(_ value: String) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func configureMcpEvaluator() {
        FenuMcpServer.shared.evaluator = { [weak self] body, completion in
            guard let webView = self?.bridge?.webView,
                  let literal = FenuNativePlugin.jsonStringLiteral(body) else {
                completion(nil)
                return
            }
            let scopeLiteral = FenuNativePlugin.jsonStringLiteral(FenuMcpServer.shared.statusScope) ?? "\"read\""
            let script = "(function(){try{if(!window.fenuMcpHandle)return JSON.stringify({ok:true,missing:true,response:null});return JSON.stringify({ok:true,missing:false,response:window.fenuMcpHandle(\(literal),\(scopeLiteral))});}catch(error){return JSON.stringify({ok:false,error:String(error&&error.message||error)})}})()"
            DispatchQueue.main.async {
                webView.evaluateJavaScript(script) { result, _ in
                    completion(result as? String)
                }
            }
        }
    }

    private func mcpStatus() -> [String: Any] {
        let server = FenuMcpServer.shared
        let running = server.running
        let host = server.allowLan ? (fenuLocalIpAddress() ?? "127.0.0.1") : "127.0.0.1"
        return [
            "running": running,
            "allowLan": server.allowLan,
            "port": server.port,
            "host": host,
            "url": running ? "http://\(host):\(server.port)/mcp" : "",
            "tokenScope": running ? server.statusScope : "read",
            "allowProposals": running && server.statusScope.contains("propose"),
            "allowNotes": running && server.statusScope.contains("notes"),
            "tokenExpiresAt": running ? ISO8601DateFormatter().string(from: server.statusTokenExpiresAt) : "",
        ]
    }

    @objc func startMcp(_ call: CAPPluginCall) {
        configureMcpEvaluator()
        FenuMcpServer.shared.start(allowLan: call.getBool("allowLan") ?? false, allowProposals: call.getBool("allowProposals") ?? false, allowNotes: call.getBool("allowNotes") ?? false) { [weak self] result in
            guard let self else { return }
            switch result {
            case .success:
                call.resolve(self.mcpStatus())
            case .failure(let error):
                let nsError = error as NSError
                if nsError.domain == "FenuMcpServer", nsError.code == 5 {
                    call.reject("Connect to Wi-Fi first to share with other devices.")
                } else {
                    call.reject("Couldn't start the connector. Another app may be using port 8765. Nothing is being shared.")
                }
            }
        }
    }

    @objc func stopMcp(_ call: CAPPluginCall) {
        FenuMcpServer.shared.stop()
        call.resolve(mcpStatus())
    }

    @objc func getMcpStatus(_ call: CAPPluginCall) {
        call.resolve(mcpStatus())
    }

    @objc func rotateMcp(_ call: CAPPluginCall) {
        do {
            try FenuMcpServer.shared.rotate()
            call.resolve(mcpStatus())
        } catch {
            call.reject("Could not make new connection details.")
        }
    }

    @objc func copyMcpSetup(_ call: CAPPluginCall) {
        let text = FenuMcpServer.shared.setupText()
        guard FenuMcpServer.shared.running, !text.isEmpty else {
            call.reject("Couldn't copy the connection details.")
            return
        }
        UIPasteboard.general.setItems(
            [[UTType.plainText.identifier: text]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(60)]
        )
        call.resolve()
    }

    @objc func aiRequest(_ call: CAPPluginCall) {
        let request: URLRequest
        do {
            request = try FenuAIRequestPolicy.validate(
                url: call.getString("url"),
                method: call.getString("method"),
                headers: call.options["headers"],
                body: call.getString("body")
            )
        } catch {
            let described = FenuAIRequestPolicy.describe(error)
            call.reject(described.message, described.code)
            return
        }
        Task {
            do {
                let configuration = URLSessionConfiguration.ephemeral
                configuration.timeoutIntervalForRequest = 45
                configuration.timeoutIntervalForResource = 45
                let session = FenuDirectSession.makeSession(configuration: configuration)
                defer { session.finishTasksAndInvalidate() }
                let (bytes, response) = try await session.bytes(for: request)
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                if FenuDirectSession.isRedirectStatus(status) {
                    throw NSError(domain: "FenuNativePlugin", code: 4)
                }
                if response.expectedContentLength > 256 * 1024 {
                    throw NSError(domain: "FenuNativePlugin", code: 3)
                }
                var data = Data()
                let maxResponseBytes = 256 * 1024
                for try await byte in bytes {
                    data.append(byte)
                    if data.count > maxResponseBytes {
                        throw NSError(domain: "FenuNativePlugin", code: 3)
                    }
                }
                call.resolve([
                    "status": status,
                    "body": String(data: data, encoding: .utf8) ?? "",
                ])
            } catch {
                let described = FenuAIRequestPolicy.describe(error)
                call.reject(described.message, described.code)
            }
        }
    }

    @objc func saveSecret(_ call: CAPPluginCall) {
        guard let account = call.getString("account"), !account.isEmpty,
              let secret = call.getString("secret"), !secret.isEmpty else {
            call.reject("An account and secret are required.")
            return
        }
        do {
            try FenuKeychain.save(secret, account: account)
            call.resolve()
        } catch {
            call.reject("Could not save the secret in Keychain.", nil, error)
        }
    }

    @objc func readSecret(_ call: CAPPluginCall) {
        guard let account = call.getString("account"), !account.isEmpty else {
            call.reject("An account is required.")
            return
        }
        do {
            call.resolve(["secret": try FenuKeychain.read(account: account) ?? ""])
        } catch {
            call.reject("Could not read the secret from Keychain.", nil, error)
        }
    }

    @objc func deleteSecret(_ call: CAPPluginCall) {
        guard let account = call.getString("account"), !account.isEmpty else {
            call.reject("An account is required.")
            return
        }
        FenuKeychain.delete(account: account)
        call.resolve()
    }

    @objc func readBookFile(_ call: CAPPluginCall) {
        do {
            let json = try FenuBookFileStore().read() ?? ""
            call.resolve(["json": json])
        } catch {
            call.reject("Could not read the saved book file.", nil, error)
        }
    }

    @objc func writeBookFile(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.reject("A book JSON payload is required.")
            return
        }
        do {
            try FenuBookFileStore().write(json)
            call.resolve()
        } catch {
            call.reject("Could not save the book file.", nil, error)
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
            "mcpConnector": true,
            "bookFileStore": true,
        ])
    }
}
