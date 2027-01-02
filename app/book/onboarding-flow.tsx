"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";
import {
  buildOpenRouterOAuthUrl,
  clearOAuthSession,
  createPkcePair,
  oauthRedirectUri,
  writeOAuthSession,
} from "./ai-oauth-pkce.mjs";
import { AI_SERVICE_CATALOG, AI_SERVICE_COPY, defaultAiServiceDraft, normalizeAiServiceModel } from "./ai-service-catalog.mjs";
import { callAiService } from "./ai-service-client.mjs";
import {
  connectAiService,
  connectedDefaultAiService,
  loadAiServices,
  readAiServiceSecret,
} from "./ai-service-store";
import { getOnDeviceAiAvailability, respondOnDevice } from "./apple-on-device-ai";
import { nativeAiFetch, nativeSystemAvailable } from "./native-system";
import {
  ACCOUNT_TYPE_LABELS,
  MAX_ONBOARDING_ACCOUNTS,
  ONBOARDING_CHAT_PLAIN_SYSTEM,
  ONBOARDING_PAGES,
  ONBOARDING_PROFILES,
  OWNER_CHOICES,
  STARTER_NODE_HINTS,
  STARTER_NODE_KINDS,
  STARTER_NODE_LABELS,
  addCategories,
  applyFixedAnswer,
  blankAccountRow,
  buildBookSeed,
  buildChatMessages,
  canSendMessage,
  changeProfile,
  consentFor,
  createOnboardingDraft,
  defaultOnboardingCurrency,
  defaultPriorityCategories,
  fixedQuestionQueue,
  parseChatReply,
  splitCategoryLine,
  toggleCategory,
  toggleStarterNode,
  validateAccountRows,
  BOOK_CURRENCIES,
  type AiConnection,
  type BookSeed,
  type ChatTurn,
  type OnboardingDraft,
  type OnboardingProfile,
} from "./onboarding-model.mjs";
import { ACCOUNT_TYPES } from "./money-types.mjs";
import "./onboarding-flow.css";

export type { BookSeed } from "./onboarding-model.mjs";
export interface OnboardingFlowProps { onDone(seed: BookSeed): void }

/** Holds the onboarding choices across the OpenRouter sign-in redirect. Never holds a key or token. */
const RESUME_KEY = "ellies-book:onboarding-resume:v1";

type Resume = { draft: OnboardingDraft; consent: boolean };

function readResume(): Resume | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    if (raw) sessionStorage.removeItem(RESUME_KEY);
    const parsed = raw ? JSON.parse(raw) as Resume : null;
    return parsed?.draft && Array.isArray(parsed.draft.priorityCategories) ? parsed : null;
  } catch { return null; }
}

/** Keeps the footer above an on-screen keyboard that overlays the page instead of resizing it. */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

