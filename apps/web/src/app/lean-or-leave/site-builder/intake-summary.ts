import { quality } from "./intake-provenance";
import { isMachine, type Asset, type Site } from "./model";
import { staffing } from "./staffing";
import { planningRoutes } from "./week-defaults";

export type Finding = {
  label: string;
  message: string;
  tab: number;
  asset?: Asset;
};

export function checkIntake(site: Site) {
  const findings: Finding[] = [];
  const issue = (label: string, message: string, tab: number, asset?: Asset) =>
    findings.push({ label, message, tab, asset });
  const machines = site.assets.filter(isMachine);
  if (!machines.length)
    issue("Anlagen", "Lege die erste Produktionsanlage an.", 3);
  if (!site.materials?.length)
    issue("Materialien", "Erfasse mindestens ein Material mit Gebinde.", 4);
  if (!site.products.length)
    issue("Prozesse", "Lege ein Produkt mit Arbeitsgängen an.", 1);

  const linked = new Set<string>();
  const assigned = new Set<string>();
  for (const p of site.products) {
    for (const f of p.flows ?? []) {
      if (f.kind !== "material") continue;
      for (const end of [f.from, f.to])
        if ("assetId" in end) linked.add(end.assetId);
      if (!f.materialId)
        issue(
          p.name + " · " + f.name,
          "Dem Materialfluss fehlt ein Eintrag im Materialstamm.",
          1,
        );
    }
    for (const step of p.steps) {
      for (const id of [...step.machines, ...step.rework]) assigned.add(id);
      const label = p.name + " · " + step.name;
      if (!step.machines.length) issue(label, "Keine Anlage freigegeben.", 1);
      if (!step.inputs.length || !step.phases.length)
        issue(label, "Stückliste oder Phasen im Arbeitsgang fehlen.", 1);
      else if (step.inputs.some((input) => !input.materialId))
        issue(label, "Stückliste enthält unverbundene Materialien.", 1);
    }
    for (const link of p.links)
      if (!link.pairs.length) {
        const name = (id: string) => p.steps.find((s) => s.id === id)?.name;
        issue(
          p.name,
          name(link.from) +
            " → " +
            name(link.to) +
            " hat kein freigegebenes Anlagenpaar.",
          1,
        );
      }
  }
  for (const machine of machines) {
    if (!assigned.has(machine.id))
      issue(machine.name, "Keinem Arbeitsgang zugeordnet.", 1, machine);
    else if (!linked.has(machine.id) && machine.kind !== "rewinder")
      issue(
        machine.name,
        "Kein Materialfluss zur Anlage oder von ihr weg.",
        1,
        machine,
      );
    if (machine.recipes?.some((r) => !r.inputs.length || !r.phases.length))
      issue(
        machine.name,
        "Stückliste oder Phasen im Anlagenrezept fehlen.",
        3,
        machine,
      );
  }
  for (const a of site.assets) {
    if (
      (a.kind === "kanban" || a.kind === "outbound" || a.kind === "inbound") &&
      (!a.place?.materialId || !a.place.machineId)
    )
      issue(a.name, "Anlage und Material am Übergabeplatz prüfen.", 0, a);
  }
  for (const m of site.materials ?? [])
    if (!m.storage.trim()) issue(m.name, "Lagerbedingungen angeben.", 4);
  const routes = planningRoutes(site);
  for (const message of routes.issues) issue("Fertigungsweg", message, 1);
  if (site.products.length && !routes.routes.length && !routes.issues.length)
    issue(
      "Fertigungsweg",
      "Kein durchgängiger Weg bis zum Slitter oder Versand.",
      1,
    );
  for (const shift of ["Früh", "Spät", "Nacht"] as const) {
    const s = staffing(machines, site.people, shift);
    if (s.filled < s.required)
      issue(
        shift + "schicht",
        "Bei Vollbesetzung fehlen " +
          (s.required - s.filled) +
          " von " +
          s.required +
          " qualifizierten Kräften.",
        2,
      );
  }

  let total = 0,
    documented = 0,
    confirmed = 0,
    examples = 0;
  for (const row of [...site.assets, ...(site.materials ?? [])]) {
    const stats = quality(row);
    total += stats.total;
    documented += stats.documented;
    confirmed += stats.confirmed;
    examples += stats.examples;
  }
  return {
    findings,
    summary: {
      percent: total ? Math.floor((documented / total) * 100) : 0,
      issues: findings.length,
      confirmed,
      documented,
      total,
      examples,
      routes: routes.routes.length,
    },
  };
}

export function intakeSummary(site: Site) {
  return checkIntake(site).summary;
}
