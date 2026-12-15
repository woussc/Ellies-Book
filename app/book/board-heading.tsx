import type { ReactNode } from "react";

export default function BoardHeading({ project, period, shortPeriod, book, actions }: {
  project: string;
  period: string;
  shortPeriod: string;
  book: string;
  actions: ReactNode;
}) {
  return <header className="folio-project-heading workspace-board-heading">
    <div>
      <h1>{project}</h1>
      <p><span className="board-period-wide">{period}</span><span className="board-period-short">{shortPeriod}</span> · {book}</p>
    </div>
    {actions}
  </header>;
}
