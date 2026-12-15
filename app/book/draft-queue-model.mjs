import { appendActivity, validEvidence } from "./activity-model.mjs";
import { applyApprovedAgentProposal, reviewAgentProposal, validateAndNormalizeAgentProposal } from "./agent-proposal-model.mjs";
import { nextLedgerId, observedLedgerIds } from "./finance-id-model.mjs";
import { activeBudget, updateLibraryProject } from "./library-model.mjs";
import { totals, validateBudget } from "./model.mjs";
import { parseNativeIntake } from "./native-intake-model.mjs";
import { payPart, reviewPartPayment } from "./part-payment-model.mjs";
import { setEntryReceipts, validateReceiptAsset } from "./receipt-model.mjs";
import { includesPeriodDate, periodId } from "./repeat-model.mjs";
import { applyStatement, reviewStatement } from "./statement-model.mjs";

const key = projectId => `ellies-book:draft-queue:v1:${projectId}`;
const stable = value => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    : item);
const same = (a, b) => stable(a) === stable(b);
const destination = project => ({ projectId: project.id, period: periodId(project) });

function projectOf(library) {
  const project = activeBudget(library);
  if (!project) throw new Error("Open a project before adding or reviewing a draft.");
  return project;
}

function read(storage, projectId) {
  const value = JSON.parse(storage.getItem(key(projectId)) ?? "[]");
  if (!Array.isArray(value) || value.some(draft => !draft?.id || draft.projectId !== projectId) ||
      new Set(value.map(draft => draft.id)).size !== value.length)
    throw new Error("The draft queue could not be read safely.");
  return value;
}

const appliedIds = project => new Set(project.events.filter(event => event.after?.action === "approved-draft").map(event => event.after.draftId));

export function listDrafts(storage, library) {
  const project = projectOf(library);
  return listProjectDrafts(storage, project).filter(draft => draft.period === periodId(project));
}

export function listProjectDrafts(storage, project) {
  const applied = appliedIds(project);
  return read(storage, project.id).filter(draft => !applied.has(draft.id));
}

export function discardDraft(storage, library, draft) {
  const project = projectOf(library);
  const current = listDrafts(storage, library).find(item => item.id === draft.id);
  if (!same(current, draft)) throw new Error("This draft changed. Reopen To check before discarding it.");
  storage.setItem(key(project.id), JSON.stringify(read(storage, project.id).filter(item => item.id !== draft.id)));
}

export function stageNativeDraft(storage, library, input) {
  const intake = parseNativeIntake(input);
  const project = projectOf(library);
  if (!same(destination(project), { projectId: intake.projectId, period: intake.period }))
    throw new Error("Open the draft’s original project and period before importing it.");
  const id = `native:${intake.id}`;
  if (appliedIds(project).has(id)) return null;
  const existing = listDrafts(storage, library).find(draft => draft.id === id);
  if (existing) {
    if (existing.kind !== "native" || !same(existing.intake, intake)) throw new Error("This native draft ID was already used.");
    return existing;
  }
  return stageDraft(storage, library, { kind: "native", intake });
}

export function classifyNativeSpend(storage, library, draft, categoryId) {
  const project = projectOf(library);
  const current = listDrafts(storage, library).find(item => item.id === draft.id);
  if (!same(current, draft) || current?.kind !== "native" || current.intake.kind !== "log-spend")
    throw new Error("This spend draft changed. Reopen To check before editing it.");
  if (!project.categories.some(category => category.id === categoryId))
    throw new Error("Choose a category in the open project.");
  storage.setItem(key(project.id), JSON.stringify(read(storage, project.id).map(item =>
    item.id === draft.id ? { ...current, reviewedCategoryId: categoryId } : item)));
}

