import { useEffect, useId, useRef, useState } from "react";
import type { Library } from "./library-model.mjs";
import type { Budget } from "./model.mjs";

const projectMonth = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function projectDates(project: Budget) {
  if (!project.startDate || !project.endDate) return project.period;
  return projectMonth.formatRange(new Date(project.startDate + "T00:00:00Z"), new Date(project.endDate + "T00:00:00Z"));
}

export function WorkspaceSheet({ title, onClose, children, className = "" }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  useEffect(() => {
    const trigger = document.activeElement;
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    return () => {
      document.body.style.overflow = overflow;
      element?.close();
      if (trigger instanceof HTMLElement && document.activeElement === document.body) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog className={`garden-dialog ${className}`} ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2 id={titleId} tabIndex={-1} ref={heading}>{title}</h2><button type="button" className="outline-button" onClick={onClose}>Close</button></header>
    <div className="garden-dialog-body">{children}</div>
  </dialog>;
}

export default function ProjectSwitcher({ library, activeId, onClose, onSelect, onNew, onManage, onExport, onShare, onFinance }: {
  library: Library;
  activeId: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: (id?: string) => void;
  onManage: () => void;
  onExport: () => void;
  onShare: () => void;
  onFinance: () => void;
}) {
  const [exporting, setExporting] = useState(false);
  function exportChoice(action: () => void) {
    onClose();
    action();
  }
  const example = library.example;
  function projectRow(project: Budget, selection = project.id) {
    const current = activeId === project.id;
    return <button key={selection} type="button" className="project-switch-item" aria-current={current ? "true" : undefined} onClick={() => onSelect(selection)}>
      <span><strong>{project.name}</strong><small>{projectDates(project)}</small></span>
      {current ? <span className="project-switch-current">✓ Current</span> : <span aria-hidden="true">›</span>}
    </button>;
  }
  return <WorkspaceSheet title={exporting ? "Export" : "Switch book or project"} onClose={onClose} className="project-switcher">
      {exporting ? <div className="workspace-choice-list">
        <button type="button" onClick={() => exportChoice(onShare)}>Share report</button>
        <button type="button" onClick={() => exportChoice(onFinance)}>Finance CSV</button>
        <button type="button" onClick={() => exportChoice(onExport)}><span>Markdown backup<small>All books, without photo files</small></span></button>
        <button type="button" onClick={() => setExporting(false)}>Back to books and projects</button>
      </div> : <>
      {example && <section>
        <h3>Example book</h3>
        {projectRow(example, "example")}
      </section>}
      {library.books.map(book => <section key={book.id}>
        <div className="project-switch-group"><h3>{book.name}</h3><button type="button" className="outline-button" onClick={() => onNew(book.id)}>New project</button></div>
        {book.projects.map(project => projectRow(project))}
      </section>)}
      <div className="project-switch-footer"><button type="button" className="primary" onClick={() => onNew()}>New book</button><button type="button" className="outline-button" onClick={() => setExporting(true)}>Export</button><button type="button" className="text-button" onClick={onManage}>Manage books</button></div>
      </>}
  </WorkspaceSheet>;
}
