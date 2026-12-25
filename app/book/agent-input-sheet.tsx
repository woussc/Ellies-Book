"use client";

import { useEffect, useRef, useState } from "react";
import { CaptureGlyph } from "./capture-sheet";
import type { Budget } from "./model.mjs";
import type { AgentProposal } from "./agent-proposal-model.mjs";
import type { AiProviderProfile } from "./ai-provider-model.mjs";
import { AI_ALLOWED_REQUEST_HEADERS, aiProviderRequest, normalizeAiProviderProfile, validateAiProviderProfile } from "./ai-provider-model.mjs";
import { buildAgentInputRequest, generateAgentProposal } from "./agent-input-model.mjs";
import { agentProposalApplicationPlan, agentProposalExpired, applyApprovedAgentProposal, budgetPeriodKey, connectorProposalCanReview, reviewAgentProposal, validateAgentProposal } from "./agent-proposal-model.mjs";
import { getAgentProposal, listAgentProposals, saveAgentProposal } from "./agent-proposal-store.mjs";
import { nativeAiFetch, nativeSystemAvailable } from "./native-system";
import { loadAiProviderProfiles as loadProfiles, removeAiProviderKey as removeProviderKey, saveAiProviderProfiles as saveProfiles, storeAiProviderKey as storeProviderKey, readAiProviderKey as readProviderKey } from "./ai-provider-profiles";

type Generated = {
  proposal: AgentProposal;
  request?: ReturnType<typeof buildAgentInputRequest>;
  responseMetrics: Record<string, number>;
};
type ProviderDraft = {
  name: string;
  kind: "openai-compatible" | "anthropic-compatible" | "local-http";
  endpoint: string;
  model: string;
  visionEnabled: boolean;
  persistKey: boolean;
  key: string;
  headersText: string;
};
const blankProvider = (): ProviderDraft => ({ name: "", kind: "openai-compatible", endpoint: "", model: "", visionEnabled: false, persistKey: false, key: "", headersText: "" });
const providerChoices = [
  { label: "Claude", vendor: "Anthropic", endpoint: "https://api.anthropic.com", kind: "anthropic-compatible" },
  { label: "GPT", vendor: "OpenAI", endpoint: "https://api.openai.com", kind: "openai-compatible" },
  { label: "Grok", vendor: "xAI", endpoint: "https://api.x.ai", kind: "openai-compatible" },
  { label: "OpenAI-compatible", vendor: "Choose endpoint and model", endpoint: "", kind: "openai-compatible" },
] as const;
function parseHeaders(text: string) {
  const headers: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const split = line.indexOf(":");
    if (split < 1) throw new Error("Use one custom header per line as Name: value.");
    headers[line.slice(0, split).trim()] = line.slice(split + 1).trim();
  }
  return headers;
}

function loadConnectorProposals(budget: Budget): AgentProposal[] {
  if (typeof window === "undefined") return [];
  try { return listAgentProposals(undefined, budget.id, budgetPeriodKey(budget)); }
  catch { return []; }
}
function operationSummary(operation: Record<string, unknown>) {
  const type = String(operation.type || "operation");
  const subject = String(operation.description || operation.name || operation.vendor || operation.targetType || "");
  const amount = typeof operation.amount === "number" ? ` · $${operation.amount.toFixed(2)}` : typeof operation.total === "number" ? ` · $${operation.total.toFixed(2)}` : "";
  return `${type.replace(/([A-Z])/g, " $1").toLowerCase()}${subject ? `: ${subject}` : ""}${amount}`;
}

