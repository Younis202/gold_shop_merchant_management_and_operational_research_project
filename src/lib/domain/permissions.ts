// ── صلاحيات الأكشنز ──────────────────────────────────────────────────────────
// Server-side role matrix for ledger-writing actions. Hiding a button is not
// a permission: every action checks here. Domain reasoning per action:
// - Piece intake creates stock out of OPENING → owner only (fake/diverted
//   stock is the classic theft vector).
// - Stocktake is the count that would expose a missing piece; the seller who
//   handles pieces daily must not be the one certifying the count →
//   owner/cashier (same pair as day closing).
// - Custody (أمانة) intake + status/delivery hands customer gold in/out at
//   the counter → owner/sales. Cashier handles money, not custody gold.
// - Expense recording takes cash out of the drawer → owner/cashier (the
//   pair that closes the day); sales never touches drawer cash. Every
//   expense is audited with actor + category, so a cashier-recorded owner
//   draw still names who recorded it.
// - Day close = owner/cashier; unlocking a closed day (reopening sales
//   after the count) is owner-only, with a mandatory reason in the audit.
// - Discount: sales up to the owner-set limit, cashier up to a separate
//   owner-set limit (default ٠ — cashier collects, sales negotiates),
//   owner unlimited.

export type Role = "OWNER" | "SALES" | "CASHIER";

export type GuardedAction =
  | "PIECE_CREATE"
  | "STOCKTAKE"
  | "CUSTODY_INTAKE"
  | "CUSTODY_STATUS"
  | "CUSTODY_DELIVER"
  | "EXPENSE_RECORD"
  | "DAY_CLOSE"
  | "DAY_UNLOCK";

export const ACTION_ROLES: Record<GuardedAction, Role[]> = {
  PIECE_CREATE: ["OWNER"],
  STOCKTAKE: ["OWNER", "CASHIER"],
  CUSTODY_INTAKE: ["OWNER", "SALES"],
  CUSTODY_STATUS: ["OWNER", "SALES"],
  CUSTODY_DELIVER: ["OWNER", "SALES"],
  EXPENSE_RECORD: ["OWNER", "CASHIER"],
  DAY_CLOSE: ["OWNER", "CASHIER"],
  DAY_UNLOCK: ["OWNER"],
};

export function canPerform(role: Role, action: GuardedAction): boolean {
  return ACTION_ROLES[action].includes(role);
}

export interface DiscountLimits {
  discountLimitSalesPiasters: number;
  discountLimitCashierPiasters: number;
}

/** Piasters; Infinity for owner. */
export function discountLimitForRole(role: Role, limits: DiscountLimits): number {
  if (role === "OWNER") return Number.POSITIVE_INFINITY;
  return role === "SALES" ? limits.discountLimitSalesPiasters : limits.discountLimitCashierPiasters;
}

/** Arabic error message, or null when the discount is allowed. */
export function discountError(
  role: Role,
  discountPiasters: number,
  saleTotalPiasters: number,
  limits: DiscountLimits,
): string | null {
  if (!Number.isInteger(discountPiasters) || discountPiasters < 0)
    return "الخصم لازم يكون رقم موجب أو صفر";
  if (discountPiasters > saleTotalPiasters)
    return "الخصم أكبر من إجمالي البيع — راجع الفاتورة";
  if (discountPiasters > discountLimitForRole(role, limits))
    return role === "CASHIER"
      ? "الخصم أكبر من حد الكاشير — محتاج موافقة المعلم"
      : "الخصم أكبر من حد البيّاع — محتاج موافقة المعلم";
  return null;
}
