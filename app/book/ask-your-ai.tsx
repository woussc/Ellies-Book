"use client";

import { useEffect, useId, useRef, useState } from "react";
import { localDate, type Budget } from "./model.mjs";
import { buildAiSnapshot } from "./ai-snapshot";
import { copyAiPack, shareAiSnapshot } from "./ai-share";
import "./ask-your-ai.css";

type NoticeKind = "success" | "error" | "info";

export default function AskYourAi({ budget, onNotify, compact = false, shareSnapshot = false }: {
  budget: Budget;
  onNotify: (text: string, kind?: NoticeKind) => void;
  compact?: boolean;
  shareSnapshot?: boolean;
}) {
  const titleId = useId();
  const previewTitleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const snapshot = () => buildAiSnapshot(budget, { asOf: localDate() });

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (previewOpen && !node.open) node.showModal();
    if (!previewOpen && node.open) node.close();
  }, [previewOpen]);

  async function shareCurrentSnapshot() {
    setBusy(true);
    try {
      const result = await shareAiSnapshot(snapshot());
      if (result.method === "cancelled") {
        setStatus("");
        return;
      }
      if (result.method === "clipboard") {
        const message = "Snapshot ready to paste into your AI";
        setStatus(message);
        onNotify(message, "info");
        return;
      }
      if (result.method === "failed") {
        const message = "Could not share or copy. Open Preview to copy the snapshot.";
        setStatus(message);
        onNotify(message, "error");
        return;
      }
      const message = "Shared snapshot";
      setStatus(message);
      onNotify(message, "success");
    } finally {
      setBusy(false);
    }
  }

  async function copySnapshot() {
    try {
      await copyAiPack(snapshot());
      const message = "Snapshot ready to paste into your AI";
      setStatus(message);
      onNotify(message, "info");
    } catch {
      const message = "Could not copy. Select the preview text and copy it yourself.";
      setStatus(message);
      onNotify(message, "error");
    }
  }

  const preview = (
      <dialog
        ref={dialog}
        className="ask-your-ai-preview"
        aria-labelledby={previewTitleId}
        onCancel={(event) => {
          event.preventDefault();
          setPreviewOpen(false);
        }}
        onClose={() => setPreviewOpen(false)}
      >
        <header>
          <h2 id={previewTitleId}>Ask your AI</h2>
          <button type="button" className="outline-button" onClick={() => setPreviewOpen(false)}>Close</button>
        </header>
        <p>This is exactly what Ask your AI will share or copy. Fenu does not send it to a server.</p>
        <label className="ask-your-ai-preview-label">
          Snapshot
          <textarea readOnly value={previewOpen ? snapshot() : ""} />
        </label>
        <div className="ask-your-ai-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void shareCurrentSnapshot()}>
            {busy ? "Opening share…" : "Ask your AI"}
          </button>
          <button type="button" className="outline-button" onClick={() => void copySnapshot()}>
            Copy snapshot
          </button>
        </div>
      </dialog>
  );

  if (compact) {
    return (
      <>
        <button type="button" className={shareSnapshot ? "outline-button insights-share-snapshot" : "outline-button board-hero-ask"} disabled={busy} onClick={() => setPreviewOpen(true)}>
          {shareSnapshot ? "Share snapshot" : "Ask your AI"}
        </button>
        {preview}
      </>
    );
  }

  return (
    <section className="ask-your-ai" aria-labelledby={titleId}>
      <div className="ask-your-ai-copy">
        <h2 id={titleId}>Ask your AI</h2>
        <p>Share a local snapshot of this period. Nothing is sent until you pick an app.</p>
        {status && <p className="ask-your-ai-status" role="status">{status}</p>}
      </div>
      <div className="ask-your-ai-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void shareCurrentSnapshot()}>
          {busy ? "Opening share…" : "Ask your AI"}
        </button>
        <button type="button" className="outline-button" onClick={() => setPreviewOpen(true)}>
          Preview
        </button>
      </div>
      {preview}
    </section>
  );
}
