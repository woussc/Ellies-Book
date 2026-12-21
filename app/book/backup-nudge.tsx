"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { bookStorage } from "./book-persistence.mjs";
import {
  emptyBackupNudgeState,
  evaluateBackupNudge,
  subscribeBackupNudge,
  type BackupNudgeReason,
  type BackupNudgeState,
} from "./backup-nudge-model.mjs";
import "./backup-nudge.css";

type BackupNudgeView = {
  state: BackupNudgeState;
  visible: boolean;
  title: string;
  body: string;
  reason: BackupNudgeReason | null;
};

const SERVER_SNAPSHOT: BackupNudgeView = {
  state: emptyBackupNudgeState(),
  visible: false,
  title: "Keep a copy of your book",
  body: "",
  reason: null,
};

let clientSnapshot: BackupNudgeView = SERVER_SNAPSHOT;
let clientKey = "";

function focusAfterNudge() {
  const target =
    document.querySelector<HTMLElement>(".board-categories-row h2") ??
    document.querySelector<HTMLElement>(".folio-project-heading h1") ??
    document.querySelector<HTMLElement>("#main");
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

function readClientSnapshot(sample: boolean, created: boolean) {
  const view = evaluateBackupNudge({
    storage: bookStorage,
    now: new Date(),
    sample,
    created,
  });
  const key = JSON.stringify({
    visible: view.visible,
    title: view.title,
    body: view.body,
    reason: view.reason,
    state: view.state,
    sample,
    created,
  });
  if (key !== clientKey) {
    clientKey = key;
    clientSnapshot = view;
  }
  return clientSnapshot;
}

export default function BackupNudge({
  sample,
  created,
  busy,
  onSave,
  onLater,
}: {
  sample: boolean;
  created: boolean;
  busy?: boolean;
  onSave: () => void;
  onLater: () => void;
}) {
  const titleId = useId();
  const seenVisible = useRef(false);
  const nudge = useSyncExternalStore(
    subscribeBackupNudge,
    () => readClientSnapshot(sample, created),
    () => SERVER_SNAPSHOT,
  );

  useEffect(() => {
    if (nudge.visible) {
      seenVisible.current = true;
      return;
    }
    if (!seenVisible.current) return;
    seenVisible.current = false;
    focusAfterNudge();
  }, [nudge.visible]);

  if (!nudge.visible) return null;
  return (
    <section className="backup-nudge" aria-labelledby={titleId} data-testid="backup-nudge">
      <div className="backup-nudge-copy">
        <h2 id={titleId}>{nudge.title}</h2>
        <p>{nudge.body}</p>
      </div>
      <div className="backup-nudge-actions">
        <button
          type="button"
          className="backup-nudge-save"
          onClick={onSave}
          disabled={busy}
        >
          {busy ? "Saving backup…" : "Save backup"}
        </button>
        <button type="button" className="backup-nudge-later" onClick={onLater}>
          Later
        </button>
      </div>
    </section>
  );
}
