// Pure, book-scoped import transactions. Sources/passwords never enter this model.
import { money, validateBudget } from "./model.mjs";
import { updateLibraryProject } from "./library-model.mjs";
import { periodId, periodRange, validRepeatDate } from "./repeat-model.mjs";
import { statementText as text } from "./statement-data.mjs";
import { nextLedgerId, observedLedgerIds } from "./finance-id-model.mjs";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const itemEntryIds = (item) =>
  item.remaining ? [item.entryId, item.remaining.id] : [item.entryId];
const cents = (n) => Math.round(n * 100);
const exactAmount = (n) =>
  typeof n === "number" &&
  Number.isFinite(n) &&
  n > 0 &&
  n <= 1e9 &&
  Math.abs(n * 100 - Math.round(n * 100)) < 0.0001;
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
const key = (r) =>
  `${r.date}|${cents(r.amount)}|${r.currency}|${normalize(r.description)}`;
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
function scope(library, id) {
  const book = library.books.find((b) => b.projects.some((p) => p.id === id));
  if (book)
    return {
      projects: book.projects,
      project: book.projects.find((p) => p.id === id),
    };
  if (library.example?.id === id)
    return { projects: [library.example], project: library.example };
  throw new Error(
    "This project is no longer available. Open it again before importing.",
  );
}
function pool(projects) {
  return projects.flatMap((p) =>
    [
      p,
      ...(p.periods ?? []).filter((v) => periodId(v) !== periodId(p)),
    ].flatMap((v) =>
      v.expenses.map((e) => ({ ...e, projectId: p.id, period: periodId(v) })),
    ),
  );
}
function incomePool(projects) {
  return projects.flatMap((p) =>
    [
      p,
      ...(p.periods ?? []).filter((v) => periodId(v) !== periodId(p)),
    ].flatMap((v) =>
      (v.incomeEntries ?? []).map((e) => ({ ...e, projectId: p.id, period: periodId(v) })),
    ),
  );
}
function activeBatches(projects) {
  return projects.flatMap((p) =>
    (p.statementImports?.batches ?? []).filter((b) => !b.undone),
  );
}
function putProject(library, project) {
  return updateLibraryProject(library, project);
}
export function statementAccounts(library, projectId) {
  const { projects } = scope(library, projectId);
  return [
    ...new Map(
      projects
        .flatMap((p) => p.statementImports?.accounts ?? [])
        .map((a) => [a.id, a]),
    ).values(),
  ];
}
export function reviewStatement(library, request) {
  const { projects, project } = scope(library, request.projectId),
    entries = pool(projects),
    incomeEntries = incomePool(projects),
    batches = activeBatches(projects),
    refs = batches.flatMap((b) =>
      b.items.map((i) => ({ ...i, accountId: b.accountId })),
    );
  const range =
    project.startDate && project.endDate
      ? project
      : /^\d{4}-\d{2}$/.test(project.period)
        ? periodRange(project.period)
        : null;
  return request.rows.map((r) => {
    const candidates = [];
    const incomeCandidates = [];
    const result = (state, reason) => ({ id: r.id, state, reason, candidates, incomeCandidates });
    if (
      validRepeatDate(r.date) &&
      exactAmount(r.amount) &&
      text(r.description, 100)
    ) {
      if (r.direction !== "in")
        for (const e of entries) {
          const near = validRepeatDate(e.date) && days(e.date, r.date) <= 7;
          if (
            near &&
            (cents(e.amount) === cents(r.amount) ||
              normalize(e.description) === normalize(r.description))
          )
            candidates.push({
              ...e,
              exactAmount: cents(e.amount) === cents(r.amount),
              partialAmount:
                e.status !== "paid" && cents(r.amount) < cents(e.amount),
            });
        }
      if (r.direction === "in")
        for (const e of incomeEntries) {
          const near = validRepeatDate(e.date) && days(e.date, r.date) <= 7;
          if (
            near &&
            (cents(e.amount) === cents(r.amount) ||
              normalize(e.description) === normalize(r.description))
          )
            incomeCandidates.push({
              ...e,
              exactAmount: cents(e.amount) === cents(r.amount),
            });
        }
    }
    if (r.decision === "skip") return result("left", "Left out by you");
    if (!r.checked)
      return result("needs", "Check this row against the statement.");
    if (r.direction === "in" && r.decision !== "income")
      return result("left", "Money in left out. Count it as income only after checking that it is not a refund or transfer.");
    if (r.direction === "transfer")
      return result("left", "Transfer; not income or spending.");
    if (
      !validRepeatDate(r.date) ||
      !exactAmount(r.amount) ||
      !text(r.description, 100) ||
      (r.payee !== undefined && (typeof r.payee !== 'string' || r.payee.length > 100)) ||
      r.currency !== "USD" ||
      (r.direction !== "out" && !(r.direction === "in" && r.decision === "income"))
    )
      return result(
        "needs",
        "Check the date, description, payee (up to 100 characters), exact amount, currency and direction.",
      );
    if (!range || r.date < range.startDate || r.date > range.endDate)
      return result(
        "needs",
        "This date is outside the destination period. Fix it or leave the row out.",
      );
    const sourceRefs = refs.filter(
      (i) =>
        i.accountId === request.account.id &&
        (i.sourceId === r.sourceId || (r.bankId && i.bankId === r.bankId)),
    );
    if (sourceRefs.length) {
      if (sourceRefs.some((i) => i.key !== key(r)))
        return result(
          "needs",
          "This bank reference already has different details. Check the earlier import.",
        );
      return result("already", "Already imported from this account.");
    }
    const countsAsImport = (o) =>
      o.decision !== "skip" &&
      !(o.direction === "in" && o.decision !== "income") &&
      o.direction !== "transfer";
    const others = request.rows.filter(
      (o) =>
        o.id !== r.id &&
        countsAsImport(o) &&
        o.direction === r.direction &&
        validRepeatDate(o.date) &&
        exactAmount(o.amount) &&
        key(o) === key(r),
    );
    if (
      r.bankId &&
      request.rows.some(
        (o) => o.id !== r.id && countsAsImport(o) && o.bankId === r.bankId,
      )
    )
      return result(
        "needs",
        "This bank transaction ID appears twice. Leave one copy out.",
      );
    if (
      request.rows.some(
        (o) =>
          o.id !== r.id && countsAsImport(o) && o.sourceId === r.sourceId,
      )
    )
      return result(
        "needs",
        "This source row was selected more than once. Leave one copy out.",
      );
    if (r.direction === "in") {
      if ((incomeCandidates.length || others.length) && !r.separate)
        return result(
          "needs",
          others.length
            ? "These money-in rows look alike. Same income or separate transactions?"
            : "This may be income already in your book.",
        );
      return result("ready", "New Received income entry.");
    }
    if (r.decision === "match" || r.decision === "link") {
      const selected = candidates.find(
        (e) =>
          e.id === r.matchId &&
          e.projectId === r.matchProjectId &&
          e.period === r.matchPeriod,
      );
      if (
        !selected ||
        (r.decision === "link"
          ? !selected.exactAmount
          : !selected.exactAmount && !selected.partialAmount)
      )
        return result(
          "needs",
          r.decision === "link"
            ? "The selected entry changed. Choose a same-amount match again."
            : "The selected entry changed. Choose a same-amount or partial match again.",
        );
      if (
        r.decision === "match" &&
        (selected.projectId !== project.id ||
          selected.period !== periodId(project) ||
          selected.status === "paid")
      )
        return result(
          "needs",
          "Only an open entry in this destination period can be marked Paid.",
        );
      if (r.decision === "link" && selected.status !== "paid")
        return result(
          "needs",
          "Choose a Paid entry, or match an open bill in this period.",
        );
      const sameTarget = request.rows.filter(
        (o) =>
          o.decision !== "skip" &&
          o.matchId === r.matchId &&
          o.matchProjectId === r.matchProjectId &&
          o.matchPeriod === r.matchPeriod,
      );
      if (sameTarget.length > 1) {
        if (r.decision === "link")
          return result(
            "needs",
            "Two rows point to the same entry. Leave one out or confirm separate purchases.",
          );
        if (others.length && !r.separate)
          return result(
            "needs",
            "These rows look alike. Same payment or separate purchases?",
          );
        const totalMatchedCents = sameTarget.reduce(
          (sum, o) => sum + (exactAmount(o.amount) ? cents(o.amount) : 0),
          0,
        );
        if (totalMatchedCents > cents(selected.amount))
          return result(
            "needs",
            "Matched payments exceed this bill's amount. Leave one out or confirm separate purchases.",
          );
        const statusLabel =
          selected.status === "planned" ? "Planned" : "Committed";
        const remainingAfterAll =
          (cents(selected.amount) - totalMatchedCents) / 100;
        return result(
          "ready",
          remainingAfterAll === 0
            ? `Partial payment (${money(r.amount)} Paid); settles bill with other matched rows.`
            : `Partial payment (${money(r.amount)} Paid); ${money(remainingAfterAll)} stays ${statusLabel} after matched rows.`,
        );
      }
      const statusLabel =
        selected.status === "planned" ? "Planned" : "Committed";
      const remaining = (cents(selected.amount) - cents(r.amount)) / 100;
      return result(
        "ready",
        r.decision === "link"
          ? "Link to the existing Paid entry."
          : selected.partialAmount
            ? `Partial payment (${money(r.amount)} Paid); ${money(remaining)} stays ${statusLabel}.`
            : `${statusLabel} → Paid; no second entry.`,
      );
    }
    if ((candidates.length || others.length) && !r.separate)
      return result(
        "needs",
        others.length
          ? "These rows look alike. Same transaction or separate transactions?"
          : "This may be a payment already in your book.",
      );
    if (!project.categories.some((c) => c.id === r.categoryId))
      return result("needs", "Choose a category.");
    if (r.decision !== "new")
      return result("needs", "Choose what should happen to this payment.");
    return result("ready", "New Paid entry.");
  });
}
export function applyStatement(library, request) {
  const { projects, project } = scope(library, request.projectId);
  if (
    !text(request.id) ||
    !text(request.account?.id) ||
    !text(request.account?.label, 80) ||
    !Array.isArray(request.rows) ||
    request.rows.length > 1000 ||
    new Set(request.rows.map((r) => r.id)).size !== request.rows.length
  )
    throw new Error("This import is not valid. Review the statement again.");
  if (activeBatches(projects).some((b) => b.id === request.id)) return library;
  if (
    projects.some((p) =>
      p.statementImports?.batches.some((b) => b.id === request.id),
    )
  )
    throw new Error(
      "That import was undone. Start a new import to add it again.",
    );
  if (
    library.activeProjectId !== (project.sample ? "example" : project.id) ||
    periodId(project) !== request.period
  )
    throw new Error(
      "Your destination changed. Open it and review the import again.",
    );
  const known = statementAccounts(library, project.id);
  if (
    known.some(
      (a) =>
        (a.id === request.account.id && a.label !== request.account.label) ||
        (a.label.toLowerCase() === request.account.label.toLowerCase() &&
          a.id !== request.account.id),
    )
  )
    throw new Error(
      "Use the existing account label to keep duplicate checks together.",
    );
  const review = reviewStatement(library, request);
  if (review.some((r) => r.state === "needs"))
    throw new Error(
      "Some payments need another look. Review them before importing.",
    );
  const ready = request.rows.filter((r, i) => review[i].state === "ready");
  if (!ready.length)
    throw new Error("No new or matched payments to import. Nothing changed.");
  if (
    ready.some(
      (r) =>
        !text(r.sourceId, 150) ||
        !/^([a-f0-9]{64}|manual:[a-zA-Z0-9-]+):\d+$/.test(r.sourceId) ||
        (r.bankId !== undefined && !text(r.bankId, 150)),
    )
  )
    throw new Error("A source reference is missing. Read the statement again.");
  const entries = pool(projects),
    expenses = [...project.expenses],
    incomeEntries = [...(project.incomeEntries ?? [])],
    items = [];
  let incomeIdPool,expenseIdPool;
  const allocateIncomeId=()=>{
    incomeIdPool??=observedLedgerIds("income",project);
    const id=nextLedgerId("income",incomeIdPool,project.idAlignment,project.period);
    incomeIdPool.push(id);
    return id;
  };
  const allocateExpenseId=()=>{
    expenseIdPool??=observedLedgerIds("expense",project);
    const id=nextLedgerId("expense",expenseIdPool,project.idAlignment,project.period);
    expenseIdPool.push(id);
    return id;
  };
  for (const r of ready) {
    const before =
      r.decision === "new"
        ? null
        : r.decision === "match"
          ? (() => {
              const current = expenses.find((e) => e.id === r.matchId);
              return current
                ? { ...current, projectId: project.id, period: request.period }
                : null;
            })()
          : entries.find(
              (e) =>
                e.id === r.matchId &&
                e.projectId === r.matchProjectId &&
                e.period === r.matchPeriod,
            );
    const cleanBefore = before
      ? Object.fromEntries(
          Object.entries(before).filter(
            ([k]) => !["projectId", "period"].includes(k),
          ),
        )
      : null;
    const isPartial =
      r.decision === "match" &&
      cleanBefore !== null &&
      cents(r.amount) < cents(cleanBefore.amount);
    const remaining = isPartial
      ? {
          ...cleanBefore,
          amount: (cents(cleanBefore.amount) - cents(r.amount)) / 100,
        }
      : null;
    const after =
      r.direction === "in"
        ? {
            id: allocateIncomeId(),
            description: r.description.trim(),
            source: r.payee?.trim() || r.description.trim(),
            amount: r.amount,
            status: "received",
            history: ["received"],
            date: r.date,
            notes: "",
          }
        : r.decision === "link"
          ? cleanBefore
          : isPartial
            ? {
                id: allocateExpenseId(),
                description: cleanBefore.description,
                ...(cleanBefore.payee
                  ? { payee: cleanBefore.payee }
                  : r.payee?.trim()
                    ? { payee: r.payee.trim() }
                    : {}),
                amount: r.amount,
                status: "paid",
                history: [
                  ...cleanBefore.history.filter((s) => s !== "paid"),
                  "paid",
                ],
                date: r.date,
                categoryId: cleanBefore.categoryId,
                notes: "",
              }
            : r.decision === "match"
              ? {
                  ...cleanBefore,
                  status: "paid",
                  date: r.date,
                  history: [
                    ...cleanBefore.history.filter((status) => status !== "paid"),
                    "paid",
                  ],
                }
              : {
                  id: allocateExpenseId(),
                  description: r.description.trim(),
                  ...(r.payee?.trim() ? { payee: r.payee.trim() } : {}),
                  amount: r.amount,
                  status: "paid",
                  history: ["paid"],
                  date: r.date,
                  categoryId: r.categoryId,
                  notes: "",
                };
    if (r.direction === "in") incomeEntries.push(after);
    else if (isPartial) {
      const i = expenses.findIndex((e) => e.id === remaining.id);
      expenses[i] = remaining;
      expenses.push(after);
    } else if (r.decision === "match") {
      const i = expenses.findIndex((e) => e.id === after.id);
      expenses[i] = after;
    } else if (r.decision === "new") expenses.push(after);
    items.push({
      entryId: after.id,
      projectId: before?.projectId ?? project.id,
      period: before?.period ?? request.period,
      sourceId: r.sourceId,
      ...(r.bankId ? { bankId: r.bankId } : {}),
      key: key(r),
      bankDescription: r.originalDescription ?? r.description,
      kind: r.direction === "in" ? "income" : r.decision,
      before: structuredClone(cleanBefore),
      after: structuredClone(after),
      ...(remaining ? { remaining: structuredClone(remaining) } : {}),
    });
  }
  const batch = {
    id: request.id,
    accountId: request.account.id,
    period: request.period,
    at: new Date().toISOString(),
    items,
    dependsOn: activeBatches(projects)
      .filter((b) =>
        b.items.some((i) =>
          items.some(
            (j) =>
              j.projectId === i.projectId &&
              j.period === i.period &&
              itemEntryIds(j).some((id) => itemEntryIds(i).includes(id)),
          ),
        ),
      )
      .map((b) => b.id),
    excluded: review.filter((r) => r.state === "left").length,
    undone: false,
  };
  const addedCount = items.filter((i) => i.kind === "new").length,
    matchedCount = items.filter((i) => i.kind === "match" && !i.remaining).length,
    partialCount = items.filter((i) => i.kind === "match" && !!i.remaining).length,
    linkedCount = items.filter((i) => i.kind === "link").length;
  const metadata = project.statementImports ?? { accounts: [], batches: [] };
  const next = {
    ...project,
    // Legacy periods use their editable label as identity until first import.
    // Anchor it before storing references so later label edits stay harmless.
    periodId: periodId(project),
    expenses,
    ...(incomeEntries.length || project.incomeEntries ? { incomeEntries } : {}),
    statementImports: {
      accounts: metadata.accounts.some((a) => a.id === request.account.id)
        ? metadata.accounts
        : [...metadata.accounts, request.account],
      batches: [...metadata.batches, batch],
    },
    events: [
      ...project.events,
      {
        text: partialCount
          ? `Statement import: ${addedCount} expenses added, ${items.filter((i) => i.kind === "income").length} income entries added, ${matchedCount} marked Paid, ${partialCount} partially paid, ${linkedCount} linked to Paid.`
          : `Statement import: ${addedCount} expenses added, ${items.filter((i) => i.kind === "income").length} income entries added, ${matchedCount} marked Paid, ${linkedCount} linked to Paid.`,
        at: batch.at,
      },
    ],
  };
  validateBudget(next);
  return putProject(library, next);
}
export function undoStatement(library, projectId, batchId) {
  const { projects, project } = scope(library, projectId),
    batch = project.statementImports?.batches.find((b) => b.id === batchId);
  if (!batch || batch.undone)
    throw new Error("This import was already undone or is not available.");
  const entries = pool(projects),
    undoIncomeEntries = incomePool(projects);
  const working = new Map(
    [
      project,
      ...(project.periods ?? []).filter(
        (v) => periodId(v) !== periodId(project),
      ),
    ].map((v) => [periodId(v), [...v.expenses]]),
  );
  for (const item of [...batch.items].reverse()) {
    // A Paid link adds only provenance. Removing it does not edit the payment,
    // so older imports (or later edits to that payment) cannot block unlinking.
    if (item.kind === "link") continue;
    const checks = [
      { id: item.entryId, expected: item.after },
      ...(item.remaining
        ? [{ id: item.remaining.id, expected: item.remaining }]
        : []),
    ];
    for (const check of checks) {
      if (
        activeBatches(projects).some(
          (b) =>
            b.id !== batch.id &&
            (b.dependsOn === undefined || b.dependsOn.includes(batch.id)) &&
            b.items.some(
              (i) =>
                i.projectId === item.projectId &&
                i.period === item.period &&
                itemEntryIds(i).includes(check.id),
            ),
        )
      )
        throw new Error(
          "A later import uses these entries. Undo the later import first; nothing changed.",
        );
      const list =
        item.kind !== "income" && item.projectId === projectId
          ? working.get(item.period)
          : null;
      const current = list
        ? list.find((e) => e.id === check.id)
        : (item.kind === "income" ? undoIncomeEntries : entries).find(
            (e) =>
              e.id === check.id &&
              e.projectId === item.projectId &&
              e.period === item.period,
          );
      const clean = current
        ? Object.fromEntries(
            Object.entries(current).filter(
              ([k]) => !["projectId", "period"].includes(k),
            ),
          )
        : null;
      if (!same(clean, check.expected))
        throw new Error(
          "An imported entry was edited or removed later. Review that entry before undoing; nothing changed.",
        );
    }
    if (
      item.kind !== "income" &&
      item.projectId === projectId &&
      working.has(item.period)
    ) {
      working.set(
        item.period,
        working.get(item.period).flatMap((e) => {
          if (item.remaining) {
            if (e.id === item.entryId) return [];
            if (e.id === item.remaining.id) return [item.before];
            return [e];
          }
          if (e.id === item.entryId) return item.before ? [item.before] : [];
          return [e];
        }),
      );
    }
  }
  const update = (period) => ({
    ...period,
    expenses: working.get(periodId(period)) ?? period.expenses,
    ...(period.incomeEntries
      ? {
          incomeEntries: period.incomeEntries.filter(
            (e) =>
              !batch.items.some(
                (i) =>
                  i.kind === "income" &&
                  i.entryId === e.id &&
                  i.projectId === projectId &&
                  i.period === periodId(period),
              ),
          ),
        }
      : {}),
  });
  const next = {
    ...update(project),
    ...(project.periods ? { periods: project.periods.map(update) } : {}),
    statementImports: {
      ...project.statementImports,
      batches: project.statementImports.batches.map((b) =>
        b.id === batch.id ? { ...b, undone: true } : b,
      ),
    },
    events: [
      ...project.events,
      {
        text: `Undid statement import from ${batch.at}. Restored entries and duplicate references.`,
        at: new Date().toISOString(),
      },
    ],
  };
  validateBudget(next);
  return putProject(library, next);
}
