import test from "node:test";
import assert from "node:assert/strict";
import { newProjectActivity, projectActivity } from "../app/book/activity-model.mjs";
import { folioMarkdown, folioSnapshot, folioTables, folioWorkbook } from "../app/book/folio-export.mjs";
import {
  blankBudget,
  serializeBook,
  STORAGE_KEY,
  totals,
} from "../app/book/model.mjs";
import {
  activeBudget,
  changeLibrary,
  emptyLibrary,
  parseLibrary,
  readLibrary,
  restoreLibrary,
  serializeLibrary,
  LIBRARY_KEY,
} from "../app/book/library-model.mjs";

const project = (id, name = id) => ({
  ...blankBudget("Team"),
  id,
  name,
  total: 10000,
  created: true,
});
const storage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
};

test("creation keeps the creating profile while older events use the book owner", () => {
  const budget = { ...project("new", "Kitchen"), ...newProjectActivity("Shuai", "Kitchen") };
  const [created] = projectActivity(budget);
  assert.equal(created.actor, "Shuai");
  assert.equal(created.verb, "created");
  assert.equal(created.subject, "Kitchen");
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: budget });
  const old = { ...library, books: [{ ...library.books[0], owner: "Avery", projects: [{ ...budget, activity: undefined }] }] };
  const migrated = parseLibrary(serializeLibrary(old));
  assert.equal(projectActivity(activeBudget(migrated))[0].actor, "Avery");
  assert.equal(projectActivity({ ...budget, activity: undefined })[0].actor, "Local owner");
});

test("ownerless legacy Activity keeps its migrated actor after rename, reload and restore", () => {
  const budget = project("old");
  const created = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: budget });
  const old = { ...created, profile: { name: "Morgan" }, books: [{
    ...created.books[0], projects: [{ ...budget, events: [{ text: "Imported history", at: "2026-11-01T00:00:00Z" }] }],
  }] };
  const migrated = parseLibrary(serializeLibrary(old));
  const renamed = changeLibrary(migrated, { type: "profile", name: "Jordan" });
  const reloaded = parseLibrary(serializeLibrary(renamed));
  const restored = restoreLibrary(changeLibrary(emptyLibrary(), { type: "profile", name: "Taylor" }), serializeLibrary(reloaded));
  for (const library of [migrated, renamed, reloaded, restored]) {
    assert.equal(projectActivity(activeBudget(library))[0].actor, "Morgan");
  }
});

test("an unnamed restorer's edits do not impersonate the recorded owner", () => {
  const studio = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: project("original") });
  const backup = { ...studio, books: [{ ...studio.books[0], owner: "Avery" }] };
  const restored = restoreLibrary(emptyLibrary(), serializeLibrary(backup));
  const edited = changeLibrary(restored, { type: "update", project: { ...activeBudget(restored), name: "Edited here" } });
  assert.equal(edited.books[0].owner, "Avery");
  assert.equal(activeBudget(edited).activity.events.at(-1).actor, "Local owner");
  const added = changeLibrary(edited, { type: "project", bookId: edited.books[0].id, project: {
    ...project("new", "New project"), ...newProjectActivity(edited.profile.name, "New project"),
  } });
  assert.equal(projectActivity(activeBudget(added))[0].actor, "Local owner");
});

test("Markdown restore preserves the original owner with or without added members", () => {
  const originalProfile = changeLibrary(emptyLibrary(), { type: "profile", name: "Morgan" });
  const restorer = changeLibrary(emptyLibrary(), { type: "profile", name: "Jordan" });
  const studio = changeLibrary(originalProfile, { type: "book", name: "Studio", project: {
    ...project("solo"), ...newProjectActivity("Morgan", "solo"),
  } });
  const withMember = changeLibrary(studio, { type: "member", bookId: studio.books[0].id, name: "Sam", role: "Viewer" });
  for (const source of [studio, withMember]) {
    const restored = parseLibrary(serializeLibrary(restoreLibrary(restorer, serializeLibrary(source))));
    assert.equal(restored.books[0].owner, "Morgan");
    assert.deepEqual(restored.books[0].members, source.books[0].members);
    assert.equal(restored.profile.name, "Jordan");
    assert.equal(projectActivity(activeBudget(restored))[0].actor, "Morgan");
  }
  const restoredCopy = restoreLibrary(restorer, serializeLibrary(restoreLibrary(restorer, serializeLibrary(studio))));
  assert.equal(restoredCopy.books[0].owner, "Morgan");
});

