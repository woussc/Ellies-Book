// Pure URL-parameter parser for till-first Quick Add. Untrusted links never save.
const CONSUMED = new Set(["quickadd", "amount", "note", "category"]);
const NOTE_MAX = 100;
const NOTE_SCAN_MAX = 400;
const AMOUNT_MAX_CHARS = 32;
const CATEGORY_MAX_CHARS = 80;
const AMOUNT_MAX = 1e9;

function roundCents(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function firstParam(params, name) {
  for (const [key, value] of params.entries()) {
    if (key.toLowerCase() === name) return value;
  }
  return null;
}

export function parseQuickAddFlag(value) {
  if (typeof value !== "string") return false;
  const flag = value.trim().toLowerCase();
  return flag === "1" || flag === "true";
}

export function parseQuickAddAmount(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > AMOUNT_MAX_CHARS) return null;
  let cleaned = trimmed.replace(/[\s\u00a0]/g, "");
  cleaned = cleaned.replace(/^[A-Za-z]{0,3}\$/, "");
  cleaned = cleaned.replace(/^[A-Za-z]{3}(?=[\d$])/, "");
  cleaned = cleaned.replace(/^[$€£¥₹₩]/, "");
  if (!cleaned || /[A-Za-z]/.test(cleaned) || cleaned.includes("-")) return null;
  cleaned = cleaned.replace(/[^\d.,]/g, "");
  if (!cleaned) return null;
  const commas = (cleaned.match(/,/g) || []).length;
  const dots = (cleaned.match(/\./g) || []).length;
  if (dots > 1) return null;
  if (commas && dots) {
    if (!/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return null;
    cleaned = cleaned.replace(/,/g, "");
  } else if (commas) {
    if (!/^\d{1,3}(,\d{3})+$/.test(cleaned)) return null;
    cleaned = cleaned.replace(/,/g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  if (cleaned.replace(".", "").length > 12) return null;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0 || amount > AMOUNT_MAX) return null;
  const rounded = roundCents(amount);
  if (!Number.isFinite(rounded) || rounded <= 0 || rounded > AMOUNT_MAX) return null;
  return rounded;
}

export function quickAddAmountRaw(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return "";
  const rounded = roundCents(amount);
  if (!Number.isFinite(rounded) || rounded <= 0) return "";
  const fixed = rounded.toFixed(2);
  return fixed.endsWith(".00") ? String(Math.round(rounded)) : fixed;
}

export function parseQuickAddNote(value) {
  if (typeof value !== "string") return "";
  let text = value.length > NOTE_SCAN_MAX ? value.slice(0, NOTE_SCAN_MAX) : value;
  text = [...text].map((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || (code >= 127 && code <= 159) ? " " : char;
  }).join("").replace(/\s+/g, " ").trim();
  return text.length > NOTE_MAX ? text.slice(0, NOTE_MAX) : text;
}

export function matchQuickAddCategory(value, categories = []) {
  if (typeof value !== "string" || !Array.isArray(categories) || !categories.length) return null;
  const query = value.trim();
  if (!query || query.length > CATEGORY_MAX_CHARS) return null;
  const lower = query.toLowerCase();
  const list = categories.filter((category) => category && typeof category.id === "string" && typeof category.name === "string");
  const byId = list.find((category) => category.id.toLowerCase() === lower);
  if (byId) return byId.id;
  const byName = list.find((category) => category.name.trim().toLowerCase() === lower);
  if (byName) return byName.id;
  const prefix = list.filter((category) => category.name.trim().toLowerCase().startsWith(lower));
  return prefix.length === 1 ? prefix[0].id : null;
}

export function parseQuickAddUrl(search, categories = []) {
  const empty = { open: false, amount: null, amountRaw: "", note: "", categoryQuery: "", categoryId: null };
  try {
    const raw = typeof search === "string" ? search : "";
    const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
    if (!parseQuickAddFlag(firstParam(params, "quickadd") ?? "")) return empty;
    const amount = parseQuickAddAmount(firstParam(params, "amount") ?? "");
    const categoryQuery = firstParam(params, "category") ?? "";
    return {
      open: true,
      amount,
      amountRaw: amount == null ? "" : quickAddAmountRaw(amount),
      note: parseQuickAddNote(firstParam(params, "note") ?? ""),
      categoryQuery,
      categoryId: matchQuickAddCategory(categoryQuery, categories),
    };
  } catch {
    return empty;
  }
}

export function rematchQuickAddUrlLaunch(launch, categories = []) {
  if (!launch || typeof launch !== "object") return null;
  return {
    amountRaw: typeof launch.amountRaw === "string" ? launch.amountRaw : "",
    note: typeof launch.note === "string" ? launch.note : "",
    categoryQuery: typeof launch.categoryQuery === "string" ? launch.categoryQuery : "",
    categoryId: matchQuickAddCategory(launch.categoryQuery ?? "", categories),
  };
}

export function planQuickAddUrlHandoff({
  launch = null,
  created = false,
  restoreRequested = false,
  consumed = false,
} = {}) {
  if (consumed || !launch || launch.open === false) return { action: "idle", pending: false, launch: null };
  if (restoreRequested) return { action: "discard", pending: false, launch: null };
  if (!created) return { action: "hold", pending: true, launch };
  return { action: "open", pending: false, launch };
}

export function stripQuickAddUrl(href) {
  try {
    const url = new URL(typeof href === "string" && href ? href : "/", "https://fenu.invalid");
    const next = new URLSearchParams();
    for (const [key, value] of url.searchParams.entries()) {
      if (!CONSUMED.has(key.toLowerCase())) next.append(key, value);
    }
    const search = next.toString();
    return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
  } catch {
    return "/";
  }
}

export const QUICK_ADD_URL_HOLD_KEY = "ellies-book:quick-add-url:v1";

function holdPayload(launch) {
  if (!launch || typeof launch !== "object") return null;
  return {
    amountRaw: typeof launch.amountRaw === "string" ? launch.amountRaw : "",
    note: typeof launch.note === "string" ? launch.note : "",
    categoryQuery: typeof launch.categoryQuery === "string" ? launch.categoryQuery : "",
    categoryId: typeof launch.categoryId === "string" ? launch.categoryId : null,
  };
}

export function readQuickAddUrlHold(storage) {
  try {
    const raw = storage?.getItem?.(QUICK_ADD_URL_HOLD_KEY);
    if (!raw) return null;
    return holdPayload(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeQuickAddUrlHold(storage, launch) {
  try {
    if (!storage) return;
    const payload = holdPayload(launch);
    if (!payload) {
      storage.removeItem?.(QUICK_ADD_URL_HOLD_KEY);
      return;
    }
    storage.setItem?.(QUICK_ADD_URL_HOLD_KEY, JSON.stringify(payload));
  } catch {
    // Private mode or a blocked store must not drop the in-memory hold.
  }
}

function formatHeldAmount(amountRaw, currency = "USD") {
  if (typeof amountRaw !== "string" || !amountRaw.trim()) return "";
  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount <= 0) return "";
  const code = currency === "SGD" ? "SGD" : "USD";
  const formatted = new Intl.NumberFormat(code === "SGD" ? "en-SG" : "en-US", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return code === "SGD" && formatted.startsWith("$") ? `S${formatted}` : formatted;
}

export function firstRunQuickAddCue(launch, currency = "USD") {
  if (!launch || typeof launch !== "object") return "";
  const note = typeof launch.note === "string" ? launch.note.trim() : "";
  const amount = formatHeldAmount(launch.amountRaw, currency);
  if (note && amount) return `We'll add ${note} · ${amount} once your board is ready.`;
  if (note) return `We'll add ${note} once your board is ready.`;
  if (amount) return `We'll add ${amount} once your board is ready.`;
  return "We'll open Add a spend once your board is ready.";
}

export function createQuickAddUrlHold(storage) {
  let launch = null;
  let consumed = false;
  let restoreSucceeded = false;
  let created = false;

  const snapshot = () => ({
    launch,
    consumed,
    restoreSucceeded,
    created,
    stored: readQuickAddUrlHold(storage),
    pending: !consumed && !restoreSucceeded && !!launch && !created,
  });

  const plan = () => planQuickAddUrlHandoff({
    launch,
    created,
    restoreRequested: restoreSucceeded,
    consumed,
  });

  const persistHold = () => {
    if (!consumed && !restoreSucceeded && launch && !created) writeQuickAddUrlHold(storage, launch);
  };

  const clearHold = () => {
    writeQuickAddUrlHold(storage, null);
  };

  return {
    boot(search, categories = []) {
      consumed = false;
      restoreSucceeded = false;
      created = false;
      const parsed = parseQuickAddUrl(search, categories);
      launch = parsed.open ? rematchQuickAddUrlLaunch(parsed, categories) : readQuickAddUrlHold(storage);
      const handoff = plan();
      if (handoff.action === "hold") persistHold();
      return handoff;
    },
    reload(categories = []) {
      consumed = false;
      restoreSucceeded = false;
      created = false;
      launch = readQuickAddUrlHold(storage);
      if (launch) launch = rematchQuickAddUrlLaunch(launch, categories);
      const handoff = plan();
      if (handoff.action === "hold") persistHold();
      return handoff;
    },
    createBudget(categories = []) {
      created = true;
      if (launch) launch = rematchQuickAddUrlLaunch(launch, categories);
      const handoff = plan();
      if (handoff.action === "open") {
        consumed = true;
        launch = null;
        restoreSucceeded = false;
        clearHold();
      }
      return handoff;
    },
    sampleBook(categories = []) {
      created = true;
      if (launch) launch = rematchQuickAddUrlLaunch(launch, categories);
      const handoff = plan();
      if (handoff.action === "open") {
        consumed = true;
        launch = null;
        restoreSucceeded = false;
        clearHold();
      }
      return handoff;
    },
    restoreFailed() {
      created = false;
      restoreSucceeded = false;
      const handoff = plan();
      if (handoff.action === "hold") persistHold();
      return handoff;
    },
    restoreSucceeded() {
      restoreSucceeded = true;
      consumed = true;
      created = true;
      launch = null;
      clearHold();
      return plan();
    },
    consume() {
      consumed = true;
      restoreSucceeded = false;
      launch = null;
      clearHold();
      return plan();
    },
    snapshot,
  };
}
