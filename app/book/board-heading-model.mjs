// Keep a named project in the compact Board heading unless it merely repeats
// the viewing period (for example a default "Dec 2026" project name).
export function distinctBoardProject(project, period, shortPeriod) {
  if (typeof project !== "string") return "";
  const name = project.trim();
  if (!name) return "";
  if (name === period || name === shortPeriod) return "";
  return name;
}
