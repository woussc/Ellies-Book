import { boardHeadingBook, distinctBoardProject } from "./board-heading-model.mjs";

export default function BoardHeading({ project, period, shortPeriod, book }: {
  project?: string;
  period: string;
  shortPeriod: string;
  book: string;
}) {
  const namedProject = distinctBoardProject(project, period, shortPeriod);
  const namedBook = boardHeadingBook(project, book);
  return <header className="folio-project-heading workspace-board-heading board-heading-compact">
    <h1 tabIndex={-1}>
      {namedProject && <>
        <span className="board-project-name">{namedProject}</span>
        {" · "}
      </>}
      <span className="board-period-wide">{period}</span>
      <span className="board-period-short">{shortPeriod}</span>
      {namedBook && <>
        {" · "}
        {namedBook}
      </>}
    </h1>
  </header>;
}
