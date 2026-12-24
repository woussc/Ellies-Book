"use client";

import { useState, type FormEvent } from "react";
import {
  blankBudget,
  localDate,
  money,
  profiles,
  round,
  totals,
} from "./model.mjs";
import type { Budget, Profile } from "./model.mjs";
import type { Library, LocalBook, MemberRole } from "./library-model.mjs";
import { MemberEditor, MemberRows, initials } from "./account-pages";
import { newProjectActivity } from "./activity-model.mjs";
import AgentInputSheet from "./agent-input-sheet";

type CategoryDraft = { name: string; amount: string };

export function BookSetup({
  book,
  actor,
  onCreate,
  onCancel,
  onExample,
}: {
  book?: LocalBook;
  actor: string;
  onCreate: (bookName: string, project: Budget) => void;
  onCancel: () => void;
  onExample: () => void;
}) {
  const [step, setStep] = useState(book ? 1 : 0);
  const [name, setName] = useState("");
  const [profile, setProfile] = useState<Profile>(book?.projects[0].profile ?? "Household");
  const [projectName, setProjectName] = useState("");
  const [total, setTotal] = useState("");
  const [period, setPeriod] = useState(localDate().slice(0, 7));
  const [startDate, setStartDate] = useState(localDate());
  const [endDate, setEndDate] = useState(localDate());
  const [categoryDrafts, setCategoryDrafts] = useState<Partial<Record<Profile, CategoryDraft[]>>>({});
  const categories = categoryDrafts[profile] ?? profiles[profile].map((name) => ({ name, amount: "" }));
  const [error, setError] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const allocated = round(
    categories.reduce((sum, c) => sum + Number(c.amount || 0), 0),
  );
  function setCategories(update: (draft: CategoryDraft[]) => CategoryDraft[]) {
    setCategoryDrafts((drafts) => ({
      ...drafts,
      [profile]: update(drafts[profile] ?? categories),
    }));
  }
  function next(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (step === 0 && !name.trim()) {
      setError("Give your book a name.");
      return;
    }
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    const names = categories.map((c) => c.name.trim().toLocaleLowerCase());
    if (names.some((name) => !name)) {
      setError("Give every category a name.");
      return;
    }
    if (new Set(names).size !== names.length) {
      setError("Give each category a different name.");
      return;
    }
    if (allocated > Number(total)) {
      setError("Category allocations cannot exceed this project’s budget.");
      return;
    }
    if (endDate < startDate) { setError("End date must be on or after start date."); return; }
    const project = blankBudget(profile);
    const title = projectName.trim() || "General";
    onCreate(book?.name ?? name.trim(), {
      ...project,
      name: title,
      total: round(total),
      period,
      startDate,
      endDate,
      created: true,
      categories: categories.map((category, i) => ({
        id: `category-${i}`,
        name: category.name.trim(),
        amount: round(category.amount),
        owner: "",
        glCode: "",
      })),
      ...newProjectActivity(actor, title),
    });
  }
  return (
    <div className="library-page setup-page">
      <ol className="setup-steps" aria-label="Setup progress">
        {["Book", "Project", "Categories"].map((label, i) => (
          <li key={label} aria-current={step === i ? "step" : undefined}>
            <span>{i < step ? "✓" : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className="setup-columns">
        <div className="setup-intro">
          <h1>
            {
              [
                "Create a book",
                "Set the project budget",
                "Allocate categories",
              ][step]
            }
          </h1>
          <p>
            {
              [
                "Keep a part of your life together, with a separate budget for each project.",
                "One project, one budget. Other projects keep their own totals.",
                "Choose where this project’s money can go. Change allocations in Budget settings.",
              ][step]
            }
          </p>
          <aside className="setup-note">
            <strong>Book → Project → Categories</strong>
            <p>
              The board connects your plan to the entries you log. Moving a node
              never moves money.
            </p>
          </aside>
        </div>
        <form className="setup-form" onSubmit={next}>
          {step === 0 && (
            <>
              <h2>Your book</h2>
              <label>
                Book name
                <input
                  required
                  maxLength={100}
                  value={name}
                  placeholder="e.g. Small Hours Studio"
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <fieldset>
                <legend>Starter categories</legend>
                <div className="template-choices">
                  {(["Household", "Just me", "Team"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      className="outline-button"
                      aria-pressed={profile === choice}
                      onClick={() => setProfile(choice)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
                <p className="hint">This sets the first categories. You can edit them in the Categories step.</p>
              </fieldset>
              <button type="button" className="secondary" disabled={!book && !name.trim()} onClick={() => setAiOpen(true)}>
                Generate board with AI
              </button>
              <p className="hint">AI prepares a reviewed project shell, categories, allocations and draft income/spending. Nothing saves until you apply the proposal.</p>
            </>
          )}
          {step === 1 && (
            <>
              <h2>Your first project{book ? " in this book" : ""}</h2>
              <label>
                Project name
                <input
                  value={projectName}
                  maxLength={100}
                  placeholder="e.g. Studio refresh, or General"
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </label>
              <label>
                Project budget ($)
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
              <label>
                Period name
                <input
                  required
                  type="month"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                />
              </label>
              <div className="form-pair budget-dates">
                <label>Start date<input type="date" required value={startDate} onChange={e=>setStartDate(e.target.value)} /></label>
                <label>End date<input type="date" required min={startDate} value={endDate} onChange={e=>setEndDate(e.target.value)} /></label>
              </div>
              <p className="safe-note">
                This is this project’s budget, not a shared pot for the whole
                book.
              </p>
              {!book && (
                <button type="button" className="secondary" onClick={onExample}>
                  Explore an example instead
                </button>
              )}
            </>
          )}
          {step === 2 && (
            <>
              <h2>Your categories</h2>
              <p className="hint">
                {money(allocated)} allocated ·{" "}
                {money(round(Number(total) - allocated))} unassigned
              </p>
              <div className="setup-categories">
                {categories.map((category, i) => (
                  <div className="setup-category" key={i}>
                    <label>
                      Category {i + 1}
                      <input
                        required
                        maxLength={100}
                        value={category.name}
                        onChange={(e) =>
                          setCategories((list) =>
                            list.map((c, n) =>
                              n === i ? { ...c, name: e.target.value } : c,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Allocation ($)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        max={total}
                        value={category.amount}
                        onChange={(e) =>
                          setCategories((list) =>
                            list.map((c, n) =>
                              n === i ? { ...c, amount: e.target.value } : c,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="outline-button"
                      disabled={categories.length === 1}
                      aria-label={`Remove category ${i + 1}`}
                      onClick={() =>
                        setCategories((list) => list.filter((_, n) => n !== i))
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setCategories((list) => [...list, { name: "", amount: "" }])
                }
              >
                + Add category
              </button>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="setup-actions">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                step > (book ? 1 : 0) ? setStep(step - 1) : onCancel()
              }
            >
              {step > (book ? 1 : 0) ? "Back" : "Cancel"}
            </button>
            <button className="primary" type="submit">
              {step === 2 ? "Open my board" : "Continue →"}
            </button>
          </div>
        </form>
      </div>
      {aiOpen && <AgentInputSheet
        key="uncreated-project-shell"
        budget={blankBudget(profile)}
        requireProjectShell
        initialPrompt={`Create a complete ${profile.toLowerCase()} project shell for ${book?.name ?? name}. Include createProjectShell first, then concise category allocations, planned spending and expected income drafts appropriate for an average user. Use exact USD amounts and dates in the next monthly period.`}
        onClose={() => setAiOpen(false)}
        onApply={(project) => {
          const created = newProjectActivity(actor, project.name);
          onCreate(book?.name ?? name.trim(), {
            ...project,
            events: [...project.events, ...created.events],
            activity: created.activity,
          });
        }}
      />}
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
  onJsonBackup,
  onJsonRestore,
  onJsonRestoreUndo,
  jsonBackupBusy,
  jsonBackupStatus,
  jsonRestoreUndo,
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
  onJsonBackup: () => void;
  onJsonRestore: (file?: File) => void;
  onJsonRestoreUndo: () => void;
  jsonBackupBusy: boolean;
  jsonBackupStatus: string;
  jsonRestoreUndo: boolean;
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
                    <dd>{project.budgetSet===false?'Not set':money(project.total)}</dd>
                  </div>
                  <div>
                    <dt>In use</dt>
                    <dd>{money(t.spent + t.committed)}</dd>
                  </div>
                  <div>
                    <dt>Left to commit</dt>
                    <dd>{project.budgetSet===false?'Set budget first':money(t.left)}</dd>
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
      <section className="json-backup" aria-labelledby="json-backup-heading">
        <h2 id="json-backup-heading">Backup & Restore JSON</h2>
        <p>Save a dated copy to Files, then keep it in iCloud Drive if you want. Restore checks the file first and asks before replacing the books on this device.</p>
        <button className="secondary" type="button" onClick={onJsonBackup} disabled={jsonBackupBusy || backupBusy}>
          {jsonBackupBusy ? "Preparing JSON backup…" : "Backup JSON"}
        </button>
        <label className="secondary file-button">
          Restore JSON backup
          <input
            type="file"
            accept=".fenu.json,application/json"
            onChange={(e) => {
              onJsonRestore(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {jsonRestoreUndo && (
          <button className="secondary" type="button" onClick={onJsonRestoreUndo}>
            Undo restore
          </button>
        )}
        {jsonBackupStatus && <p role="status" className="json-backup-status">{jsonBackupStatus}</p>}
      </section>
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
