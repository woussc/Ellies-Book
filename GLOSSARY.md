# GLOSSARY — Fenu

Short names for the budget book. The interface still says Fennuma until the rename lands.

| Word | Meaning |
| :--- | :--- |
| Book | A named collection of projects, kept in this browser. |
| Project | One budget inside a book. Totals are not shared with other projects. |
| Category | A place the project’s money can go, with its own allocation. |
| Entry | One planned, committed, or paid amount in a category. |
| Planned | An idea. It does not reduce room left. |
| Committed | Agreed or billed, and still unpaid. It reduces room left. |
| Paid | Money that has left the account. It replaces a matching commitment and does not count twice. |
| Room left | Approved budget − paid − open committed. |
| Over by | The amount past an allocation or the approved budget. A warning, not an entry stage. |
| Activity | The audit trail of who changed what. Removing an entry keeps that history. |

Canonical calculations live in `app/budget-domain.mjs`. The unused cloud schema in `db/schema.ts` names businessFunctions, projects, workPackages, budgetVersions, purchaseItems, sourcingAllocations, lifecycleRecords, lifecycleLines, purchaseLinks, lifecycleTransitions, knowledgeNotes, auditEvents, outcomeDefinitions, and projectOutcomes. v1 does not store the book there.