function resolveOperationCategory(categories: Budget["categories"], operation: Record<string, unknown>) {
  if (typeof operation.categoryId === "string") {
    const byId = categories.find((item) => item.id === operation.categoryId);
    if (byId) return byId;
  }
  const categoryName = operation.categoryName;
  if (typeof categoryName === "string") {
    const matches = categories.filter((item) => item.name.trim().toLowerCase() === categoryName.trim().toLowerCase());
    if (matches.length === 1) return matches[0];
  }
  return undefined;
}
function operationStateSnapshots(budget: Budget, operations: Record<string, unknown>[]) {
  const working = { ...budget, categories: budget.categories.map((category) => ({ ...category })) };
  return operations.map((operation, index) => {
    const snapshot = { ...working, categories: working.categories.map((category) => ({ ...category })) };
    if (operation.type === "createProjectShell") Object.assign(working, { total: typeof operation.total === "number" ? operation.total : working.total, budgetSet: true });
    if (operation.type === "createCategory") working.categories.push({ id: `proposed-category-${index + 1}`, name: String(operation.name ?? ""), amount: typeof operation.amount === "number" ? operation.amount : 0, owner: String(operation.owner ?? ""), glCode: String(operation.glCode ?? "") });
    if (operation.type === "assignAllocation" && typeof operation.amount === "number") {
      const category = resolveOperationCategory(working.categories, operation);
      if (category) category.amount = operation.amount;
    }
    return snapshot;
  });
}
function operationDetails(operation: Record<string, unknown>, budget?: Budget) {
  const rows: [string, string][] = [];
  const add = (label: string, value: unknown) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") rows.push([label, String(value)]);
  };
  if (typeof operation.amount === "number") add("Amount", `$${operation.amount.toFixed(2)}`);
  if (typeof operation.total === "number") add("Total", `$${operation.total.toFixed(2)}`);
  const category = budget ? resolveOperationCategory(budget.categories, operation) : undefined;
  if (operation.type === "assignAllocation" && category) add("Before", `${category.name}: $${category.amount.toFixed(2)}`);
  if (operation.type === "assignAllocation" && typeof operation.amount === "number") add("After", `$${operation.amount.toFixed(2)}`);
  add("Date", operation.date);
  add("Start", operation.startDate);
  add("End", operation.endDate);
  add("Category", category ? `${category.name} · ${category.id}` : operation.categoryName ?? operation.categoryId);
  add("Payee", operation.payee);
  add("Source", operation.source);
  add("Stream", operation.stream);
  add("Owner", operation.owner);
  add("GL code", operation.glCode);
  add("Frequency", operation.frequency);
  add("Target", operation.targetType ? `${operation.targetType}${operation.targetId ? ` · ${operation.targetId}` : ""}` : undefined);
  add("Receipt confidence", typeof operation.confidence === "number" ? operation.confidence.toFixed(2) : undefined);
  add("Note", operation.note ?? operation.notes);
  add("Reason", operation.reason);
  if (operation.layout) add("Layout", JSON.stringify(operation.layout, null, 2));
  return rows;
}

