import type { ReactNode } from "react";

export default function BoardHeading({ project, period, shortPeriod, book, onSwitch, actions }: {
  project: string;
  period: string;
  shortPeriod: string;
  book: string;
  onSwitch: () => void;
  actions: ReactNode;
}) {
  return <header className="folio-project-heading workspace-board-heading">
    <div>
      <h1><button type="button" className="project-switch-trigger" aria-label={`Switch book or project: ${project}`} onClick={onSwitch}>{project} <span aria-hidden="true">▾</span></button></h1>
      <p><span className="board-period-wide">{period}</span><span className="board-period-short">{shortPeriod}</span> · {book}</p>
    </div>
    {actions}
  </header>;
}
