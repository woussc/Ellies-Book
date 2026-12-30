"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { projectActivity, type ActivityEvent } from "./activity-model.mjs";
import type { Draft } from "./draft-queue-model.mjs";
import { CaptureGlyph } from "./capture-sheet";
import { agentName, evidenceLabels } from "./board-provenance";
import { customizationTargets, type NodeCustomization } from "./customization-model.mjs";
import { sectionLabel } from "./folio-model.mjs";
import type { Library, LocalBook, MemberRole, Plan } from "./library-model.mjs";
import type { Budget } from "./model.mjs";
import type { TodayView } from "./tabcheck-today-model.mjs";
import { DefaultTodayViewPreference } from "./today-view-switcher";
import { RemovedEntryReceipts } from "./receipt-photos";
import { SignalIcon } from "./signal-display";
import { nativeCapabilities, nativeStatusEnabled, setNativeStatusEnabled, stopNativeLiveActivity, syncNativeBudgetStatus } from "./native-system";
import { StageLegend } from "./project-garden";
import LabsMcp from "./labs-mcp";
import "./account-pages.css";
import "./project-garden.css";
import "./connect-page.css";
import "./ai-services.css";

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]?.toUpperCase()).join("") || "Y";
}

function BookSelect({ books, value, onChange, label }: {
  books: LocalBook[]; value: string; onChange: (id: string) => void; label: string;
}) {
  return <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    {books.map(book => <option key={book.id} value={book.id}>{book.name}</option>)}
  </select>;
}

function WrappingSelectLabel({ selected, children }: { selected: string; children: ReactNode }) {
  return <span className="wrapping-select">
    {children}
    <span aria-hidden="true">{selected}</span>
  </span>;
}

export function MemberRows({ book, name }: { book: LocalBook; name: string }) {
  const owner = book.owner ?? (name || "Local owner");
  return <ul className="member-rows">
    {[{ id: "owner", name: owner, role: "Owner" }, ...(book.members ?? [])].map(member => (
      <li key={member.id}>
        <span className="member-avatar" aria-hidden="true">{initials(member.name)}</span>
        <span>{member.name}{member.role === "Owner" && !book.owner ? " (you)" : ""}</span>
        <span className="member-role">{member.role}</span>
      </li>
    ))}
  </ul>;
}

