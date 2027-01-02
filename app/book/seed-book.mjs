// Turns the seed that <OnboardingFlow/> returns into the first book and its starter nodes.
// Pure: no React and no storage. The shell saves the result (contract §4.2: the flow never writes).

import { blankBudget, localDate } from "./model.mjs";
import { createAccount } from "./accounts-model.mjs";
import { ONBOARDING_PROFILES } from "./onboarding-model.mjs";
import { periodRange } from "./repeat-model.mjs";
import { newNodeId, starterNodes } from "./node-model.mjs";
import { packNodes } from "./node-layout.mjs";

export const FIRST_BOOK_NAME = "My book";

/**
 * @param {import("./onboarding-model.mjs").BookSeed} seed
 * @param {{ today?: string, newId?: () => string }} [options]
 */
export function bookFromSeed(seed, { today = localDate(), newId = newNodeId } = {}) {
  const profile = ONBOARDING_PROFILES.find((item) => item.code === seed.profile)?.bookProfile ?? "Just me";
  const month = String(today).slice(0, 7);
  const base = blankBudget(profile, { bookCurrency: seed.bookCurrency, period: month });

  const names = seed.priorityCategories.map((name) => String(name).trim()).filter(Boolean);
  const categories = names.length
    ? names.map((name, index) => ({ id: `category-${index}`, name, amount: 0, owner: "", glCode: "" }))
    : base.categories;

  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const accounts = seed.accounts.map((account) => createAccount(account, { bookCurrency: seed.bookCurrency }));

  // No monthly amount is asked during onboarding, so the budget starts unset. Plan sets it.
  const project = {
    ...base,
    name: monthName,
    ...periodRange(month),
    created: true,
    budgetSet: false,
    periodConfirmed: true,
    categories,
    accounts,
  };

  // The starter plan places the five first nodes in two columns. The seed keeps the ones that stayed on.
  const wanted = new Set(seed.starterNodes);
  const nodes = packNodes(
    starterNodes({ categoryId: categories[0]?.id ?? null, newId }).filter((node) => wanted.has(node.kind)),
  );

  return { bookName: FIRST_BOOK_NAME, project, nodes };
}
