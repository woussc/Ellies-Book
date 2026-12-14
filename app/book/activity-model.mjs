import { money } from "./model.mjs";
import { periodId } from "./repeat-model.mjs";
import { customizationTargets } from "./customization-model.mjs";
import { sectionLabel } from "./folio-model.mjs";

const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const periods = (project) => new Map([...(project.periods ?? []), project].map(p => [periodId(p), p]));
const byId = (records) => new Map(records.map(item => [item.id, item]));
const categoryName = (category) => category ? category.name.trim() || "Unnamed category" : "Uncategorized";
const entrySummary = (entry, category) => entry
  ? [entry.description, titleCase(entry.status), money(entry.amount), category, entry.date, entry.payee, entry.notes,
    entry.receiptIds?.length ? `${entry.receiptIds.length} receipt photo(s)` : ""].filter(Boolean).join(" · ")
  : "";

const compactActivityId=()=>`AC${String(parseInt(crypto.randomUUID().replaceAll("-","").slice(0,12),16)%10_000_000_000).padStart(10,"0")}`;

export function makeActivity(actor, event) {
  return { actorType: "person", ...event, id: compactActivityId(), at: new Date().toISOString(), actor: actor?.trim() || "Local owner" };
}

export function appendActivity(project, actor, event) {
  const activity = project.activity ?? { legacyCount: project.events.length, events: [] };
  const record = makeActivity(actor, event);
  if (!validActivityEvent(record)) throw new Error("Activity needs a valid actor and record reference.");
  return { ...project, activity: { ...activity, events: [...activity.events, record] } };
}

export function newProjectActivity(actor, name) {
  const event = makeActivity(actor, { category: "Project", subject: name, verb: "created" });
  return { activity: { legacyCount: 0, events: [event] }, events: [
    { at: event.at, text: "Project created with its own budget and categories" },
  ] };
}

