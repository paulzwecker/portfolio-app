import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  SquareKanban,
  Boxes,
  PanelRightClose,
  Layers3,
} from "lucide-react";
import { Field } from "./fields";
import type { Asset, StorageRole, UseScope, Site } from "./model";
import { layoutFor, storageConditions } from "./storage-layout";
import { sameScope, usageAt } from "./storage-uses";
import { StorageHelp } from "./storage-help";

import {
  describeScope,
  type RackSelection,
  selectedSlot,
  selectionSlots,
} from "./rack-selection";
export { describeScope } from "./rack-selection";

export const roles: Record<StorageRole, string> = {
  random: "Storage",
  inbound: "Delivery",
  outbound: "Pickup",
  kanban: "Kanban",
};
export const roleIcons = {
  random: Boxes,
  inbound: ArrowDownToLine,
  outbound: ArrowUpFromLine,
  kanban: SquareKanban,
};

const scopeKey = (x: UseScope) => [x.bay, x.level, x.slot].join("-");
type Props = {
  site: Site;
  a: Asset;
  selection: RackSelection;
  toggle: (x: UseScope) => void;
  clear: () => void;
  showSelection: () => void;
  select: (x: UseScope) => void;
  close: () => void;
};

function AddressBook({
  a,
  selection,
  toggle,
  select,
}: Pick<Props, "a" | "selection" | "toggle" | "select">) {
  const scope = selection[0] ?? {};
  const count = selectionSlots(a, selection);
  const l = layoutFor(a);
  const [draft, set] = useState({
    bay: scope.bay ?? 1,
    level: scope.level ?? 1,
    slot: scope.slot ?? 1,
  });
  const bay = Math.min(draft.bay, l.bays),
    level = Math.min(draft.level, l.levels),
    slot = Math.min(draft.slot, l.slots);
  const address = { bay, level, slot };
  return (
    <div className="srk-direct">
      <div className="srk-address">
        <Field
          label="Bay"
          value={bay}
          min={1}
          max={l.bays}
          integer
          save={(n) => set({ ...draft, bay: n })}
        />
        <Field
          label="Level"
          value={level}
          min={1}
          max={l.levels}
          integer
          save={(n) => set({ ...draft, level: n })}
        />
        <Field
          label="Slot"
          value={slot}
          min={1}
          max={l.slots}
          integer
          save={(n) => set({ ...draft, slot: n })}
        />
      </div>
      {([{ bay }, { level }, { bay, level }] as UseScope[]).map((x) => (
        <button
          type="button"
          key={scopeKey(x)}
          aria-pressed={selection.length === 1 && sameScope(scope, x)}
          onClick={() => select(x)}
        >
          {describeScope(x)}
        </button>
      ))}
      <button type="button" onClick={() => select(address)}>
        Only {describeScope(address)}
      </button>
      {count > 500 && selection.length === 1 && !scope.slot ? (
        <small>
          Select a smaller area or clear this selection to toggle individual
          slots.
        </small>
      ) : (
        <button type="button" onClick={() => toggle(address)}>
          {selectedSlot(selection, address)
            ? "Remove from selection"
            : "Add to selection"}
        </button>
      )}
    </div>
  );
}