export default function OnboardingFlow({ onDone }: OnboardingFlowProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>(() => createOnboardingDraft());
  const [connection, setConnection] = useState<AiConnection>("none");
  const [consent, setConsent] = useState(false);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [nodeError, setNodeError] = useState("");
  const [finishError, setFinishError] = useState("");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const movedRef = useRef(false);
  const keyboardInset = useKeyboardInset();
  const page = ONBOARDING_PAGES[pageIndex];

  // Browser-only state (locale, session storage) cannot exist during the server render.
  useEffect(() => {
    const resumed = readResume();
    if (resumed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDraft(resumed.draft);
      setConsent(resumed.consent);
      setPageIndex(ONBOARDING_PAGES.length - 1);
      setCurrencyTouched(true);
      const back = connectedDefaultAiService(loadAiServices());
      if (back?.authMethod === "openrouter-oauth") setConnection("openrouter");
      return;
    }
    const currency = defaultOnboardingCurrency(navigator.language);
    setDraft((current) => (current.bookCurrency === currency ? current : { ...current, bookCurrency: currency }));
  }, []);

  useEffect(() => {
    if (!movedRef.current) return;
    headingRef.current?.focus({ preventScroll: true });
    document.querySelector(".onboarding")?.scrollTo({ top: 0 });
  }, [pageIndex]);

  const go = useCallback((next: number) => {
    movedRef.current = true;
    setPageIndex(Math.min(ONBOARDING_PAGES.length - 1, Math.max(0, next)));
  }, []);

  function continueFromAccounts() {
    const checked = validateAccountRows(draft.accounts, { bookCurrency: draft.bookCurrency, profile: draft.profile });
    setRowErrors(checked.errors);
    if (checked.ok) go(pageIndex + 1);
  }

  function skipAccounts() {
    setRowErrors({});
    setDraft((current) => ({ ...current, accounts: [] }));
    go(pageIndex + 1);
  }

  function continueFromNodes() {
    if (!draft.starterNodes.length) { setNodeError("Keep at least one card on your board."); return; }
    setNodeError("");
    go(pageIndex + 1);
  }

  function finish() {
    try {
      onDone(buildBookSeed(draft, { connection, consentAcknowledged: consent }));
    } catch (problem) {
      setFinishError(problem instanceof Error ? problem.message : "Could not open your book. Check your accounts and try again.");
    }
  }

  const titles = ["How will you use TabCheck?", "What matters most, and where is your money?", "Pick your first cards", "Connect an AI, if you want one"];

  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onboarding-title" data-page={page}>
      <header className="onboarding-head">
        <p className="onboarding-kicker">TabCheck · Step {pageIndex + 1} of {ONBOARDING_PAGES.length}</p>
        <div className="onboarding-progress" aria-hidden="true">
          {ONBOARDING_PAGES.map((id, index) => <span key={id} data-done={index <= pageIndex ? "true" : "false"} />)}
        </div>
      </header>

      <main className="onboarding-main">
        <section className="onboarding-page" key={page}>
          <h1 id="onboarding-title" tabIndex={-1} ref={headingRef}>{titles[pageIndex]}</h1>
          {page === "profile" && (
            <ProfilePage
              draft={draft}
              currencyTouched={currencyTouched}
              onProfile={(profile) => setDraft((current) => changeProfile(current, profile))}
              onCurrency={(code) => { setCurrencyTouched(true); setDraft((current) => ({ ...current, bookCurrency: code })); }}
            />
          )}
          {page === "categories-accounts" && (
            <CategoriesAccountsPage draft={draft} setDraft={setDraft} rowErrors={rowErrors} />
          )}
          {page === "starter-nodes" && (
            <StarterNodesPage draft={draft} setDraft={setDraft} error={nodeError} clearError={() => setNodeError("")} />
          )}
          {page === "connect-ai" && (
            <ConnectAiPage
              draft={draft}
              setDraft={setDraft}
              connection={connection}
              setConnection={setConnection}
              consent={consent}
              setConsent={setConsent}
            />
          )}
          {finishError && page === "connect-ai" && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{finishError}</p>}
        </section>
      </main>

      <footer className="onboarding-foot" style={{ "--ob-keyboard": `${keyboardInset}px` } as CSSProperties}>
        {pageIndex > 0 && <button type="button" className="onboarding-btn onboarding-btn-quiet" onClick={() => go(pageIndex - 1)}>Back</button>}
        {page === "categories-accounts" && (
          <button type="button" className="onboarding-btn onboarding-btn-secondary" onClick={skipAccounts}>Skip accounts</button>
        )}
        {page === "connect-ai" ? (
          <button type="button" className="onboarding-btn onboarding-btn-primary" onClick={finish}>Open my book</button>
        ) : (
          <button
            type="button"
            className="onboarding-btn onboarding-btn-primary"
            onClick={page === "categories-accounts" ? continueFromAccounts : page === "starter-nodes" ? continueFromNodes : () => go(pageIndex + 1)}
          >
            Continue
          </button>
        )}
      </footer>
    </div>
  );
}

