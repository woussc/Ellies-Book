"use client";

import { useEffect, useMemo, useState } from "react";
import { copyAiPack, shareAiPack } from "./ai-share";
import AskYourAi from "./ask-your-ai";
import type { Budget } from "./model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
import { CaptureGlyph } from "./capture-sheet";
import { AI_SERVICE_CATALOG, defaultAiServiceDraft, museEndpointHint } from "./ai-service-catalog.mjs";
import {
  buildGoogleOAuthUrl,
  buildOpenRouterOAuthUrl,
  createPkcePair,
  oauthRedirectUri,
  writeOAuthSession,
} from "./ai-oauth-pkce.mjs";
import { testAiServiceConnection } from "./ai-service-client.mjs";
import {
  connectAiService,
  connectedDefaultAiService,
  disconnectAiService,
  loadAiServices,
  loadDefaultAiServiceId,
  readAiServiceSecret,
  saveDefaultAiServiceId,
  type AiServiceRecord,
} from "./ai-service-store";
import { nativeAiFetch, nativeSystemAvailable } from "./native-system";
import "./connect-page.css";
import "./ai-services.css";

type Draft = ReturnType<typeof defaultAiServiceDraft> & { key: string };

function blankDraft(id: AiServiceRecord["id"]): Draft {
  return { ...defaultAiServiceDraft(id), key: "" };
}

