/**
 * Financial and wallet constants for Parkix Pay demo wallet
 *
 * Financial policy:
 * - MAX_WALLET_BALANCE (200 000 ₽) defines the maximum ceiling for voluntary demo top-up deposits (POST /api/users/wallet/topup).
 * - System refunds (cancellations via POST /cancel or DELETE /:id) return legitimate funds previously paid by the user.
 *   Refunds are never truncated or lost, and are fully credited even if the balance reaches or temporarily exceeds
 *   MAX_WALLET_BALANCE.
 * - If the balance is at or above MAX_WALLET_BALANCE (including after a refund), new voluntary top-ups remain
 *   strictly blocked until the balance drops below MAX_WALLET_BALANCE through bookings.
 */
export const MAX_WALLET_BALANCE = 200000
export const MIN_WALLET_TOPUP = 100
export const MAX_WALLET_TOPUP = 100000
