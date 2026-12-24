import {createContext, useContext} from "react";
import {CaptureGlyph} from "./capture-sheet";
import {resolveCategory} from "./agent-proposal-model.mjs";
import {SignalIcon, SignalStage} from "./signal-display";
import {displayDate, incomeTotals, money, totals, type Budget} from "./model.mjs";
import {signalData} from "./signal-model.mjs";
import type {LocalBook} from "./library-model.mjs";
import type {EntryProvenance} from "./provenance-model.mjs";
import type {EvidenceRef} from "./activity-model.mjs";
import type {Draft} from "./draft-queue-model.mjs";
import "./board-provenance.css";

export const evidenceLabels: Record<EvidenceRef["kind"], string> = {
  receipt: "Receipt", statement: "Statement", proposal: "Agent proposal", paste: "Pasted text", payment: "Payment",
};
const glyphs = {receipt:"photo", statement:"file", proposal:"agent", paste:"text", payment:"check"};

export function agentName(provider: string, model: string) {
  return /^claude|^sonnet|^opus|^haiku/i.test(model) && /^(Anthropic|Claude)$/i.test(provider) ? "Claude" : provider;
}

export const BoardDrafts = createContext<{drafts: Draft[]; open: () => void}>({drafts:[],open:()=>{}});

export function BoardDraftRows({budget, categoryId}: {budget: Budget; categoryId: string}) {
  const {drafts,open} = useContext(BoardDrafts);
  return drafts.flatMap(draft => draft.kind === "agent" ? draft.proposal.operations.flatMap((operation,index) => {
    if (operation.type !== "createPlannedExpense" || resolveCategory(budget, operation) !== categoryId || typeof operation.description !== "string" || typeof operation.amount !== "number") return [];
    return <div className="board-category-row" key={`${draft.id}:${index}`}>
      <button className="folio-preview board-category-source" type="button" onClick={open}><strong>{operation.description}</strong><small className="entry-source"><CaptureGlyph name="agent"/>{agentName(draft.proposal.provider,draft.proposal.model)} draft · To check</small></button>
      <strong className="board-category-amount money">{money(operation.amount)}</strong>
    </div>;
  }) : []);
}

export function BoardBudget({budget, data}: {budget: Budget; data: ReturnType<typeof signalData>}) {
  const paid = data.approved && data.approved > 0 ? Math.min(100, 100 * data.paid / data.approved) : 0;
  const committed = data.approved && data.approved > 0 ? Math.min(100 - paid, 100 * data.committed / data.approved) : 0;
  const over = data.left !== null && data.left < 0;
  return <>
    <div className={`board-main-value${over ? " board-main-over" : ""}`}><span>{over && <SignalIcon kind="warning"/>}{over ? "Over by" : "Left to spend"}</span><strong className="money">{data.left === null ? "Not set" : money(Math.abs(data.left))}</strong></div>
    {data.approved !== null && data.approved > 0 && <div className="board-budget-track" role="img" aria-label="Paid, committed and remaining room as portions of the approved budget"><span style={{width:`${paid}%`}}/><span style={{width:`${committed}%`}}/></div>}
    <dl className="board-budget-metrics">
      <div><dt>Approved</dt><dd className="money">{data.approved === null ? "Not set" : money(data.approved)}</dd></div>
      {(["paid","committed","planned"] as const).map(stage=><div key={stage}><dt><SignalStage stage={stage}/></dt><dd className="money">{money(data[stage])}</dd></div>)}
    </dl>
    <p className="board-forecast">Forecast <strong className="money">{money(totals(budget).forecast)}</strong></p>
  </>;
}

export function EntrySource({record, solo}: {record: EntryProvenance | null; solo: boolean}) {
  const evidence = record?.evidence[0];
  const agent = evidence?.kind === "proposal" ? record?.activity.find(event => event.actorType === "agent" && event.proposalId === evidence.id) : undefined;
  const approval = evidence?.kind === "proposal" ? record?.activity.find(event => event.actorType === "person" && event.verb === "approved" && event.proposalId === evidence.id) : record?.approval;
  const actor = approval?.actor ?? record?.activity.find(event => event.verb === "added")?.actor;
  return <span className="entry-source">
    {evidence ? <CaptureGlyph name={glyphs[evidence.kind]}/> : <SignalIcon kind="person"/>}
    {evidence?.kind === "proposal" && agent?.provider ? agentName(agent.provider,agent.model ?? "") : evidence ? evidenceLabels[evidence.kind] : "Manual"}
    {actor && <> · {solo ? "You" : actor}{evidence?.kind === "proposal" && approval ? " approved" : ""}</>}
  </span>;
}

export function IncomeSummary({budget, book, owner, onIncome}: {
  budget: Budget; book: Pick<LocalBook,"owner"|"members">; owner: string; onIncome: () => void;
}) {
  const income = incomeTotals(budget);
  const people = [{id:"owner",name:book.owner || owner || "You",role:"Owner"}, ...(book.members ?? [])];
  return <section className="board-income-summary" aria-label="Income and members">
    <div className="board-income-heading"><h2><SignalIcon kind="income"/> Income</h2><span>Received</span></div>
    <div className="board-main-value"><span>Income this period</span><strong className="money">{money(income.received)}</strong></div>
    {income.expected > 0 && <p><span className="money">{money(income.expected)}</span> expected</p>}
    <h3>{budget.profile === "Household" ? "Family members" : budget.profile === "Team" ? "Project team" : "Book owner"}</h3>
    {budget.profile === "Just me" ? <p>You</p> : <ul>{people.map(person => <li key={person.id}>{person.name} · {person.role}</li>)}</ul>}
    <button type="button" className="board-quiet-action" onClick={onIncome}>View income <SignalIcon kind="chevron"/></button>
  </section>;
}

export function RecordHistory({record, solo}: {record: EntryProvenance; solo: boolean}) {
  const {income,budget,category,entry,evidence,approval} = record;
  return <section className="board-record-history" aria-label="Record history">
    <h2>Record history</h2>
    <ol>
      <li><strong>Income context</strong><span>{money(income.totals.received)} received{income.totals.expected > 0 && <> · {money(income.totals.expected)} expected</>}</span><small>Context only; income did not authorize this spending.</small></li>
      <li><strong>Approved budget</strong><span>{budget.name} · {budget.set ? money(budget.total) : "Not set"}</span></li>
      <li><strong>Category</strong><span>{category ? `${category.name} · ${money(category.amount)} allocated` : "Uncategorised"}</span></li>
      <li><strong>Entry</strong><span>{entry.id} · {money(entry.amount)} <SignalStage stage={entry.status}/></span></li>
      <li><strong>Evidence</strong>{evidence.length ? evidence.map(ref => {
        const source = ref.kind === "proposal" ? record.activity.find(event => event.actorType === "agent" && event.proposalId === ref.id) : undefined;
        return <span className="entry-source" key={JSON.stringify(ref)}><CaptureGlyph name={glyphs[ref.kind]}/>{evidenceLabels[ref.kind]} · {ref.id}{ref.sourceId && <> · {ref.sourceId}</>}{source?.provider && source.model && <> · {source.provider} · {source.model}</>}</span>;
      }) : <span>No evidence attached</span>}</li>
      <li><strong>{approval ? `Approved by ${solo ? "you" : approval.actor}` : "No approval recorded"}</strong>{approval && <time dateTime={approval.at}>{displayDate(approval.at.slice(0,10))}</time>}</li>
    </ol>
  </section>;
}