function ProfilePage({ draft, currencyTouched, onProfile, onCurrency }: {
  draft: OnboardingDraft;
  currencyTouched: boolean;
  onProfile: (profile: OnboardingProfile) => void;
  onCurrency: (code: OnboardingDraft["bookCurrency"]) => void;
}) {
  return (
    <>
      <p className="onboarding-lead">This sets up the cards and owners you start with. You can change everything later.</p>
      <div className="onboarding-choices" role="radiogroup" aria-label="Profile">
        {ONBOARDING_PROFILES.map((item) => (
          <button
            key={item.code}
            type="button"
            role="radio"
            aria-checked={draft.profile === item.code}
            className="onboarding-choice"
            onClick={() => onProfile(item.code)}
          >
            <span className="onboarding-choice-mark" aria-hidden="true">{draft.profile === item.code ? "✓" : ""}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <label className="onboarding-field">
        Book currency
        <select value={draft.bookCurrency} onChange={(event) => onCurrency(event.target.value as OnboardingDraft["bookCurrency"])}>
          {BOOK_CURRENCIES.map((code: string) => <option key={code} value={code}>{code}</option>)}
        </select>
        <span className="onboarding-hint">{currencyTouched ? "Fixed once your book is made." : "Fixed once your book is made. We picked this from your language."}</span>
      </label>
    </>
  );
}

function CategoriesAccountsPage({ draft, setDraft, rowErrors }: {
  draft: OnboardingDraft;
  setDraft: (update: (current: OnboardingDraft) => OnboardingDraft) => void;
  rowErrors: Record<number, string>;
}) {
  const [custom, setCustom] = useState("");
  const shown = Array.from(new Set([...defaultPriorityCategories(draft.profile), ...draft.priorityCategories]));
  const owners = OWNER_CHOICES[draft.profile];

  function addCustom() {
    if (!custom.trim()) return;
    setDraft((current) => ({ ...current, priorityCategories: addCategories(current.priorityCategories, custom) }));
    setCustom("");
  }
  const updateRow = (index: number, patch: Partial<OnboardingDraft["accounts"][number]>) =>
    setDraft((current) => ({ ...current, accounts: current.accounts.map((row, at) => (at === index ? { ...row, ...patch } : row)) }));

  return (
    <>
      <fieldset className="onboarding-group">
        <legend>Priority categories</legend>
        <div className="onboarding-chips">
          {shown.map((name) => {
            const on = draft.priorityCategories.some((item) => item.toLowerCase() === name.toLowerCase());
            return (
              <button key={name} type="button" className="onboarding-chip" aria-pressed={on}
                onClick={() => setDraft((current) => ({ ...current, priorityCategories: toggleCategory(current.priorityCategories, name) }))}>
                <span aria-hidden="true">{on ? "✓ " : "+ "}</span>{name}
              </button>
            );
          })}
        </div>
        <div className="onboarding-inline">
          <label className="onboarding-field onboarding-grow">
            Add your own
            <input value={custom} maxLength={40} autoComplete="off" enterKeyHint="done"
              onChange={(event) => setCustom(event.target.value)}
              onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter") { event.preventDefault(); addCustom(); } }} />
          </label>
          <button type="button" className="onboarding-btn onboarding-btn-secondary" onClick={addCustom}>Add</button>
        </div>
      </fieldset>

      <fieldset className="onboarding-group">
        <legend>Accounts</legend>
        {draft.accounts.length === 0 && <p className="onboarding-hint">No accounts yet. Skip and we will make one cash account for you.</p>}
        {draft.accounts.map((row, index) => (
          <div className="onboarding-account" key={index} role="group" aria-label={`Account ${index + 1}`}>
            <label className="onboarding-field">Name
              <input value={row.name} maxLength={100} autoComplete="off" onChange={(event) => updateRow(index, { name: event.target.value })} />
            </label>
            <label className="onboarding-field">Type
              <select value={row.type} onChange={(event) => updateRow(index, { type: event.target.value as typeof row.type })}>
                {ACCOUNT_TYPES.map((type: keyof typeof ACCOUNT_TYPE_LABELS) => <option key={type} value={type}>{ACCOUNT_TYPE_LABELS[type]}</option>)}
              </select>
            </label>
            <label className="onboarding-field">{row.type === "credit_card" ? "Amount you owe" : "Balance"}
              <input value={row.balance} inputMode="decimal" autoComplete="off" onChange={(event) => updateRow(index, { balance: event.target.value })} />
            </label>
            <label className="onboarding-field">Owner
              <select value={row.owner} onChange={(event) => updateRow(index, { owner: event.target.value })}>
                {owners.map((name: string) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            {rowErrors[index] && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{rowErrors[index]}</p>}
            <button type="button" className="onboarding-btn onboarding-btn-quiet"
              onClick={() => setDraft((current) => ({ ...current, accounts: current.accounts.filter((_, at) => at !== index) }))}>
              Remove account
            </button>
          </div>
        ))}
        {draft.accounts.length < MAX_ONBOARDING_ACCOUNTS && (
          <button type="button" className="onboarding-btn onboarding-btn-secondary"
            onClick={() => setDraft((current) => ({ ...current, accounts: [...current.accounts, blankAccountRow(current.profile)] }))}>
            Add an account
          </button>
        )}
      </fieldset>
    </>
  );
}

function StarterNodesPage({ draft, setDraft, error, clearError }: {
  draft: OnboardingDraft;
  setDraft: (update: (current: OnboardingDraft) => OnboardingDraft) => void;
  error: string;
  clearError: () => void;
}) {
  return (
    <>
      <p className="onboarding-lead">These are the first cards on your board. Turn off any you do not want.</p>
      <ul className="onboarding-nodes">
        {STARTER_NODE_KINDS.map((kind: string) => {
          const on = draft.starterNodes.includes(kind as never);
          return (
            <li key={kind}>
              <button type="button" role="switch" aria-checked={on} className="onboarding-node"
                onClick={() => { clearError(); setDraft((current) => ({ ...current, starterNodes: toggleStarterNode(current.starterNodes, kind as never) })); }}>
                <span className="onboarding-node-text">
                  <strong>{STARTER_NODE_LABELS[kind]}</strong>
                  <span className="onboarding-hint">{STARTER_NODE_HINTS[kind]}</span>
                </span>
                <span className="onboarding-node-state">{on ? "✓ On" : "Off"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{error}</p>}
    </>
  );
}

function ConnectAiPage({ draft, setDraft, connection, setConnection, consent, setConsent }: {
  draft: OnboardingDraft;
  setDraft: (update: (current: OnboardingDraft) => OnboardingDraft) => void;
  connection: AiConnection;
  setConnection: (next: AiConnection) => void;
  consent: boolean;
  setConsent: (next: boolean) => void;
}) {
  const [native, setNative] = useState(false);
  const [onDevice, setOnDevice] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");
  const consentId = useId();

  useEffect(() => {
    let live = true;
    // Native checks need the browser, so they run after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNative(nativeSystemAvailable());
    void getOnDeviceAiAvailability().then((status) => { if (live) setOnDevice(status === "available"); });
    return () => { live = false; };
  }, []);

  async function startOpenRouter() {
    setError("");
    try {
      const pair = await createPkcePair();
      const redirectUri = oauthRedirectUri();
      const url = buildOpenRouterOAuthUrl({ callbackUrl: redirectUri, challenge: pair.challenge, state: pair.state });
      const model = normalizeAiServiceModel("grok", "openrouter-oauth", "");
      writeOAuthSession({ provider: "grok", verifier: pair.verifier, state: pair.state, redirectUri, model, persistKey: false });
      try { sessionStorage.setItem(RESUME_KEY, JSON.stringify({ draft, consent })); } catch { /* The flow restarts at the first page. */ }
      location.assign(url);
    } catch {
      clearOAuthSession();
      setError(AI_SERVICE_COPY.launchFailed);
    }
  }

  return (
    <>
      <div className="onboarding-ai-options">
        <button type="button" className="onboarding-btn onboarding-btn-secondary" disabled={native}
          aria-describedby={native ? "onboarding-openrouter-note" : undefined}
          aria-pressed={connection === "openrouter"} onClick={() => void startOpenRouter()}>
          {connection === "openrouter" ? "✓ OpenRouter connected" : "Continue with OpenRouter"}
        </button>
        {native && <p className="onboarding-hint" id="onboarding-openrouter-note">OpenRouter sign-in is not available in the iPhone app yet. Use on-device AI or paste a key.</p>}
        {onDevice && (
          <button type="button" className="onboarding-btn onboarding-btn-secondary" aria-pressed={connection === "apple-on-device"}
            onClick={() => setConnection(connection === "apple-on-device" ? "none" : "apple-on-device")}>
            {connection === "apple-on-device" ? "✓ Apple on-device AI on" : "Use Apple on-device AI"}
          </button>
        )}
        <button type="button" className="onboarding-link" aria-expanded={showKey} onClick={() => setShowKey((open) => !open)}>
          Paste a key instead
        </button>
        {showKey && (
          <PasteKeyForm native={native} onConnected={() => { setConnection("pasted-key"); setShowKey(false); setError(""); }} />
        )}
        {error && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{error}</p>}
      </div>

      <div className="onboarding-consent" id={consentId}>
        <p>{consentFor(connection)}</p>
        <label className="onboarding-check">
          <input type="checkbox" checked={consent} aria-describedby={consentId} onChange={(event) => setConsent(event.target.checked)} />
          I understand
        </label>
      </div>

      <OnboardingChat draft={draft} setDraft={setDraft} connection={connection} consent={consent} />
    </>
  );
}

function PasteKeyForm({ native, onConnected }: { native: boolean; onConnected: () => void }) {
  const [service, setService] = useState<"gemini" | "grok">("gemini");
  const [key, setKey] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!key.trim()) { setError("Paste a key first."); return; }
    setBusy(true); setError("");
    try {
      // connectAiService writes the key only through ai-provider-profiles.
      await connectAiService({ ...defaultAiServiceDraft(service), id: service, authMethod: "api-key", persistKey: native || remember }, key);
      setKey("");
      window.dispatchEvent(new Event("fenu:ai-services"));
      onConnected();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save that key.");
    } finally { setBusy(false); }
  }

  return (
    <form className="onboarding-keyform" onSubmit={(event) => void submit(event)} noValidate>
      <label className="onboarding-field">Service
        <select value={service} onChange={(event) => setService(event.target.value as "gemini" | "grok")}>
          <option value="gemini">{AI_SERVICE_CATALOG.gemini.name} ({AI_SERVICE_CATALOG.gemini.vendor})</option>
          <option value="grok">{AI_SERVICE_CATALOG.grok.name} ({AI_SERVICE_CATALOG.grok.vendor})</option>
        </select>
      </label>
      <label className="onboarding-field">API key
        <input type="password" value={key} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setKey(event.target.value)} />
      </label>
      {!native && (
        <label className="onboarding-check">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          Keep the key on this device
        </label>
      )}
      {error && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{error}</p>}
      <button type="submit" className="onboarding-btn onboarding-btn-secondary" disabled={busy}>{busy ? "Saving" : "Save key"}</button>
    </form>
  );
}

type Bubble = ChatTurn & { id: number };

function OnboardingChat({ draft, setDraft, connection, consent }: {
  draft: OnboardingDraft;
  setDraft: (update: (current: OnboardingDraft) => OnboardingDraft) => void;
  connection: AiConnection;
  consent: boolean;
}) {
  const aiMode = connection !== "none";
  const [queue] = useState(() => fixedQuestionQueue(draft));
  const [asked, setAsked] = useState(0);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);
  const question = aiMode ? null : queue[asked] ?? null;
  const sendAllowed = canSendMessage({ connection, consentAcknowledged: consent });

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [bubbles, asked]);

  const push = (role: ChatTurn["role"], body: string) => {
    const id = nextId.current++;
    setBubbles((current) => [...current, { id, role, text: body }]);
    return id;
  };
  const patch = (id: number, body: string) =>
    setBubbles((current) => current.map((item) => (item.id === id ? { ...item, text: body } : item)));

  function answer(raw: string) {
    if (!question) return;
    const result = applyFixedAnswer(draft, question.id, raw);
    if (!result.ok) { setError(result.error); return; }
    setError("");
    push("assistant", question.prompt);
    push("user", raw.trim());
    setDraft(() => result.draft);
    setText("");
    setAsked((count) => count + 1);
  }

  function skipQuestion() {
    if (!question) return;
    push("assistant", question.prompt);
    push("user", "Skip");
    setError("");
    setAsked((count) => count + 1);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    // The data note must be accepted before anything leaves this screen.
    if (!canSendMessage({ connection, consentAcknowledged: consent })) {
      setError("Tick “I understand” above before you send a message.");
      return;
    }
    setError(""); setBusy(true); setText("");
    const history: ChatTurn[] = [...bubbles.map(({ role, text: body }) => ({ role, text: body })), { role: "user", text: message }];
    push("user", message);
    const replyId = push("assistant", "…");
    try {
      if (connection === "apple-on-device") {
        let streamed = "";
        const full = await respondOnDevice(message, {
          instructions: `${ONBOARDING_CHAT_PLAIN_SYSTEM} Categories chosen so far: ${draft.priorityCategories.join(", ") || "none"}.`,
          onChunk: (piece) => { streamed += piece; patch(replyId, streamed); },
        });
        const parts = splitCategoryLine(full);
        patch(replyId, parts.reply);
        setSuggestions(parts.categories);
      } else {
        const service = connectedDefaultAiService(loadAiServices());
        if (!service) throw new Error("Connect an AI above first.");
        const secret = await readAiServiceSecret(service);
        const fetcher = nativeSystemAvailable() ? (nativeAiFetch as typeof fetch) : fetch;
        const response = await callAiService(service, secret, buildChatMessages(history, draft.priorityCategories), { json: true, maxTokens: 400 }, fetcher);
        const parsed = parseChatReply(response.text);
        patch(replyId, parsed.reply);
        setSuggestions(parsed.categories);
      }
    } catch (problem) {
      patch(replyId, "I couldn't answer that just now. Nothing was changed.");
      setError(problem instanceof Error ? problem.message : "The AI did not answer.");
    } finally { setBusy(false); }
  }

  const addable = suggestions.filter((name) => !draft.priorityCategories.some((item) => item.toLowerCase() === name.toLowerCase()));

  return (
    <section className="onboarding-chat" aria-label={aiMode ? "Chat with your AI" : "A few quick questions"}>
      <div className="onboarding-log" role="log" aria-live="polite">
        {bubbles.length === 0 && !question && <p className="onboarding-hint">{aiMode ? "Tell your AI how you spend, and it can suggest categories." : "That is everything. Tap Open my book."}</p>}
        {bubbles.map((item) => (
          <p key={item.id} className="onboarding-bubble" data-role={item.role}>{item.text}</p>
        ))}
        {question && <p className="onboarding-bubble" data-role="assistant">{question.prompt}</p>}
        {!aiMode && !question && bubbles.length > 0 && <p className="onboarding-bubble" data-role="assistant">Thanks. That is all I need.</p>}
        <div ref={endRef} />
      </div>

      {addable.length > 0 && (
        <div className="onboarding-chips" aria-label="Suggested categories">
          {addable.map((name) => (
            <button key={name} type="button" className="onboarding-chip" aria-pressed="false"
              onClick={() => { setDraft((current) => ({ ...current, priorityCategories: addCategories(current.priorityCategories, name) })); setSuggestions((list) => list.filter((item) => item !== name)); }}>
              + {name}
            </button>
          ))}
        </div>
      )}

      {aiMode ? (
        <form className="onboarding-composer" onSubmit={(event) => void send(event)} noValidate>
          <label className="onboarding-field onboarding-grow">Message
            <input value={text} maxLength={500} autoComplete="off" enterKeyHint="send" onChange={(event) => setText(event.target.value)} />
          </label>
          <button type="submit" className="onboarding-btn onboarding-btn-secondary" disabled={busy || !sendAllowed || !text.trim()}>Send</button>
        </form>
      ) : question ? (
        question.kind === "choice" ? (
          <div className="onboarding-inline">
            {question.choices?.map((choice: string) => (
              <button key={choice} type="button" className="onboarding-btn onboarding-btn-secondary" onClick={() => answer(choice)}>{choice}</button>
            ))}
            <button type="button" className="onboarding-btn onboarding-btn-quiet" onClick={skipQuestion}>Skip</button>
          </div>
        ) : (
          <form className="onboarding-composer" onSubmit={(event) => { event.preventDefault(); answer(text); }} noValidate>
            <label className="onboarding-field onboarding-grow">Your answer
              <input value={text} maxLength={200} autoComplete="off" placeholder={question.placeholder}
                inputMode={question.kind === "amount" ? "decimal" : "text"} enterKeyHint="done" onChange={(event) => setText(event.target.value)} />
            </label>
            <button type="submit" className="onboarding-btn onboarding-btn-secondary">Answer</button>
            <button type="button" className="onboarding-btn onboarding-btn-quiet" onClick={skipQuestion}>Skip</button>
          </form>
        )
      ) : null}
      {error && <p className="onboarding-error" role="alert"><span aria-hidden="true">! </span>{error}</p>}
    </section>
  );
}