export function stageDraft(storage, library, input) {
  const project = projectOf(library);
  const intake = input.kind === "native" ? parseNativeIntake(input.intake) : null;
  const id = intake ? `native:${intake.id}` : crypto.randomUUID();
  const base = { ...destination(project), id, createdAt: new Date().toISOString() };
  const evidence = input.evidence ?? [];
  if (!validEvidence(evidence)) throw new Error("The draft contains an invalid evidence reference.");
  let draft;
  if (intake) {
    if (!same(destination(project), { projectId: intake.projectId, period: intake.period }) ||
        appliedIds(project).has(id) || read(storage, project.id).some(item => item.id === id))
      throw new Error("This native draft already exists or has another destination.");
    draft = { ...base, kind: "native", intake, evidence };
  } else if (input.kind === "statement") {
    if (!same(destination(project), { projectId: input.request.projectId, period: input.request.period }))
      throw new Error("The statement destination changed.");
    const { id, projectId, period, account, rows } = input.request;
    const request = { id, projectId, period, account: { id: account.id, label: account.label }, rows: rows.map(row => {
      const { id, sourceId, date, description, amount, currency, direction, checked, categoryId, decision,
        separate, matchId, matchProjectId, matchPeriod, bankId, payee, originalDescription } = row;
      return { id, sourceId, date, description, amount, currency, direction, checked, categoryId, decision,
        separate, matchId, matchProjectId, matchPeriod, bankId, payee, originalDescription };
    }) };
    draft = { ...base, kind: input.kind, request, evidence };
  } else if (input.kind === "agent") {
    const proposal = validateAndNormalizeAgentProposal(project, input.proposal, input.proposal.createdAt);
    if (!proposal.validation.valid || !Number.isFinite(Date.parse(proposal.createdAt)) || input.proposal.reviewState !== "proposed")
      throw new Error("Only valid, unreviewed proposals can be added to the queue.");
    draft = { ...base, kind: input.kind, proposal, evidence: [...evidence, { kind: "proposal", id: proposal.id }] };
  } else if (input.kind === "receipt" || input.kind === "paste") {
    const { description, categoryId, amount, status, date, payee, notes } = input.entry;
    const entry = { description, categoryId, amount, status, date, payee, notes };
    const assets = input.kind === "receipt" ? (input.assets ?? []).map(asset => {
      const { id, name, size, sha256, type, addedAt } = asset;
      validateReceiptAsset({ id, name, size, sha256, type, addedAt, entryId: base.id });
      return { id, name, size, sha256, type, addedAt };
    }) : [];
    draft = { ...base, kind: input.kind, entry, assets, evidence: [...evidence,
      ...(input.kind === "receipt" ? assets.map(asset => ({ kind: "receipt", id: asset.id })) : [{ kind: "paste", id }])] };
    if (input.kind === "paste" && typeof input.text === "string") draft.text = input.text;
  } else {
    throw new Error("This capture source is not supported.");
  }
  if (!validEvidence(draft.evidence) || JSON.stringify(draft).length > 512_000)
    throw new Error("This draft is too large for the local review queue.");
  const applied = appliedIds(project);
  const old = read(storage, project.id).filter(item => !applied.has(item.id));
  if (old.length >= 100) throw new Error("Review your existing drafts before adding more.");
  storage.setItem(key(project.id), JSON.stringify([...old, draft]));
  return structuredClone(draft);
}

function stageExpense(project, draft) {
  const input = draft.entry;
  if (typeof input.description !== "string" || !input.description.trim() || input.description.trim().length > 100 ||
      !["planned", "committed", "paid"].includes(input.status) || !Number.isFinite(input.amount) || input.amount <= 0 ||
      Math.abs(input.amount * 100 - Math.round(input.amount * 100)) > 0.0001)
    throw new Error("Review the entry description and status before approval.");
  if (!includesPeriodDate(project, input.date)) throw new Error("Choose a valid entry date in the open budget period.");
  const { description, categoryId, amount, status, date, payee, notes } = input;
  const id = nextLedgerId("expense", observedLedgerIds("expense", project), project.idAlignment, project.period);
  const entry = { id, description: description.trim(), categoryId, amount, status, date, history: [status],
    ...(payee !== undefined ? { payee } : {}), ...(notes !== undefined ? { notes } : {}) };
  let next = validateBudget({ ...project, expenses: [...project.expenses, entry] });
  if (draft.assets.length) next = setEntryReceipts(next, id, draft.assets.map(asset => asset.id), draft.assets.map(asset => ({ ...asset, entryId: id })));
  return next;
}

