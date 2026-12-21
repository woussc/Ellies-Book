export const BACKUP_NUDGE_KEY: "ellies-book:backup-nudge:v1";
export const BACKUP_NUDGE_SAVE_THRESHOLD: 20;
export const BACKUP_NUDGE_WEEK_MS: number;
export const BACKUP_NUDGE_MIN_SAVES: 3;
export const BACKUP_NUDGE_SNOOZE_SAVES: 20;

export type BackupNudgeStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type BackupNudgeState = {
  savesSinceBackup: number;
  lastBackupAt: string | null;
  dismissedAt: string | null;
  dismissedAtSaveCount: number | null;
};

export type BackupNudgeBook = {
  sample?: boolean;
  created?: boolean;
};

export type BackupNudgeReason = "saves" | "week" | "unsaved";

export function subscribeBackupNudge(listener: () => void): () => void;
export function publishBackupNudge(): void;
export function resetBackupNudgeSession(): void;
export function isBackupNudgeSessionDismissed(): boolean;
export function snapshotBackupNudgeRaw(storage?: BackupNudgeStorage | null): string | null;
export function restoreBackupNudgeRaw(
  storage: (BackupNudgeStorage & { removeItem?(key: string): void }) | null | undefined,
  raw: string | null,
): BackupNudgeState;
export function emptyBackupNudgeState(): BackupNudgeState;
export function nudgeInstant(now?: Date | string | number | null): Date;
export function parseBackupNudgeState(raw: string | null | undefined): BackupNudgeState;
export function readBackupNudgeState(storage?: BackupNudgeStorage | null): BackupNudgeState;
export function writeBackupNudgeState(
  storage: BackupNudgeStorage | null | undefined,
  state: Partial<BackupNudgeState>,
): BackupNudgeState;
export function recordBackupNudgeSave(
  storage: BackupNudgeStorage | null | undefined,
  now?: Date | string | number | null,
): BackupNudgeState;
export function recordBackupNudgeBackup(
  storage: BackupNudgeStorage | null | undefined,
  now?: Date | string | number | null,
): BackupNudgeState;
export function dismissBackupNudge(
  storage: BackupNudgeStorage | null | undefined,
  now?: Date | string | number | null,
): BackupNudgeState;
export function isBackupNudgeSnoozed(
  state: BackupNudgeState,
  now?: Date | string | number | null,
): boolean;
export function backupNudgeReason(
  state: BackupNudgeState,
  now?: Date | string | number | null,
): BackupNudgeReason | null;
export function shouldShowBackupNudge(
  state: BackupNudgeState,
  now?: Date | string | number | null,
  book?: BackupNudgeBook,
): boolean;
export function backupNudgeCopy(
  state: BackupNudgeState,
  now?: Date | string | number | null,
): { title: string; body: string };
export function evaluateBackupNudge(input?: {
  storage?: BackupNudgeStorage | null;
  now?: Date | string | number | null;
  sample?: boolean;
  created?: boolean;
}): {
  state: BackupNudgeState;
  visible: boolean;
  title: string;
  body: string;
  reason: BackupNudgeReason | null;
};