test("customization Activity uses the card label and the spending category for filtering", () => {
  const budget = project("custom-activity");
  budget.categories[0].name = "Home & bills";
  let library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: budget });
  library = changeLibrary(library, { type: "plan", plan: "Pro" });
  library = changeLibrary(library, { type: "customize", projectId: budget.id, values: {
    budget: { code: "B-1", color: "#123456" },
    [`category:${budget.categories[0].id}`]: { code: "HOME", color: "" },
  } });
  const [card, category] = projectActivity(activeBudget(library));
  assert.equal(card.verb, "set");
  assert.equal(card.subject, "the Budget card’s code and color");
  assert.equal(card.before, "No custom code · Default color");
  assert.equal(category.subject, "Home & bills code");
  assert.equal(category.category, "Home & bills");
  assert.equal(category.after, "HOME");
  assert.equal(category.before, "No custom code");
  library = changeLibrary(library, { type: "customize", projectId: budget.id, values: {
    budget: { code: "", color: "" },
  } });
  const reset = projectActivity(activeBudget(library)).at(-1);
  assert.equal(reset.verb, "reset");
  assert.equal(reset.before, "B-1 · #123456");
  assert.equal(reset.after, "No custom code · Default color");
});

test("book membership and the named actor of saved edits survive backup and restore", () => {
  let library = changeLibrary(emptyLibrary(), { type: "profile", name: "Shuai" });
  library = changeLibrary(library, { type: "book", name: "Studio", project: project("winter") });
  library = changeLibrary(library, { type: "member", bookId: library.books[0].id, name: "Avery", role: "Editor" });
  const budget = activeBudget(library);
  const category = budget.categories[0];
  const entry = { id: "ticket", description: "Train ticket", categoryId: category.id, amount: 42, status: "planned", date: "2026-11-01", history: ["planned"] };
  library = changeLibrary(library, { type: "update", project: { ...budget, expenses: [entry] } });
  library = changeLibrary(library, { type: "update", project: { ...activeBudget(library), expenses: [{ ...entry, status: "paid", history: ["planned", "paid"] }] } });
  library = changeLibrary(library, { type: "profile", name: "New display name" });
  const disk = parseLibrary(serializeLibrary(library));
  assert.equal(disk.books[0].members[0].name, "Avery");
  assert.deepEqual(activeBudget(disk).activity.events.map(({ actor, category, verb, subject }) => [actor, category, verb, subject]), [
    ["Shuai", category.name, "added", "Train ticket"],
    ["Shuai", category.name, "changed", "Train ticket"],
  ]);
  assert.match(activeBudget(disk).activity.events.at(-1).before, /Planned/);
  assert.match(activeBudget(disk).activity.events.at(-1).after, /Paid/);
  const restored = restoreLibrary(disk, serializeLibrary(disk));
  assert.deepEqual(restored.books.at(-1).members, disk.books[0].members);
  assert.deepEqual(activeBudget(restored).activity, activeBudget(disk).activity);
});

test("an entry rename shows the old and new descriptions in Activity", () => {
  const budget = project("rename");
  const entry = { id: "ticket", description: "Train ticket", categoryId: budget.categories[0].id,
    amount: 42, status: "planned", date: "2026-11-01", history: ["planned"] };
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: { ...budget, expenses: [entry] } });
  const updated = changeLibrary(library, { type: "update", project: { ...activeBudget(library),
    expenses: [{ ...entry, description: "Airport train" }] } });
  const [event] = activeBudget(updated).activity.events;
  assert.match(event.before, /^Train ticket · /);
  assert.match(event.after, /^Airport train · /);
});

