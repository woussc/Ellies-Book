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
  };
  return { remaining, after };
}