export function recordProjectActivity(previous, next, actor) {
  const events = [];
  const add = (event) => events.push(makeActivity(actor, event));
  const oldPeriods = periods(previous);
  for (const [id, current] of periods(next)) {
    const before = oldPeriods.get(id);
    // Changing the viewing period alone is not an edit.
    if (!before) continue;
    const oldCategories = byId(before.categories);
    const categories = byId(current.categories);
    const oldEntries = byId(before.expenses);
    const entries = byId(current.expenses);
    for (const key of new Set([...oldEntries.keys(), ...entries.keys()])) {
      const old = oldEntries.get(key), entry = entries.get(key);
      if (same(old, entry)) continue;
      const was = categoryName(oldCategories.get(old?.categoryId));
      const now = categoryName(categories.get(entry?.categoryId));
      add({ category: entry ? now : was, subject: entry?.description ?? old.description,
        verb: old ? entry ? "changed" : "removed" : "added",
        entryId: key, period: id, before: entrySummary(old, was), after: entrySummary(entry, now) });
    }
    const oldIncome = byId(before.incomeEntries ?? []);
    const incomeEntries = byId(current.incomeEntries ?? []);
    const incomeSummary = (entry) => entry
      ? [entry.description, titleCase(entry.status), money(entry.amount), entry.source, entry.stream, entry.date, entry.notes ? "Note" : ""].filter(Boolean).join(" · ")
      : "";
    for (const key of new Set([...oldIncome.keys(), ...incomeEntries.keys()])) {
      const old = oldIncome.get(key), entry = incomeEntries.get(key);
      if (same(old, entry)) continue;
      add({ category: "Income", subject: entry?.description ?? old.description,
        verb: old ? entry ? "changed" : "removed" : "added",
        before: incomeSummary(old), after: incomeSummary(entry) });
    }
    for (const key of new Set([...oldCategories.keys(), ...categories.keys()])) {
      const old = oldCategories.get(key), category = categories.get(key);
      if (same(old, category)) continue;
      const summary = (c) => c ? [c.name, money(c.amount), c.owner, c.glCode].filter(Boolean).join(" · ") : "";
      const name = categoryName(category ?? old);
      add({ category: name, subject: `${name} allocation`, verb: old ? category ? "changed" : "removed" : "added",
        before: summary(old), after: summary(category) });
    }
    const summary = (p) => [p.budgetSet === false ? "Not set" : money(p.total), p.startDate, p.endDate].filter(Boolean).join(" · ");
    if (summary(before) !== summary(current)) add({ category: "Budget", subject: "budget details",
      verb: "changed", before: summary(before), after: summary(current) });
  }
  if (previous.name !== next.name) add({ category: "Budget", subject: "project name", verb: "changed", before: previous.name, after: next.name });
  const targets = byId(customizationTargets(next));
  for (const [id, value] of Object.entries(next.customization ?? {})) {
    const old = previous.customization?.[id];
    const target = targets.get(id);
    const changed = ["code", "color"].filter(key => (old?.[key] ?? "") !== value[key]);
    if (!target || !changed.length) continue;
    const category = target.name.trim() || "Unnamed category";
    const label = target.section ? `${category} · ${sectionLabel(target.section)}` : category;
    const summary = (item) => changed.map(key => item?.[key] || (key === "code" ? "No custom code" : "Default color")).join(" · ");
    add({ category, subject: target.owner === "budget" || target.section
        ? `the ${label} card’s ${changed.join(" and ")}` : `${label} ${changed.join(" and ")}`,
      verb: changed.every(key => !value[key]) ? "reset" : "set",
      before: summary(old), after: summary(value) });
  }
  const activity = next.activity ?? previous.activity ?? { legacyCount: previous.events.length, events: [] };
  const logged = next.events.slice(previous.events.length);
  if (events.length && logged.length) {
    events[0].detail = logged.map(event => event.text).join("\n");
  } else {
    for (const event of logged) events.push({ ...makeActivity(actor, { category: "Project", subject: event.text, verb: "recorded" }), at: event.at });
  }
  if (!events.length) return next;
  return { ...next, activity: { ...activity, events: [...activity.events, ...events] } };
}

export function freezeLegacyActor(project, actor) {
  const activity = project.activity ?? { legacyCount: project.events.length, events: [] };
  if (!activity.legacyCount || activity.legacyActor) return project;
  return { ...project, activity: { ...activity, legacyActor: actor.trim() || "Local owner" } };
}

export function projectActivity(project) {
  const legacy = project.events.slice(0, project.activity?.legacyCount ?? project.events.length);
  return [
    ...legacy.map((event, index) => ({ id: `legacy-${index}`, at: event.at, actor: project.activity?.legacyActor ?? "Local owner",
      category: "Project", subject: event.text, verb: "recorded" })),
    ...(project.activity?.events ?? []),
  ];
}

export function validActivityEvent(event) {
  return event && ["id", "actor", "category", "subject", "verb", "at"].every(key => typeof event[key] === "string" && event[key]) &&
    Number.isFinite(Date.parse(event.at)) &&
    ["before", "after", "detail"].every(key => event[key] === undefined || typeof event[key] === "string") &&
    (event.actorType === undefined || ["person", "agent"].includes(event.actorType)) &&
    ["provider", "model", "proposalId", "entryId", "period"].every(key => event[key] === undefined || reference(event[key])) &&
    (event.actorType !== "agent" || [event.provider, event.model, event.proposalId].every(reference)) &&
    (event.evidence === undefined || validEvidence(event.evidence));
}

const reference = value => typeof value === "string" && value.length <= 512 && !!value.trim();
export const validEvidence = refs => Array.isArray(refs) && refs.length <= 100 && refs.every(ref => ref &&
  ["receipt", "statement", "proposal", "paste", "payment"].includes(ref.kind) && reference(ref.id) &&
  (ref.sourceId === undefined || reference(ref.sourceId)));