test("a corrected entry is one saved row with the explicit audit message as detail", () => {
  const budget = project("correction");
  const entry = { id: "bill", description: "Plumber booking", categoryId: budget.categories[0].id,
    amount: 42, status: "committed", date: "2026-11-01", history: ["committed"] };
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: { ...budget, expenses: [entry] } });
  const text = "Corrected Plumber booking: Status: committed → paid";
  const updated = changeLibrary(library, { type: "update", project: { ...activeBudget(library),
    expenses: [{ ...entry, status: "paid", history: ["committed", "paid"] }],
    events: [{ text, at: "2026-11-01T09:00:00.000Z" }] } });
  const [event, ...rest] = activeBudget(parseLibrary(serializeLibrary(updated))).activity.events;
  assert.deepEqual(rest, []);
  assert.equal(event.subject, entry.description);
  assert.equal(event.detail, text);
});

test("edits in a blank legacy category still save and appear in Activity", () => {
  const budget = project("unnamed");
  const category = budget.categories[0];
  category.name = "";
  const library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: budget });
  const entry = { id: "ticket", description: "Train ticket", categoryId: category.id, amount: 42, status: "planned", date: "2026-11-01", history: ["planned"] };
  const updated = changeLibrary(library, { type: "update", project: { ...budget, expenses: [entry],
    categories: budget.categories.map(c => c.id === category.id ? { ...c, amount: 50 } : c) } });
  const saved = activeBudget(parseLibrary(serializeLibrary(updated)));
  assert.deepEqual(saved.expenses, [entry]);
  assert.deepEqual(saved.activity.events.map(e => e.category), ["Unnamed category", "Unnamed category"]);
});

test("only Pro can edit custom export IDs; Free hides them without losing the settings", () => {
  let library = changeLibrary(emptyLibrary(), { type: "book", name: "Studio", project: project("winter") });
  const category = activeBudget(library).categories[0];
  const nodeId = "category:" + category.id;
  const edit = { type: "customize", projectId: "winter", values: { [nodeId]: { code: "TRAVEL-01", color: "#6d5750" } } };
  assert.throws(() => changeLibrary(library, edit), /Pro/);
  library = changeLibrary(library, { type: "plan", plan: "Pro" });
  library = changeLibrary(library, edit);
  const customExport = () => folioSnapshot(activeBudget(library), library.books[0], library.profile.plan);
  const snapshot = customExport();
  const categoryNode = snapshot.Nodes.find(n => n.kind === "Category");
  assert.equal(categoryNode.customCode, "TRAVEL-01");
  assert.ok(snapshot.Relationships.some(r => r.toId === categoryNode.id));
  assert.equal(categoryNode.color, "#6d5750");
  library = changeLibrary(library, { type: "plan", plan: "Free" });
  const freeNode = customExport().Nodes.find(n => n.kind === "Category");
  assert.equal(freeNode.id, categoryNode.id, "stable node references do not depend on plan");
  assert.equal(freeNode.customCode, undefined, "Free exports hide Pro custom IDs without moving records");
  library = parseLibrary(serializeLibrary(library));
  library = changeLibrary(library, { type: "plan", plan: "Pro" });
  assert.deepEqual(customExport(), snapshot);
});

test("Pro category export preserves the finance code beside the custom ID in every format", () => {
  const budget = project("coded");
  const category = budget.categories[0];
  category.glCode = "007400";
  budget.customization = { ["category:" + category.id]: { code: "CUSTOM", color: "" } };
  const snapshot = folioSnapshot(budget, undefined, "Pro");
  const budgetNode = snapshot.Nodes.find(node => node.kind === "Budget");
  const node = snapshot.Nodes.find(node => node.kind === "Category");
  assert.equal(node.customCode, "CUSTOM");
  assert.equal(node.code, "007400");
  assert.ok(folioMarkdown(snapshot).includes(`| ${node.id} | People |  | 007400 | CUSTOM |`));
  assert.ok(Buffer.from(folioTables(snapshot)).toString().includes(`"${node.id}","${budgetNode.id}","Category","People","007400","CUSTOM"`));
  assert.match(Buffer.from(folioWorkbook(snapshot)).toString(), /CUSTOM[\s\S]*?007400|007400[\s\S]*?CUSTOM/);
});

