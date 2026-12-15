import { useEffect, useRef } from "react";
import type { Library } from "./library-model.mjs";

export function WorkspaceSheet({ title, onClose, children, className = "" }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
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

  return <dialog className={`garden-dialog ${className}`} ref={dialog} aria-labelledby="workspace-sheet-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2 id="workspace-sheet-title">{title}</h2><button type="button" className="outline-button" onClick={onClose}>Close</button></header>
    <div className="garden-dialog-body">{children}</div>
  </dialog>;
}

export default function ProjectSwitcher({ library, activeId, onClose, onSelect, onNew, onManage, onExport }: {
  library: Library;
  activeId: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: (id?: string) => void;
  onManage: () => void;
  onExport: () => void;
}) {
  const example = library.example;
  return <WorkspaceSheet title="Switch book or project" onClose={onClose} className="project-switcher">
      {example && <section>
        <h3>Example book</h3>
        <button type="button" className="project-switch-item outline-button" aria-current={activeId === example.id ? "true" : undefined} onClick={() => onSelect(example.id)}>{example.name}{activeId === example.id && <span>✓ Current</span>}</button>
      </section>}
      {library.books.map(book => <section key={book.id}>
        <div className="project-switch-group"><h3>{book.name}</h3><button type="button" className="outline-button" onClick={() => onNew(book.id)}>New project</button></div>
        {book.projects.map(project => <button key={project.id} type="button" className="project-switch-item outline-button" aria-current={activeId === project.id ? "true" : undefined} onClick={() => onSelect(project.id)}>{project.name}{activeId === project.id && <span>✓ Current</span>}</button>)}
      </section>)}
      <div className="project-switch-group"><button type="button" className="primary" onClick={() => onNew()}>New book</button><button type="button" className="outline-button" onClick={onExport}>Export</button></div>
      <button type="button" className="text-button" onClick={onManage}>Manage books</button>
  </WorkspaceSheet>;
}
