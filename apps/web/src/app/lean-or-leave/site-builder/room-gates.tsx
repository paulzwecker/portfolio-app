import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { DoorOpen, PencilLine, Plus, Trash2, X } from "lucide-react";
import { Field, Group, display } from "./fields";
import { uid, type Asset, type RoomGate } from "./model";
import { StorageHelp } from "./storage-help";
import {
  centreM,
  createGate,
  fitGate,
  gateWalls,
  validGates,
  wallLength,
} from "./room-gate-geometry";
import "./room-gates.css";

type Editor = { roomId: string; gateId?: string; drawing?: boolean };
const GateContext = createContext<{
  editor?: Editor;
  show: (editor?: Editor) => void;
}>({ show: () => {} });
export const useGateEditor = () => useContext(GateContext);

export function GateEditorProvider({
  children,
  selected,
}: {
  children: ReactNode;
  selected?: string;
}) {
  const [editor, show] = useState<Editor>();
  if (editor && editor.roomId !== selected) show(undefined);
  useEffect(() => {
    if (!editor?.drawing) return;
    function cancel(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      show((current) => current && { ...current, drawing: false });
    }
    document.addEventListener("keydown", cancel, true);
    return () => document.removeEventListener("keydown", cancel, true);
  }, [editor]);
  return (
    <GateContext.Provider value={{ editor, show }}>
      {children}
    </GateContext.Provider>
  );
}

const wallNames = { N: "Top", E: "Right", S: "Bottom", W: "Left" };

export function RoomGates({
  asset: a,
  edit,
}: {
  asset: Asset;
  edit: (patch: Partial<Asset>) => void;
}) {
  const { editor, show } = useGateEditor();
  const open = editor?.roomId === a.id;
  const [notice, explain] = useState("");
  const gates = a.gates ?? [];
  const active = gates.find((g) => g.id === editor?.gateId) ?? gates[0];
  const length = active ? wallLength(a, active.side) : 0;
  const available = !!createGate(a, "");
  function select(gateId?: string, drawing = false) {
    explain("");
    show({ roomId: a.id, gateId, drawing });
  }
  function change(patch: Partial<RoomGate>) {
    const next = gates.map((g) =>
      g.id === active.id ? { ...g, ...patch } : g,
    );
    if (!validGates({ ...a, gates: next })) {
      explain("Keep the full opening on the wall and clear of other gates.");
      return;
    }
    explain("");
    edit({ gates: next });
  }
  return (
    <Group
      icon={DoorOpen}
      label="Gates"
      count={gates.length}
      expanded={open}
      toggle={(expanded) => {
        if (!expanded && open) show(undefined);
        else if (expanded && !open) select(active?.id);
      }}
    >
      <div className="sbi-pair">
        <button
          type="button"
          className="sbi-add"
          aria-pressed={!!editor?.drawing}
          disabled={!available}
          onClick={() => select(active?.id, !editor?.drawing)}
        >
          {editor?.drawing ? (
            <>
              <X size={15} />
              Cancel
            </>
          ) : (
            <>
              <PencilLine size={15} />
              Draw gate
            </>
          )}
        </button>
        <button
          type="button"
          className="sbi-gate-add"
          disabled={!available}
          onClick={() => {
            const gate = createGate(a, uid());
            if (!gate) return;
            edit({ gates: [...gates, gate] });
            select(gate.id);
          }}
        >
          <Plus size={15} />
          Add gate
        </button>
      </div>
      {!available && <p role="status">No free space for another gate.</p>}
      {editor?.drawing ? (
        <p className="sbi-gate-draw" role="status">
          Tap a room wall or drag along it to place the gate.
        </p>
      ) : (
        <>
          <StorageHelp label="Gate placement">
            Draw a gate on the map or add one on the first free wall. Drag a
            gate to move it. Centre position is measured from the left on
            horizontal walls and from the top on vertical walls.
          </StorageHelp>
          {active && (
            <div className="sbi-gate-fields" key={active.id}>
              {gates.length > 1 && (
                <label className="sbi-field">
                  Selected gate
                  <select
                    aria-label="Selected gate"
                    value={active.id}
                    onChange={(event) => select(event.target.value)}
                  >
                    {gates.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} · {wallNames[g.side]} · {display(g.widthM)} m
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="sbi-pair">
                <Field
                  label="Gate name"
                  value={active.name}
                  taken={gates
                    .filter((g) => g.id !== active.id)
                    .map((g) => g.name.trim())}
                  saveText={(name) => change({ name })}
                />
                <label className="sbi-field">
                  Wall
                  <select
                    aria-label="Wall"
                    value={active.side}
                    onChange={(event) => {
                      const side = event.target.value as RoomGate["side"];
                      const next = fitGate(
                        a,
                        active,
                        side,
                        (wallLength(a, side) * active.offset) / 100,
                      );
                      if (next) change(next);
                      else
                        explain(
                          "No space on that wall. Reduce the gate width or move another gate first.",
                        );
                    }}
                  >
                    {gateWalls.map((side) => (
                      <option key={side} value={side}>
                        {wallNames[side]}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="Centre position"
                  unit="m"
                  value={centreM(a, active)}
                  min={active.widthM / 2}
                  max={length - active.widthM / 2}
                  save={(m) => change({ offset: (m / length) * 100 })}
                />
                <Field
                  label="Gate width"
                  unit="m"
                  value={active.widthM}
                  min={0.1}
                  max={length}
                  save={(widthM) => change({ widthM })}
                />
              </div>
              {notice && <p role="alert">{notice}</p>}
              <button
                type="button"
                className="sbi-danger"
                onClick={() => {
                  const remaining = gates.filter((g) => g.id !== active.id);
                  edit({ gates: remaining.length ? remaining : undefined });
                  select(remaining[0]?.id);
                }}
              >
                <Trash2 size={15} />
                Remove gate
              </button>
            </div>
          )}
        </>
      )}
    </Group>
  );
}
