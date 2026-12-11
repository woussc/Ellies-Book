"use client";

import { useEffect, useRef, useState } from "react";
import { copyAiPack, shareAiPack } from "./ai-share";
import { nativeMcpStatus, nativeSystemAvailable, startNativeMcpConnector, stopNativeMcpConnector, type NativeMcpStatus } from "./native-system";
import type { Budget } from "./model.mjs";

function mcpSetupText(status: NativeMcpStatus) {
  return JSON.stringify({
    url: status.url,
    transport: "streamable-http",
    headers: { Authorization: `Bearer ${status.token}` },
    access: status.tokenScope,
    expiresAt: status.tokenExpiresAt,
  }, null, 2);
}

export default function AskAiSheet({ pack, book, onClose }: { pack: string; book: Budget; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [offerDownload, setOfferDownload] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<NativeMcpStatus | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpMessage, setMcpMessage] = useState("");
  const [scope, setScope] = useState<"device" | "network">("device");
  const [access, setAccess] = useState<"read" | "propose">("read");
  const [includeNotes, setIncludeNotes] = useState(false);
  const entryNotes = book.expenses.filter(entry => entry.notes).length;
  const native = nativeSystemAvailable();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!native) return;
    let live = true;
    void nativeMcpStatus().then((status) => {
      if (live) {
        setMcpStatus(status);
        if (status?.running) {
          setScope(status.allowLan ? "network" : "device");
          setAccess(status.allowProposals ? "propose" : "read");
          setIncludeNotes(status.allowNotes);
        }
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [native]);

  async function share() {
    setBusy(true);
    try {
      const result = await shareAiPack(pack);
      setOfferDownload(result.offerDownload);
      setMessage(result.method === "cancelled" ? "Sharing cancelled. Your book has not changed."
        : result.method === "clipboard" ? "Copied for AI. You can also download a copy below."
        : result.method === "download" ? "Sharing and copying are not available. Download a copy below."
        : "Shared a copy. Your book has not changed.");
    } catch {
      setOfferDownload(true);
      setMessage("Could not share this copy. Try copying or downloading it instead.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleMcp() {
    setMcpBusy(true);
    setMcpMessage("");
    try {
      if (mcpStatus?.running) {
        const status = await stopNativeMcpConnector();
        setMcpStatus(status);
        setMcpMessage("MCP connector stopped. AI apps can no longer read this book.");
      } else {
        const status = await startNativeMcpConnector(scope === "network", access === "propose", includeNotes);
        setMcpStatus(status);
        setMcpMessage(`${scope === "network" ? "MCP connector is on for devices on this network" : "MCP connector is on for this iPhone"} while Fenu stays open. Access: ${access === "propose" ? "read plus proposal drafts" : "read only"}${includeNotes ? " including notes" : " without notes"}.`);
      }
    } catch (error) {
      setMcpMessage(error instanceof Error ? error.message : "Could not update the MCP connector.");
    } finally {
      setMcpBusy(false);
    }
  }

  async function copyMcpSetup() {
    if (!mcpStatus?.running) return;
    try {
      await navigator.clipboard.writeText(mcpSetupText(mcpStatus));
      setMcpMessage("Copied the MCP URL and bearer token. Paste them only into an AI app you trust.");
    } catch {
      setMcpMessage("Could not copy the MCP connection details.");
    }
  }

  return (
    <dialog ref={dialog} className="ai-sheet" aria-labelledby="ask-ai-title" aria-describedby="ask-ai-description" onClose={onClose}>
      <div className="ai-sheet-heading">
        <h2 id="ask-ai-title">Ask AI</h2>
        <button className="text-button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p id="ask-ai-description">Connect an AI app through the open MCP connector, or share a read-only copy manually. Nothing is sent to us.</p>
      <section className="ai-share-contents" aria-labelledby="ai-shared-title">
        <h3 id="ai-shared-title">What AI can read</h3>
        <ul>
          <li>Budget totals</li>
          <li>{book.categories.length} {book.categories.length === 1 ? "category" : "categories"}</li>
          <li>{book.expenses.length} spending {book.expenses.length === 1 ? "entry" : "entries"}</li>
          <li>{entryNotes} entry {entryNotes === 1 ? "note" : "notes"}</li>
          <li>{book.notes.trim() ? "Project notes" : "Project notes (none added yet)"}</li>
        </ul>
      </section>

      <section className="ai-connect" aria-labelledby="ai-connect-title">
        <h3 id="ai-connect-title">Open MCP connector</h3>
        <p>AI apps connect to Fenu through the Model Context Protocol. Financial record access is read-only; optional proposal access can create review drafts only. Fenu never exposes a write or apply tool, uploads your book, or answers as an AI model itself.</p>
        {native ? <>
          <div className="ai-scope" role="radiogroup" aria-label="Connector scope">
            <div className="ai-scope-choice">
              <input id="mcp-scope-device" type="radio" name="mcp-scope" checked={scope === "device"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setScope("device")} />
              <label htmlFor="mcp-scope-device"><span className="sr-only">This iPhone only</span><span aria-hidden="true"><strong>This iPhone only</strong><small>Localhost only. Best for a quick switch to an AI app on this iPhone.</small></span></label>
            </div>
            <div className="ai-scope-choice">
              <input id="mcp-scope-network" type="radio" name="mcp-scope" checked={scope === "network"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setScope("network")} />
              <label htmlFor="mcp-scope-network"><span className="sr-only">Devices on this network</span><span aria-hidden="true"><strong>Devices on this network</strong><small>For a Mac or another device. Use trusted Wi-Fi; the bearer token is still required.</small></span></label>
            </div>
          </div>
          <label className="ai-notes-choice"><input type="checkbox" aria-label="Include private notes" checked={includeNotes} disabled={mcpStatus?.running || mcpBusy} onChange={(event) => setIncludeNotes(event.target.checked)} /><span><strong>Include private notes</strong><small>Off by default. Turn on only when the AI task needs project or entry notes.</small></span></label>
          <div className="ai-scope" role="radiogroup" aria-label="Connector access">
            <div className="ai-scope-choice">
              <input id="mcp-access-read" type="radio" name="mcp-access" checked={access === "read"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setAccess("read")} />
              <label htmlFor="mcp-access-read"><span className="sr-only">Read only</span><span aria-hidden="true"><strong>Read only</strong><small>AI can read compact book context but cannot create proposals.</small></span></label>
            </div>
            <div className="ai-scope-choice">
              <input id="mcp-access-propose" type="radio" name="mcp-access" checked={access === "propose"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setAccess("propose")} />
              <label htmlFor="mcp-access-propose"><span className="sr-only">Read and propose</span><span aria-hidden="true"><strong>Read and propose</strong><small>AI can store reviewed draft proposals. It still cannot apply, overwrite or delete records.</small></span></label>
            </div>
          </div>
          <div className="ai-mcp-actions">
            <button type="button" className="primary" disabled={mcpBusy} onClick={toggleMcp}>{mcpBusy ? "Updating…" : mcpStatus?.running ? "Stop MCP connector" : "Start MCP connector"}</button>
            {mcpStatus?.running && <button type="button" className="secondary" onClick={copyMcpSetup}>Copy connection details</button>}
          </div>
          {mcpStatus?.running && <dl className="ai-mcp-details">
            <div><dt>Endpoint</dt><dd>{mcpStatus.url}</dd></div>
            <div><dt>Token</dt><dd>Stored in Keychain · copied with connection details</dd></div>
            <div><dt>Access</dt><dd>{mcpStatus.allowProposals ? "Read + proposal drafts" : "Read only"}{mcpStatus.allowNotes ? " · notes included" : " · notes excluded"}</dd></div>
            <div><dt>Expires</dt><dd>{mcpStatus.tokenExpiresAt ? new Date(mcpStatus.tokenExpiresAt).toLocaleString() : "When stopped"}</dd></div>
            <div><dt>Availability</dt><dd>While Fenu is open, plus a short iOS-granted app-switching window</dd></div>
          </dl>}
        </> : <>
          <p className="hint">In the native iPhone app this connector runs on the device and serves the currently open book. For a saved Markdown backup on a computer, use the existing stdio connector:</p>
          <pre className="ai-mcp-command">node scripts/ellies-book-mcp.mjs /absolute/path/to/ellies-book.md</pre>
        </>}
        <p role="status" className="ai-provider-status">{mcpMessage}</p>
      </section>

      <section className="ai-questions" aria-labelledby="ai-questions-title">
        <h3 id="ai-questions-title">Try asking through your AI app</h3>
        <ul>
          <li>Where am I overspending?</li>
          <li>What’s left for the rest of the month?</li>
          <li>Write a short update for my partner.</li>
        </ul>
      </section>

      <div className="ai-sheet-actions">
        <button className="primary" disabled={busy} onClick={share}>{busy ? "Opening share…" : "Share to AI app"}</button>
        <button className="secondary" disabled={busy} onClick={async () => {
          try { await copyAiPack(pack); setMessage("Copied for AI."); }
          catch { setOfferDownload(true); setMessage("Could not copy. Select the preview text or download a copy."); }
        }}>Copy for AI</button>
      </div>
      <p className="hint">Manual sharing is a fallback for AI apps that do not support MCP. Only share with an app you trust.</p>
      <p role="status">{message}</p>
      {offerDownload && <a className="text-button" download="fenu-ai.md" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(pack)}`}>Download AI copy</a>}
      <details className="ai-exact-copy">
        <summary>See exactly what’s shared</summary>
        <label className="field">Exact copy
          <textarea className="ai-pack-preview" readOnly value={pack} />
        </label>
      </details>
    </dialog>
  );
}