export default function AiServicesPage({ pack, book, onClose, backLabel = "Settings", onNotify, onStage }: {
  pack: string;
  book: Budget;
  onClose: () => void;
  backLabel?: string;
  onNotify?: (text: string, kind?: "success" | "error" | "info") => void;
  onStage?: (proposal: AgentProposal) => Promise<void>;
}) {
  const [services, setServices] = useState<AiServiceRecord[]>(() => loadAiServices());
  const [defaultId, setDefaultId] = useState(() => loadDefaultAiServiceId());
  const [picker, setPicker] = useState<AiServiceRecord["id"] | "">("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [offerDownload, setOfferDownload] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const entryNotes = book.expenses.filter(entry => entry.notes).length;
  const connected = useMemo(() => new Map(services.map((service) => [service.id, service])), [services]);
  const active = connectedDefaultAiService(services, defaultId);

  useEffect(() => {
    const refresh = () => {
      setServices(loadAiServices());
      setDefaultId(loadDefaultAiServiceId());
    };
    window.addEventListener("fenu:ai-services", refresh);
    return () => window.removeEventListener("fenu:ai-services", refresh);
  }, []);

  function openProvider(id: AiServiceRecord["id"]) {
    const existing = connected.get(id);
    setPicker(id);
    setError("");
    setMessage("");
    setDraft(existing ? { ...existing, key: "" } : blankDraft(id));
  }

  async function saveProvider() {
    if (!draft) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const service = await connectAiService(draft, draft.key.trim());
      setServices(loadAiServices());
      setDefaultId(loadDefaultAiServiceId());
      setDraft({ ...service, key: "" });
      setMessage(`${service.name} is connected on this device.`);
      onNotify?.(`${service.name} connected`, "success");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save this AI service.");
    } finally { setBusy(false); }
  }

  async function testProvider(service: AiServiceRecord) {
    setBusy(true); setError(""); setMessage("");
    try {
      const secret = draft?.id === service.id && draft.key.trim() ? draft.key.trim() : await readAiServiceSecret(service);
      await testAiServiceConnection(service, secret, nativeSystemAvailable() ? nativeAiFetch as typeof fetch : fetch);
      setMessage(`${service.name} answered. Status: Connected.`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not test this connection.");
    } finally { setBusy(false); }
  }

  async function removeProvider(service: AiServiceRecord) {
    setBusy(true); setError("");
    try {
      await disconnectAiService(service.id);
      setServices(loadAiServices());
      setDefaultId(loadDefaultAiServiceId());
      setDraft(blankDraft(service.id));
      setMessage(`${service.name} was removed from this device.`);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not remove this AI service.");
    } finally { setBusy(false); }
  }

  async function startGoogleOAuth() {
    if (!draft?.oauthClientId.trim()) { setError("Enter a Google OAuth Client ID, or use a Gemini API key instead."); return; }
    const pair = await createPkcePair();
    const redirectUri = oauthRedirectUri();
    writeOAuthSession({ provider: "gemini", verifier: pair.verifier, state: pair.state, clientId: draft.oauthClientId.trim(), redirectUri, model: draft.model });
    location.assign(buildGoogleOAuthUrl({ clientId: draft.oauthClientId.trim(), redirectUri, challenge: pair.challenge, state: pair.state }));
  }

  async function startOpenRouterOAuth() {
    const pair = await createPkcePair();
    const redirectUri = oauthRedirectUri();
    writeOAuthSession({ provider: "grok", verifier: pair.verifier, state: pair.state, redirectUri, model: draft?.model || "x-ai/grok-4" });
    location.assign(buildOpenRouterOAuthUrl({ callbackUrl: redirectUri, challenge: pair.challenge, state: pair.state }));
  }

  async function share() {
    setShareBusy(true);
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
    } finally { setShareBusy(false); }
  }

  const catalog = Object.values(AI_SERVICE_CATALOG);

  return (
    <div className="library-page connect-page ai-services-page">
      <header className="library-heading">
        <div>
          <p>{book.name}</p>
          <h1>AI services</h1>
          <p>Add AI service. Optional power setup. Requests go from this device to the provider you pick.</p>
        </div>
        <button type="button" className="connect-back" aria-label={`Back to ${backLabel}`} onClick={onClose}><CaptureGlyph name="back"/>{backLabel}</button>
      </header>
      <AskYourAi budget={book} onNotify={onNotify ?? ((text) => setMessage(text))} onStage={onStage} />
      <section className="connect-card ai-service-picker" aria-labelledby="ai-service-picker-title">
        <div className="agent-section-head">
          <h2 id="ai-service-picker-title">Add AI service</h2>
          <span>{active ? `${active.name} default` : "None connected"}</span>
        </div>
        <p>Gemini, Grok, and Muse stay on this device. TabCheck does not run a relay server.</p>
        <ul className="ai-service-list">
          {catalog.map((item) => {
            const service = connected.get(item.id as AiServiceRecord["id"]);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => openProvider(item.id as AiServiceRecord["id"])}>
                  <span className="connect-provider-mark" aria-hidden="true"><CaptureGlyph name="agent"/></span>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{item.vendor} · {item.summary}</small>
                  </span>
                  <span className={service ? "ai-service-status connected" : "ai-service-status"}>
                    {service ? "Connected" : "Add"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {draft && picker && (
          <form className="ai-service-form" onSubmit={(event) => { event.preventDefault(); void saveProvider(); }}>
            <h3>{AI_SERVICE_CATALOG[picker].name}</h3>
            {connected.get(picker) && <p className="ai-service-connected-label"><span aria-hidden="true">●</span> Connected</p>}
            {picker === "gemini" && <>
              <label className="field">Gemini API key<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value, authMethod: "api-key" })} placeholder="API key" /></label>
              <p className="hint">API key is the fastest path. Optional Google sign-in needs your own OAuth Client ID.</p>
              <label className="field">Google OAuth Client ID<input value={draft.oauthClientId} onChange={(event) => setDraft({ ...draft, oauthClientId: event.target.value })} placeholder="Optional Client ID" /></label>
              <button type="button" className="secondary" onClick={() => void startGoogleOAuth()}>Sign in with Google</button>
            </>}
            {picker === "grok" && <>
              <label className="field">Endpoint<input value={draft.endpoint} readOnly /></label>
              <label className="field">Grok API key<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value, authMethod: "api-key", endpoint: "https://api.x.ai/v1" })} /></label>
              <button type="button" className="secondary" onClick={() => void startOpenRouterOAuth()}>Sign in with OpenRouter</button>
              <p className="hint">OpenRouter uses one-tap browser sign-in and stores the returned key on this device.</p>
            </>}
            {picker === "muse" && <>
              <label className="field">HTTPS endpoint<input inputMode="url" value={draft.endpoint} onChange={(event) => setDraft({ ...draft, endpoint: event.target.value, authMethod: "bearer" })} placeholder="https://muse.example/v1" /></label>
              <p className="hint">{museEndpointHint(draft.endpoint)}</p>
              <label className="field">Bearer token (optional)<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
            </>}
            <label className="field">Model<input value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} placeholder={picker === "muse" ? "e.g. muse-1" : undefined} /></label>
            <div className="ai-service-actions">
              <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : connected.get(picker) ? "Save changes" : "Connect"}</button>
              {connected.get(picker) && <button type="button" className="secondary" disabled={busy} onClick={() => void testProvider(connected.get(picker)!)}>Test connection</button>}
              {connected.get(picker) && <button type="button" className="outline-button" disabled={busy} onClick={() => void removeProvider(connected.get(picker)!)}>Remove</button>}
              {connected.get(picker) && defaultId !== picker && <button type="button" className="outline-button" onClick={() => { saveDefaultAiServiceId(picker); setDefaultId(picker); setMessage(`${AI_SERVICE_CATALOG[picker].name} is the default AI service.`); }}>Use as default</button>}
            </div>
          </form>
        )}
        <aside className="connect-disclosure"><strong>What leaves this device</strong><p>Your prompt and the selected budget fields go to the provider you choose. Credentials stay on this device and are never written to Activity.</p></aside>
        {error && <p className="error" role="alert">{error}</p>}
        <p role="status">{message}</p>
      </section>
      <details className="connect-card ai-exact-copy">
        <summary>Share a read-only copy manually</summary>
        <p>Includes budget totals, categories, entries, project notes and {entryNotes} entry {entryNotes === 1 ? "note" : "notes"}. Only share with an app you trust.</p>
        <div className="ai-sheet-actions">
          <button className="primary" disabled={shareBusy} onClick={share}>{shareBusy ? "Opening share…" : "Share to AI app"}</button>
          <button className="secondary" disabled={shareBusy} onClick={async () => {
            try { await copyAiPack(pack); setMessage("Copied for AI."); }
            catch { setOfferDownload(true); setMessage("Could not copy. Select the preview text or download a copy."); }
          }}>Copy for AI</button>
        </div>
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
