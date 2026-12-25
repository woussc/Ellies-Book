import Foundation

/// URLSession delegate that refuses HTTP redirects so native AI receipt requests cannot
/// follow a provider 3xx to an unapproved destination.
final class FenuDirectSession: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }

    static func isRedirectStatus(_ statusCode: Int) -> Bool {
        (300..<400).contains(statusCode)
    }

    static func makeSession(
        configuration: URLSessionConfiguration = .ephemeral,
        delegate: FenuDirectSession = FenuDirectSession()
    ) -> URLSession {
        URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
    }

    /// Performs a bounded request and fails closed when the provider answers with a 3xx.
    static func boundedResponse(
        for request: URLRequest,
        maxResponseBytes: Int = 256 * 1024,
        configuration: URLSessionConfiguration = .ephemeral
    ) async throws -> (status: Int, body: Data) {
        let session = makeSession(configuration: configuration)
        defer { session.finishTasksAndInvalidate() }
        let (bytes, response) = try await session.bytes(for: request)
        var data = Data()
        for try await byte in bytes {
            data.append(byte)
            if data.count > maxResponseBytes {
                throw NSError(
                    domain: "FenuNativePlugin",
                    code: 3,
                    userInfo: [NSLocalizedDescriptionKey: "The AI provider response exceeded the bounded local response size."]
                )
            }
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if isRedirectStatus(status) {
            throw NSError(
                domain: "FenuNativePlugin",
                code: 4,
                userInfo: [NSLocalizedDescriptionKey: "The AI provider tried to redirect the request."]
            )
        }
        return (status, data)
    }
}

enum FenuAIRequestPolicy {
    static let maxBodyBytes = 1_048_576
    static let allowedHeaders: Set<String> = [
        "content-type", "accept", "authorization", "x-api-key", "x-goog-api-key", "anthropic-version",
    ]

    enum Rejection: Error {
        case url, insecure, credentials, method, header, bodyTooLarge

        var code: String {
            switch self {
            case .url: return "AI_URL_INVALID"
            case .insecure: return "AI_URL_INSECURE"
            case .credentials: return "AI_URL_CREDENTIALS"
            case .method: return "AI_METHOD"
            case .header: return "AI_HEADER"
            case .bodyTooLarge: return "AI_BODY_TOO_LARGE"
            }
        }

        var message: String {
            switch self {
            case .url: return "That AI service address isn't valid. Use a full https:// address."
            case .insecure: return "TabCheck only sends AI requests over HTTPS. Plain http:// works only for models on this device or your home network."
            case .credentials: return "Remove the username or password from the address. Put your key in the key field instead."
            case .method: return "That kind of AI request isn't allowed."
            case .header: return "One of the request headers isn't allowed, so nothing was sent."
            case .bodyTooLarge: return "That request is too big to send. Try a smaller photo or a shorter message."
            }
        }
    }

    static func isLocalHost(_ host: String) -> Bool {
        let lower = host.lowercased()
        if lower == "localhost" || lower == "::1" || lower == "[::1]" || lower.hasSuffix(".local") { return true }
        let parts = lower.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 4 else { return false }
        var octets: [Int] = []
        for part in parts {
            guard let value = Int(part), value >= 0, value <= 255, String(value) == part || part == "0" else { return false }
            octets.append(value)
        }
        return octets[0] == 127 || octets[0] == 10
            || (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31)
            || (octets[0] == 192 && octets[1] == 168)
    }

    static func validate(url: String?, method: String?, headers: Any?, body: String?) throws -> URLRequest {
        guard let url, let components = URLComponents(string: url), let host = components.host, !host.isEmpty else {
            throw Rejection.url
        }
        if components.user != nil || components.password != nil { throw Rejection.credentials }
        if components.fragment != nil { throw Rejection.url }
        let scheme = (components.scheme ?? "").lowercased()
        if scheme == "https" {
            // Allowed.
        } else if scheme == "http", isLocalHost(host) {
            // Local models only.
        } else if scheme == "http" {
            throw Rejection.insecure
        } else {
            throw Rejection.url
        }
        guard let method, method.uppercased() == "POST" else { throw Rejection.method }
        var parsedHeaders: [String: String] = [:]
        if let headers {
            guard let typed = headers as? [String: String] else { throw Rejection.header }
            parsedHeaders = typed
        }
        if parsedHeaders.count > 16 { throw Rejection.header }
        for (name, value) in parsedHeaders {
            if name.range(of: "^[A-Za-z0-9-]+$", options: .regularExpression) == nil { throw Rejection.header }
            if !allowedHeaders.contains(name.lowercased()) { throw Rejection.header }
            if value.count > 4096 { throw Rejection.header }
            if value.contains(where: { $0 == "\r" || $0 == "\n" || $0 == "\0" }) { throw Rejection.header }
        }
        let payload = body ?? ""
        if payload.utf8.count > maxBodyBytes { throw Rejection.bodyTooLarge }
        guard let resolved = components.url else { throw Rejection.url }
        var request = URLRequest(url: resolved, timeoutInterval: 45)
        request.httpMethod = "POST"
        request.httpBody = Data(payload.utf8)
        request.httpShouldHandleCookies = false
        request.cachePolicy = .reloadIgnoringLocalCacheData
        for (name, value) in parsedHeaders {
            request.setValue(value, forHTTPHeaderField: name)
        }
        return request
    }

    static func describe(_ error: Error) -> (code: String, message: String) {
        if let rejection = error as? Rejection {
            return (rejection.code, rejection.message)
        }
        if error is CancellationError {
            return ("AI_CANCELLED", "The request was cancelled.")
        }
        let nsError = error as NSError
        if nsError.domain == "FenuNativePlugin", nsError.code == 3 {
            return ("AI_RESPONSE_TOO_LARGE", "The AI service's answer was larger than TabCheck accepts, so it was discarded.")
        }
        if nsError.domain == "FenuNativePlugin", nsError.code == 4 {
            return ("AI_REDIRECT", "The AI service tried to send us somewhere else, so we stopped. Check the endpoint address.")
        }
        if let urlError = error as? URLError {
            switch urlError.code {
            case .timedOut:
                return ("AI_TIMEOUT", "The AI service took too long to answer. Please try again in a moment.")
            case .notConnectedToInternet, .networkConnectionLost, .dataNotAllowed, .internationalRoamingOff:
                return ("AI_OFFLINE", "You seem to be offline. Check your connection and try again.")
            case .cannotFindHost, .dnsLookupFailed:
                return ("AI_HOST_NOT_FOUND", "We couldn't find that AI service address. Check the endpoint for typos.")
            case .cannotConnectToHost:
                return ("AI_CANNOT_CONNECT", "We couldn't reach the AI service. It may be down, or the address or port may be wrong.")
            case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid, .clientCertificateRejected, .appTransportSecurityRequiresSecureConnection:
                return ("AI_TLS", "We couldn't make a secure connection to the AI service, so nothing was sent.")
            case .cancelled:
                return ("AI_CANCELLED", "The request was cancelled.")
            case .httpTooManyRedirects, .redirectToNonExistentLocation:
                return ("AI_REDIRECT", "The AI service tried to send us somewhere else, so we stopped. Check the endpoint address.")
            default:
                break
            }
        }
        return ("AI_FAILED", "Something went wrong reaching the AI service. Please try again.")
    }
}

