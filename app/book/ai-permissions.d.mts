export type PermissionTier = "autonomous" | "ask" | "never";
export declare const PERMISSION_TIERS: readonly ["autonomous", "ask", "never"];
export declare const NEVER_ACTIONS: readonly ["delete_book", "change_members", "change_access", "export_data"];
export declare const PERMISSION_DEFAULTS: Readonly<{ alwaysAllowRepeatThreshold: number }>;
export declare const SIRI_LEFT_TO_SPEND: "Left to spend";
export declare const ACTION_ENTRY_ADD: "entry.add";
export declare const ACTION_ENTRY_CATEGORISE: "entry.categorise";
export declare const ACTION_ENTRY_EDIT: "entry.edit";
export declare const ACTION_BUDGET_SET: "budget.set";
export declare const AUTONOMOUS_ACTIONS: readonly string[];
export declare const AMOUNT_FIELDS: readonly string[];
export declare const BUDGET_FIELDS: readonly string[];

export interface AlwaysAllowRule { id: string; actionKind: string; scope: string; createdAt: string }

/** The fields the permission model reads from a change. An ActivityEntry or an AiActionRequest fits. */
export interface PermissionChange {
  action: string;
  target?: { kind: string; id?: string };
  before?: unknown;
  after?: unknown;
  amountChanged?: boolean;
  budgetChanged?: boolean;
  undoOf?: string;
}

export declare function isNeverAction(action: unknown): boolean;
/** Throws for every NEVER_ACTIONS value and for anything that is not an action name. */
export declare function assertNotNever(action: string): void;
export declare function sameValue(a: unknown, b: unknown): boolean;
export declare function changedFields(before: unknown, after: unknown): string[];
export declare function changeFlags(change: PermissionChange): { amountChanged: boolean; budgetChanged: boolean };
export declare function changeScope(change: PermissionChange): string;
export declare function permissionTier(change: PermissionChange): PermissionTier;
export declare function validAlwaysAllowRule(rule: unknown): rule is AlwaysAllowRule;
export declare function alwaysAllowEligible(change: PermissionChange): boolean;
export declare function createAlwaysAllowRule(change: PermissionChange, options?: { id?: string; now?: string }): AlwaysAllowRule;
export declare function matchAlwaysAllow(rules: readonly unknown[], change: PermissionChange): AlwaysAllowRule | null;
export declare function shouldOfferAlwaysAllow(
  log: readonly unknown[],
  change: PermissionChange,
  options?: { rules?: readonly unknown[]; threshold?: number },
): boolean;
export declare function cleanAlwaysAllowRules(value: unknown): AlwaysAllowRule[];