export function MemberEditor({ onAdd }: { onAdd: (name: string, role: MemberRole) => string }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("Editor");
  const [error, setError] = useState("");
  return <form className="member-editor" onSubmit={e => {
    e.preventDefault();
    const message = onAdd(name, role);
    setError(message);
    if (!message) setName("");
  }}>
    <label>Member name<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Role<select value={role} onChange={e => setRole(e.target.value as MemberRole)}><option>Editor</option><option>Viewer</option></select></label>
    <button className="secondary">Add member</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function booksWithExample(library: Library) {
  return [...library.books, ...(library.example
    ? [{ id: "example-book", name: "Example book", projects: [library.example] }] : [])];
}

function projectOptions(book: LocalBook) {
  const reserved = new Set(["All projects", ...book.projects.map(project => project.name)]);
  const labels = new Set<string>();
  return book.projects.map(project => {
    let label = project.name;
    if (label === "All projects" || book.projects.some(other => other !== project && other.name === label)) {
      let number = 1;
      do { label = `${project.name} (${number++})`; } while (reserved.has(label) || labels.has(label));
    }
    labels.add(label);
    return { project, label: `${book.name} · ${label}` };
  });
}

export function ActivityPage({ library, currentBook, drafts, onBoard }: { library: Library; currentBook?: LocalBook; drafts: Draft[]; onBoard: () => void }) {
  const books = booksWithExample(library);
  const [scope, setScope] = useState("");
  const scopes = books.flatMap(book => [
    { project: null, label: `${book.name} · All projects` },
    ...projectOptions(book),
  ].map(option => ({ ...option, book, value: JSON.stringify([book.id, option.project?.id ?? null]) })));
  const selected = scopes.find(option => option.value === scope) ??
    scopes.find(option => !option.project && option.book.id === (currentBook?.id ?? (library.activeProjectId === "example" ? "example-book" : ""))) ??
    scopes[0];
  return <div className="library-page activity-page">
    <header className="library-heading"><div>{selected && <p>{selected.book.name}</p>}<h1>Activity</h1><p>Who made the draft, who approved it, and which record changed.</p></div><button type="button" className="outline-button" onClick={onBoard}>Back to Today</button></header>
    {selected ? <ActivityTimeline book={selected.book} project={selected.project} profileName={library.profile.name} drafts={drafts} selector={reset =>
      <WrappingSelectLabel selected={selected.label}>
        <select aria-label="Activity book and project" value={selected.value} onChange={e => { setScope(e.target.value); reset(); }}>
          {scopes.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </WrappingSelectLabel>
    } /> : <section className="empty-library"><h2>No activity yet</h2><p>Create a book and save a change to start its audit trail.</p></section>}
  </div>;
}

function ActivityTimeline({ book, project, profileName, selector, drafts }: { book: LocalBook; project: Budget | null; profileName: string; selector: (reset: () => void) => ReactNode; drafts: Draft[] }) {
  const [person, setPerson] = useState("");
  const [category, setCategory] = useState("");
  const projects = project ? [project] : book.projects;
  const owner = book.owner ?? (profileName || "Local owner");
  const pending = drafts.flatMap(draft => {
    const project=projects.find(item=>item.id===draft.projectId);
    if(!project||draft.kind!=="agent")return [];
    const {proposal}=draft;
    const op=proposal.operations[0];
    const event:ActivityEvent={id:draft.id,at:draft.createdAt,actor:proposal.provider,actorType:"agent",provider:proposal.provider,model:proposal.model,proposalId:proposal.id,
      verb:"drafted",subject:String(op?.description??op?.name??"Agent proposal"),category:"To check",detail:"Not approved",evidence:draft.evidence};
    return [{event,project}];
  });
  const entries = [
    ...(project ? [] : (book.activity ?? [])).map(event => ({ event, project: null })),
    ...projects.flatMap(project => projectActivity(project).map(event => ({ event, project }))),
    ...pending,
  ].reverse().sort((a, b) => Date.parse(b.event.at) - Date.parse(a.event.at));
  const solo = projects.length > 0 && projects.every(item=>item.profile==="Just me");
  const actorName = (event:ActivityEvent, project:Budget|null) => event.actorType==="agent" ? agentName(event.provider || event.actor,event.model || "") : solo||project?.profile==="Just me" ? "You" : event.actor;
  const names = new Set([...(solo?["You"]:[owner, ...(book.members ?? []).map(member => member.name)]), ...entries.map(({ event,project }) => actorName(event,project))]);
  const categories = new Set([...projects.flatMap(p => p.categories.map(c => c.name)), ...entries.map(({ event }) => event.category)]);
  const formatDay = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });
  const formatTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
  const days = new Map<string, typeof entries>();
  for (const row of entries) {
    if (person && actorName(row.event,row.project) !== person || category && row.event.category !== category) continue;
    const day = formatDay.format(new Date(row.event.at));
    days.set(day, [...(days.get(day) ?? []), row]);
  }
  return <>
    <div className="activity-filters">
      {selector(() => { setPerson(""); setCategory(""); })}
      <WrappingSelectLabel selected={person || "Everyone"}>
        <select aria-label="Activity actor" value={person} onChange={e => setPerson(e.target.value)}>
          <option value="">Everyone</option>{[...names].map(name => <option key={name}>{name}</option>)}
        </select>
      </WrappingSelectLabel>
      <WrappingSelectLabel selected={category || "All categories"}>
        <select aria-label="Activity category" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All categories</option>{[...categories].map(name => <option key={name}>{name}</option>)}
        </select>
      </WrappingSelectLabel>
    </div>
    <section className="activity-timeline" aria-label="Audit trail">
      {!days.size && <><h2>{entries.length ? "No activity for these filters" : "No changes recorded yet."}</h2>
        {!entries.length && <p>Saved edits and membership changes will appear here.</p>}</>}
      {[...days].map(([day, rows]) => <section key={day}>
        <h2>{day}</h2>
        <ol>{rows.map(({ event, project }) => {
          const time = formatTime.format(new Date(event.at));
          const actor=actorName(event,project);
          const role=event.actorType==="agent"||actor==="You"?null:event.actor===owner?"Owner":book.members?.find(member=>member.name===event.actor)?.role;
          return <li key={`${project?.id ?? book.id}:${event.id}`}>
            <span className="member-avatar" aria-hidden="true">{event.actorType==="agent"?<CaptureGlyph name="agent"/>:initials(actor)}</span>
            <div>
              <h3>{actor} {event.verb}: {event.subject}</h3>
              {(event.provider||event.model||event.proposalId||role) && <p className="activity-context">{[role,event.provider,event.model,event.proposalId].filter(Boolean).join(" · ")}</p>}
              <p className="activity-context">{event.category} · {book.name}{project && ` / ${project.name}`}</p>
              {event.detail?.split("\n").map((detail, i) => <p key={i} className="activity-context">{detail}</p>)}
              {!!event.evidence?.length&&<details className="activity-evidence"><summary>View evidence</summary>{event.evidence.map(ref=><p key={JSON.stringify(ref)}>{evidenceLabels[ref.kind]} · {ref.id}{ref.sourceId&&` · ${ref.sourceId}`}</p>)}</details>}
              {(event.before || event.after) && <p className="activity-delta"><span>{event.before || "No record"}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="changed to" role="img"><path d="M4 12h15m-6-6 6 6-6 6" /></svg>
                <span>{event.after || "Removed"}</span></p>}
            </div>
            <time dateTime={event.at}>{time}</time>
          </li>;
        })}</ol>
      </section>)}
    </section>
    {projects.map(project => <RemovedEntryReceipts key={project.id} budget={project} />)}
  </>;
}

