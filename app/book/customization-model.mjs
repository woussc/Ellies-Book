import { parentId, sectionLabel, sections, sourceId } from "./folio-model.mjs";

export const exportCustomization = (project, id, plan) =>
  plan === "Pro" ? project.customization?.[id] : undefined;

export function reportCustomization(project, plan) {
  if (plan !== "Pro" || !project.customization) return [];
  return customizationTargets({ ...project, periods: [] }).flatMap(target => {
    const value = exportCustomization(project, target.id, plan);
    if (!value?.code && !value?.color) return [];
    return [{ ...value, id: target.id, label: target.section
      ? `${target.name} · ${sectionLabel(target.section)}` : target.name }];
  });
}

export function customizationTargets(project) {
  const targets = new Map();
  for (const view of [...(project.periods ?? []).map(period => ({ ...project, ...period })), project]) {
    for (const owner of ["budget", ...view.categories.map(c => c.id)]) {
      const name = view.categories.find(c => c.id === owner)?.name ?? "Budget";
      targets.set(parentId(owner), { id: parentId(owner), name, owner });
      for (const section of sections(view, owner)) {
        const id = sourceId(owner, section);
        targets.set(id, { id, name, owner, section });
      }
    }
  }
  return [...targets.values()];
}

export function validateCustomization(values) {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Customization is invalid.");
  const used = new Set();
  for (const value of Object.values(values)) {
    if (!value || typeof value.code !== "string" || (value.code && !/^[\w.-]{1,40}$/.test(value.code)) ||
        typeof value.color !== "string" || (value.color && !/^#[0-9a-f]{6}$/i.test(value.color)))
      throw new Error("Use up to 40 letters, numbers, dots, hyphens or underscores for a code, and a six-digit hex color.");
    const code = value.code.toLowerCase();
    if (code && used.has(code)) throw new Error("Give each node a different custom code.");
    if (code) used.add(code);
  }
}
