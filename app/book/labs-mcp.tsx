"use client";

import { useEffect, useState } from "react";
import { nativeMcpStatus, nativeSystemAvailable, startNativeMcpConnector, stopNativeMcpConnector, type NativeMcpStatus } from "./native-system";

function mcpSetupText(status: NativeMcpStatus) {
  return JSON.stringify({
    url: status.url,
    transport: "streamable-http",
    headers: { Authorization: `Bearer ${status.token}` },
    access: status.tokenScope,
    expiresAt: status.tokenExpiresAt,
  }, null, 2);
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
        setMcpMessage(`${scope === "network" ? "MCP connector is on for devices on this network" : "MCP connector is on for this iPhone"} while TabCheck stays open. Access: ${access === "propose" ? "read plus proposal drafts" : "read only"}${includeNotes ? " including notes" : " without notes"}.`);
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
    <section id="desktop-lan-mcp" className="ai-connect labs-mcp" aria-labelledby="labs-mcp-title">
      <div className="agent-section-head"><h3 id="labs-mcp-title">Desktop LAN MCP</h3><span>{mcpStatus?.running ? "Running" : desktopMcpOn ? "On" : "Off"}</span></div>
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