export default function AgentInputSheet({ budget, onClose, onApply, onStage, onConnect, configureOnly = false, initialPrompt = "", requireProjectShell = false }: { budget: Budget; onClose?: () => void; onApply?: (budget: Budget, applied: string[], skipped: unknown[]) => void; onStage?: (proposal: AgentProposal) => Promise<void>; onConnect?: () => void; configureOnly?: boolean; initialPrompt?: string; requireProjectShell?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const proposalRef = useRef<HTMLElement>(null);
  const [profiles, setProfiles] = useState<AiProviderProfile[]>(loadProfiles);
  const [selectedId, setSelectedId] = useState(() => loadProfiles()[0]?.id ?? "");
  const selected = profiles.find((profile) => profile.id === selectedId) ?? profiles[0];
  const [providerDraft, setProviderDraft] = useState<ProviderDraft>(blankProvider);
  const [connectorProposals, setConnectorProposals] = useState<AgentProposal[]>(() => loadConnectorProposals(budget));
  const [showProviderForm, setShowProviderForm] = useState(() => !configureOnly && !onConnect && loadProfiles().length === 0);
  const [keyInput, setKeyInput] = useState("");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [scope, setScope] = useState("summary");
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const native = nativeSystemAvailable();
  const periodKey = budgetPeriodKey(budget);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (configureOnly) return;
    const openBudget = budget;
    const refresh = () => setConnectorProposals(loadConnectorProposals(openBudget));
    refresh();
    const interval = window.setInterval(refresh, 1500);
    return () => window.clearInterval(interval);
    // The sheet remounts on periodKey. Depend on identity, not every budget edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budget.id, periodKey, configureOnly]);
  useEffect(() => {
    if (generated) proposalRef.current?.scrollIntoView({ block: "start" });
  }, [generated]);

  const preview = (() => {
    try { return buildAgentInputRequest(budget, prompt || "Describe the board you want.", scope); }
    catch { return null; }
  })();
  const exactPayload = (() => {
    if (!preview || !selected) return null;
    try { return aiProviderRequest(selected, "", preview.messages, { json: true, maxTokens: 1800 }); }
    catch { return null; }
  })();

  async function addProvider() {
    setError(""); setMessage("");
    let customHeaders: Record<string, string> = {};
    try { customHeaders = parseHeaders(providerDraft.headersText); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Custom headers are invalid."); return; }
    const allowed = new Set(AI_ALLOWED_REQUEST_HEADERS);
    if (Object.keys(customHeaders).some((name) => !allowed.has(name.toLowerCase()))) {
      setError("One of the request headers isn't allowed, so nothing was sent.");
      return;
    }
    const validation = validateAiProviderProfile({ ...providerDraft, customHeaders });
    if (!validation.valid) { setError(validation.errors[0]); return; }
    try {
      const profile = normalizeAiProviderProfile({ ...providerDraft, customHeaders, key: undefined });
      const next = [...profiles.filter((item) => item.id !== profile.id), profile];
      saveProfiles(next);
      if (providerDraft.key) await storeProviderKey(profile, providerDraft.key);
      setProfiles(next); setSelectedId(profile.id); setProviderDraft(blankProvider()); setShowProviderForm(false);
      setMessage(native ? "Provider saved. Its key can stay in Keychain." : providerDraft.persistKey ? "Provider saved. You explicitly chose browser persistence for its key." : "Provider saved. Its key stays in this browser session.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save this provider."); }
  }
  async function removeProvider() {
    if (!selected) return;
    const next = profiles.filter((profile) => profile.id !== selected.id);
    await removeProviderKey(selected);
    saveProfiles(next);
    setProfiles(next); setSelectedId(next[0]?.id ?? ""); setGenerated(null);
    setMessage("Provider removed from this device.");
  }
  function persistProposal(proposal: AgentProposal) {
    try {
      saveAgentProposal(undefined, budget.id, proposal, periodKey);
      setConnectorProposals(loadConnectorProposals(budget));
    } catch { /* Review persistence is helpful but must not block the local apply flow. */ }
  }
  async function openConnectorProposal(id: string) {
    setError(""); setMessage("");
    try {
      const stored = getAgentProposal(undefined, budget.id, id, periodKey);
      if (!stored) throw new Error("That connector proposal is no longer stored on this device.");
      const validation = validateAgentProposal(budget, stored);
      if (onStage && validation.valid) { await onStage(stored); return; }
      setGenerated({
        proposal: { ...stored, operations: validation.operations, validation: { valid: validation.valid, errors: validation.errors, warnings: validation.warnings } },
        responseMetrics: { approxInputTokens: 0, approxOutputTokens: 0 },
      });
      setMessage("Connector proposal loaded for review. Nothing is saved until you approve and apply it.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not open this connector proposal."); }
  }
  async function generate() {
    if (!selected) { setError("Add a provider before generating a proposal."); return; }
    setBusy(true); setError(""); setMessage(""); setGenerated(null);
    try {
      const key = await readProviderKey(selected, keyInput);
      if (!key && selected.kind !== "local-http") throw new Error("Enter the provider key. It is used only for this device’s provider request.");
      if (keyInput) await storeProviderKey(selected, keyInput);
      const result = await generateAgentProposal({ budget, prompt, scope, provider: selected, key, fetcher: nativeAiFetch as typeof fetch, requireProjectShell });
      if (onStage && result.proposal.validation?.valid) { await onStage(result.proposal); return; }
      setGenerated(result);
      setMessage(result.proposal.validation?.valid
        ? `Proposal ready. About ${result.responseMetrics.approxInputTokens} input tokens were sent.`
        : "The provider returned a proposal, but TabCheck policy rejected parts of it. Nothing was saved.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not generate a proposal."); }
    finally { setBusy(false); }
  }
  function rejectProposal() {
    if (!generated) return;
    try {
      const reviewed = reviewAgentProposal(generated.proposal, "rejected", "Local owner");
      persistProposal(reviewed);
      setGenerated({ ...generated, proposal: reviewed });
      setMessage("Proposal rejected. Nothing was saved.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not reject this proposal."); }
  }
  function approveProposal() {
    if (!generated) return;
    try {
      const reviewed = reviewAgentProposal(generated.proposal, "approved", "Local owner");
      persistProposal(reviewed);
      setGenerated({ ...generated, proposal: reviewed });
      setMessage("Proposal approved for one explicit application. Review the final diff below.");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not approve this proposal."); }
  }
  function applyProposal() {
    if (!generated || !onApply) return;
    setBusy(true); setError("");
    try {
      const result = applyApprovedAgentProposal(budget, generated.proposal);
      persistProposal({ ...generated.proposal, reviewState: "applied", audit: [...generated.proposal.audit, { at: new Date().toISOString(), actor: "Local owner", event: "proposal-applied" }] });
      setGenerated(null);
      dialog.current?.close();
      onApply(result.budget, result.applied, result.skipped);
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not apply this proposal."); setBusy(false); }
  }

  const approvedPlan = (() => {
    if (!generated || generated.proposal.reviewState !== "approved") return null;
    try { return { items: agentProposalApplicationPlan(budget, generated.proposal), error: "" }; }
    catch (problem) { return { items: [], error: problem instanceof Error ? problem.message : "This proposal no longer matches the current book." }; }
  })();

  const providerControls = <section className="agent-provider" aria-labelledby="agent-provider-title">
      <div className="agent-section-head">
        <h3 id="agent-provider-title">{configureOnly ? "Provider keys" : "Provider"}</h3>
        {configureOnly && <span>On this device</span>}
        {selected && !configureOnly && !onConnect && <button type="button" className="text-button" onClick={() => setShowProviderForm(!showProviderForm)}>{showProviderForm ? "Hide provider setup" : "Add provider"}</button>}
      </div>
      {configureOnly && <ul className="connect-providers">{providerChoices.map(choice=>{
        const existing=choice.endpoint && profiles.find(profile=>new URL(profile.endpoint).origin===choice.endpoint);
        return <li key={choice.label}><button type="button" onClick={()=>{
          if(existing){setSelectedId(existing.id);setShowProviderForm(false);return;}
          setProviderDraft({...blankProvider(),name:choice.label,kind:choice.kind,endpoint:choice.endpoint,visionEnabled:!!choice.endpoint});
          setShowProviderForm(true);setMessage("");setError("");
        }}><span className="connect-provider-mark" aria-hidden="true"><CaptureGlyph name="agent"/></span><span><strong>{choice.label}</strong><small>{choice.vendor}</small></span><span>{existing ? "Configured" : "Add key"} ›</span></button></li>;
      })}</ul>}
      {onConnect && <button type="button" className="text-button" onClick={onConnect}>Manage connections</button>}
      {selected && !showProviderForm && <>
        <div className="form-pair">
          <label className="field">Connected provider<select value={selected.id} onChange={(event) => { setSelectedId(event.target.value); setKeyInput(""); }}>{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name} · {profile.model}</option>)}</select></label>
          {!configureOnly && <label className="field">Provider key<input type="password" autoComplete="off" value={keyInput} onChange={(event) => setKeyInput(event.target.value)} placeholder="Leave blank to use a saved or session key" /></label>}
        </div>
        <p className="hint">{native ? "On iPhone, saved keys use Keychain. Session keys stay in memory." : selected.persistKey ? "You explicitly chose browser persistence. Session use is the safer default." : "The key is session-only on this browser."}</p>
        {!onConnect && <button type="button" className="text-button" onClick={() => void removeProvider()}>Remove provider</button>}
      </>}
      {showProviderForm && <div className="agent-provider-form">
        <div className="form-pair">
          <label className="field">Name<input maxLength={80} value={providerDraft.name} onChange={(event) => setProviderDraft({ ...providerDraft, name: event.target.value })} placeholder="e.g. OpenAI, Claude or Home model"/></label>
          <label className="field">Type<select value={providerDraft.kind} onChange={(event) => setProviderDraft({ ...providerDraft, kind: event.target.value as ProviderDraft["kind"] })}>
            <option value="openai-compatible">OpenAI-compatible</option>
            <option value="anthropic-compatible">Anthropic-compatible</option>
            <option value="local-http">Local/private HTTP</option>
          </select></label>
        </div>
        <label className="field">Endpoint<input inputMode="url" maxLength={500} value={providerDraft.endpoint} onChange={(event) => setProviderDraft({ ...providerDraft, endpoint: event.target.value })} placeholder="https://api.openai.com/v1 or http://127.0.0.1:11434"/></label>
        <div className="form-pair">
          <label className="field">Model<input maxLength={120} value={providerDraft.model} onChange={(event) => setProviderDraft({ ...providerDraft, model: event.target.value })} placeholder="e.g. gpt-4.1-mini"/></label>
          <label className="field">Provider key<input type="password" autoComplete="off" value={providerDraft.key} onChange={(event) => setProviderDraft({ ...providerDraft, key: event.target.value })} placeholder="Optional for local models"/></label>
        </div>
        <label className="field">Custom headers (optional)<textarea rows={2} maxLength={1000} value={providerDraft.headersText} onChange={(event) => setProviderDraft({ ...providerDraft, headersText: event.target.value })} placeholder={"Accept: application/json"}/></label>
        <p className="hint">Do not put Authorization, API keys or tokens here; use the provider key field.</p>
        <div className="agent-checks">
          <label><input type="checkbox" checked={providerDraft.visionEnabled} onChange={(event) => setProviderDraft({ ...providerDraft, visionEnabled: event.target.checked })}/> Vision-capable receipts</label>
          <label><input type="checkbox" checked={providerDraft.persistKey} onChange={(event) => setProviderDraft({ ...providerDraft, persistKey: event.target.checked })}/> Remember key on this device</label>
        </div>
        <button type="button" className="secondary" onClick={() => void addProvider()}>Save provider</button>
        {configureOnly && <button type="button" className="outline-button" onClick={()=>{setProviderDraft(blankProvider());setShowProviderForm(false);}}>Cancel provider setup</button>}
      </div>}
    </section>;
  if (configureOnly) return <>{providerControls}{error && <p className="error" role="alert">{error}</p>}<p role="status">{message}</p></>;

  return <dialog ref={dialog} className="ai-sheet agent-input-sheet" aria-labelledby="agent-input-title" onClose={onClose}>
    <div className="ai-sheet-heading">
      <h2 id="agent-input-title">{onStage ? "Agent message" : "Create with AI"}</h2>
      <button className="text-button" onClick={() => dialog.current?.close()}>Close</button>
    </div>
    <p>TabCheck uses your provider to create a reviewed proposal. AI cannot write, delete, mark paid or mark received directly.</p>

    {connectorProposals.length > 0 && <section className="agent-connector-proposals" aria-labelledby="connector-proposals-title">
      <div className="agent-section-head"><h3 id="connector-proposals-title">Connector proposals</h3><span>{connectorProposals.length} stored</span></div>
      <ul>{connectorProposals.map((proposal) => {
        const expired = agentProposalExpired(proposal);
        return <li key={proposal.id}><span><strong>{proposal.id}</strong> · {proposal.operations.length} {proposal.operations.length === 1 ? "operation" : "operations"} · {proposal.reviewState}{expired ? " · expired" : ""}</span><button type="button" className="secondary" disabled={!connectorProposalCanReview(proposal, !onStage)} onClick={() => void openConnectorProposal(proposal.id)}>Review</button></li>;
      })}</ul>
      <p className="hint">External MCP agents can store proposals here only. They cannot apply, overwrite or delete financial records.</p>
    </section>}

    {providerControls}

    <section className="agent-input" aria-labelledby="agent-request-title">
      <h3 id="agent-request-title">What should the board do?</h3>
      <label className="field">Request<textarea rows={5} maxLength={4000} value={prompt} onChange={(event) => { setPrompt(event.target.value); setGenerated(null); }} placeholder="e.g. Create a household board with rent, groceries, transport, salary income and a weekly food budget."/></label>
      <div className="form-pair">
        <label className="field">Context scope<select value={scope} onChange={(event) => { setScope(event.target.value); setGenerated(null); }}>
          <option value="summary">Summary only</option>
          <option value="entries">Summary + recent entries</option>
          <option value="notes">Summary + entries + notes</option>
        </select></label>
        <div className="agent-payload"><span>Payload preview</span><strong>{exactPayload ? `${exactPayload.bytes.toLocaleString()} bytes` : "Not ready"}</strong><small>{exactPayload ? `≈${Math.ceil(exactPayload.bytes / 4).toLocaleString()} tokens before the provider answer` : "Enter a request"}</small></div>
      </div>
      {exactPayload && <details className="agent-context-preview"><summary>See exactly what will be sent</summary><textarea readOnly rows={10} value={typeof exactPayload.init.body === "string" ? exactPayload.init.body : ""}/></details>}
      <p className="hint">Policy: proposals only; no delete, overwrite, direct write, paid/received transitions or auto-approval.</p>
      <button type="button" className="primary" disabled={busy || !selected || !prompt.trim()} onClick={() => void generate()}>{busy ? "Generating…" : onStage ? "Review agent draft" : "Generate proposal"}</button>
    </section>

    {generated && <section ref={proposalRef} className="agent-proposal" aria-labelledby="agent-proposal-title">
      <div className="agent-section-head">
        <h3 id="agent-proposal-title">Proposal review</h3>
        <span>{generated.proposal.id} · expires {new Date(generated.proposal.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
      </div>
      <dl className="agent-proposal-meta">
        <div><dt>Provider</dt><dd>{generated.proposal.provider} · {generated.proposal.model}</dd></div>
        <div><dt>Policy</dt><dd>{generated.proposal.policyVersion}</dd></div>
        <div><dt>Input hash</dt><dd><code>{generated.proposal.inputHash.slice(0, 16)}…</code></dd></div>
        <div><dt>Token use</dt><dd>≈{generated.responseMetrics.approxInputTokens} in · ≈{generated.responseMetrics.approxOutputTokens} out</dd></div>
      </dl>
      <ol className="agent-operation-list">
        {generated.proposal.operations.map((operation, operationIndex) => {
          const details = operationDetails(operation, operationStateSnapshots(budget, generated.proposal.operations)[operationIndex]);
          return <li key={String(operation.id)}><strong>{String(operation.id)}</strong> {operationSummary(operation)}{details.length ? <dl className="agent-operation-details">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}</li>;
        })}
      </ol>
      {generated.proposal.validation?.warnings?.length ? <div className="agent-warnings"><h4>Warnings</h4><ul>{generated.proposal.validation.warnings.map((warning, index) => <li key={index}>{typeof warning === "object" && warning && "message" in warning ? String(warning.message) : String(warning)}</li>)}</ul></div> : null}
      {generated.proposal.validation?.errors?.length ? <div className="error" role="alert"><h4>Policy errors</h4><ul>{generated.proposal.validation.errors.map((validationError, index) => <li key={index}>{typeof validationError === "object" && validationError && "message" in validationError ? String(validationError.message) : String(validationError)}</li>)}</ul><p>Nothing can be applied while these errors remain.</p></div> : null}
      {generated.proposal.reviewState === "approved" && approvedPlan && <div className="agent-apply-plan"><h4>Final application check</h4>{approvedPlan.error ? <p role="alert">{approvedPlan.error}</p> : <><p>TabCheck will apply only the operations listed below. Draft-only operations remain visible but unsaved.</p><ol>{approvedPlan.items.map((item) => {
            const planItem = item as Record<string, unknown>;
            const operation = generated.proposal.operations.find((candidate) => String((candidate as Record<string, unknown>).id) === String(planItem.operationId)) as Record<string, unknown> | undefined;
            const operationIndex = operation ? generated.proposal.operations.indexOf(operation) : -1;
            const details = operation ? operationDetails(operation, operationStateSnapshots(budget, generated.proposal.operations)[operationIndex]) : [];
            return <li key={String(planItem.operationId)}>{String(planItem.summary)} · {String(planItem.mutatesFinancialRecords) === "true" ? "financial draft" : "no automatic write"}{details.length ? <dl className="agent-operation-details">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}</li>;
          })}</ol></>}</div>}
      <div className="ai-sheet-actions">
        {generated.proposal.reviewState === "proposed" && generated.proposal.validation?.valid && <button type="button" className="primary" onClick={approveProposal}>Approve proposal</button>}
        {generated.proposal.reviewState === "approved" && <button type="button" className="primary" disabled={busy} onClick={applyProposal}>{busy ? "Applying…" : "Apply proposal"}</button>}
        {generated.proposal.reviewState === "proposed" && <button type="button" className="secondary" onClick={rejectProposal}>Reject proposal</button>}
      </div>
    </section>}
    {error && <p className="error" role="alert">{error}</p>}
    <p role="status">{message}</p>
  </dialog>;
}
