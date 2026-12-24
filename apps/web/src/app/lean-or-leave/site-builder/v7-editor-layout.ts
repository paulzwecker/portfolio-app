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
  return {
    tiles: [...tiles.values()],
    lines: projectedLines(model.edges, visible),
    visible,
  };
}

function projectedLines(edges: ProcessEdge[], visible: Map<string, string>) {
  const lines = new Map<
    string,
    { from: string; to: string; edges: ProcessEdge[] }
  >();
  for (const edge of edges) {
    const from = visible.get(edge.from),
      to = visible.get(edge.to);
    if (!from || !to || from === to) continue;
    const k = JSON.stringify([from, to]);
    if (!lines.has(k)) lines.set(k, { from, to, edges: [] });
    lines.get(k)!.edges.push(edge);
  }
  return [...lines.values()];
}

type Level = ReturnType<typeof projectGraph>;
export type Projection = Level & { levels?: Map<string, Level> };

// Keep one view of the visible endpoints for editing and one per open group
// for layout. A hidden subgroup always owns all of its descendants' ports.
export function inlineGraph(
  model: ProcessGraph,
  root: Level,
  expanded: ReadonlySet<string>,
): Projection {
  if (!expanded.size) return root;
  const levels = new Map([["", root]]);
  const tiles: Tile[] = [];
  const visible = new Map<string, string>();
  function visit(level: Level) {
    for (const tile of level.tiles) {
      const { item, key, members } = tile;
      if (
        !("kind" in item) &&
        members.length &&
        expanded.has(item.id) &&
        !levels.has(key)
      ) {
        const child = projectGraph(model, item.id);
        levels.set(key, child);
        visit(child);
      } else {
        tiles.push(tile);
        for (const block of members) visible.set(block.id, key);
      }
    }
  }
  visit(root);
  return levels.size === 1
    ? root
    : { tiles, visible, lines: projectedLines(model.edges, visible), levels };
}

function ranks({ tiles, lines }: Pick<Level, "tiles" | "lines">) {
  const remaining = new Set(tiles.map((t) => t.key));
  const result: string[][] = [];
  while (remaining.size) {
    const blocked = new Set(
      lines.filter((line) => remaining.has(line.from)).map((line) => line.to),
    );
    let ready = [...remaining].filter((k) => !blocked.has(k));
    // A group can both feed and receive a step in the same graph.
    if (!ready.length) ready = [[...remaining][0]];
    for (const key of ready) remaining.delete(key);
    result.push(ready);
  }
  return result;
}

function cardSize(width: number) {
  const cols = Math.max(1, Math.floor((width - 52) / 210));
  const gap = 18,
    h = 98;
  const w = Math.min(
    244,
    Math.max(164, Math.floor((width - 56 + gap) / cols) - gap),
  );
  return { w, h, gap, cols };
}

export function layoutGraph(
  { tiles, lines }: Projection,
  width: number,
  world = false,
) {
  const compact = width < 510;
  const { w, h, gap, cols } = cardSize(width);
  const fixed =
    !world && !compact && tiles.filter((t) => t.item.position).length > 0;
  const points = new Map<string, Point>();
  let y = 18;
  for (const ready of ranks({ tiles, lines })) {
    const lanes = world
      ? Math.max(8, Math.ceil(Math.sqrt(ready.length)))
      : cols;
    for (let i = 0; i < ready.length; i += lanes) {
      const row = ready.slice(i, i + lanes);
      const left = Math.round((width - (w + gap) * row.length + gap) / 2);
      row.forEach((key, col) => {
        points.set(key, { x: left + (w + gap) * col, y });
      });
      y += h + 46;
    }
  }
  if (fixed)
    for (const tile of tiles)
      if (tile.item.position) points.set(tile.key, tile.item.position);
  return { points, w, h, compact };
}

export type GroupFrame = Point & { width: number; height: number; tile: Tile };

