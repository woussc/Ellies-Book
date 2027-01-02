export default function BoardHeading({ shortPeriod }: { shortPeriod: string }) {
  return <header className="folio-project-heading workspace-board-heading board-heading-compact">
    <h1 tabIndex={-1}>Today · {shortPeriod}</h1>
  </header>;
}
