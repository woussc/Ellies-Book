import Foundation

enum FenuMcpAdmission: Equatable {
    case allowed
    case unauthorized
    case rateLimited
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
        guard authorization == expectedBearer, now < tokenExpiresAt else {
            return .unauthorized
        }
        guard consumeRateAllowance() else {
            return .rateLimited
        }
        return .allowed
    }
}
