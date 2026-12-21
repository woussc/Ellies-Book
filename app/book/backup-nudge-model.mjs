export const BACKUP_NUDGE_KEY = "ellies-book:backup-nudge:v1";
export const BACKUP_NUDGE_SAVE_THRESHOLD = 20;
export const BACKUP_NUDGE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const BACKUP_NUDGE_MIN_SAVES = 3;
export const BACKUP_NUDGE_SNOOZE_SAVES = 20;

let sessionDismissed = false;
const listeners = new Set();

export function subscribeBackupNudge(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishBackupNudge() {
  listeners.forEach((listener) => listener());
}

export function resetBackupNudgeSession() {
  sessionDismissed = false;
}

export function isBackupNudgeSessionDismissed() {
  return sessionDismissed;
}

export function emptyBackupNudgeState() {
  return {
    savesSinceBackup: 0,
    lastBackupAt: null,
    dismissedAt: null,
    dismissedAtSaveCount: null,
  };
}

export function nudgeInstant(now) {
  if (now instanceof Date) {
    const time = now.getTime();
    return Number.isFinite(time) ? new Date(time) : new Date();
  }
  if (typeof now === "number" && Number.isFinite(now)) return new Date(now);
  if (typeof now === "string" && now.trim()) {
    const date = new Date(now);
    if (Number.isFinite(date.getTime())) return date;
  }
  return new Date();
}

function asCount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function asIso(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function parseBackupNudgeState(raw) {
  if (typeof raw !== "string" || !raw.trim()) return emptyBackupNudgeState();
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data))
      return emptyBackupNudgeState();
    return {
      savesSinceBackup: asCount(data.savesSinceBackup),
      lastBackupAt: asIso(data.lastBackupAt),
      dismissedAt: asIso(data.dismissedAt),
      dismissedAtSaveCount:
        data.dismissedAtSaveCount == null ? null : asCount(data.dismissedAtSaveCount),
    };
  } catch {
    return emptyBackupNudgeState();
  }
}

export function readBackupNudgeState(storage) {
  try {
    return parseBackupNudgeState(storage?.getItem?.(BACKUP_NUDGE_KEY) ?? null);
  } catch {
    return emptyBackupNudgeState();
  }
}

export function snapshotBackupNudgeRaw(storage) {
  try {
    return storage?.getItem?.(BACKUP_NUDGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function restoreBackupNudgeRaw(storage, raw) {
  try {
    if (raw == null) storage?.removeItem?.(BACKUP_NUDGE_KEY);
    else storage?.setItem?.(BACKUP_NUDGE_KEY, String(raw));
  } catch {
    /* Undo must not throw if nudge metadata cannot be written. */
  }
  publishBackupNudge();
  return readBackupNudgeState(storage);
}

export function writeBackupNudgeState(storage, state) {
  const next = {
    savesSinceBackup: asCount(state?.savesSinceBackup),
    lastBackupAt: asIso(state?.lastBackupAt),
    dismissedAt: asIso(state?.dismissedAt),
    dismissedAtSaveCount:
      state?.dismissedAtSaveCount == null ? null : asCount(state.dismissedAtSaveCount),
  };
  try {
    storage?.setItem?.(BACKUP_NUDGE_KEY, JSON.stringify(next));
  } catch {
    /* Nudge metadata must never block a book save or backup. */
  }
  publishBackupNudge();
  return next;
}

export function recordBackupNudgeSave(storage, now) {
  void now;
  const state = readBackupNudgeState(storage);
  return writeBackupNudgeState(storage, {
    ...state,
    savesSinceBackup: state.savesSinceBackup + 1,
  });
}

export function recordBackupNudgeBackup(storage, now) {
  sessionDismissed = false;
  return writeBackupNudgeState(storage, {
    savesSinceBackup: 0,
    lastBackupAt: nudgeInstant(now).toISOString(),
    dismissedAt: null,
    dismissedAtSaveCount: null,
  });
}

export function dismissBackupNudge(storage, now) {
  sessionDismissed = true;
  const state = readBackupNudgeState(storage);
  const next = writeBackupNudgeState(storage, {
    ...state,
    dismissedAt: nudgeInstant(now).toISOString(),
    dismissedAtSaveCount: state.savesSinceBackup,
  });
  publishBackupNudge();
  return next;
}

function ageMs(iso, now) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  return Math.max(0, nudgeInstant(now).getTime() - then);
}

export function isBackupNudgeSnoozed(state, now) {
  if (!state?.dismissedAt) return false;
  const elapsed = ageMs(state.dismissedAt, now);
  if (elapsed == null) return false;
  const sinceDismiss = Math.max(
    0,
    asCount(state.savesSinceBackup) - asCount(state.dismissedAtSaveCount),
  );
  return elapsed < BACKUP_NUDGE_WEEK_MS || sinceDismiss < BACKUP_NUDGE_SNOOZE_SAVES;
}

export function backupNudgeReason(state, now) {
  const saves = asCount(state?.savesSinceBackup);
  if (saves >= BACKUP_NUDGE_SAVE_THRESHOLD) return "saves";
  if (saves < 1) return null;
  const backupAge = ageMs(state?.lastBackupAt, now);
  const backupMissingOrStale = backupAge == null || backupAge >= BACKUP_NUDGE_WEEK_MS;
  if (!backupMissingOrStale) return null;
  const usedEnough = saves >= BACKUP_NUDGE_MIN_SAVES || (backupAge != null && backupAge >= BACKUP_NUDGE_WEEK_MS);
  if (!usedEnough) return null;
  return backupAge != null && backupAge >= BACKUP_NUDGE_WEEK_MS ? "week" : "unsaved";
}

export function shouldShowBackupNudge(state, now, book = {}) {
  if (book.sample || book.created === false) return false;
  // Session fallback covers Later when storage cannot persist dismissedAt.
  if (sessionDismissed && !state?.dismissedAt) return false;
  if (isBackupNudgeSnoozed(state, now)) return false;
  return backupNudgeReason(state, now) != null;
}

export function backupNudgeCopy(state, now) {
  const reason = backupNudgeReason(state, now);
  const title = "Keep a copy of your book";
  if (reason === "saves")
    return { title, body: "You've made 20+ changes since your last backup." };
  if (reason === "week")
    return { title, body: "It's been a week since your last backup. A dated copy keeps this book safe if this browser is cleared." };
  return { title, body: "Your book lives on this device. Save a copy so you can restore it later." };
}

export function evaluateBackupNudge({ storage, now, sample = false, created = true } = {}) {
  const state = readBackupNudgeState(storage);
  const visible = shouldShowBackupNudge(state, now, { sample, created });
  return { state, visible, ...backupNudgeCopy(state, now), reason: backupNudgeReason(state, now) };
}
