import type { Point } from "./model";
import type {
  ProcessBlock,
  ProcessEdge,
  ProcessGraph,
  ProcessGroup,
} from "./process-v7";

export type Tile = {
  key: string;
  members: ProcessBlock[];
  item: ProcessBlock | ProcessGroup;
};

export function hierarchy(model: ProcessGraph) {
  const groups = new Map(model.groups.map((g) => [g.id, g]));
  function path(id?: string) {
    const chain: ProcessGroup[] = [],
      seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      const group = groups.get(id);
      if (!group) break;
      chain.unshift(group);
      id = group.parentId;
    }
    return chain;
  }
  function label(id?: string) {
    return (
      path(id)
        .map((g) => g.name)
        .join(" › ") || "Entire plant"
    );
  }
  return { path, label };
}

export function changeLevel(
  model: ProcessGraph,
  key: string,
  parent?: string,
): ProcessGraph {
  if (key.startsWith("g:")) {
    if (
      hierarchy(model)
        .path(parent)
        .some((g) => "g:" + g.id === key)
    )
      return model;
    return {
      ...model,
      groups: model.groups.map((g) =>
        "g:" + g.id === key
          ? { ...g, parentId: parent, position: undefined }
          : g,
      ),
    };
  }
  return {
    ...model,
    blocks: model.blocks.map((b) =>
      "b:" + b.id === key ? { ...b, groupId: parent, position: undefined } : b,
    ),
  };
}

// Grouping only changes ownership and coordinates. Even edges through
// multiple hidden levels are always wired to the original leaf IDs.
export function groupTiles(
  model: ProcessGraph,
  group: ProcessGroup,
  keys: Set<string>,
): ProcessGraph {
  return {
    ...model,
    groups: [
      ...model.groups.map((g) =>
        g.parentId === group.parentId && keys.has("g:" + g.id)
          ? { ...g, parentId: group.id, position: undefined }
          : g,
      ),
      group,
    ],
    blocks: model.blocks.map((b) =>
      b.groupId === group.parentId && keys.has("b:" + b.id)
        ? { ...b, groupId: group.id, position: undefined }
        : b,
    ),
  };
}
export function dissolve(
  model: ProcessGraph,
  group: ProcessGroup,
): ProcessGraph {
  return {
    ...model,
    groups: model.groups
      .filter((g) => g.id !== group.id)
      .map((g) =>
        g.parentId === group.id
          ? { ...g, parentId: group.parentId, position: undefined }
          : g,
      ),
    blocks: model.blocks.map((b) =>
      b.groupId === group.id
        ? { ...b, groupId: group.parentId, position: undefined }
        : b,
    ),
  };
}

export function projectGraph(model: ProcessGraph, parent?: string) {
  const tree = hierarchy(model);
  const tiles = new Map<string, Tile>();
  const visible = new Map<string, string>();
  for (const g of model.groups)
    if (g.parentId === parent) {
      const key = "g:" + g.id;
      tiles.set(key, { key, item: g, members: [] });
    }
  for (const block of model.blocks) {
    if (block.groupId === parent) {
      const key = "b:" + block.id;
      tiles.set(key, { key, item: block, members: [block] });
      visible.set(block.id, key);
    } else {
      const g = tree.path(block.groupId).find((g) => g.parentId === parent);
      if (g) {
        const key = "g:" + g.id;
        tiles.get(key)?.members.push(block);
        visible.set(block.id, key);
      }
    }
  }
  const lines = new Map<
    string,
    { from: string; to: string; edges: ProcessEdge[] }
  >();
  for (const edge of model.edges) {
    const from = visible.get(edge.from),
      to = visible.get(edge.to);
    if (!from || !to || from === to) continue;
    const k = JSON.stringify([from, to]);
    if (!lines.has(k)) lines.set(k, { from, to, edges: [] });
    lines.get(k)!.edges.push(edge);
  }
  return { tiles: [...tiles.values()], lines: [...lines.values()], visible };
}

export type Projection = ReturnType<typeof projectGraph>;
export function layoutGraph({ tiles, lines }: Projection, width: number) {
  const compact = width < 510;
  const cols = Math.max(1, Math.floor((width - 52) / 210));
  const gap = 18,
    h = 98;
  const w = Math.min(
    244,
    Math.max(164, Math.floor((width - 56 + gap) / cols) - gap),
  );
  const fixed = !compact && tiles.filter((t) => t.item.position).length > 0;
  const points = new Map<string, Point>();
  const remaining = new Set(tiles.map((t) => t.key));
  let y = 18;
  while (remaining.size) {
    const blocked = new Set(
      lines.filter((line) => remaining.has(line.from)).map((line) => line.to),
    );
    let ready = [...remaining].filter((k) => !blocked.has(k));
    // A group can have both incoming and outgoing edges to the same
    // sibling even when the underlying process is acyclic.
    if (!ready.length) ready = [[...remaining][0]];
    for (let i = 0; i < ready.length; i += cols) {
      const row = ready.slice(i, i + cols);
      const left = Math.round((width - (w + gap) * row.length + gap) / 2);
      row.forEach((key, col) => {
        points.set(key, { x: left + (w + gap) * col, y });
        remaining.delete(key);
      });
      y += h + 46;
    }
  }
  if (fixed)
    for (const tile of tiles)
      if (tile.item.position) points.set(tile.key, tile.item.position);
  return { points, w, h, compact };
}
