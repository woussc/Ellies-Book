import type { Account, AccountType, BookCurrency } from "./money-types.mjs";

export const NO_ACCOUNT_LABEL: "No account";
export function validOwner(owner: unknown): owner is Account["owner"];
export function validAccount(account: unknown): account is Account;
export function validateAccounts(accounts: unknown): Account[];
export function createAccount(
  input: { id?: string; name: string; type: AccountType; balance?: number; currency?: string; owner: Account["owner"] },
  options?: { bookCurrency?: BookCurrency | string },
): Account;
export function defaultCashAccount(
  owner: Account["owner"],
  options?: { bookCurrency?: BookCurrency | string; id?: string },
): Account;
export function findAccount(accounts: readonly Account[] | undefined, id: string | undefined): Account | undefined;
export function accountName(accounts: readonly Account[] | undefined, id: string | undefined): string;
export function lastUsedAccountId(
  entries: readonly { fromAccountId?: string; createdAt?: string; date?: string }[] | undefined,
  accounts: readonly Account[] | undefined,
): string | undefined;
type AccountEntryFields = { entryKind?: string; fromAccountId?: string; toAccountId?: string };
export function validateEntryAccounts<T extends AccountEntryFields>(entry: T, accounts: readonly Account[] | undefined): T;
export function applyEntryToAccounts(
  accounts: Account[],
  entry: AccountEntryFields & { amount: number; status: string },
  direction?: 1 | -1,
  options?: { bookCurrency?: BookCurrency | string },
): Account[];
