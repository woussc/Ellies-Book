"use client";

import { useEffect, useState } from "react";
import { copyAiPack, shareAiPack } from "./ai-share";
import AskYourAi from "./ask-your-ai";
import { nativeMcpStatus, nativeSystemAvailable, startNativeMcpConnector, stopNativeMcpConnector, type NativeMcpStatus } from "./native-system";
import type { Budget } from "./model.mjs";
import { CaptureGlyph } from "./capture-sheet";
import AgentInputSheet from "./agent-input-sheet";
import { budgetPeriodKey } from "./agent-proposal-model.mjs";
import "./connect-page.css";

function mcpSetupText(status: NativeMcpStatus) {
  return JSON.stringify({
    url: status.url,
    transport: "streamable-http",
    headers: { Authorization: `Bearer ${status.token}` },
    access: status.tokenScope,
    expiresAt: status.tokenExpiresAt,
  }, null, 2);
}

export default function ConnectPage({ pack, book, onClose, backLabel = "Settings", desktopMcpOn, desktopMcpMessage, setDesktopMcpToken, onNotify }: {
  pack: string; book: Budget; onClose: () => void; backLabel?: string;
  desktopMcpOn: boolean; desktopMcpMessage: string; setDesktopMcpToken: (token: string) => void;
  onNotify?: (text: string, kind?: "success" | "error" | "info") => void;
}) {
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

  async function toggleDesktopMcp() {
    if (desktopMcpOn) {
      setDesktopMcpToken("");
      setMcpMessage("Claude Desktop disconnected.");
      return;
    }
    try {
      const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
      await navigator.clipboard.writeText(JSON.stringify({ mcpServers: { fenu: {
        command: "node",
        args: ["/absolute/path/to/scripts/ellies-book-mcp.mjs", "/absolute/path/to/ellies-book.md"],
        env: { ELLIES_BOOK_MCP_PROPOSE: "1", FENU_DESKTOP_MCP_ORIGIN: location.origin, FENU_DESKTOP_MCP_TOKEN: token },
      } } }, null, 2));
      setMcpMessage("Setup copied. Paste it into Claude Desktop, then restart Claude Desktop.");
      setDesktopMcpToken(token);
    } catch {
      setMcpMessage("Could not copy the Claude Desktop setup. Allow clipboard access and try again.");
    }
  }

  return (
    <div className="library-page connect-page">
      <header className="library-heading"><div><p>{book.name}</p><h1>Connect</h1><p>Use your own provider key or let a local MCP client read and propose.</p></div><button type="button" className="connect-back" aria-label={`Back to ${backLabel}`} onClick={onClose}><CaptureGlyph name="back"/>{backLabel}</button></header>
      <a className="connect-jump" href="#local-mcp"><CaptureGlyph name="arrow"/>Jump to local MCP</a>
      <AskYourAi budget={book} onNotify={onNotify ?? ((text) => setMessage(text))} />
      <div className="connect-grid">
        <section className="connect-card" aria-label="Provider keys">
          <AgentInputSheet budget={book} configureOnly key={`${book.id}:${budgetPeriodKey(book)}`}/>
          <aside className="connect-disclosure"><strong>What leaves this device</strong><p>Your prompt and the selected budget fields go to the provider you choose. A receipt photo goes only when you choose to send a scan. The provider gets your key for authentication; Fenu does not relay the request.</p></aside>
        </section>
      <section id="local-mcp" className="ai-connect" aria-labelledby="ai-connect-title" tabIndex={-1}>
        <div className="agent-section-head"><h2 id="ai-connect-title">Local MCP</h2><span>{mcpStatus?.running ? "Running" : desktopMcpOn ? "On" : "Off"}</span></div>
        <p>A compatible local client can read the current project or leave drafts. It cannot approve drafts or settle bills.</p>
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
          <div className="form-pair">
            <label className="field">Location<select disabled><option>This device only</option></select></label>
            <label className="field">Access<select disabled><option>Read backup + propose</option></select></label>
          </div>
          <button type="button" className="secondary" onClick={() => void toggleDesktopMcp()}>{desktopMcpOn ? "Disconnect Claude Desktop" : "Connect Claude Desktop and copy setup"}</button>
          <p className="hint">Use an exported Markdown backup on this computer. Keep Fenu open to receive drafts.</p>
          <details className="connect-cli"><summary>Connect to a saved backup on this computer</summary><pre className="ai-mcp-command">node scripts/ellies-book-mcp.mjs /absolute/path/to/ellies-book.md</pre></details>
        </>}
        <p role="status" className="ai-provider-status">{mcpMessage} {desktopMcpMessage}</p>
        <aside className="connect-disclosure"><strong>No hosted MCP endpoint</strong><p>Only a client you connect can request permitted data. That client may send its results to its model provider.</p></aside>
      </section>
      </div>
      <details className="connect-card ai-exact-copy">
      <summary>Share a read-only copy manually</summary>
      <p>Includes budget totals, categories, entries, project notes and {entryNotes} entry {entryNotes === 1 ? "note" : "notes"}. Only share with an app you trust.</p>
      <div className="ai-sheet-actions">
        <button className="primary" disabled={busy} onClick={share}>{busy ? "Opening share…" : "Share to AI app"}</button>
        <button className="secondary" disabled={busy} onClick={async () => {
          try { await copyAiPack(pack); setMessage("Copied for AI."); }
          catch { setOfferDownload(true); setMessage("Could not copy. Select the preview text or download a copy."); }
        }}>Copy for AI</button>
      </div>
      <p role="status">{message}</p>
      {offerDownload && <a className="text-button" download="fenu-ai.md" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(pack)}`}>Download AI copy</a>}
      <details className="ai-exact-copy">
        <summary>See exactly what’s shared</summary>
        <label className="field">Exact copy
          <textarea className="ai-pack-preview" readOnly value={pack} />
        </label>
      </details>
      </details>
    </div>
  );
}
