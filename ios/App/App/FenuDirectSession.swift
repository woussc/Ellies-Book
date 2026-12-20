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