function prepare(library, draft, actor) {
  const before = projectOf(library);
  if (!same(destination(before), { projectId: draft.projectId, period: draft.period }) || appliedIds(before).has(draft.id))
    throw new Error("The draft destination changed or the draft was already approved.");
  let project, affected, evidenceFor;
  if (draft.kind === "statement") {
    const reviews = reviewStatement(library, draft.request);
    if (reviews.some((row, index) => draft.request.rows[index].checked && row.state === "needs"))
      throw new Error("The statement matches changed. Review the statement again.");
    const next = applyStatement(library, draft.request);
    if (next === library) throw new Error("This statement was already applied.");
    project = projectOf(next);
    const items = project.statementImports.batches.at(-1).items;
    affected = items.filter(item => item.kind !== "income");
    evidenceFor = item => [...draft.evidence, { kind: "statement", id: draft.request.id, sourceId: item.sourceId }];
  } else if (["agent", "receipt", "paste", "native"].includes(draft.kind)) {
    if (draft.kind === "agent") {
      const proposal = reviewAgentProposal(draft.proposal, "approved", actor);
      const result = applyApprovedAgentProposal(before, proposal);
      if (!result.applied.length) throw new Error("This proposal contains only suggestions that cannot be saved to the ledger.");
      project = result.budget;
    } else if (draft.kind === "native") {
      const intake = parseNativeIntake(draft.intake);
      if (intake.kind === "share") throw new Error("Review and classify the shared source before adding any entry.");
      if (intake.kind === "part-payment") {
        const review = reviewPartPayment(before, intake.entryId, intake.cents / 100, intake.date);
        if (review.before.description !== intake.description || Math.round(review.before.amount * 100) !== intake.openCents)
          throw new Error("The open bill changed after the draft was created.");
        project = payPart(before, { ...review, id: draft.id }, actor);
      } else {
        const categoryId = draft.reviewedCategoryId ?? intake.categoryId;
        if (!before.categories.some(category => category.id === categoryId))
          throw new Error("Choose a category before approving this spend draft.");
        project = stageExpense(before, { ...draft, assets: [], entry: {
          description: intake.description, categoryId, amount: intake.cents / 100, status: "paid", date: intake.date,
        } });
      }
    } else {
      project = stageExpense(before, draft);
    }
    affected = project.expenses.filter(entry => !same(entry, before.expenses.find(old => old.id === entry.id)))
      .map(entry => ({ entryId: entry.id, projectId: project.id, period: periodId(project), after: entry }));
    evidenceFor = () => draft.evidence;
  } else throw new Error("This capture source is not supported.");
  return { before, project, affected, evidenceFor };
}

function changes(before, after) {
  const compare = (old, next) => next.flatMap(value => {
    const previous = old.find(item => item.id === value.id);
    return same(previous, value) ? [] : [{ before: previous ?? null, after: value }];
  });
  return {
    expenses: compare(before.expenses, after.expenses),
    income: compare(before.incomeEntries ?? [], after.incomeEntries ?? []),
    categories: compare(before.categories, after.categories),
    notes: before.notes === after.notes ? null : { before: before.notes, after: after.notes },
    totals: { before: totals(before), after: totals(after) },
  };
}

function reviewState(library) {
  const project = projectOf(library);
  return {
    ...destination(project),
    projects: (library.books.find(book => book.projects.some(item => item.id === project.id))?.projects ?? [project])
      .map(({ activity: unusedActivity, board: unusedBoard, customization: unusedCustomization, periods, ...value }) => {
        void unusedActivity; void unusedBoard; void unusedCustomization;
        return { ...value, periods: periods?.map(({ board: unusedPeriodBoard, ...record }) => { void unusedPeriodBoard; return record; }) };
      }),
  };
}

