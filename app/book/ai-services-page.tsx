"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { copyAiPack, shareAiPack } from "./ai-share";
import AskYourAi from "./ask-your-ai";
import type { Budget } from "./model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
import { CaptureGlyph } from "./capture-sheet";
import { AI_SERVICE_CATALOG, AI_SERVICE_COPY, GOOGLE_SIGNIN_ENABLED, defaultAiServiceDraft, museEndpointHint, normalizeAiServiceModel } from "./ai-service-catalog.mjs";
import {
  AI_OAUTH_DRAFT_KEY,
  AI_OAUTH_ERROR_KEY,
  buildGoogleOAuthUrl,
  buildOpenRouterOAuthUrl,
  clearOAuthSession,
  createPkcePair,
  oauthRedirectUri,
  writeOAuthSession,
} from "./ai-oauth-pkce.mjs";
import { aiServiceExpired, testAiServiceConnection } from "./ai-service-client.mjs";
import {
  confirmLegacyWebKey,
  connectAiService,
  connectedDefaultAiService,
  disconnectAiService,
  legacyWebKeys,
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

function readOAuthReturn(): { error: string; picker: AiServiceRecord["id"] | ""; draft: Draft | null } {
  try {
    const stored = sessionStorage.getItem(AI_OAUTH_ERROR_KEY);
    if (stored) sessionStorage.removeItem(AI_OAUTH_ERROR_KEY);
    const savedDraft = sessionStorage.getItem(AI_OAUTH_DRAFT_KEY);
    if (savedDraft) sessionStorage.removeItem(AI_OAUTH_DRAFT_KEY);
    const parsed = savedDraft ? JSON.parse(savedDraft) as Draft : null;
    if (parsed?.id) {
      return { error: stored || "", picker: parsed.id, draft: { ...blankDraft(parsed.id), ...parsed, key: "" } };
    }
    return { error: stored || "", picker: "", draft: null };
  } catch {
    return { error: "", picker: "", draft: null };
  }
}

export default function AiServicesPage({ pack, book, onClose, backLabel = "Settings", onNotify, onStage }: {
  pack: string;
  book: Budget;
  onClose: () => void;
  backLabel?: string;
  onNotify?: (text: string, kind?: "success" | "error" | "info") => void;
  onStage?: (result: { proposal: AgentProposal | null; incomplete?: unknown[]; skipped?: number; cards?: unknown[]; provider?: string; model?: string; inputHash?: string }) => Promise<unknown>;
}) {
  const native = nativeSystemAvailable();
  const showGoogle = !native && GOOGLE_SIGNIN_ENABLED;
  const [services, setServices] = useState<AiServiceRecord[]>(() => loadAiServices());
  const [defaultId, setDefaultId] = useState(() => loadDefaultAiServiceId());
  const [picker, setPicker] = useState<AiServiceRecord["id"] | "">("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [offerDownload, setOfferDownload] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [missingKeys, setMissingKeys] = useState<Record<string, boolean>>({});
  const errorRef = useRef<HTMLParagraphElement>(null);
  const entryNotes = book.expenses.filter(entry => entry.notes).length;
  const connected = useMemo(() => new Map(services.map((service) => [service.id, service])), [services]);
  const active = connectedDefaultAiService(services, defaultId);
  const legacy = legacyWebKeys(services);

  useEffect(() => {
    const refresh = () => {
      setServices(loadAiServices());
      setDefaultId(loadDefaultAiServiceId());
    };
    window.addEventListener("fenu:ai-services", refresh);
    return () => window.removeEventListener("fenu:ai-services", refresh);
  }, []);

  useEffect(() => {
    const returned = readOAuthReturn();
    // The callback error and draft live in sessionStorage, which the server render cannot see.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (returned.error) setError(returned.error);
    if (returned.draft) {
      setPicker(returned.picker);
      setDraft(returned.draft);
    }
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useEffect(() => {
    let live = true;
    void Promise.all(services.filter((service) => service.id !== "muse").map(async (service) => {
      const secret = await readAiServiceSecret(service);
      return [service.id, !secret] as const;
    })).then((entries) => {
      if (live) setMissingKeys(Object.fromEntries(entries));
    });
    return () => { live = false; };
  }, [services]);

  function openProvider(id: AiServiceRecord["id"]) {
    const existing = connected.get(id);
    setPicker(id);
    setError("");
    setMessage("");
    setDraft(existing ? { ...existing, persistKey: native ? true : existing.persistKey === true, key: "" } : blankDraft(id));
  }

  async function saveProvider() {
    if (!draft) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const service = await connectAiService({ ...draft, persistConfirmed: true }, draft.key.trim());
      setServices(loadAiServices());
      setDefaultId(loadDefaultAiServiceId());
      setDraft({ ...service, persistKey: native ? true : service.persistKey === true, key: "" });
      setMessage(!native && !service.persistKey ? "Saved. Your key will be forgotten when this tab closes." : `${service.name} is connected on this device.`);
      onNotify?.(`${service.name} connected`, "success");
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save this AI service.");
    } finally { setBusy(false); }
  }

  async function testProvider(service: AiServiceRecord) {
    setBusy(true); setError(""); setMessage("");
    try {
      const secret = draft?.id === service.id && draft.key.trim() ? draft.key.trim() : await readAiServiceSecret(service);
      if (!secret && service.id !== "muse") throw new Error(`Your ${service.name} key was forgotten when the tab closed. Paste it again to keep using it.`);
      await testAiServiceConnection(service, secret, native ? nativeAiFetch as typeof fetch : fetch);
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
    setError(""); setMessage("");
    try {
      if (!showGoogle) throw new Error("disabled");
      const clientId = draft?.oauthClientId.trim() ?? "";
      if (!clientId) { setError("Add your Google client ID, or paste a Gemini API key instead."); return; }
      const pair = await createPkcePair();
      const redirectUri = oauthRedirectUri();
      const url = buildGoogleOAuthUrl({ clientId, redirectUri, challenge: pair.challenge, state: pair.state });
      writeOAuthSession({ provider: "gemini", verifier: pair.verifier, state: pair.state, clientId, redirectUri, model: draft!.model, persistKey: draft?.persistKey === true });
      location.assign(url);
    } catch { clearOAuthSession(); setError(AI_SERVICE_COPY.launchFailed); }
  }

  async function startOpenRouterOAuth() {
    setError(""); setMessage("");
    try {
      if (native) throw new Error("native");
      const pair = await createPkcePair();
      const redirectUri = oauthRedirectUri();
      const model = normalizeAiServiceModel("grok", "openrouter-oauth", draft?.model);
      const url = buildOpenRouterOAuthUrl({ callbackUrl: redirectUri, challenge: pair.challenge, state: pair.state });
      writeOAuthSession({ provider: "grok", verifier: pair.verifier, state: pair.state, redirectUri, model, persistKey: draft?.persistKey === true });
      try { sessionStorage.setItem(AI_OAUTH_DRAFT_KEY, JSON.stringify({ ...draft, persistKey: draft?.persistKey === true, key: "" })); } catch { /* Best effort. */ }
      location.assign(url);
    } catch { clearOAuthSession(); setError(AI_SERVICE_COPY.launchFailed); }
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

  function statusLabel(service: AiServiceRecord | undefined) {
    if (!service) return "Add";
    if (aiServiceExpired(service)) return "Sign-in ended";
    if (service.id !== "muse" && missingKeys[service.id]) return "Key needed";
    return "Connected";
  }

  const catalog = Object.values(AI_SERVICE_CATALOG);
  const rememberOn = Boolean(draft?.persistKey);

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
      {legacy.map((service) => (
        <aside key={service.id} className="ai-legacy-banner" role="status">
          <p>Your {service.name} key is saved in this browser&apos;s shared storage.</p>
          <div className="ai-service-actions">
            <button type="button" className="secondary" onClick={() => void confirmLegacyWebKey(service, true).then(() => setServices(loadAiServices()))}>Keep remembering</button>
            <button type="button" className="outline-button" onClick={() => void confirmLegacyWebKey(service, false).then(() => setServices(loadAiServices()))}>Forget when I close the tab</button>
          </div>
        </aside>
      ))}
      <section className="connect-card ai-service-picker" aria-labelledby="ai-service-picker-title">
        <div className="agent-section-head">
          <h2 id="ai-service-picker-title">Add AI service</h2>
          <span>{active ? `${active.name} default` : "None connected"}</span>
        </div>
        <p>Gemini, Grok, and Muse stay on this device. TabCheck does not run a relay server.</p>
        <ul className="ai-service-list">
          {catalog.map((item) => {
            const service = connected.get(item.id as AiServiceRecord["id"]);
            const label = statusLabel(service);
            return (
              <li key={item.id}>
                <button type="button" onClick={() => openProvider(item.id as AiServiceRecord["id"])}>
                  <span className="connect-provider-mark" aria-hidden="true"><CaptureGlyph name="agent"/></span>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{item.vendor} · {item.summary}</small>
                  </span>
                  <span className={label === "Connected" ? "ai-service-status connected" : "ai-service-status"}>
                    {label}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {draft && picker && (
          <form className="ai-service-form" onSubmit={(event) => { event.preventDefault(); void saveProvider(); }}>
            <h3>{AI_SERVICE_CATALOG[picker].name}</h3>
            {connected.get(picker) && <p className="ai-service-connected-label"><span aria-hidden="true">{statusLabel(connected.get(picker)) === "Connected" ? "●" : "!"}</span> {statusLabel(connected.get(picker))}</p>}
            {connected.get(picker) && missingKeys[picker] && picker !== "muse" && <p className="hint">Your {AI_SERVICE_CATALOG[picker].name} key was forgotten when the tab closed. Paste it again to keep using it.</p>}
            {connected.get(picker) && aiServiceExpired(connected.get(picker)!) && <p className="hint">{AI_SERVICE_COPY.signInEnded}</p>}
            {picker === "gemini" && <>
              <label className="field">Gemini API key<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value, authMethod: "api-key" })} placeholder="API key" /></label>
              <p className="hint">{native ? AI_SERVICE_COPY.nativeGemini : AI_SERVICE_COPY.geminiKey}</p>
              {showGoogle && <>
                <label className="field">Google client ID<input value={draft.oauthClientId} onChange={(event) => setDraft({ ...draft, oauthClientId: event.target.value })} placeholder="Optional client ID" /></label>
                <button type="button" className="secondary" onClick={() => void startGoogleOAuth()}>Sign in with Google</button>
              </>}
            </>}
            {picker === "grok" && <>
              <label className="field">Endpoint<input value={draft.endpoint} readOnly /></label>
              <label className="field">Grok API key<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value, authMethod: "api-key", endpoint: "https://api.x.ai/v1" })} /></label>
              {native ? <p className="hint">{AI_SERVICE_COPY.nativeGrok}</p> : <>
                <button type="button" className="secondary" onClick={() => void startOpenRouterOAuth()}>Sign in with OpenRouter</button>
                <p className="hint">{AI_SERVICE_COPY.grokKey}</p>
                <p className="hint">{rememberOn
                  ? "OpenRouter opens a quick sign-in and saves the returned key in this browser's shared storage (see the warning below)."
                  : "OpenRouter opens a quick sign-in. The returned key is kept only until you close this tab."}</p>
              </>}
            </>}
            {picker === "muse" && <>
              <label className="field">HTTPS endpoint<input inputMode="url" value={draft.endpoint} onChange={(event) => setDraft({ ...draft, endpoint: event.target.value, authMethod: "bearer" })} placeholder="https://muse.example/v1" /></label>
              <p className="hint">{museEndpointHint(draft.endpoint)}</p>
              <label className="field">API key (optional)<input type="password" autoComplete="off" value={draft.key} onChange={(event) => setDraft({ ...draft, key: event.target.value })} /></label>
            </>}
            <label className="field">Model<input value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} placeholder={picker === "muse" ? "e.g. muse-1" : undefined} /></label>
            {!native && <label className="ai-remember-choice">
              <input type="checkbox" aria-label="Remember on this browser" checked={rememberOn} onChange={(event) => setDraft({ ...draft, persistKey: event.target.checked })} />
              <span>
                <strong>Remember on this browser</strong>
                <small>{rememberOn
                  ? "Heads up: this browser's saved keys sit in plain text, readable by every page on woussc.github.io, including other projects. Only turn this on for a device only you use, and prefer a key with a spend limit."
                  : "Off: your key is forgotten when you close this tab. You'll paste it again next time."}</small>
              </span>
            </label>}
            <div className="ai-service-actions">
              <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : connected.get(picker) ? "Save changes" : "Connect"}</button>
              {connected.get(picker) && <button type="button" className="secondary" disabled={busy} onClick={() => void testProvider(connected.get(picker)!)}>Test connection</button>}
              {connected.get(picker) && showGoogle && aiServiceExpired(connected.get(picker)!) && <button type="button" className="secondary" onClick={() => void startGoogleOAuth()}>Sign in again</button>}
              {connected.get(picker) && <button type="button" className="outline-button" disabled={busy} onClick={() => void removeProvider(connected.get(picker)!)}>Remove</button>}
              {connected.get(picker) && defaultId !== picker && <button type="button" className="outline-button" onClick={() => { saveDefaultAiServiceId(picker); setDefaultId(picker); setMessage(`${AI_SERVICE_CATALOG[picker].name} is the default AI service.`); }}>Use as default</button>}
            </div>
          </form>
        )}
        <aside className="connect-disclosure"><strong>What leaves this device</strong><p>Your prompt and the selected budget fields go to the provider you choose. Credentials stay on this device and are never written to Activity.</p></aside>
        {error && <p className="error ai-service-alert" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>}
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

// Build 3 (L2): L3 mounts these in budget-app.tsx. They are re-exported here so they stay reachable from a
// production entry until that mount lands. Remove these lines when budget-app.tsx imports them directly.
export { AiActionCard, AiActivityLog } from "./ai-action-card";
export { useActivityLog, usePermissions } from "./use-activity-log";
