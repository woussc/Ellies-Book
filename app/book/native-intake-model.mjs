const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const text = (value, limit) => typeof value === "string" && value.trim() && value.length <= limit ? value.trim() : null;
const amount = value => Number.isSafeInteger(value) && value > 0;

export function parseNativeIntake(value) {
  const invalid = () => { throw new Error("This native draft could not be read safely."); };
  if (value?.version !== 1 || typeof value.id !== "string" || !uuid.test(value.id)) return invalid();
  const projectId = text(value.projectId, 128), period = text(value.period, 128);
  if (!projectId || !period) return invalid();
  const base = { version: 1, id: value.id.toLowerCase(), projectId, period };
  if (value.kind === "share") {
    const name = text(value.name, 255), body = value.text === undefined ? undefined : text(value.text, 20_000);
    if (!name || !["photo", "pdf", "email"].includes(value.format) || body === null || (body && value.format !== "email") ||
        (value.attached !== undefined && (value.attached !== true || body))) return invalid();
    return { ...base, kind: "share", format: value.format, name, ...(body ? { text: body } : {}),
      ...(value.attached ? { attached: true } : {}) };
  }
  if (value.kind !== "log-spend" && value.kind !== "part-payment") return invalid();
  const description = text(value.description, 100);
  if (!description || typeof value.date !== "string" || !datePattern.test(value.date) || !amount(value.cents)) return invalid();
  const spend = { ...base, description, cents: value.cents, date: value.date };
  if (value.kind === "log-spend") {
    const categoryId = value.categoryId === undefined ? undefined : text(value.categoryId, 128);
    if (categoryId === null) return invalid();
    return { ...spend, kind: "log-spend", ...(categoryId ? { categoryId } : {}) };
  }
  const entryId = text(value.entryId, 128);
  if (!entryId || !amount(value.openCents) || value.cents > value.openCents) return invalid();
  return { ...spend, kind: "part-payment", entryId, openCents: value.openCents };
}

/** `fenu://add-spend` comes from the Left to spend widget `+` and opens the same quick-add sheet as `fenu://capture`. */
const NATIVE_INTAKE_ROUTES = Object.freeze({
  "fenu://capture": "quick-add",
  "fenu://add-spend": "quick-add",
  "fenu://to-check": "queue",
});

export function nativeIntakeRoute(url) {
  return Object.hasOwn(NATIVE_INTAKE_ROUTES, url) ? NATIVE_INTAKE_ROUTES[url] : null;
}
