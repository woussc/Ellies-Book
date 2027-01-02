// Pure onboarding helpers (docs/design/build3-contract.md §4.2). No React, no storage, no network.
// The flow returns a BookSeed. It never writes the book, and the seed never holds a secret.
import { ACCOUNT_TYPES, BOOK_CURRENCIES, DEFAULT_BOOK_CURRENCY, STAGE_LABELS, isBookCurrency } from "./money-types.mjs";
import { createAccount } from "./accounts-model.mjs";
import { roundMoney } from "./currency-model.mjs";
import { profiles as BOOK_PROFILES } from "./model.mjs";

/** Page ids, closed, in order. The flow never has more than four pages. */
export const ONBOARDING_PAGES = Object.freeze(["profile", "categories-accounts", "starter-nodes", "connect-ai"]);

/** Code values are proposed. The labels are the confirmed copy. */
export const ONBOARDING_PROFILES = Object.freeze([
  Object.freeze({ code: "solo", label: "Just me, one income", bookProfile: "Just me" }),
  Object.freeze({ code: "household", label: "Couple or family", bookProfile: "Household" }),
]);
export const DEFAULT_ONBOARDING_PROFILE = "solo";

export const AI_CONNECTIONS = Object.freeze(["openrouter", "apple-on-device", "pasted-key", "none"]);

/**
 * The five first nodes from contract §2.1 (the first five `NodeKind` values), in board order.
 * node-model.mjs (L3) owns the full NodeKind type and the allowed sizes. tests/onboarding.test.mjs
 * checks these against it as soon as that file exists.
 */
export const STARTER_NODE_KINDS = Object.freeze(["left_to_spend", "coming_up", "category", "income_month", "ai_inbox"]);

/** Visible names for the starter nodes. "Still to pay" comes from STAGE_LABELS, never a hard-coded stage word. */
export const STARTER_NODE_LABELS = Object.freeze({
  left_to_spend: "Left to spend",
  coming_up: STAGE_LABELS.committed,
  category: "Category cards",
  income_month: "Income this month",
  ai_inbox: "AI inbox",
});
export const STARTER_NODE_HINTS = Object.freeze({
  left_to_spend: "Your budget minus what you have paid or still need to pay.",
  coming_up: "Bills you have agreed to and not yet paid.",
  category: "One card for each category you care about.",
  income_month: "What you expect and what has arrived this month.",
  ai_inbox: "Entries your AI adds or suggests wait here.",
});

export const ACCOUNT_TYPE_LABELS = Object.freeze({
  cash: "Cash",
  bank: "Bank account",
  credit_card: "Credit card",
  ewallet: "E-wallet",
  other: "Other",
});

export const OWNER_CHOICES = Object.freeze({
  solo: Object.freeze(["Me"]),
  household: Object.freeze(["Me", "Partner", "Shared"]),
});

export const DEFAULT_CASH_ACCOUNT_NAME = "Cash";
export const MAX_PRIORITY_CATEGORIES = 12;
export const MAX_ONBOARDING_ACCOUNTS = 8;
const MAX_CATEGORY_NAME = 40;

export const CONSENT_REMOTE =
  "When you send a message, TabCheck sends what you type and your chosen category names from this device to the AI service you connected (OpenRouter, or the provider your key belongs to). Balances and account names stay on this device. TabCheck has no server in between.";
export const CONSENT_ON_DEVICE =
  "Apple's on-device model reads your message on this iPhone. Nothing leaves your iPhone, and TabCheck sends nothing to any server.";

export const isRemoteConnection = (connection) => connection === "openrouter" || connection === "pasted-key";

/** The consent line that matches the connection. With no AI connected, nothing is ever sent, so the remote line is shown ahead of connecting. */
export function consentFor(connection) {
  return connection === "apple-on-device" ? CONSENT_ON_DEVICE : CONSENT_REMOTE;
}

/** True only when an AI is connected and the person has acknowledged the consent line. Every send goes through this. */
export function canSendMessage({ connection, consentAcknowledged } = {}) {
  return AI_CONNECTIONS.includes(connection) && connection !== "none" && consentAcknowledged === true;
}

