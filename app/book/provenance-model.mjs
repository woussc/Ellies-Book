import { projectActivity } from "./activity-model.mjs";
import { incomeTotals } from "./model.mjs";
import { periodId } from "./repeat-model.mjs";

export function entryProvenance(library, projectId, entryId, period) {
  const book = library.books.find(item => item.projects.some(project => project.id === projectId));
  const projects = book?.projects ?? (library.example?.id === projectId ? [library.example] : []);
  const project = projects.find(item => item.id === projectId);
  if (!project) return null;
  const id = period ?? periodId(project);
  const scope = [project, ...(project.periods ?? [])].find(item => periodId(item) === id);
  const entry = scope?.expenses.find(item => item.id === entryId);
  if (!entry) return null;
  const activity = projectActivity(project).filter(event => event.entryId === entryId && event.period === id);
  const undone = new Set(project.events.filter(event => event.after?.action === "undo-part-payment").map(event => event.after.id));
  const batches = projects.flatMap(item => (item.statementImports?.batches ?? []).filter(batch => !batch.undone));
  const isActive = ref => ref.kind === "payment" ? !undone.has(ref.id)
    : ref.kind !== "statement" || batches.some(batch => batch.id === ref.id);
  const evidence = [
    ...(entry.receiptIds ?? []).map(id => ({ kind: "receipt", id })),
    ...batches.flatMap(batch => batch.items.filter(item => item.projectId === projectId && item.period === id &&
      (item.entryId === entryId || item.remaining?.id === entryId))
      .map(item => ({ kind: "statement", id: batch.id, sourceId: item.sourceId }))),
    ...activity.flatMap(event => event.evidence ?? []),
  ].filter(isActive);
  const unique = new Map(evidence.map(ref => [JSON.stringify([ref.kind, ref.id, ref.sourceId]), ref]));
  const approval = activity.findLast(event => event.actorType === "person" && event.verb === "approved" &&
    (event.evidence ?? []).every(isActive)) ?? null;
  return {
    income: { entries: scope.incomeEntries ?? [], totals: incomeTotals(scope), contextOnly: true },
    budget: { projectId, period: id, name: project.name, total: scope.total, set: scope.budgetSet !== false },
    category: scope.categories.find(item => item.id === entry.categoryId) ?? null,
    entry, evidence: [...unique.values()], approval, activity,
  };
}