function CustomizationForm({ project, onSave }: {
  project: Budget; onSave: (values: Record<string, NodeCustomization>) => string;
}) {
  const targets = customizationTargets(project);
  const [target, setTarget] = useState(targets[0].id);
  const [values, setValues] = useState<Record<string, NodeCustomization>>({});
  const [error, setError] = useState("");
  const colorId = useId();
  const targetLabel = (item: typeof targets[number]) => item.section ? `${item.name} · ${sectionLabel(item.section)}` : item.name;
  const selected = targets.find(item => item.id === target) ?? targets[0];
  const current = values[target] ?? project.customization?.[target] ?? { code: "", color: "" };
  const edit = (patch: Partial<NodeCustomization>) => setValues(items => ({ ...items, [target]: { ...current, ...patch } }));
  return <form className="customization-form" onSubmit={e => {
    e.preventDefault();
    const result = onSave(values);
    setError(result);
    if (!result) setValues({});
  }}>
    <label>Node or spending category
      <WrappingSelectLabel selected={targetLabel(selected)}>
        <select value={selected.id} onChange={e => setTarget(e.target.value)}>
          {targets.map(item => <option key={item.id} value={item.id}>{targetLabel(item)}</option>)}
        </select>
      </WrappingSelectLabel>
    </label>
    <label>Custom code<input maxLength={40} value={current.code} onChange={e => edit({ code: e.target.value })} /></label>
    <div className="custom-color">
      <label htmlFor={colorId}>Card color</label>
      <input id={colorId} type="color" value={/^#[0-9a-f]{6}$/i.test(current.color) ? current.color : "#e6ebe1"} onChange={e => edit({ color: e.target.value })} />
      <button type="button" className="secondary" disabled={!current.color} onClick={() => edit({ color: "" })}>Use default color</button>
    </div>
    <button className="primary" disabled={!Object.keys(values).length}>Save codes & colors</button>
    {error && <p role="alert" className="signal-warning"><SignalIcon kind="error"/>{error}</p>}
  </form>;
}


function NativeStatusPreference({ budget, bookName }: { budget: Budget; bookName: string }) {
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(() => nativeStatusEnabled());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let live = true;
    void nativeCapabilities().then(capabilities => {
      if (live) setSupported(!!capabilities?.widgets);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!supported) return null;
  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      const next = !enabled;
      setNativeStatusEnabled(next);
      const result = next ? await syncNativeBudgetStatus(budget, true, bookName) : null;
      if (!next) await stopNativeLiveActivity();
      setEnabled(next);
      const unavailable = [
        result && result.badgeGranted === false ? "badge permission is off in Settings" : "",
        result && !result.liveActivity ? "Live Activities are off or unavailable" : "",
      ].filter(Boolean).join("; ");
      setMessage(next
        ? unavailable ? `iPhone status is partly on: ${unavailable}.` : "iPhone status is on. The badge shows bills still to pay; lock-screen and Dynamic Island status appear on supported iPhones."
        : "Lock-screen and Dynamic Island status are off. The home-screen widget still updates from this device.");
    } catch {
      setMessage("Could not update iPhone status right now.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="native-status-card" aria-labelledby="native-status-title">
    <h3 id="native-status-title">iPhone status</h3>
    <p>Home-screen widgets update automatically on this device. Badge counts plus lock-screen and Dynamic Island status only start after you turn them on here; they can show the book name and amounts while the iPhone is locked.</p>
    <button className="secondary" disabled={busy} onClick={toggle}>{busy ? "Updating…" : enabled ? "Turn off badge & lock-screen status" : "Turn on badge & lock-screen status"}</button>
    <p role="status">{message}</p>
  </section>;
}

export function ProfilePage({ library, currentBook, budget, onName, onPlan, onCustomize, onMembers, onConnect, onBooks, onActivity, desktopMcpOn = false, desktopMcpMessage = "", setDesktopMcpToken, todayView = "cards", onTodayView }: {
  library: Library; currentBook?: LocalBook; budget: Budget; onName: (name: string) => void; onPlan: (plan: Plan) => void;
  onCustomize: (projectId: string, values: Record<string, NodeCustomization>) => string; onMembers: (bookId: string) => void;
  onConnect: () => void; onBooks: () => void; onActivity: () => void;
  desktopMcpOn?: boolean; desktopMcpMessage?: string; setDesktopMcpToken?: (token: string) => void;
  todayView?: TodayView; onTodayView?: (view: TodayView) => void;
}) {
  const [name, setName] = useState(library.profile.name);
  const [bookId, setBookId] = useState(currentBook?.id ?? "");
  const [projectId, setProjectId] = useState(library.activeProjectId === "example" ? library.example?.id : library.activeProjectId);
  const [customizing, setCustomizing] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  useEffect(() => {
    if (!legendOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLegendOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [legendOpen]);
  const book = library.books.find(b => b.id === bookId) ?? library.books[0];
  const projects = booksWithExample(library).flatMap(projectOptions);
  const project = (projects.find(option => option.project.id === projectId) ?? projects[0])?.project;
  const plan = library.profile.plan ?? "Free";
  return <div className="library-page person-page">
    <header className="library-heading"><div><h1>Your profile</h1><p>Your name, your preferences, your books.</p></div></header>
    <div className="profile-columns">
      <div className="person-column">
        <section className="profile-person">
          <div className="profile-identity">
            <span className="profile-avatar" aria-hidden="true">{initials(library.profile.name)}</span>
            <div><h2>{library.profile.name || "Your local profile"}</h2><p>Local profile · not signed in</p></div>
          </div>
          <form onSubmit={e => { e.preventDefault(); onName(name); }}>
            <label>Display name<input maxLength={100} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname" /></label>
            <p className="safe-note">This name appears on your books and in Activity.</p>
            <button className="primary">Save profile</button>
          </form>
        </section>
        <section className="profile-person profile-members">
          <div className="profile-members-head"><div><h2>Members</h2><p>Who owns this book, and who’s on it.</p></div>
            {book && <BookSelect books={library.books} value={book.id} onChange={setBookId} label="Book membership" />}</div>
          {book ? <><MemberRows book={book} name={library.profile.name} /><p>The same names appear in Activity.</p>
            <button className="secondary" onClick={() => onMembers(book.id)}>Manage in Books</button></> : <p>Create a book to see its members.</p>}
        </section>
        <section className="profile-person profile-preferences"><h2>Preferences</h2>{onTodayView && <DefaultTodayViewPreference value={todayView} onChange={onTodayView} />}<p>Reduce motion follows your device setting.</p><NativeStatusPreference budget={budget} bookName={currentBook?.name ?? "Example book"} /></section>
      </div>
      <div className="person-column">
        <section className="profile-person profile-plan">
          <h2>Subscription</h2>
          <div className="plan-switch" role="group" aria-label="Subscription">
            {(["Free", "Pro"] as const).map(option => <button key={option} className="secondary" aria-pressed={plan === option} onClick={() => {
              if (option !== plan) { setCustomizing(false); onPlan(option); }
            }}>{option}</button>)}
          </div>
          <ul className="plan-features">
            <li>Books, entries and Today</li>
            <li>Custom category and node codes <span>{plan === "Pro" ? "Included" : "Pro only"}</span><small>Your own IDs in exports.</small></li>
            <li>Custom node and category colors <span>{plan === "Pro" ? "Included" : "Pro only"}</span></li>
          </ul>
          {plan === "Pro" && project && <>
            <button className="secondary" aria-expanded={customizing} onClick={() => setCustomizing(open => !open)}>Customize codes & colors</button>
            {customizing && <div className="customization-panel">
              <label>Project<select value={project.id} onChange={e => setProjectId(e.target.value)}>
                {projects.map(({ project, label }) => <option key={project.id} value={project.id}>{label}</option>)}
              </select></label>
              <CustomizationForm key={project.id} project={project} onSave={values => onCustomize(project.id, values)} />
            </div>}
          </>}
          <p className="plan-foot">Subscription setting only. No billing or payment details.</p>
        </section>
        <section className="profile-person profile-settings-tools">
          <h2>Settings</h2>
          <p>Books, backup, AI services, and the stage legend live here so Today stays glanceable.</p>
          <div className="profile-settings-actions">
            <button type="button" className="secondary" onClick={onBooks}>Books & backup</button>
            <button type="button" className="secondary" onClick={onActivity}>Activity</button>
            <button type="button" className="secondary" onClick={onConnect}>AI services</button>
            <button type="button" className="secondary" onClick={() => setLegendOpen(true)}>Legend</button>
          </div>
          <details className="profile-early-testers">
            <summary>Thanks to early testers</summary>
            <p>Built as a buy-once, local-first indie app. Early testers who spot rough edges earn a permanent spot here.</p>
            <ul>
              <li>SHUAI (Build 1)</li>
            </ul>
          </details>
          <details className="profile-labs">
            <summary>Labs</summary>
            <LabsMcp desktopMcpOn={desktopMcpOn} desktopMcpMessage={desktopMcpMessage} setDesktopMcpToken={setDesktopMcpToken ?? (() => {})} />
          </details>
        </section>
      </div>
    </div>
    {legendOpen && <div className="profile-legend" role="dialog" aria-modal="true" aria-labelledby="profile-legend-title">
      <header><h2 id="profile-legend-title">Legend</h2><button type="button" className="outline-button" onClick={() => setLegendOpen(false)}>Close</button></header>
      <StageLegend />
    </div>}
  </div>;
}