export function assertCanSend(state) {
  if (!canSendMessage(state)) throw new Error("Read and accept the data note before sending a message.");
}

export const defaultOnboardingCurrency = (locale) =>
  typeof locale === "string" && locale.toLowerCase().startsWith("en-sg") ? "SGD" : DEFAULT_BOOK_CURRENCY;

export function defaultPriorityCategories(profile) {
  const entry = ONBOARDING_PROFILES.find((item) => item.code === profile) ?? ONBOARDING_PROFILES[0];
  return [...BOOK_PROFILES[entry.bookProfile]];
}

export function createOnboardingDraft({ locale } = {}) {
  return {
    profile: DEFAULT_ONBOARDING_PROFILE,
    bookCurrency: defaultOnboardingCurrency(locale),
    priorityCategories: defaultPriorityCategories(DEFAULT_ONBOARDING_PROFILE),
    /** Rows the person typed. Empty means skipped, and the seed then holds one default cash account. */
    accounts: [],
    starterNodes: [...STARTER_NODE_KINDS],
  };
}

/** Switching profile swaps the suggested categories only while the person has not edited the list. */
export function changeProfile(draft, profile) {
  if (!ONBOARDING_PROFILES.some((item) => item.code === profile)) return draft;
  const untouched = sameList(draft.priorityCategories, defaultPriorityCategories(draft.profile));
  const owners = OWNER_CHOICES[profile];
  return {
    ...draft,
    profile,
    priorityCategories: untouched ? defaultPriorityCategories(profile) : draft.priorityCategories,
    accounts: draft.accounts.map((row) => (owners.includes(row.owner) ? row : { ...row, owner: owners[0] })),
  };
}

const sameList = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

export function cleanCategoryName(raw) {
  return String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_CATEGORY_NAME);
}

export function toggleCategory(categories, name) {
  const clean = cleanCategoryName(name);
  if (!clean) return categories;
  const at = categories.findIndex((item) => item.toLowerCase() === clean.toLowerCase());
  if (at >= 0) return categories.filter((_, index) => index !== at);
  return categories.length >= MAX_PRIORITY_CATEGORIES ? categories : [...categories, clean];
}

export function addCategories(categories, raw) {
  let next = [...categories];
  for (const part of String(raw ?? "").split(/[,\n;]/)) {
    const clean = cleanCategoryName(part);
    if (!clean || next.some((item) => item.toLowerCase() === clean.toLowerCase())) continue;
    if (next.length >= MAX_PRIORITY_CATEGORIES) break;
    next = [...next, clean];
  }
  return next;
}

export function toggleStarterNode(nodes, kind) {
  if (!STARTER_NODE_KINDS.includes(kind)) return nodes;
  const wanted = nodes.includes(kind) ? nodes.filter((item) => item !== kind) : [...nodes, kind];
  return STARTER_NODE_KINDS.filter((item) => wanted.includes(item));
}

export function blankAccountRow(profile = DEFAULT_ONBOARDING_PROFILE) {
  return { name: "", type: "bank", balance: "", owner: OWNER_CHOICES[profile][0] };
}

const nameOwner = (name) => ({ kind: "name", name });

/** A row with no name and no balance is an untouched row, not an account. */
const rowIsBlank = (row) => !String(row.name ?? "").trim() && !String(row.balance ?? "").trim();

export function parseBalance(raw, currency = DEFAULT_BOOK_CURRENCY) {
  const text = String(raw ?? "").replace(/[, ]/g, "").trim();
  if (!text) return { ok: true, balance: 0 };
  const value = Number(text);
  if (!Number.isFinite(value) || Math.abs(value) > 1e9) return { ok: false, error: "Enter a balance as a number, for example 1250.50." };
  return { ok: true, balance: roundMoney(value, currency) };
}