// Each rank reserves the whole footprint of its largest open group. Measure
// from leaves up, then place children within each frame. Stored positions
// belong to individual levels, so they are intentionally left untouched.
function layoutLevels(
  levels: Map<string, Level>,
  wide: boolean,
  w: number,
  h: number,
) {
  const points = new Map<string, Point>();
  const frames: GroupFrame[] = [];
  const gap = wide ? 68 : 54;
  const lane = wide ? 30 : 26;
  const pad = 26;
  const header = 44;
  type Box = {
    length: number;
    span: number;
    place: (along: number, across: number) => void;
  };
  const point = (along: number, across: number) =>
    wide ? { x: along, y: across } : { x: across, y: along };

  function measure(level: Level): Box {
    const items = new Map(level.tiles.map((tile) => [tile.key, tile]));
    const rows = ranks(level).map((rank) => {
      const boxes = rank.map((key): Box => {
        const inner = levels.get(key);
        if (!inner)
          return {
            length: wide ? w : h,
            span: wide ? h : w,
            place: (a, b) => points.set(key, point(a, b)),
          };
        const child = measure(inner);
        const length = child.length + 2 * pad + (wide ? 0 : header);
        const span = child.span + 2 * pad + (wide ? header : 0);
        return {
          length,
          span,
          place(a, b) {
            frames.push({
              tile: items.get(key)!,
              ...point(a, b),
              width: wide ? length : span,
              height: wide ? span : length,
            });
            child.place(
              a + pad + (wide ? 0 : header),
              b + pad + (wide ? header : 0),
            );
          },
        };
      });
      return {
        boxes,
        length: Math.max(...boxes.map((b) => b.length)),
        span: boxes.reduce((n, b) => n + b.span + lane, -lane),
      };
    });
    const span = Math.max(...rows.map((r) => r.span));
    return {
      span,
      length: rows.reduce((n, r) => n + r.length + gap, -gap),
      place(a, b) {
        for (const row of rows) {
          let across = b + (span - row.span) / 2;
          for (const box of row.boxes) {
            box.place(a + (row.length - box.length) / 2, across);
            across += box.span + lane;
          }
          a += row.length + gap;
        }
      },
    };
  }
  const root = measure(levels.get("")!);
  root.place(pad, pad);
  return {
    points,
    frames,
    w,
    h,
    x: 0,
    y: 0,
    width: (wide ? root.length : root.span) + 2 * pad,
    height: (wide ? root.span : root.length) + 2 * pad,
  };
}

// Lay out in world coordinates. Resizing an inspector only changes the camera.
// Long chains read left to right on a monitor and top to bottom on a phone.
export function diagramLayout(view: Projection, wide: boolean) {
  if (view.levels) {
    const { w, h } = cardSize(750);
    return layoutLevels(view.levels, wide, w, h);
  }
  const { points, w, h } = layoutGraph(view, 750, true);
  const frames: GroupFrame[] = [];
  const auto = new Map<string, Point>();
  for (const { key, item } of view.tiles) {
    const p = points.get(key)!;
    auto.set(
      key,
      item.position ??
        (wide
          ? {
              x: Math.round((p.y - 18) / (h + 46)) * (w + 68) + 24,
              y: Math.round(((p.x - 375 + w / 2) / (w + 18)) * (h + 28)) + 240,
            }
          : p),
    );
  }
  const values = [...auto.values()];
  if (!values.length)
    return { points: auto, frames, w, h, x: 0, y: 0, width: 310, height: 160 };
  const x = Math.min(...values.map((p) => p.x)) - 26,
    y = Math.min(...values.map((p) => p.y)) - 26;
  const width = Math.max(...values.map((p) => p.x)) + w + 26 - x;
  const height = Math.max(...values.map((p) => p.y)) + h + 26 - y;
  return { points: auto, frames, w, h, x, y, width, height };
}

// An overview expands just the current subtree. The saved positions are local
// to their respective groups and cannot be mixed in one coordinate system.
export function expandedGraph(
  model: ProcessGraph,
  parent?: string,
  positions = new Map<string, Point>(),
): Projection {
  const members = projectGraph(model, parent).tiles.flatMap((t) => t.members);
  const blocks = members.map((b) => ({
    ...b,
    groupId: undefined,
    position: positions.get(b.id),
  }));
  return projectGraph({ groups: [], blocks, edges: model.edges });
}
