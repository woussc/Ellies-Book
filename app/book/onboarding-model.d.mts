import type { Account, AccountType, BookCurrency } from "./money-types.mjs";
import type { NodeKind } from "./node-model.mjs"; // L3 owns the closed NodeKind list.

export type OnboardingPage = "profile" | "categories-accounts" | "starter-nodes" | "connect-ai";
export type OnboardingProfile = "solo" | "household";
export type AiConnection = "openrouter" | "apple-on-device" | "pasted-key" | "none";

export interface OnboardingAccount {
  name: string;
  type: AccountType;
  balance: number;
  owner: Account["owner"];
}

/** Contains no secrets, tokens or keys. */
export interface BookSeed {
  profile: OnboardingProfile;
  bookCurrency: BookCurrency;
  priorityCategories: string[];
  accounts: OnboardingAccount[];
  starterNodes: NodeKind[];
  ai: { connection: AiConnection; consentAcknowledged: boolean };
}

export interface AccountRow {
  name: string;
  type: AccountType;
  balance: string;
  owner: string;
}

export interface OnboardingDraft {
  profile: OnboardingProfile;
  bookCurrency: BookCurrency;
  priorityCategories: string[];
  accounts: AccountRow[];
  starterNodes: NodeKind[];
}

export interface FixedQuestion {
  id: string;
  field: "priorityCategories" | "accounts" | "starterNodes";
  kind: "text" | "amount" | "choice";
  prompt: string;
  placeholder?: string;
  choices?: readonly string[];
}

export interface ChatTurn { role: "user" | "assistant" | "system"; text: string }

export const ONBOARDING_PAGES: readonly OnboardingPage[];
export const ONBOARDING_PROFILES: readonly { code: OnboardingProfile; label: string; bookProfile: "Just me" | "Household" }[];
export const DEFAULT_ONBOARDING_PROFILE: OnboardingProfile;
export const AI_CONNECTIONS: readonly AiConnection[];
export const STARTER_NODE_KINDS: readonly NodeKind[];
export const STARTER_NODE_LABELS: Readonly<Record<string, string>>;
export const STARTER_NODE_HINTS: Readonly<Record<string, string>>;
export const ACCOUNT_TYPE_LABELS: Readonly<Record<AccountType, string>>;
export const OWNER_CHOICES: Readonly<Record<OnboardingProfile, readonly string[]>>;
export const DEFAULT_CASH_ACCOUNT_NAME: string;
export const MAX_PRIORITY_CATEGORIES: number;
export const MAX_ONBOARDING_ACCOUNTS: number;
export const CONSENT_REMOTE: string;
export const CONSENT_ON_DEVICE: string;
export const SEED_KEYS: readonly string[];
export const FIXED_QUESTIONS: readonly FixedQuestion[];
export const ONBOARDING_CHAT_SYSTEM: string;
export const ONBOARDING_CHAT_PLAIN_SYSTEM: string;
export const BOOK_CURRENCIES: readonly BookCurrency[];

export function isRemoteConnection(connection: unknown): boolean;
export function consentFor(connection: AiConnection | undefined): string;
export function canSendMessage(state?: { connection?: unknown; consentAcknowledged?: unknown }): boolean;
export function assertCanSend(state?: { connection?: unknown; consentAcknowledged?: unknown }): void;
export function defaultOnboardingCurrency(locale: unknown): BookCurrency;
export function defaultPriorityCategories(profile: OnboardingProfile): string[];
export function createOnboardingDraft(options?: { locale?: string }): OnboardingDraft;
export function changeProfile(draft: OnboardingDraft, profile: OnboardingProfile): OnboardingDraft;
export function cleanCategoryName(raw: unknown): string;
export function toggleCategory(categories: string[], name: string): string[];
export function addCategories(categories: string[], raw: string): string[];
export function toggleStarterNode(nodes: NodeKind[], kind: NodeKind): NodeKind[];
export function blankAccountRow(profile?: OnboardingProfile): AccountRow;
export function parseBalance(raw: unknown, currency?: string): { ok: true; balance: number } | { ok: false; error: string };
export function validateAccountRows(
  rows: readonly AccountRow[],
  options?: { bookCurrency?: BookCurrency; profile?: OnboardingProfile },
): { ok: boolean; errors: Record<number, string>; accounts: OnboardingAccount[] };
export function defaultCashSeedAccount(profile?: OnboardingProfile): OnboardingAccount;
export function buildBookSeed(draft: OnboardingDraft, ai?: BookSeed["ai"]): BookSeed;
export function questionApplies(question: FixedQuestion, draft: OnboardingDraft): boolean;
export function fixedQuestionQueue(draft: OnboardingDraft): FixedQuestion[];
export function applyFixedAnswer(
  draft: OnboardingDraft,
  questionId: string,
  raw: string,
  owner?: string,
): { ok: true; draft: OnboardingDraft } | { ok: false; error: string };
export function buildChatMessages(history: readonly ChatTurn[], categories: readonly string[]): { role: string; content: string }[];
export function parseChatReply(text: unknown): { reply: string; categories: string[] };
export function splitCategoryLine(text: unknown): { reply: string; categories: string[] };