/** Check the account rows a person typed. Returns plain-language errors keyed by row index. */
export function validateAccountRows(rows, { bookCurrency = DEFAULT_BOOK_CURRENCY, profile = DEFAULT_ONBOARDING_PROFILE } = {}) {
  const errors = {};
  const accounts = [];
  rows.forEach((row, index) => {
    if (rowIsBlank(row)) return;
    const parsed = parseBalance(row.balance, bookCurrency);
    if (!parsed.ok) { errors[index] = parsed.error; return; }
    try {
      const made = createAccount(
        { name: row.name, type: row.type, balance: parsed.balance, owner: nameOwner(row.owner || OWNER_CHOICES[profile][0]) },
        { bookCurrency },
      );
      accounts.push({ name: made.name, type: made.type, balance: made.balance, owner: made.owner });
    } catch (problem) {
      errors[index] = problem instanceof Error ? problem.message : "Could not use these account details.";
    }
  });
  return { ok: Object.keys(errors).length === 0, errors, accounts };
}

/** Skip creates exactly one default cash account. The cash value comes from the closed account-type list. */
export function defaultCashSeedAccount(profile = DEFAULT_ONBOARDING_PROFILE) {
  const cash = ACCOUNT_TYPES.find((type) => type === "cash");
  if (!cash) throw new Error("The account type list has no cash value.");
  return { name: DEFAULT_CASH_ACCOUNT_NAME, type: cash, balance: 0, owner: nameOwner(OWNER_CHOICES[profile][0]) };
}

export const SEED_KEYS = Object.freeze(["profile", "bookCurrency", "priorityCategories", "accounts", "starterNodes", "ai"]);

/**
 * Build the seed L3 passes to L1's book creation. Throws a plain-language error when an account row is unusable.
 * `ai` holds the connection kind and whether the consent line was acknowledged. It never holds a key or token.
 */
export function buildBookSeed(draft, ai = { connection: "none", consentAcknowledged: false }) {
  const bookCurrency = isBookCurrency(draft.bookCurrency) ? draft.bookCurrency : DEFAULT_BOOK_CURRENCY;
  const checked = validateAccountRows(draft.accounts, { bookCurrency, profile: draft.profile });
  if (!checked.ok) throw new Error(Object.values(checked.errors)[0]);
  const connection = AI_CONNECTIONS.includes(ai.connection) ? ai.connection : "none";
  return {
    profile: ONBOARDING_PROFILES.some((item) => item.code === draft.profile) ? draft.profile : DEFAULT_ONBOARDING_PROFILE,
    bookCurrency,
    priorityCategories: draft.priorityCategories.map(cleanCategoryName).filter(Boolean).slice(0, MAX_PRIORITY_CATEGORIES),
    accounts: checked.accounts.length ? checked.accounts : [defaultCashSeedAccount(draft.profile)],
    starterNodes: STARTER_NODE_KINDS.filter((kind) => draft.starterNodes.includes(kind)),
    ai: { connection, consentAcknowledged: connection !== "none" && ai.consentAcknowledged === true },
  };
}

/**
 * Fixed questions for when no AI is connected. At most five. An answer fills an existing BookSeed field:
 * priorityCategories, accounts (name and balance of the first account) or starterNodes.
 */
export const FIXED_QUESTIONS = Object.freeze([
  Object.freeze({ id: "spend-most", field: "priorityCategories", kind: "text", prompt: "What do you spend the most on? Separate them with commas.", placeholder: "Rent, groceries, travel" }),
  Object.freeze({ id: "main-account", field: "accounts", kind: "text", prompt: "What is the account you spend from most called?", placeholder: "Everyday account" }),
  Object.freeze({ id: "main-balance", field: "accounts", kind: "amount", prompt: "How much is in it right now?", placeholder: "0.00" }),
  Object.freeze({ id: "bills-due", field: "starterNodes", kind: "choice", prompt: "Do you have bills you still need to pay this month?", choices: Object.freeze(["Yes", "Not right now"]) }),
]);
if (FIXED_QUESTIONS.length > 5) throw new Error("Onboarding asks at most five fixed questions.");

/** Questions that would overwrite what the person already typed on the accounts page are skipped. */
export function questionApplies(question, draft) {
  if (question.field === "accounts") return draft.accounts.every(rowIsBlank);
  return true;
}

/** The questions to ask, decided once when the chat starts. Later answers do not change the list. */
export function fixedQuestionQueue(draft) {
  return FIXED_QUESTIONS.filter((question) => questionApplies(question, draft));
}

