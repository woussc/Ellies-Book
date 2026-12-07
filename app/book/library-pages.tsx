"use client";

import { useState, type FormEvent } from "react";
import {
  CURRENCIES,
  budgetCurrency,
  currencyLabel,
  firstRunProject,
  money,
  totals,
} from "./model.mjs";
import type { Budget } from "./model.mjs";
import type { Library, LocalBook, MemberRole } from "./library-model.mjs";
import { MemberEditor, MemberRows, initials } from "./account-pages";
import { newProjectActivity } from "./activity-model.mjs";

export function BookSetup({
  book,
  actor,
  canLeave = false,
  onCreate,
  onCancel,
  onExample,
}: {
  book?: LocalBook;
  actor: string;
  canLeave?: boolean;
  onCreate: (bookName: string, project: Budget) => void;
  onCancel: () => void;
  onExample: () => void;
}) {
  const profile = book?.projects[0].profile ?? "Household";
  const share = profile === "Team"
    ? "People, tools, travel, and events already share it."
    : profile === "Just me"
      ? "Home, food, getting around, and life already share it."
      : "Home, food, getting around, and a little extra already share it.";
  const [total, setTotal] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [error, setError] = useState("");
  function next(event: FormEvent) {
    event.preventDefault();
    const amount = Number(total);
    if (!total.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError("Enter the amount you want for this month.");
      return;
    }
    setError("");
    const started = firstRunProject({ total: amount, currency, profile });
    onCreate(book?.name ?? started.bookName, {
      ...started.project,
      ...newProjectActivity(actor, started.project.name),
    });
  }
  return (
    <div className="library-page setup-page setup-single">
      <form className="setup-form" noValidate onSubmit={next}>
        <h1>How much is this month?</h1>
        <p>Fenu opens your board from this one number. {share} Change them whenever you like.</p>
        <label className="setup-amount">
          Monthly budget
          <input
            required
            inputMode="decimal"
            type="number"
            min="0.01"
            max="1000000000"
            step="0.01"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
        <div className="setup-field">
          <label htmlFor="setup-currency">Currency</label>
          <select id="setup-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>{currencyLabel(code)}</option>
            ))}
          </select>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="setup-actions">
          {canLeave && (
            <button type="button" className="secondary" onClick={onCancel}>Not now</button>
          )}
          <button className="primary" type="submit">Open my board</button>
        </div>
        {!book && (
          <button type="button" className="setup-example" onClick={onExample}>
            Look at an example
          </button>
        )}
      </form>
    </div>
  );
}

