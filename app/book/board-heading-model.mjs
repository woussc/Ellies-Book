// Keep a named project in the compact Board heading unless it merely repeats
// the viewing period (for example a default "Dec 2026" project name).
export function distinctBoardProject(project, period, shortPeriod) {
  if (typeof project !== "string") return "";
  const name = project.trim();
  if (!name) return "";
  if (name === period || name === shortPeriod) return "";
  return name;
}

function foldedBoardName(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

// Drop the book name when it only repeats the project name.
export function boardHeadingBook(project, book) {
  const bookName = typeof book === "string" ? book.trim() : "";
  if (!bookName) return "";
  if (foldedBoardName(project) && foldedBoardName(project) === foldedBoardName(bookName)) return "";
  return bookName;
}