const recordsChanged = (before, after) => {
  const updated = changes(before, after);
  return Object.entries(updated).flatMap(([kind, records]) => Array.isArray(records)
    ? records.filter(record => record.before).map(record => `${kind}:${record.before.id}`)
    : kind === "notes" && records ? ["project:notes"] : []);
};

export function reviewDrafts(library, storage, visibleIds) {
  const drafts = listDrafts(storage, library);
  if (new Set(visibleIds).size !== visibleIds.length) throw new Error("Choose each visible draft only once.");
  const visible = visibleIds.map(id => {
    const draft = drafts.find(item => item.id === id);
    if (!draft) throw new Error("A visible draft changed or was already approved.");
    try {
      const { before, project } = prepare(library, draft, library.profile.name || "Local owner");
      return { draft, changes: changes(before, project), error: null };
    } catch (error) {
      return { draft, changes: null, error: error instanceof Error ? error.message : "This draft could not be reviewed." };
    }
  });
  return structuredClone({ state: reviewState(library), visible });
}

export function approveDrafts(library, storage, review, selectedIds, actor) {
  if (typeof actor !== "string" || !actor.trim()) throw new Error("A person must confirm approval.");
  if (!selectedIds.length || new Set(selectedIds).size !== selectedIds.length || selectedIds.some(id => !review.visible.some(row => row.draft.id === id)))
    throw new Error("Select only visible drafts from this review.");
  if (!same(review.state, reviewState(library))) throw new Error("The book changed. Review these drafts again.");
  const fresh = listDrafts(storage, library);
  const selected = review.visible.filter(row => selectedIds.includes(row.draft.id));
  let next = library;
  const touched = new Set();
  for (const { draft, error } of selected) {
    if (error || !same(draft, fresh.find(item => item.id === draft.id))) throw new Error(error || "The draft changed or was already approved.");
    if (draft.kind === "statement" && next !== library) {
      const ready = snapshot => reviewStatement(snapshot, draft.request).filter(row => row.state === "ready").map(row => row.id);
      if (!same(ready(library), ready(next))) throw new Error("The statement matches changed. Review the statement again.");
    }
    const { before, project, affected, evidenceFor } = prepare(next, draft, actor);
    for (const key of recordsChanged(before, project)) {
      if (touched.has(key)) throw new Error("Two drafts change the same record. Review and approve them separately.");
      touched.add(key);
    }
    const title = draft.kind === "agent" ? draft.proposal.id : draft.kind === "native" ? "Siri / Shortcuts draft" : `${draft.kind} draft`;
    let recorded = project;
    const targets = affected.length ? affected : [null];
    for (const item of targets) {
      const target = item && item.projectId !== project.id
        ? next.books.flatMap(book => book.projects).find(candidate => candidate.id === item.projectId) : recorded;
      const fields = { category: draft.kind === "native" ? "Siri / Shortcuts" : "Draft", subject: item?.after.description ?? title,
        ...(item ? { entryId: item.entryId } : {}), period: item?.period ?? draft.period, evidence: item ? evidenceFor(item) : draft.evidence,
        ...(draft.kind === "agent" ? { proposalId: draft.proposal.id } : {}),
      };
      const attributed = draft.kind === "agent" ? appendActivity(target, draft.proposal.provider, {
        ...fields, actorType: "agent", provider: draft.proposal.provider, model: draft.proposal.model, verb: "drafted",
      }) : target;
      const updated = appendActivity(attributed, actor, { ...fields, verb: "approved" });
      if (target !== recorded) next = updateLibraryProject(next, updated);
      else recorded = updated;
    }
    recorded = validateBudget({ ...recorded, periodId: periodId(project), events: [...recorded.events,
      { at: new Date().toISOString(), text: `Approved ${title}`, after: { action: "approved-draft", draftId: draft.id } }] });
    next = updateLibraryProject(next, recorded);
  }
  return next;
}
