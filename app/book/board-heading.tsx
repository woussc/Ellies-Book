export default function BoardHeading({ period, shortPeriod, book }: {
  project?: string;
  period: string;
  shortPeriod: string;
  book: string;
}) {
  return <header className="folio-project-heading workspace-board-heading board-heading-compact">
    <h1>
      <span className="board-period-wide">{period}</span>
      <span className="board-period-short">{shortPeriod}</span>
      {" · "}
      {book}
    </h1>
  </header>;
}
