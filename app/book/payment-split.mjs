const cents = value => Math.round(value * 100);

export function splitExpensePayment(before, amount, date, newId, payee) {
  const remaining = { ...before, amount: (cents(before.amount) - cents(amount)) / 100 };
  const after = {
    id: newId,
    description: before.description,
    ...(before.payee || payee?.trim() ? { payee: before.payee || payee.trim() } : {}),
    amount,
    status: "paid",
    history: [...before.history.filter(status => status !== "paid"), "paid"],
    date,
    categoryId: before.categoryId,
    notes: "",
    // The paid part belongs to an existing bill. It keeps the bill's surprise flag (set once, at
    // creation) and the account it is paid from. It is a spend in the book currency.
    entryKind: "spend",
    isSurprise: before.isSurprise ?? false,
    surprise: before.surprise ?? false,
    isNew: true,
    ...(before.fromAccountId ? { fromAccountId: before.fromAccountId } : {}),
  };
  return { remaining, after };
}
