export const statementText = (s, n = 200) =>
  typeof s === "string" && s.length > 0 && s.length <= n;

export function validateStatementData(budget) {
  const data = budget.statementImports;
  if (data === undefined) return;
  const fail = () => {
    throw new Error(
      "Could not read the statement-import history in this backup.",
    );
  };
  if (
    !data ||
    !Array.isArray(data.accounts) ||
    !Array.isArray(data.batches) ||
    data.accounts.length > 1000 ||
    data.batches.length > 10000 ||
    new Set(data.accounts.map((a) => a?.id)).size !== data.accounts.length ||
    new Set(data.batches.map((b) => b?.id)).size !== data.batches.length
  )
    fail();
  for (const a of data.accounts)
    if (!a || !statementText(a.id) || !statementText(a.label, 80)) fail();
  const accountIds = new Set(data.accounts.map((a) => a.id));
  for (const b of data.batches) {
    if (
      !b ||
      !statementText(b.id) ||
      !accountIds.has(b.accountId) ||
      !statementText(b.period) ||
      !Number.isFinite(Date.parse(b.at)) ||
      typeof b.undone !== "boolean" ||
      !Array.isArray(b.items) ||
      !b.items.length ||
      b.items.length > 1000 ||
      !Number.isInteger(b.excluded) ||
      b.excluded < 0 ||
      (b.dependsOn !== undefined &&
        (!Array.isArray(b.dependsOn) ||
          b.dependsOn.some((id) => !statementText(id) || id === b.id)))
    )
      fail();
    for (const i of b.items)
      if (
        !i ||
        !statementText(i.entryId) ||
        !statementText(i.projectId) ||
        !statementText(i.period) ||
        !statementText(i.sourceId, 150) ||
        !statementText(i.key, 400) ||
        !["new", "match", "link", "income"].includes(i.kind) ||
        !i.after ||
        i.after.id !== i.entryId ||
        (!["new", "income"].includes(i.kind) && !i.before) ||
        (["new", "income"].includes(i.kind) && i.before !== null) ||
        (i.remaining !== undefined &&
          (i.kind !== "match" ||
            !i.remaining ||
            typeof i.remaining !== "object" ||
            Array.isArray(i.remaining) ||
            i.remaining.id !== i.before?.id ||
            i.remaining.id === i.entryId))
      )
        fail();
  }
}
