import {CaptureGlyph} from "./capture-sheet";
import {SignalIcon, SignalStage} from "./signal-display";
import {displayDate, incomeTotals, money, type Budget} from "./model.mjs";
import type {LocalBook} from "./library-model.mjs";
import type {EntryProvenance} from "./provenance-model.mjs";
import type {EvidenceRef} from "./activity-model.mjs";
import "./board-provenance.css";

export const evidenceLabels: Record<EvidenceRef["kind"], string> = {
  receipt: "Receipt", statement: "Statement", proposal: "Agent proposal", paste: "Pasted text", payment: "Payment",
};
const glyphs = {receipt:"photo", statement:"file", proposal:"agent", paste:"text", payment:"check"};

export function EntrySource({record, solo}: {record: EntryProvenance | null; solo: boolean}) {
  const agent = record?.activity.findLast(event => event.actorType === "agent");
  const actor = record?.approval?.actor ?? record?.activity.find(event => event.verb === "added")?.actor;
  const evidence = record?.evidence[0];
  return <span className="entry-source">
    {evidence ? <CaptureGlyph name={glyphs[evidence.kind]}/> : <SignalIcon kind="person"/>}
    {evidence?.kind === "proposal" && agent?.provider ? agent.provider : evidence ? evidenceLabels[evidence.kind] : "Manual"}
    {actor && <> · {solo ? "You" : actor}{record?.approval ? " approved" : ""}</>}
  </span>;
}

export function IncomeSummary({budget, book, owner, onIncome}: {
  budget: Budget; book: Pick<LocalBook,"owner"|"members">; owner: string; onIncome: () => void;
}) {
  const income = incomeTotals(budget);
  const people = [{id:"owner",name:book.owner || owner || "You",role:"Owner"}, ...(book.members ?? [])];
  return <section className="board-income-summary" aria-label="Income and members">
    <h2><SignalIcon kind="income"/> Income</h2>
    <p>Received this period</p>
    <strong className="money">{money(income.received)}</strong>
    {income.expected > 0 && <p>{money(income.expected)} expected</p>}
    <h3>{budget.profile === "Household" ? "Family members" : budget.profile === "Team" ? "Team members" : "Personal budget"}</h3>
    {budget.profile === "Just me" ? <p>You</p> : <ul>{people.map(person => <li key={person.id}>{person.name} · {person.role}</li>)}</ul>}
    <button type="button" className="outline-button" onClick={onIncome}>View income <SignalIcon kind="chevron"/></button>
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
      <li><strong>Evidence</strong>{evidence.length ? evidence.map(ref => <span className="entry-source" key={JSON.stringify(ref)}><CaptureGlyph name={glyphs[ref.kind]}/>{evidenceLabels[ref.kind]} · {ref.id}{ref.sourceId && <> · {ref.sourceId}</>}</span>) : <span>No evidence attached</span>}</li>
      <li><strong>{approval ? `Approved by ${solo ? "you" : approval.actor}` : "No approval recorded"}</strong>{approval && <time dateTime={approval.at}>{displayDate(approval.at.slice(0,10))}</time>}</li>
    </ol>
  </section>;
}