test("an old Markdown backup of the retained example restores as an independently editable project", () => {
  const library = changeLibrary(emptyLibrary(), { type: "example" });
  const restored = restoreLibrary(library, serializeBook(library.example));
  const copy = activeBudget(restored);
  assert.notEqual(copy.id, library.example.id);
  for (const current of [restored, { ...restored, activeProjectId: library.example.id, books: [{
    ...restored.books[0], projects: [{ ...copy, id: library.example.id }],
  }] }]) {
    const updated = changeLibrary(current, { type: "update", project: { ...activeBudget(current), notes: "Personal edit" } });
    assert.equal(activeBudget(updated).notes, "Personal edit");
    assert.deepEqual(updated.example, library.example);
  }
});

test("legacy Markdown becomes one book and project without touching the saved original", () => {
  const budget = project("old", "Our November");
  budget.notes = "---\ntags: [home]\n---\n[[category-0|People]]\n";
  const raw = serializeBook(budget),
    disk = storage({ [STORAGE_KEY]: raw });
  const library = readLibrary(disk);
  assert.deepEqual(activeBudget(library), budget);
  assert.equal(library.books[0].projects.length, 1);
  assert.equal(disk.getItem(STORAGE_KEY), raw);
  assert.equal(disk.getItem(LIBRARY_KEY), null);
  assert.deepEqual(parseLibrary(serializeLibrary(library)), library);
});

test("two project budgets and another book stay independent across selection and reload", () => {
  let library = changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Studio",
    project: project("studio"),
  });
  const bookId = library.books[0].id;
  library = changeLibrary(library, {
    type: "project",
    bookId,
    project: project("winter"),
  });
  library = changeLibrary(library, {
    type: "book",
    name: "Home",
    project: project("home"),
  });
  library = changeLibrary(library, { type: "select", id: "winter" });
  library = changeLibrary(library, {
    type: "update",
    project: { ...activeBudget(library), total: 6000, notes: "Winter only" },
  });
  library = parseLibrary(serializeLibrary(library));
  assert.equal(activeBudget(library).total, 6000);
  assert.equal(library.books[0].projects[0].total, 10000);
  assert.equal(library.books[1].projects[0].notes, "");
  assert.deepEqual(totals(library.books[1].projects[0]), {
    plan: 0,
    spent: 0,
    committed: 0,
    left: 10000,
    forecast: 0,
  });
  assert.throws(() =>
    changeLibrary(library, { type: "select", id: "missing" }),
  );
});

test("restoring an old book or whole library adds copies, never replaces another project", () => {
  const original = changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Studio",
    project: project("same"),
  });
  let restored = restoreLibrary(
    original,
    serializeBook(project("same", "Restored")),
  );
  restored = restoreLibrary(restored, serializeLibrary(original));
  assert.equal(restored.books.length, 3);
  const projects = restored.books.flatMap((b) => b.projects);
  assert.equal(new Set(projects.map((p) => p.id)).size, 3);
  assert.deepEqual(restored.books[0], original.books[0]);
});

test("a malformed library or legacy budget is protected rather than silently reset", () => {
  assert.throws(() => readLibrary(storage({ [LIBRARY_KEY]: "broken" })));
  assert.throws(() => readLibrary(storage({ [STORAGE_KEY]: "broken" })));
  const library = changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Studio",
    project: project("p"),
  });
  assert.throws(() =>
    parseLibrary(
      serializeLibrary(library).replace(
        '"activeProjectId":"p"',
        '"activeProjectId":"gone"',
      ),
    ),
  );
});

test("local profile and example changes cannot alter real budgets", () => {
  let library = changeLibrary(emptyLibrary(), {
    type: "book",
    name: "Studio",
    project: project("p"),
  });
  const before = serializeBook(activeBudget(library));
  library = changeLibrary(library, { type: "profile", name: "Shuai" });
  library = changeLibrary(library, { type: "example" });
  assert.equal(activeBudget(library).sample, true);
  library = changeLibrary(library, { type: "remove-example" });
  assert.equal(library.profile.name, "Shuai");
  assert.equal(serializeBook(activeBudget(library)), before);
});
