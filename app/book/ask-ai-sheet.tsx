"use client";

import { useEffect, useRef, useState } from "react";
import { copyAiPack, shareAiPack } from "./ai-share";
import { aiProviderPresets, type AiProviderConnection } from "./ai-provider-model.mjs";
import {
  askProvider,
  hasProviderSecret,
  loadProviderConnections,
  removeProviderConnection,
  saveProviderConnection,
  saveProviderSecret,
} from "./ai-provider";
import type { Budget } from "./model.mjs";

type ProviderDraft = {
  preset: string;
  name: string;
  kind: string;
  endpoint: string;
  model: string;
  key: string;
};

function draftForPreset(id: string): ProviderDraft {
  const preset = aiProviderPresets.find((candidate) => candidate.id === id) ?? aiProviderPresets[0];
  return {
    preset: preset.id,
    name: preset.id === "local" ? "My local model" : preset.label,
    kind: preset.kind,
    endpoint: preset.endpoint,
    model: preset.model,
    key: "",
  };
}

export default function AskAiSheet({ pack, book, onClose }: { pack: string; book: Budget; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [offerDownload, setOfferDownload] = useState(false);
  const [connections, setConnections] = useState<AiProviderConnection[]>(() => loadProviderConnections());
  const [providerDraft, setProviderDraft] = useState<ProviderDraft>(() => draftForPreset("openai"));
  const [selectedConnection, setSelectedConnection] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ connection: string; text: string } | null>(null);
  const [providerMessage, setProviderMessage] = useState("");
  const [providerBusy, setProviderBusy] = useState<"save" | "ask" | "remove" | null>(null);
  const [reentryKey, setReentryKey] = useState("");
  const [selectedSecretReady, setSelectedSecretReady] = useState(true);
  const entryNotes = book.expenses.filter(entry => entry.notes).length;
  const selected = connections.find((connection) => connection.id === selectedConnection) ?? connections[0];
  const currentPreset = aiProviderPresets.find((preset) => preset.id === providerDraft.preset);
  const selectedId = selected?.id ?? "";
  const keyNeeded = !!selected && selected.usesKey !== false && !selectedSecretReady;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let live = true;
    void hasProviderSecret(selectedId).then((ready) => {
      if (live) setSelectedSecretReady(ready);
    }).catch(() => {});
    return () => { live = false; };
  }, [selectedId]);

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

  async function saveConnection() {
    setProviderBusy("save");
    setProviderMessage("");
    try {
      if (currentPreset?.requiresKey && !providerDraft.key.trim()) throw new Error("Enter the connection key for this provider.");
      const connection = await saveProviderConnection(providerDraft, providerDraft.key);
      const next = loadProviderConnections();
      setConnections(next);
      setSelectedConnection(connection.id);
      setProviderDraft((draft) => ({ ...draft, key: "" }));
      setProviderMessage(`${connection.name} is ready. Nothing has been sent yet.`);
    } catch (error) {
      setProviderMessage(error instanceof Error ? error.message : "Could not save this connection.");
    } finally {
      setProviderBusy(null);
    }
  }

  async function removeConnection(id: string) {
    setProviderBusy("remove");
    setProviderMessage("");
    try {
      await removeProviderConnection(id);
      const next = loadProviderConnections();
      setConnections(next);
      if (selectedConnection === id) setSelectedConnection(next[0]?.id ?? "");
      setProviderMessage("Connection removed from this device.");
    } catch (error) {
      setProviderMessage(error instanceof Error ? error.message : "Could not remove this connection.");
    } finally {
      setProviderBusy(null);
    }
  }

  async function askConnectedProvider() {
    if (!selected) {
      setProviderMessage("Save a connection first.");
      return;
    }
    if (keyNeeded && !reentryKey.trim()) {
      setProviderMessage("Enter the connection key again for this browser session.");
      return;
    }
    setProviderBusy("ask");
    setProviderMessage("");
    try {
      const renewedKey = reentryKey.trim();
      const text = await askProvider(selected, question, pack, renewedKey);
      if (renewedKey) {
        await saveProviderSecret(selected.id, renewedKey);
        setReentryKey("");
        setSelectedSecretReady(true);
      }
      setAnswer({ connection: selected.name, text });
      setProviderMessage("Answer received. Your book has not changed.");
    } catch (error) {
      setAnswer(null);
      setProviderMessage(error instanceof Error ? error.message : "Could not reach this provider.");
    } finally {
      setProviderBusy(null);
    }
  }

  return (
    <dialog ref={dialog} className="ai-sheet" aria-labelledby="ask-ai-title" aria-describedby="ask-ai-description" onClose={onClose}>
      <div className="ai-sheet-heading">
        <h2 id="ask-ai-title">Ask AI</h2>
        <button className="text-button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p id="ask-ai-description">A read-only copy of your book. Nothing is sent to us.</p>
      <section className="ai-share-contents" aria-labelledby="ai-shared-title">
        <h3 id="ai-shared-title">What gets shared</h3>
        <ul>
          <li>Budget totals</li>
          <li>{book.categories.length} {book.categories.length === 1 ? "category" : "categories"}</li>
          <li>{book.expenses.length} spending {book.expenses.length === 1 ? "entry" : "entries"}</li>
          <li>{entryNotes} entry {entryNotes === 1 ? "note" : "notes"}</li>
          <li>{book.notes.trim() ? "Project notes" : "Project notes (none added yet)"}</li>
        </ul>
      </section>
      <section className="ai-questions" aria-labelledby="ai-questions-title">
        <h3 id="ai-questions-title">Try asking</h3>
        <ul>
          <li>Where am I overspending?</li>
          <li>What’s left for the rest of the month?</li>
          <li>Write a short update for my partner.</li>
        </ul>
      </section>

      <section className="ai-connect" aria-labelledby="ai-connect-title">
        <h3 id="ai-connect-title">Connect your own AI</h3>
        <p>Choose your provider and model. Fenu only sends the read-only copy above when you press Ask.</p>

        {connections.length > 0 && <div className="ai-connection-list" role="list" aria-label="Saved AI connections">
          {connections.map((connection) => <div className="ai-connection" role="listitem" key={connection.id}>
            <input
              id={`ai-connection-${connection.id}`}
              type="radio"
              name="ai-connection"
              checked={selected?.id === connection.id}
              onChange={() => { setSelectedConnection(connection.id); setReentryKey(""); }}
            />
            <label htmlFor={`ai-connection-${connection.id}`}>
              <span className="sr-only">Use</span><span className="ai-connection-copy"><strong>{connection.name}</strong><small>{connection.model}</small></span>
            </label>
            <button type="button" className="text-button" disabled={providerBusy !== null} onClick={() => removeConnection(connection.id)}>Remove</button>
          </div>)}
        </div>}

        <details className="ai-connection-form">
          <summary>Add a connection</summary>
          <div className="ai-provider-grid">
            <label className="field">Provider
              <select value={providerDraft.preset} onChange={(event) => setProviderDraft(draftForPreset(event.currentTarget.value))}>
                {aiProviderPresets.map((preset) => <option value={preset.id} key={preset.id}>{preset.label}</option>)}
              </select>
            </label>
            <label className="field">Connection name
              <input value={providerDraft.name} maxLength={48} onChange={(event) => {
                const { value } = event.currentTarget;
                setProviderDraft((draft) => ({ ...draft, name: value }));
              }} />
            </label>
            <label className="field">Endpoint
              <input value={providerDraft.endpoint} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(event) => {
                const { value } = event.currentTarget;
                setProviderDraft((draft) => ({ ...draft, endpoint: value }));
              }} />
            </label>
            <label className="field">Model
              <input value={providerDraft.model} autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(event) => {
                const { value } = event.currentTarget;
                setProviderDraft((draft) => ({ ...draft, model: value }));
              }} />
            </label>
            <label className="field">Connection key
              <input value={providerDraft.key} type="password" autoComplete="off" placeholder={currentPreset?.requiresKey ? "Required" : "Optional for local models"} onChange={(event) => {
                const { value } = event.currentTarget;
                setProviderDraft((draft) => ({ ...draft, key: value }));
              }} />
            </label>
          </div>
          <p className="hint">Remote providers must use HTTPS. On iPhone, keys are stored in the device Keychain; in a browser they are not written to Fenu’s budget data.</p>
          <button type="button" className="secondary" disabled={providerBusy !== null} onClick={saveConnection}>{providerBusy === "save" ? "Saving…" : "Save connection"}</button>
        </details>

        {connections.length > 0 && <div className="ai-ask-provider">
          {keyNeeded && <>
            <label className="field">Connection key again
              <input value={reentryKey} type="password" autoComplete="off" placeholder="Required again in this browser" onChange={(event) => setReentryKey(event.currentTarget.value)} />
            </label>
            <p className="hint">Browser keys are not written into budget data or permanent browser storage. Enter this key again to use the saved connection.</p>
          </>}
          <label className="field">Your question
            <textarea value={question} rows={3} placeholder="Where am I overspending?" onChange={(event) => setQuestion(event.currentTarget.value)} />
          </label>
          <button type="button" className="primary" disabled={providerBusy !== null || !question.trim() || (keyNeeded && !reentryKey.trim())} onClick={askConnectedProvider}>
            {providerBusy === "ask" ? "Asking…" : `Ask ${selected?.name ?? "provider"}`}
          </button>
        </div>}
        {answer && <article className="ai-answer" aria-label={`Answer from ${answer.connection}`}>
          <h4>Answer from {answer.connection}</h4>
          <p>{answer.text}</p>
        </article>}
        <p role="status" className="ai-provider-status">{providerMessage}</p>
      </section>

      <div className="ai-sheet-actions">
        <button className="primary" disabled={busy} onClick={share}>{busy ? "Opening share…" : "Share to AI app"}</button>
        <button className="secondary" disabled={busy} onClick={async () => {
          try { await copyAiPack(pack); setMessage("Copied for AI."); }
          catch { setOfferDownload(true); setMessage("Could not copy. Select the preview text or download a copy."); }
        }}>Copy for AI</button>
      </div>
      <p className="hint">Paste into ChatGPT or Claude. Only share with an app you trust.</p>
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
