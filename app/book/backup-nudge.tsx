"use client";

import { useId } from "react";
import { bookStorage } from "./book-persistence.mjs";
import { evaluateBackupNudge } from "./backup-nudge-model.mjs";
import "./backup-nudge.css";

export default function BackupNudge({
  sample,
  created,
  busy,
  revision,
  onSave,
  onLater,
}: {
  sample: boolean;
  created: boolean;
  busy?: boolean;
  revision?: string | number;
  onSave: () => void;
  onLater: () => void;
}) {
  const titleId = useId();
  const nudge = evaluateBackupNudge({
    storage: bookStorage,
    now: new Date(),
    sample,
    created,
  });
  if (!nudge.visible) return null;
  return (
    <section className="backup-nudge" aria-labelledby={titleId} data-testid="backup-nudge" data-revision={revision}>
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