export function BooksPage({
  library,
  currentBookId,
  onAddMember,
  onExport,
  onReport,
  onProjectBackup,
  onNewBook,
  onNewProject,
  onOpen,
  onRestore,
  onBackup,
  onMarkdown,
  backupBusy,
}: {
  library: Library;
  currentBookId: string | null;
  onAddMember: (bookId: string, name: string, role: MemberRole) => string;
  onExport: (project: Budget, book: Pick<LocalBook, "id" | "name">, format: "md" | "zip" | "xlsx") => void;
  onReport: (projectId: string) => void;
  onProjectBackup: (project: Budget, book: LocalBook) => void;
  onNewBook: () => void;
  onNewProject: (bookId: string) => void;
  onOpen: (projectId: string) => void;
  onRestore: (file?: File) => void;
  onBackup: () => void;
  onMarkdown: () => void;
  backupBusy: boolean;
}) {
  const [selectedId, setSelectedId] = useState(currentBookId);
  const [tab, setTab] = useState<"Overview" | "Members" | "Exports">(currentBookId ? "Members" : "Overview");
  const books: LocalBook[] = [...library.books, ...(library.example
    ? [{ id: "example-book", name: "Example book", projects: [library.example] }] : [])];
  const book = books.find(b => b.id === selectedId) ?? books.find(b => b.projects.some(p => p.id === library.activeProjectId))
    ?? (library.activeProjectId === "example" ? books.find(b => b.id === "example-book") : null) ?? books[0];
  const example = book?.projects[0].sample;
  return (
    <div className="library-page">
      <header className="library-heading">
        <div>
          <h1>Your books</h1>
          <p>Every book you own or are part of.</p>
        </div>
        <button className="primary" onClick={onNewBook}>
          + New book
        </button>
      </header>
      {!books.length && (
        <section className="empty-library">
          <h2>A place for your next chapter.</h2>
          <p>Create a book, then give its first project a budget.</p>
          <button className="primary" onClick={onNewBook}>
            Create my first book
          </button>
        </section>
      )}
      {book && <div className="books-grid">
        <div className="book-list" role="group" aria-label="Choose a book">
          {books.map(item => {
            const practice = item.projects[0].sample;
            const owner = item.owner ?? (library.profile.name || "Local owner");
            const memberCount = 1 + (item.members?.length ?? 0);
            const projectCount = item.projects.length;
            return <button key={item.id} type="button" className="book-list-item" aria-label={`Select book: ${item.name}`}
              aria-pressed={book.id === item.id} onClick={() => { setSelectedId(item.id); setTab("Overview"); }}>
              <span className="member-avatar" aria-hidden="true">{initials(item.name)}</span>
              <span><strong>{item.name}</strong><small>{practice ? "Practice data" : `Owned by ${owner}`}</small>
                <small>{!practice && `${memberCount} ${memberCount === 1 ? "member" : "members"} · `}{projectCount} {projectCount === 1 ? "project" : "projects"}</small></span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
            </button>;
          })}
        </div>
        <section className="library-book">
          <header>
            <div>
              <h2>{book.name}</h2>
              {example && <p>Practice data, separate from your books.</p>}
            </div>
            {!example && <button className="secondary" onClick={() => onNewProject(book.id)}>
              + New project
            </button>}
          </header>
          <div className="book-subtabs" role="group" aria-label={`${book.name} details`}>
            {(["Overview", "Members", "Exports"] as const).filter(option => !example || option !== "Members").map(option =>
              <button key={option} className="secondary" aria-pressed={tab === option} onClick={() => setTab(option)}>{option}</button>)}
          </div>
          {tab === "Members" && !example && <section className="book-details-section">
            <h3>Members</h3><MemberRows book={book} name={library.profile.name} />
            <p>This list stays on this device. Adding a name does not invite anyone or grant access.</p>
            <MemberEditor key={book.id} onAdd={(name, role) => onAddMember(book.id, name, role)} />
          </section>}
          {tab === "Exports" && <section className="book-details-section">
            <h3>Exports</h3><p>Download current entries, notes and relationships for each project.</p>
            {book.projects.map(project => <ProjectExports key={project.id} project={project}
              onExport={format => onExport(project, book, format)} onReport={() => onReport(example ? "example" : project.id)}
              onBackup={example ? undefined : () => onProjectBackup(project, book)} backupBusy={backupBusy} />)}
          </section>}
          {tab === "Overview" && <>
          {book.projects.map((project) => {
            const t = totals(project);
            return (
              <article
                key={project.id}
                className={`library-project${library.activeProjectId === project.id ? " current" : ""}`}
              >
                <div className="project-title">
                  <h3>{project.name}</h3>
                  <small>
                    {library.activeProjectId === project.id
                      ? "Current project · "
                      : ""}
                    {project.period}
                  </small>
                </div>
                <dl>
                  <div>
                    <dt>Budget</dt>
                    <dd>{project.budgetSet===false?'Not set':money(project.total, budgetCurrency(project))}</dd>
                  </div>
                  <div>
                    <dt>In use</dt>
                    <dd>{money(t.spent + t.committed, budgetCurrency(project))}</dd>
                  </div>
                  <div>
                    <dt>Left to commit</dt>
                    <dd>{project.budgetSet===false?'Set budget first':money(t.left, budgetCurrency(project))}</dd>
                  </div>
                </dl>
                <button
                  className="secondary"
                  aria-label={`Open ${project.name}`}
                  onClick={() => onOpen(example ? "example" : project.id)}
                >
                  Open ↗
                </button>
              </article>
            );
          })}
          </>}
        </section>
      </div>}
      <div className="library-backup">
        <p>Saved in this browser only. A download is your portable copy.</p>
        <button className="secondary" onClick={onBackup} disabled={backupBusy}>
          {backupBusy ? 'Preparing backup…' : 'Download all books (with photos)'}
        </button>
        <button className="secondary" onClick={onMarkdown}>Markdown only — photos not included</button>
        <label className="secondary file-button">
          Restore / add books
          <input
            type="file"
            accept=".md,.fenu,.fennuma,text/markdown,application/json"
            onChange={(e) => {
              onRestore(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </div>
  );
}

function ProjectExports({ project, onExport, onReport, onBackup, backupBusy }: {
  project: Budget; onExport: (format: "md" | "zip" | "xlsx") => void;
  onReport: () => void; onBackup?: () => void; backupBusy?: boolean;
}) {
  return <div className="project-exports">
    <h4>{project.name}</h4>
    <div>
      <button className="secondary" onClick={() => onExport("md")}>Markdown</button>
      <button className="secondary" onClick={() => onExport("zip")}>Tables (CSV ZIP)</button>
      <button className="secondary" onClick={() => onExport("xlsx")}>Excel (.xlsx)</button>
      <button className="secondary" onClick={onReport}>Report</button>
      {onBackup && <button className="secondary" onClick={onBackup} disabled={backupBusy}>Full book backup (with photos)</button>}
    </div>
  </div>;
}
