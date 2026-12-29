import {
  assembly,
  envelope,
  freeCopyPosition,
  withStorageParent,
} from "./geometry";
import { syncStorage } from "./storage-layout";
import { uid, type Asset, type Endpoint, type Site } from "./model";

export function withGroup(site: Site, selection: string[]) {
  const members = new Set(selection);
  const groups = new Set(
    site.assets
      .filter((a) => a.groupId && members.has(a.id))
      .map((a) => a.groupId),
  );
  return site.assets.filter(
    (a) => members.has(a.id) || (a.groupId && groups.has(a.groupId)),
  );
}

export function groupSelection(
  site: Site,
  selection: string[],
  dissolve = false,
): Site {
  const selected = new Set(withGroup(site, selection));
  if (selected.size < 2 && !dissolve) return site;
  const groupId = dissolve ? undefined : uid();
  return {
    ...site,
    assets: site.assets.map((a) => (selected.has(a) ? { ...a, groupId } : a)),
  };
}

function copyRoutes(site: Site, ids: Map<string, string>) {
  const ref = (id: string) => ids.get(id) ?? id;
  const equipment = (list: string[]) => [
    ...list,
    ...list.filter((id) => ids.has(id)).map(ref),
  ];
  const endpoint = (e: Endpoint): Endpoint =>
    "assetId" in e && ids.has(e.assetId) ? { assetId: ref(e.assetId) } : e;
  return site.products.map((product) => ({
    ...product,
    steps: product.steps.map((step) => ({
      ...step,
      machines: equipment(step.machines),
      rework: equipment(step.rework),
    })),
    links: product.links.map((link) => ({
      ...link,
      pairs: [
        ...link.pairs,
        ...link.pairs
          .filter(([a, b]) => ids.has(a) || ids.has(b))
          .map(([a, b]): [string, string] => [ref(a), ref(b)]),
      ],
    })),
    flows: product.flows?.flatMap((flow) => {
      const from = endpoint(flow.from),
        to = endpoint(flow.to);
      return from === flow.from && to === flow.to
        ? [flow]
        : [flow, { ...flow, id: uid(), from, to }];
    }),
  }));
}

export function copySelection(
  site: Site,
  selection: string[],
  processes = false,
) {
  const primary = new Set(withGroup(site, selection));
  if (!primary.size) return;
  const members = assembly(site, selection);
  const box = envelope(members);
  const first = members.find((a) => a.kind === "hall") ?? members[0];
  const target = freeCopyPosition(site, { ...first, ...box });
  if (!target) return;
  const ids = new Map(members.map((a) => [a.id, uid()]));
  const names = new Set(site.assets.map((a) => a.name));
  const groupId = primary.size > 1 ? uid() : undefined;
  const subgroups = new Map<string, string>();
  const placed = members.map((a): Asset => {
    const copy = structuredClone(a);
    copy.id = ids.get(a.id)!;
    for (let i = 2; names.has(copy.name); i++) copy.name = a.name + " · " + i;
    names.add(copy.name);
    copy.x = Math.round((target.x + a.x - box.x) * 100) / 100;
    copy.y = Math.round((target.y + a.y - box.y) * 100) / 100;
    // Hall contents keep their own groups, so moving a machine won't drag its hall.
    if (primary.has(a)) copy.groupId = groupId;
    else if (a.groupId) {
      if (!subgroups.has(a.groupId)) subgroups.set(a.groupId, uid());
      copy.groupId = subgroups.get(a.groupId);
    }
    delete copy.provenance;
    if (!processes) delete copy.recipes;
    for (const place of [
      copy.place,
      ...(copy.storage?.uses ?? []).map((u) => u.place),
    ]) {
      if (!place) continue;
      const machine = place.machineId;
      if (machine) place.machineId = ids.get(machine) ?? machine;
      // A standalone copy must not draw the same recipe input twice.
      if (!machine || !ids.has(machine)) delete place.replenishment;
      place.occupied = 0;
      place.incoming = 0;
    }
    return copy;
  });
  const assets = [...site.assets, ...placed];
  const copies = placed.map((copy) => withStorageParent(copy, assets));
  return {
    copies,
    site: syncStorage({
      ...site,
      assets: [...site.assets, ...copies],
      products: processes ? copyRoutes(site, ids) : site.products,
    }),
  };
}
