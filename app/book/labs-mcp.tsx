"use client";

import { useEffect, useRef, useState } from "react";
import { copyNativeMcpSetup, nativeMcpStatus, nativeSystemAvailable, rotateNativeMcpConnector, startNativeMcpConnector, stopNativeMcpConnector, type NativeMcpStatus } from "./native-system";

function expiresLabel(expiresAt: string) {
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return "When stopped";
  const minutes = Math.max(0, Math.round((at - Date.now()) / 60000));
  return `Expires in ${minutes} min`;
}

export default function LabsMcp({ desktopMcpOn, desktopMcpMessage, setDesktopMcpToken }: {
  desktopMcpOn: boolean;
  desktopMcpMessage: string;
  setDesktopMcpToken: (token: string) => void;
}) {
  const [mcpStatus, setMcpStatus] = useState<NativeMcpStatus | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpMessage, setMcpMessage] = useState("");
  const [scope, setScope] = useState<"device" | "network">("device");
  const [access, setAccess] = useState<"read" | "propose">("read");
  const [includeNotes, setIncludeNotes] = useState(false);
  const [confirmLan, setConfirmLan] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [expiresText, setExpiresText] = useState("");
  const safeButton = useRef<HTMLButtonElement>(null);
  const native = nativeSystemAvailable();

  useEffect(() => {
    if (!native) return;
    let live = true;
    const refresh = () => {
      void nativeMcpStatus().then((status) => {
        if (!live) return;
        setMcpStatus(status);
        if (status?.running) {
          setScope(status.allowLan ? "network" : "device");
          setAccess(status.allowProposals ? "propose" : "read");
          setIncludeNotes(status.allowNotes);
          setExpiresText(expiresLabel(status.tokenExpiresAt));
        }
      }).catch(() => {});
    };
    refresh();
    const onResume = () => refresh();
    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);
    return () => {
      live = false;
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [native]);

  useEffect(() => {
    if (!mcpStatus?.running || !mcpStatus.tokenExpiresAt) return;
    const at = Date.parse(mcpStatus.tokenExpiresAt);
    if (!Number.isFinite(at)) return;
    const delay = Math.max(0, at - Date.now());
    const timer = window.setTimeout(() => {
      void nativeMcpStatus().then((status) => {
        setMcpStatus(status);
        setExpiresText(status?.tokenExpiresAt ? expiresLabel(status.tokenExpiresAt) : "");
      }).catch(() => {});
    }, delay);
    const tick = window.setInterval(() => setExpiresText(expiresLabel(mcpStatus.tokenExpiresAt)), 30000);
    return () => { window.clearTimeout(timer); window.clearInterval(tick); };
  }, [mcpStatus?.running, mcpStatus?.tokenExpiresAt]);

  useEffect(() => {
    if (confirmLan) safeButton.current?.focus();
  }, [confirmLan]);

  async function startConnector() {
    setMcpBusy(true);
    setMcpMessage("");
    try {
      const status = await startNativeMcpConnector(scope === "network", access === "propose", includeNotes);
      setMcpStatus(status);
      setExpiresText(status?.tokenExpiresAt ? expiresLabel(status.tokenExpiresAt) : "");
      setMcpMessage(`${scope === "network" ? "MCP connector is on for devices on this network" : "MCP connector is on for this iPhone"} while TabCheck stays open. Access: ${access === "propose" ? "read plus proposal drafts" : "read only"}${includeNotes ? " including notes" : " without notes"}.`);
    } catch (error) {
      setMcpMessage(error instanceof Error ? error.message : "Could not update the MCP connector.");
    } finally {
      setMcpBusy(false);
      setConfirmLan(false);
    }
  }

  async function toggleMcp() {
    if (mcpStatus?.running) {
      setMcpBusy(true);
      setMcpMessage("");
      try {
        const status = await stopNativeMcpConnector();
        setMcpStatus(status);
        setMcpMessage("MCP connector stopped. AI apps can no longer read this book.");
      } catch (error) {
        setMcpMessage(error instanceof Error ? error.message : "Could not update the MCP connector.");
      } finally {
        setMcpBusy(false);
      }
      return;
    }
    if (scope === "network") {
      setConfirmLan(true);
      return;
    }
    await startConnector();
  }

  async function copyMcpSetup() {
    if (!mcpStatus?.running) return;
    try {
      await copyNativeMcpSetup();
      setMcpMessage("Copied. Paste it into an AI app you trust within a minute. It clears from the clipboard after that.");
    } catch {
      setMcpMessage("Couldn't copy the connection details.");
    }
  }

  async function rotateMcp() {
    setMcpBusy(true);
    try {
      const status = await rotateNativeMcpConnector();
      setMcpStatus(status);
      setExpiresText(status?.tokenExpiresAt ? expiresLabel(status.tokenExpiresAt) : "");
      setMcpMessage("New details are ready. The old ones no longer work. Copy them again.");
    } catch (error) {
      setMcpMessage(error instanceof Error ? error.message : "Could not make new connection details.");
    } finally {
      setMcpBusy(false);
      setConfirmRotate(false);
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
    <section id="desktop-lan-mcp" className="ai-connect labs-mcp" aria-labelledby="labs-mcp-title">
      <div className="agent-section-head"><h3 id="labs-mcp-title">Desktop LAN MCP</h3><span>{mcpStatus?.running ? (mcpStatus.allowLan ? "Shared on Wi-Fi · not encrypted" : "Running") : desktopMcpOn ? "On" : "Off"}</span></div>
      <p>For desktop/LAN agents on the same Wi-Fi; pauses when the phone sleeps.</p>
      <p>A compatible local client can read the current project or leave drafts. It cannot approve drafts or settle bills.</p>
      {native ? <>
        <div className="ai-scope" role="radiogroup" aria-label="Connector scope">
          <div className="ai-scope-choice">
            <input id="mcp-scope-device" type="radio" name="mcp-scope" checked={scope === "device"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setScope("device")} />
            <label htmlFor="mcp-scope-device"><span className="sr-only">This iPhone only</span><span aria-hidden="true"><strong>This iPhone only</strong><small>Localhost only. Best for a quick switch to an AI app on this iPhone.</small></span></label>
          </div>
          <div className="ai-scope-choice">
            <input id="mcp-scope-network" type="radio" name="mcp-scope" checked={scope === "network"} disabled={mcpStatus?.running || mcpBusy} onChange={() => setScope("network")} />
            <label htmlFor="mcp-scope-network"><span className="sr-only">Devices on this network</span><span aria-hidden="true"><strong>Devices on this network</strong><small>{"For a Mac or another device on your home Wi-Fi. This connection isn't encrypted, so skip public or shared Wi-Fi."}</small></span></label>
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
        {confirmLan && <div className="labs-mcp-confirm" role="dialog" aria-labelledby="labs-lan-title">
          <h4 id="labs-lan-title">Share on your Wi-Fi?</h4>
          <p>{`Anyone on this Wi-Fi who gets the connection details could read your book${includeNotes ? ", including private notes" : ""}${access === "propose" ? " and add suggestions to To check" : ""}. This connection isn't encrypted. It switches off after 1 hour or when you close TabCheck.`}</p>
          <div className="ai-mcp-actions">
            <button type="button" className="primary" disabled={mcpBusy} onClick={() => void startConnector()}>Share on Wi-Fi</button>
            <button type="button" className="secondary" ref={safeButton} onClick={() => setConfirmLan(false)}>Keep it on this iPhone</button>
          </div>
        </div>}
        <div className="ai-mcp-actions">
          <button type="button" className="primary" disabled={mcpBusy} onClick={() => void toggleMcp()}>{mcpBusy ? "Updating…" : mcpStatus?.running ? "Stop MCP connector" : "Start MCP connector"}</button>
          {mcpStatus?.running && <button type="button" className="secondary" onClick={() => void copyMcpSetup()}>Copy connection details</button>}
          {mcpStatus?.running && <button type="button" className="outline-button" onClick={() => setConfirmRotate(true)}>New connection details</button>}
        </div>
        {confirmRotate && <div className="labs-mcp-confirm" role="dialog" aria-labelledby="labs-rotate-title">
          <h4 id="labs-rotate-title">Make new connection details?</h4>
          <p>This signs out any AI app using the old details.</p>
          <div className="ai-mcp-actions">
            <button type="button" className="primary" disabled={mcpBusy} onClick={() => void rotateMcp()}>Make new details</button>
            <button type="button" className="secondary" onClick={() => setConfirmRotate(false)}>Keep current details</button>
          </div>
        </div>}
        {mcpStatus?.running && <dl className="ai-mcp-details">
          <div><dt>Endpoint</dt><dd>{mcpStatus.url}</dd></div>
          <div><dt>Connection details</dt><dd>Made fresh each time you start</dd></div>
          <div><dt>Access</dt><dd>{mcpStatus.allowProposals ? "Read + proposal drafts" : "Read only"}{mcpStatus.allowNotes ? " · notes included" : " · notes excluded"}</dd></div>
          <div><dt>Expires</dt><dd>{expiresText || "When stopped"}</dd></div>
          <div><dt>Availability</dt><dd>While TabCheck is open, plus a short iOS-granted app-switching window</dd></div>
        </dl>}
      </> : <>
        <div className="form-pair">
          <label className="field">Location<select disabled><option>This device only</option></select></label>
          <label className="field">Access<select disabled><option>Read backup + propose</option></select></label>
        </div>
        <button type="button" className="secondary" onClick={() => void toggleDesktopMcp()}>{desktopMcpOn ? "Disconnect Claude Desktop" : "Connect Claude Desktop and copy setup"}</button>
        <p className="hint">Use an exported Markdown backup on this computer. Keep TabCheck open to receive drafts.</p>
        <details className="connect-cli"><summary>Connect to a saved backup on this computer</summary><pre className="ai-mcp-command">node scripts/ellies-book-mcp.mjs /absolute/path/to/ellies-book.md</pre></details>
      </>}
      <p role="status" className="ai-provider-status">{mcpMessage} {desktopMcpMessage}</p>
      <aside className="connect-disclosure"><strong>No hosted MCP endpoint</strong><p>Only a client you connect can request permitted data. That client may send its results to its model provider.</p></aside>
    </section>
  );
}
