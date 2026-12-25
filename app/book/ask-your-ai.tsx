"use client";

import { useEffect, useId, useRef, useState } from "react";
import { localDate, type Budget } from "./model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
import { buildAiSnapshot } from "./ai-snapshot";
import { copyAiPack, shareAiSnapshot } from "./ai-share";
import { sendAiServiceProposal } from "./ai-service-client.mjs";
import { connectedDefaultAiService, loadAiServices, readAiServiceSecret } from "./ai-service-store";
import { nativeAiFetch, nativeSystemAvailable } from "./native-system";
import "./ask-your-ai.css";
import "./ai-services.css";

type NoticeKind = "success" | "error" | "info";

export default function AskYourAi({ budget, onNotify, compact = false, shareSnapshot = false, onStage }: {
  budget: Budget;
  onNotify: (text: string, kind?: NoticeKind) => void;
  compact?: boolean;
  shareSnapshot?: boolean;
  onStage?: (proposal: AgentProposal) => Promise<void>;
}) {
  const titleId = useId();
  const previewTitleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [statusKind, setStatusKind] = useState<NoticeKind>("info");
  const [prompt, setPrompt] = useState("");
  const [serviceName, setServiceName] = useState("");
  const snapshot = () => buildAiSnapshot(budget, { asOf: localDate() });

  useEffect(() => {
    const refresh = () => setServiceName(connectedDefaultAiService(loadAiServices())?.name ?? "");
    refresh();
    window.addEventListener("fenu:ai-services", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("fenu:ai-services", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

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
        setStatusKind("info");
        onNotify(message, "info");
        return;
      }
      if (result.method === "failed") {
        const message = "Could not share or copy. Open Preview to copy the snapshot.";
        setStatus(message);
        setStatusKind("error");
        onNotify(message, "error");
        return;
      }
      const message = "Shared snapshot";
      setStatus(message);
      setStatusKind("success");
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
      setStatusKind("info");
      onNotify(message, "info");
    } catch {
      const message = "Could not copy. Select the preview text and copy it yourself.";
      setStatus(message);
      setStatusKind("error");
      onNotify(message, "error");
    }
  }

  async function sendToConnectedService() {
    const service = connectedDefaultAiService(loadAiServices());
    if (!service) {
      const message = "Connect Gemini, Grok, or Muse in Settings first.";
      setStatus(message);
      setStatusKind("error");
      onNotify(message, "error");
      return;
    }
    setBusy(true);
    try {
      const secret = await readAiServiceSecret(service);
      const result = await sendAiServiceProposal({
        service,
        secret,
        budget,
        snapshot: snapshot(),
        prompt,
        fetcher: nativeSystemAvailable() ? nativeAiFetch as typeof fetch : fetch,
      });
      if (!onStage) throw new Error("TabCheck could not open To check for this proposal.");
      await onStage(result.proposal);
      const message = `${service.name} sent ${result.cards.length} review ${result.cards.length === 1 ? "card" : "cards"} to To check.`;
      setStatus(message);
      setStatusKind("success");
      onNotify(message, "success");
      setPreviewOpen(false);
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "The AI service could not return a review card.";
      setStatus(message);
      setStatusKind("error");
      onNotify(message, "error");
    } finally {
      setBusy(false);
    }
  }

  const directSend = serviceName ? (
    <div className="ask-your-ai-direct">
      <label className="ask-your-ai-preview-label">
        Optional short prompt
        <textarea maxLength={400} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="e.g. Flag a tight category and draft one spend." />
      </label>
      <button type="button" className="primary" disabled={busy} onClick={() => void sendToConnectedService()}>
        {busy ? `Sending to ${serviceName}…` : `Send to ${serviceName}`}
      </button>
      <p>Cards land in To check. Nothing is saved to the ledger until you approve.</p>
    </div>
  ) : null;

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
        <p>{serviceName
          ? `This is exactly what Ask your AI will share or copy. Send to ${serviceName} goes from this device to that provider.`
          : "This is exactly what Ask your AI will share or copy. TabCheck does not send it to a server."}</p>
        <label className="ask-your-ai-preview-label">
          Snapshot
          <textarea readOnly value={previewOpen ? snapshot() : ""} />
        </label>
        {directSend}
        <div className="ask-your-ai-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void shareCurrentSnapshot()}>
            {busy ? "Opening share…" : "Ask your AI"}
          </button>
          <button type="button" className="outline-button" onClick={() => void copySnapshot()}>
            Copy snapshot
          </button>
        </div>
        {status && <p className={statusKind === "error" ? "ask-your-ai-status error" : "ask-your-ai-status"} role={statusKind === "error" ? "alert" : "status"}>{status}</p>}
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
        {status && <p className={statusKind === "error" ? "ask-your-ai-status error" : "ask-your-ai-status"} role={statusKind === "error" ? "alert" : "status"}>{status}</p>}
      </div>
      <div className="ask-your-ai-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void shareCurrentSnapshot()}>
          {busy ? "Opening share…" : "Ask your AI"}
        </button>
        <button type="button" className="outline-button" onClick={() => setPreviewOpen(true)}>
          Preview
        </button>
      </div>
      {directSend}
      {preview}
    </section>
  );
}