/** Apply one answer to the draft. Returns { ok: true, draft } or { ok: false, error }. */
export function applyFixedAnswer(draft, questionId, raw, profileOwner) {
  const question = FIXED_QUESTIONS.find((item) => item.id === questionId);
  if (!question) return { ok: false, error: "That question is not available." };
  const text = String(raw ?? "").trim();
  if (!text) return { ok: false, error: "Type an answer, or skip this question." };
  if (question.id === "spend-most") {
    const next = addCategories(draft.priorityCategories, text);
    return { ok: true, draft: { ...draft, priorityCategories: next } };
  }
  if (question.id === "main-account") {
    const owner = profileOwner ?? OWNER_CHOICES[draft.profile][0];
    const row = { ...blankAccountRow(draft.profile), name: text.slice(0, 100), type: "bank", owner };
    return { ok: true, draft: { ...draft, accounts: [row] } };
  }
  if (question.id === "main-balance") {
    const parsed = parseBalance(text, draft.bookCurrency);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const [first, ...rest] = draft.accounts.length ? draft.accounts : [{ ...blankAccountRow(draft.profile), name: DEFAULT_CASH_ACCOUNT_NAME, type: "cash" }];
    return { ok: true, draft: { ...draft, accounts: [{ ...first, balance: String(parsed.balance) }, ...rest] } };
  }
  if (question.id === "bills-due") {
    const yes = /^y/i.test(text);
    const has = draft.starterNodes.includes("coming_up");
    return { ok: true, draft: { ...draft, starterNodes: yes === has ? draft.starterNodes : toggleStarterNode(draft.starterNodes, "coming_up") } };
  }
  return { ok: false, error: "That question is not available." };
}

/** System prompt for the optional chat. It asks for category ideas only. Nothing here is applied without a tap. */
export const ONBOARDING_CHAT_SYSTEM =
  'You help someone set up a personal budget book. Reply with JSON only: {"reply": string, "categories": string[]}. "reply" is one or two friendly sentences. "categories" holds up to five short spending category names that fit what they said, or an empty list.';

/** Instructions for the on-device model, which streams plain text. A last line "Categories: a, b" carries suggestions. */
export const ONBOARDING_CHAT_PLAIN_SYSTEM =
  'You help someone set up a personal budget book. Answer in one or two friendly sentences. If you have category ideas, finish with a last line that reads "Categories: " followed by up to five short names separated by commas.';

/** Split a plain-text reply into the visible text and the suggested categories. */
export function splitCategoryLine(text) {
  const lines = String(text ?? "").trim().split("\n");
  const last = lines[lines.length - 1] ?? "";
  const match = /^categories:\s*(.*)$/i.exec(last.trim());
  if (!match) return { reply: lines.join("\n").trim().slice(0, 1000), categories: [] };
  return {
    reply: lines.slice(0, -1).join("\n").trim().slice(0, 1000),
    categories: match[1].split(",").map(cleanCategoryName).filter(Boolean).slice(0, 5),
  };
}

export function buildChatMessages(history, categories) {
  const names = categories.map(cleanCategoryName).filter(Boolean).slice(0, MAX_PRIORITY_CATEGORIES);
  return [
    { role: "system", content: `${ONBOARDING_CHAT_SYSTEM} Categories chosen so far: ${names.join(", ") || "none"}.` },
    ...history.filter((item) => item.role === "user" || item.role === "assistant").map((item) => ({ role: item.role, content: String(item.text ?? "").slice(0, 2000) })),
  ];
}

/** Read the model's JSON reply. Falls back to the raw text when the model ignored the format. */
export function parseChatReply(text) {
  const raw = String(text ?? "").trim();
  try {
    const parsed = JSON.parse(raw);
    const reply = typeof parsed?.reply === "string" ? parsed.reply.trim() : "";
    const categories = Array.isArray(parsed?.categories)
      ? parsed.categories.map(cleanCategoryName).filter(Boolean).slice(0, 5)
      : [];
    if (reply) return { reply, categories };
  } catch { /* Not JSON. Show the text as it came. */ }
  return { reply: raw.slice(0, 1000), categories: [] };
}

export { BOOK_CURRENCIES };