export function RackPicker({
  site,
  a,
  selection,
  select,
  toggle,
  clear,
  showSelection,
  close,
}: Props) {
  const scope = selection.length === 1 ? selection[0] : {};
  const count = selectionSlots(a, selection);
  const l = layoutFor(a);
  const sections = new Map<string, UseScope>();
  for (const { bay, level, slot } of [
    ...(a.storage?.uses ?? []),
    ...(a.storage?.overrides ?? []),
  ])
    sections.set(scopeKey({ bay, level, slot }), { bay, level, slot });
  const grid =
    l.bays * l.levels * l.slots <= 500 &&
    l.bays * l.slots <= 50 &&
    l.levels <= 40;
  const column = Math.max(68, l.slots * 36 + 10);
  const root = usageAt(a);
  const noScope =
    selection.length === 1 &&
    scope.bay === undefined &&
    scope.level === undefined;
  return (
    <section className="srk-picker" aria-label="Rack front view">
      <header>
        <Layers3 size={18} />
        <strong>{a.name}</strong>
        <span>Front view</span>
        <button
          type="button"
          aria-label="Close rack view"
          className="sb-panel-toggle"
          onClick={close}
        >
          <PanelRightClose size={18} />
        </button>
      </header>
      <div className="srk-pick-body">
        <div className="srk-all">
          <button
            type="button"
            onClick={() => select({})}
            aria-pressed={noScope}
          >
            Entire rack
          </button>
          <span role="status">
            {count} of {a.capacity} selected
          </span>
          <button
            type="button"
            aria-label="Clear selection"
            disabled={!count}
            onClick={clear}
          >
            Clear
          </button>
        </div>
        {grid ? (
          <div className="srk-grid-scroll">
            <div
              className="srk-grid"
              style={{
                gridTemplateColumns:
                  "42px repeat(" + l.bays + ", minmax(" + column + "px, 1fr))",
              }}
            >
              <span aria-hidden="true" />
              {Array.from({ length: l.bays }, (_, b) => (
                <button
                  type="button"
                  key={b}
                  aria-pressed={sameScope(scope, { bay: b + 1 })}
                  onClick={() => select({ bay: b + 1 })}
                >
                  Bay {b + 1}
                </button>
              ))}
              {Array.from({ length: l.levels }, (_, r) => l.levels - r).map(
                (level) => (
                  <div className="srk-level" key={level}>
                    <button
                      type="button"
                      aria-label={"Level " + level}
                      title={"Entire level " + level}
                      aria-pressed={sameScope(scope, { level })}
                      onClick={() => select({ level })}
                    >
                      L{level}
                    </button>
                    {Array.from({ length: l.bays }, (_, b) => b + 1).map(
                      (bay) => (
                        <div className="srk-cells" key={bay}>
                          {Array.from({ length: l.slots }, (_, s) => {
                            const x = { bay, level, slot: s + 1 };
                            const current = selectedSlot(selection, x);
                            const { role, place } = usageAt(a, x);
                            const machine = site.assets.find(
                              (m) => m.id === place.machineId,
                            );
                            const details = [
                              roles[role],
                              machine?.name ??
                                (role !== "random" ? "Shared" : ""),
                              place.material,
                              storageConditions(site, a, x).temperatureC +
                                " °C",
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            const Icon = roleIcons[role];
                            const name =
                              "Bay " +
                              bay +
                              ", level " +
                              level +
                              ", slot " +
                              x.slot;
                            return (
                              <button
                                type="button"
                                key={s}
                                onClick={() => toggle(x)}
                                aria-pressed={current}
                                aria-label={name}
                                data-role={role}
                                title={name + " · " + details}
                                data-custom={sections.has(scopeKey(x))}
                              >
                                {role === "random" ? s + 1 : <Icon size={15} />}
                              </button>
                            );
                          })}
                        </div>
                      ),
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        ) : (
          <AddressBook
            a={a}
            selection={selection}
            select={select}
            toggle={toggle}
          />
        )}
        {count > 0 && (
          <button type="button" className="srk-edit" onClick={showSelection}>
            Edit {count} {count === 1 ? "slot" : "slots"}
          </button>
        )}
        {scope.bay && scope.level && (
          <button
            type="button"
            className="srk-row-button"
            aria-pressed={!scope.slot}
            onClick={() => select({ bay: scope.bay, level: scope.level })}
          >
            Select row · Bay {scope.bay} · Level {scope.level}
          </button>
        )}
        <div className="srk-role-key">
          {(["inbound", "outbound", "kanban"] as const).map((role) => {
            const Icon = roleIcons[role];
            return (
              <span key={role} data-role={role}>
                <Icon size={14} />
                {roles[role]}
              </span>
            );
          })}
        </div>
        <StorageHelp label="Select an area">
          Choose a rack, bay or level to start a selection. Tap any slot to add
          or remove it. Clear starts an empty selection. The most specific
          assignment wins. Settings for a whole level take priority over bay
          defaults.
        </StorageHelp>
        {(sections.size > 0 ||
          root.role !== "random" ||
          root.place.materialId) && (
          <div className="srk-list">
            <strong>Assignments & overrides</strong>
            {[
              ...(root.role !== "random" || root.place.materialId ? [{}] : []),
              ...sections.values(),
            ].map((x: UseScope) => {
              const use = usageAt(a, x);
              const m = site.assets.find((v) => v.id === use.place.machineId);
              const own = sameScope(use, x);
              const condition = a.storage?.overrides?.find((o) =>
                sameScope(o, x),
              );
              const Icon = roleIcons[use.role];
              return (
                <button
                  type="button"
                  key={scopeKey(x)}
                  onClick={() => select(x)}
                  aria-pressed={selection.length === 1 && sameScope(x, scope)}
                >
                  <span data-role={use.role}>
                    <Icon size={15} />
                  </span>
                  <span>
                    {describeScope(x)}
                    <small>
                      {[
                        own && roles[use.role],
                        own &&
                          (m?.name ?? (use.role !== "random" ? "Shared" : "")),
                        own && use.place.material,
                        condition?.temperatureC !== undefined &&
                          condition.temperatureC + " °C",
                        condition?.allowed && "Properties",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
