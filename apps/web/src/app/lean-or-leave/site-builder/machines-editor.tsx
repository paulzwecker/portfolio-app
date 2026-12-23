import { useState } from "react";
import {
  ClipboardCheck,
  BookOpen,
  MapPin,
  Plus,
  Repeat2,
  Search,
} from "lucide-react";
import { ChangeoverEditor } from "./changeover-editor";
import { createAsset } from "./example";
import { contained, replaceAsset } from "./geometry";
import { Field } from "./fields";
import { assignQualification, positionMachine } from "./machines";
import {
  isMachine,
  machineKinds,
  names,
  units,
  type Asset,
  type MachineKind,
  type Site,
} from "./model";
import {
  asUse,
  outputLabel,
  qualificationGroups,
  recipeUseKey,
} from "./recipe-groups";
import { RecipeEditor } from "./recipe-editor";
import { icons } from "./symbols";
import "./inspector.css";
import "./machines.css";

type Props = {
  site: Site;
  onChange: (site: Site) => void;
  onLocate: (id: string) => void;
  machineId?: string;
  initialRecipe?: string;
  onSelect: (id: string) => void;
};
type Machine = Asset & { kind: MachineKind };

function NewMachine({
  site,
  add,
  cancel,
}: {
  site: Site;
  add: (a: Asset) => void;
  cancel: () => void;
}) {
  const [kind, choose] = useState<MachineKind>("mixer");
  const [name, rename] = useState(() => createAsset("mixer", site.assets).name);
  const [error, warn] = useState("");
  const taken = site.assets.some((a) => a.name === name.trim());
  return (
    <form
      className="sbma-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || taken) return;
        const asset = positionMachine(site, {
          ...createAsset(kind, site.assets),
          name: name.trim(),
        });
        if (asset) add(asset);
        else
          warn(
            "There is no room for this footprint. Enlarge the site or add the equipment on the plant map.",
          );
      }}
    >
      <h2>New equipment</h2>
      <label className="sbi-field">
        Equipment type
        <select
          value={kind}
          onChange={(e) => {
            const next = e.currentTarget.value as MachineKind;
            if (name === createAsset(kind, site.assets).name)
              rename(createAsset(next, site.assets).name);
            choose(next);
            warn("");
          }}
        >
          {machineKinds.map((k) => (
            <option key={k} value={k}>
              {names[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="sbi-field">
        Equipment name
        <span className="sbi-control">
          <input
            value={name}
            onChange={(e) => rename(e.target.value)}
            maxLength={60}
            required
            aria-invalid={taken}
          />
        </span>
      </label>
      {taken && <span role="alert">This name is taken.</span>}
      {error && <span role="alert">{error}</span>}
      <p>
        The plant map will use the first available space. You can move the
        equipment later.
      </p>
      <div className="sbi-row">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button
          className="sbma-primary"
          type="submit"
          disabled={!name.trim() || taken}
        >
          Add
        </button>
      </div>
    </form>
  );
}

function Qualifications({
  site,
  machine,
  onChange,
  rework = false,
}: Pick<Props, "site" | "onChange"> & { machine: Machine; rework?: boolean }) {
  const field = rework ? "rework" : "machines";
  if (!rework && site.recipeVersion === 6 && machine.kind !== "rewinder") {
    const groups = qualificationGroups(site, machine);
    const count = groups.filter((g) =>
      g.some((u) => u.step.machines.includes(machine.id)),
    ).length;
    return (
      <details className="sbma-qualifications">
        <summary>
          <ClipboardCheck size={18} /> Approved materials · {count}
        </summary>
        {!groups.length && (
          <p>
            Start by adding an operation with an output material under
            “Processes”.
          </p>
        )}
        <div className="sbma-options">
          {groups.map((g) => {
            const active = g.filter((u) =>
              u.step.machines.includes(machine.id),
            ).length;
            return (
              <label key={recipeUseKey(asUse(g[0]))}>
                <input
                  type="checkbox"
                  checked={active === g.length}
                  ref={(el) => {
                    if (el) el.indeterminate = active > 0 && active < g.length;
                  }}
                  onChange={(e) => {
                    const checked = e.currentTarget.checked;
                    onChange(
                      g.reduce(
                        (state, { product, step }) =>
                          assignQualification(
                            state,
                            machine.id,
                            product.id,
                            step.id,
                            "machines",
                            checked,
                          ),
                        site,
                      ),
                    );
                  }}
                />
                <span>
                  {outputLabel(site, g[0].step)}
                  {g.length > 1 && (
                    <small>
                      {active}/{g.length} Operations
                    </small>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        {!!groups.length && (
          <p>
            This choice applies to every operation for this material. Clearing
            it removes custom recipes and supply approvals. Adjust individual
            routes under “Processes”.
          </p>
        )}
      </details>
    );
  }
  const choices = site.products
    .map((product) => ({
      product,
      steps: product.steps.filter((s) =>
        rework ? s.kind !== "mixer" : s.kind === machine.kind,
      ),
    }))
    .filter(({ steps }) => steps.length);
  if (!choices.length)
    return (
      <p>
        Under “Processes”, add a suitable operation for {names[machine.kind]} .
      </p>
    );
  return (
    <>
      {choices.map(({ product, steps }) => (
        <div className="sbma-product" key={product.id}>
          <strong>{product.name}</strong>
          <div>
            {steps.map((step) => (
              <label key={step.id}>
                <input
                  type="checkbox"
                  checked={step[field].includes(machine.id)}
                  aria-label={
                    (rework ? "Rework · " : "") +
                    product.name +
                    " · " +
                    step.name
                  }
                  onChange={(e) =>
                    onChange(
                      assignQualification(
                        site,
                        machine.id,
                        product.id,
                        step.id,
                        field,
                        e.currentTarget.checked,
                      ),
                    )
                  }
                />
                {step.name}
              </label>
            ))}
          </div>
        </div>
      ))}
      {!rework && (
        <p>
          Clearing the selection removes the custom recipe and supply approvals
          for this operation. Approve new supply routes under “Processes”.
        </p>
      )}
    </>
  );
}

function MachineDetails({
  site,
  machine,
  onChange,
  onLocate,
  initialRecipe,
}: Props & { machine: Machine }) {
  const Icon = icons[machine.kind];
  const edit = (patch: Partial<Asset>) =>
    onChange(replaceAsset(site, machine, { ...machine, ...patch }));
  const mixer = machine.kind === "mixer";
  const hall = site.assets.find(
    (a) => a.kind === "hall" && contained(machine, a),
  );
  const reworkCount = site.products
    .flatMap((p) => p.steps)
    .filter((s) => s.rework.includes(machine.id)).length;
  return (
    <div className="sbma-grid">
      <section className="sbma-wide">
        <div className="sbma-heading">
          <Icon size={28} />
          <div>
            <h2>
              {names[machine.kind]} · {machine.name}
            </h2>
            <p>
              {hall?.name ?? "Open space"} · {machine.width} × {machine.height}{" "}
              m
            </p>
          </div>
          <button className="sbma-map" onClick={() => onLocate(machine.id)}>
            <MapPin size={16} /> Go to map
          </button>
        </div>
        <div className="sbma-fields">
          <Field
            label="Equipment name"
            value={machine.name}
            taken={site.assets
              .filter((a) => a.id !== machine.id)
              .map((a) => a.name)}
            saveText={(name) => edit({ name })}
          />
          <Field
            label={
              mixer
                ? site.recipeVersion === 6
                  ? "Maximum batch size"
                  : "Usable quantity per batch"
                : "Rated speed"
            }
            value={machine.capacity}
            min={0.01}
            max={1000000}
            unit={units[machine.kind]}
            save={(capacity) => edit({ capacity })}
          />
          <Field
            label="people"
            min={1}
            max={30}
            value={machine.crew}
            integer
            save={(crew) => edit({ crew })}
          />
        </div>
      </section>
      <section className="sbma-wide">
        {site.recipeVersion === 6 ? (
          machine.kind !== "rewinder" && (
            <Qualifications site={site} machine={machine} onChange={onChange} />
          )
        ) : site.products.length > 6 ? (
          <details className="sbma-qualifications">
            <summary>
              <ClipboardCheck size={18} /> Approved products ·{" "}
              {
                site.products.filter((p) =>
                  p.steps.some((s) => s.machines.includes(machine.id)),
                ).length
              }
            </summary>
            <Qualifications site={site} machine={machine} onChange={onChange} />
          </details>
        ) : (
          <>
            <h3>
              <ClipboardCheck size={18} /> Approved products
            </h3>
            <Qualifications site={site} machine={machine} onChange={onChange} />
          </>
        )}
        {!mixer && (
          <details open={machine.kind === "rewinder"}>
            <summary>Rework · {reworkCount}</summary>
            <Qualifications
              site={site}
              machine={machine}
              onChange={onChange}
              rework
            />
          </details>
        )}
      </section>
      <section>
        <h3>
          <BookOpen size={18} /> Recipes & bills of materials{" "}
          {site.recipeVersion === 6 && (
            <span className="sbma-count">{machine.recipes?.length ?? 0}</span>
          )}
        </h3>
        <RecipeEditor
          initialRecipe={initialRecipe}
          site={site}
          asset={machine}
          onChange={(recipes) => edit({ recipes })}
        />
      </section>
      <section>
        <h3>
          <Repeat2 size={18} /> Changeover matrix
        </h3>
        <ChangeoverEditor site={site} asset={machine} onChange={edit} />
      </section>
    </div>
  );
}

export function MachinesEditor(props: Props) {
  const { site, onChange } = props;
  const machines = site.assets.filter(isMachine);
  const id = props.machineId ?? machines.find((m) => m.changeovers?.length)?.id;
  const [query, filter] = useState("");
  const [creating, create] = useState(false);
  const machine = machines.find((m) => m.id === id) ?? machines[0];
  const matches = machines.filter((m) =>
    (names[m.kind] + " " + m.name)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function pick(id: string) {
    props.onSelect(id);
    create(false);
  }
  return (
    <div className="sbma-editor sbi-pane">
      <aside>
        <div className="sbma-heading">
          <h2>Equipment · {machines.length}</h2>
          <button
            className="sbma-primary"
            type="button"
            onClick={() => create(true)}
            disabled={creating}
          >
            <Plus size={16} />
            Add equipment
          </button>
        </div>
        {machines.length > 0 && (
          <>
            <label className="sbi-control">
              <Search size={16} />
              <input
                aria-label="Search equipment"
                placeholder="Search equipment"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
            <label className="sbi-field">
              <select
                aria-label="Select equipment"
                value={machine?.id}
                onChange={(e) => pick(e.currentTarget.value)}
                disabled={creating}
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · {names[m.kind]}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="sbma-list">
          {matches.map((m) => {
            const Icon = icons[m.kind];
            return (
              <button
                key={m.id}
                aria-label={m.name}
                aria-pressed={!creating && m === machine}
                onClick={() => pick(m.id)}
              >
                <Icon size={18} />
                <strong>{m.name}</strong>
                <span>{names[m.kind]}</span>
              </button>
            );
          })}
          {!matches.length && query && <p>No matching equipment.</p>}
        </div>
      </aside>
      <div className="sbma-content" key={creating ? "new" : machine?.id}>
        {creating ? (
          <NewMachine
            site={site}
            cancel={() => create(false)}
            add={(asset) => {
              onChange({ ...site, assets: [...site.assets, asset] });
              filter("");
              pick(asset.id);
            }}
          />
        ) : machine ? (
          <MachineDetails {...props} machine={machine} />
        ) : (
          <p>Add the first machine to your plant.</p>
        )}
      </div>
    </div>
  );
}
