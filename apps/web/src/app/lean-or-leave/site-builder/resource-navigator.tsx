import { useState } from "react";
import { ArrowUpRight, Boxes, MapPin, Search, Users } from "lucide-react";
import { isMachine, names, type Site } from "./model";
import { resolveMaterial } from "./process-ports";
import type { ProcessBlock, ProcessGraph } from "./process-v7";
import { hierarchy } from "./v7-editor-layout";

type Usage = {
  key: string;
  name: string;
  detail: string;
  kind: "local" | "station" | "crew";
  blocks: ProcessBlock[];
};

// A station can be a location, a reservation and a qualification in the
// same process. Count each operation only once per resource.
export function resourceUses(site: Site, model: ProcessGraph) {
  const uses = new Map<string, Usage>();
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const local = new Map(model.resources?.map((r) => [r.id, r]));
  function add(row: Omit<Usage, "blocks">, b: ProcessBlock) {
    const current = uses.get(row.key);
    if (current) current.blocks.push(b);
    else uses.set(row.key, { ...row, blocks: [b] });
  }
  for (const b of model.blocks) {
    const from =
      b.kind === "transport" && b.inputRequired
        ? resolveMaterial(model, b).from
        : b.from;
    for (const id of new Set([
      b.assetId,
      ...(b.alternatives ?? []),
      from,
      b.to,
    ])) {
      if (!id) continue;
      const a = assets.get(id);
      const r = local.get(id);
      if (a)
        add(
          {
            key: "station:" + id,
            kind: "station",
            name: a.name,
            detail:
              names[a.kind] + (isMachine(a) ? "" : " · Capacity " + a.capacity),
          },
          b,
        );
      else if (r)
        add(
          {
            key: "local:" + id,
            kind: "local",
            name: r.name,
            detail: "Local · Capacity " + r.capacity,
          },
          b,
        );
    }
    const owners = new Set([
      b.owner,
      ...model.edges.filter((e) => e.from === b.id).map((e) => e.owner),
    ]);
    for (const owner of owners)
      if (owner)
        add(
          {
            key: "team:" + owner,
            kind: "crew",
            name: owner,
            detail: "Steps and outgoing flows",
          },
          b,
        );
    if (!b.people && !b.times?.length && !b.skillId) continue;
    // Without an explicit qualification the runtime checks the actual
    // machine, which may be any one of the eligible alternatives.
    const skills = new Set(
      [b.assetId, ...(b.alternatives ?? [])].map((id) => {
        const asset = id && assets.get(id);
        return b.skillId ?? (asset && isMachine(asset) ? asset.id : undefined);
      }),
    );
    for (const skill of skills)
      add(
        {
          key: "crew:" + (skill ?? ""),
          kind: "crew",
          name: skill
            ? (assets.get(skill)?.name ?? skill) + " operators"
            : "General crew",
          detail: "Staffing by shift",
        },
        b,
      );
  }
  return [...uses.values()].sort(
    (a, b) =>
      b.blocks.length - a.blocks.length || a.name.localeCompare(b.name, "en"),
  );
}

export function ResourceNavigator({
  model,
  rows,
  selected,
  select,
  jump,
}: {
  model: ProcessGraph;
  rows: Usage[];
  selected?: Usage;
  select: (id?: string) => void;
  jump: (id: string) => void;
}) {
  const [query, search] = useState("");
  const tree = hierarchy(model);
  const hits = rows.filter((item) =>
    (item.name + " " + item.detail)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="rn-panel">
      <div className="cl-search">
        <Search />
        <input
          type="search"
          placeholder="Search resources"
          aria-label="Search resources"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            select();
          }}
        />
      </div>
      {!rows.length ? (
        <p>
          Assign a resource, location or crew to a block to see its uses here.
        </p>
      ) : !hits.length ? (
        <p>No matching resources.</p>
      ) : (
        <p>Select a resource to highlight its uses. Open a step to edit it.</p>
      )}
      {hits.map((item) => {
        const active = selected === item;
        const Icon =
          item.kind === "crew"
            ? Users
            : item.kind === "station"
              ? MapPin
              : Boxes;
        return (
          <section key={item.key}>
            <button
              type="button"
              className="rn-row"
              aria-expanded={active}
              onClick={(e) => {
                select(active ? undefined : item.key);
                const row = e.currentTarget;
                requestAnimationFrame(() =>
                  row.scrollIntoView({ block: "nearest" }),
                );
              }}
            >
              <Icon />
              <span>
                {item.name}
                <small>{item.detail}</small>
              </span>
              <b>
                {item.blocks.length} {item.blocks.length === 1 ? "use" : "uses"}
              </b>
            </button>
            {active &&
              item.blocks.map((b) => (
                <button
                  type="button"
                  className="ve-jump"
                  key={b.id}
                  onClick={() => jump(b.id)}
                >
                  <span>
                    <small>{tree.label(b.groupId)}</small>
                    {b.name}
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
          </section>
        );
      })}
    </div>
  );
}
