import { useMemo, useState } from "react";
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  FlaskConical,
  MapPin,
  PackageOpen,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import { exampleSite } from "./example";
import type { Site } from "./model";
import { Field } from "./fields";
import { batchRoutes, type BatchRoute } from "./batch-routes";
import {
  type BatchOptions,
  type BatchResult,
  clock,
  defaultsFor,
  duration,
  fillingTrials,
  simulateBatch,
} from "./batch-engine";
import { drumPacking, mouldPacking, qty } from "./packaging";
import { BatchReplay } from "./batch-replay";
import "./batch-simulation.css";

type Props = {
  initialBatch?: { productId: string; machineId?: string };
  site: Site;
  onProcess: (productId?: string) => void;
  onLocate: (id: string) => void;
};
export function BatchSimulation({
  initialBatch,
  site,
  onProcess,
  onLocate,
}: Props) {
  const [demo, preview] = useState(false);
  const [example] = useState(exampleSite);
  const source = demo ? example : site;
  const [productId, chooseProduct] = useState(initialBatch?.productId ?? "");
  const [routeId, chooseRoute] = useState("");
  const product =
    source.products.find((p) => p.id === productId) ?? source.products[0];
  const { routes, deliveries, issues } = useMemo(
    () =>
      product
        ? batchRoutes(source, product)
        : {
            routes: [],
            deliveries: [],
            issues: ["First add a product with a mixer and a film line."],
          },
    [source, product],
  );
  const route =
    routes.find((r) => r.id === routeId) ??
    (!demo && productId === initialBatch?.productId
      ? routes.find(
          (r) =>
            r.mixer.id === initialBatch?.machineId ||
            r.film.id === initialBatch?.machineId,
        )
      : undefined) ??
    routes[0];
  function toggle() {
    preview(!demo);
    chooseProduct("");
    chooseRoute("");
  }
  return (
    <div className="bsim">
      <div className="bsim-body">
        {demo && (
          <div className="bsim-note">
            Example view · Your plant stays unchanged.
            <button onClick={toggle}>Back to plant</button>
          </div>
        )}
        <header className="bsim-head">
          <div>
            <small>{source.name} · Single batch</small>
            <h2>Simulation</h2>
          </div>
          {product && (
            <label>
              Product
              <select
                aria-label="Simulate product"
                value={product.id}
                onChange={(e) => {
                  chooseProduct(e.target.value);
                  chooseRoute("");
                }}
              >
                {source.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {route && (
            <label>
              Operation and route
              <select
                aria-label="Operation and route"
                value={route.id}
                onChange={(e) => chooseRoute(e.target.value)}
              >
                {routes.map((r, i) => (
                  <option value={r.id} key={r.id}>
                    {r.filmStep.name} · {r.mixer.name} → {r.film.name}
                    {routes.length > 1 ? " · " + (i + 1) : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        {route ? (
          <Experiment
            key={JSON.stringify([
              demo,
              route.id,
              route.outbound.capacity,
              route.mixRecipe.packaging,
              route.mixRecipe.filling,
              route.material.container,
              route.material.packVariants,
            ])}
            site={source}
            route={route}
            onLocate={demo ? undefined : onLocate}
          />
        ) : deliveries.length ? (
          <div className="bsim-panel bsim-empty">
            <PackageOpen size={25} />
            <h3>Direct sales in the production week</h3>
            <p>
              Once the lab releases this resin, it goes from the freezer to
              shipping. In the production week, select a batch under “Orders” to
              trace its route to handoff.
            </p>
          </div>
        ) : (
          <div className="bsim-panel bsim-empty">
            <TriangleAlert size={25} />
            <h3>No runnable route</h3>
            <p>
              The first run needs a continuous resin flow from the mixer through
              pickup and the freezer{" "}
              {product?.shippingId
                ? "to shipping."
                : "through the thawing area to the film line."}
            </p>
            <ul>
              {issues.slice(0, 6).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
            {!demo && (
              <button onClick={() => onProcess(product?.id)}>
                Open processes <ArrowRight size={16} />
              </button>
            )}
            <button onClick={toggle}>
              {demo ? "Back to plant" : "Try the Comet example"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

type Visit = { route: BatchRoute; onLocate?: Props["onLocate"] };
const status = {
  complete: "Complete",
  rejected: "On hold",
  blocked: "Blocked",
  expired: "Outtime exceeded",
};
const stamp = (t?: number) => (t === undefined ? "–" : clock(t));
const mins = (v: number) => qty(Math.round(v * 100) / 100) + " min";

function Experiment({
  route: original,
  onLocate,
  site,
}: Visit & { site: Site }) {
  const standard = useMemo(() => defaultsFor(original), [original]);
  const base = useMemo(() => simulateBatch(original), [original]);
  const trials = useMemo(() => fillingTrials(site, original), [site, original]);
  const [choice, choose] = useState<string>();
  const selected = useMemo(
    () =>
      trials.find((t) => t.container === choice) ??
      trials.find((t) => t.current),
    [trials, choice],
  );
  const route = selected?.route ?? original;
  const filling = route.mixRecipe.filling;
  const [opt, set] = useState(standard);
  const [drums, setDrums] = useState(
    standard.packaging?.kind === "drums" ? standard.packaging : drumPacking,
  );
  const [moulds, setMoulds] = useState(
    standard.packaging?.kind === "moulds" ? standard.packaging : mouldPacking,
  );
  const run = useMemo(() => simulateBatch(route, opt), [route, opt]);
  function change(patch: Partial<BatchOptions>) {
    if (patch.packaging?.kind === "drums") setDrums(patch.packaging);
    if (patch.packaging?.kind === "moulds") setMoulds(patch.packaging);
    set((prev) => ({ ...prev, ...patch }));
  }
  function preset(params: Partial<BatchOptions>) {
    choose(undefined);
    set({ ...standard, ...params });
    setDrums(
      standard.packaging?.kind === "drums" ? standard.packaging : drumPacking,
    );
    setMoulds(
      standard.packaging?.kind === "moulds" ? standard.packaging : mouldPacking,
    );
  }
  const occupied = route.outbound.place?.occupied ?? 0;
  const needed = occupied + base.packing.slots;
  const capacity =
    needed !== standard.slots
      ? needed
      : Math.min(1_000_000, standard.slots + 1);
  const presets: [string, Partial<BatchOptions>][] = [
    ["Plant default", {}],
    [capacity + (capacity === 1 ? " slot" : " slots"), { slots: capacity }],
    ["Whole lot", { split: false }],
    ...(route.sample
      ? [["Lab +21 h", { labWait: 1260 }] as [string, Partial<BatchOptions>]]
      : []),
  ];
  const key = JSON.stringify([opt, selected?.container]);
  const pack = opt.packaging;
  return (
    <>
      <div className="bsim-quick" role="group" aria-label="Choose experiment">
        {presets.map(([label, params]) => (
          <button
            key={label}
            aria-pressed={
              route === original &&
              JSON.stringify({ ...standard, ...params }) === JSON.stringify(opt)
            }
            onClick={() => preset(params)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="bsim-layout">
        <aside className="bsim-panel bsim-options">
          <h3>
            <PackageOpen size={18} />
            Filling <span>{qty(route.kg)} kg</span>
          </h3>
          {filling ? (
            trials.length > 1 && (
              <label className="bsim-verdict">
                Output pack · {route.material.name}
                <select
                  aria-label="Output pack for this trial"
                  value={selected?.container}
                  onChange={(e) => {
                    const next = trials.find(
                      (t) => t.container === e.target.value,
                    )!;
                    choose(next.container);
                    if (opt.slots === route.outbound.capacity)
                      change({ slots: next.route.outbound.capacity });
                  }}
                >
                  {trials.map((t) => (
                    <option key={t.container} value={t.container}>
                      {t.container}
                      {t.current ? " · Recipe" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )
          ) : (
            <div className="bsim-kinds">
              <button
                aria-pressed={!pack}
                onClick={() => change({ packaging: undefined })}
              >
                Individual
              </button>
              <button
                aria-pressed={pack?.kind === "drums"}
                onClick={() => change({ packaging: drums })}
              >
                Drums
              </button>
              <button
                aria-pressed={pack?.kind === "moulds"}
                onClick={() => change({ packaging: moulds })}
              >
                Moulds
              </button>
            </div>
          )}
          {pack?.kind === "drums" && (
            <div className="bsim-pair">
              <Field
                label="Per drum"
                unit="kg"
                value={pack.kgPerDrum}
                min={0.01}
                max={1_000_000}
                save={(kgPerDrum) =>
                  change({ packaging: { ...pack, kgPerDrum } })
                }
              />
              <Field
                label="Drums per pallet"
                integer
                value={pack.drumsPerPallet}
                min={1}
                max={1_000_000}
                save={(drumsPerPallet) =>
                  change({ packaging: { ...pack, drumsPerPallet } })
                }
              />
            </div>
          )}
          {pack?.kind === "moulds" && (
            <Field
              label="Net per crate"
              unit="kg"
              value={pack.kgPerBox}
              min={0.01}
              max={1_000_000}
              save={(kgPerBox) => change({ packaging: { ...pack, kgPerBox } })}
            />
          )}
          <div className="bsim-packed">
            <strong>
              {pack
                ? run.packing.summary
                : (selected?.container ?? route.material.container) +
                  " · " +
                  run.packing.summary}
            </strong>
            <p>{run.packing.detail}</p>
            {filling && (
              <p>
                {filling.minutesPerContainer} min per container ·{" "}
                {filling.minutesPerSlot} min per load unit. The last partial
                container takes the same time.
              </p>
            )}
            <Slots
              run={run}
              free={opt.slots - occupied}
              name={route.outbound.name}
            />
          </div>
          <details
            className="bsim-settings"
            open={typeof window !== "undefined" && window.innerWidth > 820}
          >
            <summary>
              <SlidersHorizontal size={16} />
              Experiment settings <ChevronDown size={16} />
            </summary>
            <section>
              <div className="bsim-pair">
                <Field
                  label={route.outbound.name + " · slots"}
                  value={opt.slots}
                  min={Math.max(1, occupied)}
                  max={1_000_000}
                  integer
                  save={(slots) => change({ slots })}
                />
                <Field
                  label="Return trip"
                  unit="min"
                  value={opt.returnMinutes}
                  min={0}
                  max={1_000_000}
                  save={(returnMinutes) => change({ returnMinutes })}
                />
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={opt.split}
                  onChange={(e) => change({ split: e.target.checked })}
                />
                Allow partial pickup
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={opt.vehicleSlots !== undefined}
                  onChange={(e) =>
                    change({ vehicleSlots: e.target.checked ? 2 : undefined })
                  }
                />
                Limit pickup vehicle capacity
              </label>
              {opt.vehicleSlots !== undefined && (
                <Field
                  label="Vehicle slots"
                  min={1}
                  max={1_000_000}
                  integer
                  value={opt.vehicleSlots}
                  save={(vehicleSlots) => change({ vehicleSlots })}
                />
              )}
              <Field
                label="Time in freezer"
                unit="min"
                value={opt.coldMinutes}
                min={0}
                max={1_000_000}
                save={(coldMinutes) => change({ coldMinutes })}
              />
              {route.sample && (
                <>
                  <Field
                    label="Wait per test"
                    unit="min"
                    value={opt.labWait}
                    min={0}
                    max={1_000_000}
                    save={(labWait) => change({ labWait })}
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={opt.earlyPlanning}
                      onChange={(e) =>
                        change({ earlyPlanning: e.target.checked })
                      }
                    />
                    Schedule test on notification
                  </label>
                  <label className="bsim-verdict">
                    Lab result
                    <select
                      value={opt.verdict}
                      onChange={(e) =>
                        change({
                          verdict: e.target.value as BatchOptions["verdict"],
                        })
                      }
                    >
                      <option value="pass">Release</option>
                      <option value="repeat">Resample, then release</option>
                      <option value="reject">Hold lot</option>
                    </select>
                  </label>
                </>
              )}
            </section>
          </details>
          <p className="bsim-hint">
            Changes apply only to this experiment.{" "}
            {filling
              ? "Edit pack sizes in Materials and filling times in the mixer recipe."
              : "Set the default filling method in the mixing recipe under “Equipment”."}
          </p>
        </aside>
        <div className="bsim-right">
          <Outcome base={base} run={run} route={route} opt={opt} />
          <PackagingTable
            route={route}
            opt={opt}
            trials={trials}
            variants={[undefined, drums, moulds]}
          />
          <BatchReplay key={key} run={run} route={route} />
          <Details route={route} run={run} onLocate={onLocate} />
        </div>
      </div>
    </>
  );
}

function Slots({
  run,
  free,
  name,
}: {
  run: BatchResult;
  free: number;
  name: string;
}) {
  const count = run.packing.slots;
  return (
    <div className="bsim-slots">
      <div aria-hidden="true">
        {Array.from({ length: Math.min(16, Math.max(free, count)) }, (_, i) => (
          <i
            key={i}
            data-state={i >= free ? "over" : i >= count ? "open" : "full"}
          />
        ))}
        {Math.max(free, count) > 16 ? "…" : null}
      </div>
      <span>
        {name} · {qty(count)} {run.filled ? "load units" : "required"} ·{" "}
        {qty(free)} free slots
      </span>
    </div>
  );
}

function insight(route: BatchRoute, opt: BatchOptions, run: BatchResult) {
  if (run.status !== "complete") return run.reason;
  if (run.labHold > 0)
    return (
      "Lab release determines the start. The resin waits " +
      duration(run.labHold) +
      " at " +
      (run.filled ? route.freezer.name : route.film.name) +
      "."
    );
  if (run.filled && run.trips > 1) {
    const first = run.filled[0].pickup!;
    const last = run.filled.at(-1)!.ready;
    return (
      "The first load leaves at " +
      clock(first) +
      ", " +
      duration(last - first) +
      " before packing ends. The vehicle collects ready loads on each return."
    );
  }
  if (run.trips > 1) {
    const slots = run.packing.slots + (route.outbound.place?.occupied ?? 0);
    if (
      opt.vehicleSlots !== undefined &&
      opt.vehicleSlots < run.packing.slots &&
      opt.vehicleSlots <= opt.slots - (route.outbound.place?.occupied ?? 0)
    ) {
      return (
        "Vehicle capacity limits pickup to " +
        opt.vehicleSlots +
        (opt.vehicleSlots === 1 ? " slot" : " slots") +
        " per trip. Extra floor space alone will not shorten transport time here."
      );
    }
    const alt = simulateBatch(route, { ...opt, slots });
    if (alt.status === "complete") {
      const gain = run.filmStart! - alt.filmStart!;
      return (
        "With " +
        slots +
        " slots at " +
        route.outbound.name +
        (alt.trips === 1
          ? " one trip is enough. "
          : " are " + alt.trips + " trips needed. ") +
        (gain > 0
          ? route.film.name + " could start " + mins(gain) + " earlier."
          : "Film production starts at the same time.")
      );
    }
  }
  return (
    "The whole lot fits in one trip. " +
    (run.labEnd !== undefined && run.ready! > run.labEnd
      ? "The lab finishes " +
        duration(run.ready! - run.labEnd) +
        " before the material is ready."
      : "The material route determines when film production starts.")
  );
}

function Outcome({
  base,
  run,
  route,
  opt,
}: {
  base: BatchResult;
  run: BatchResult;
  route: BatchRoute;
  opt: BatchOptions;
}) {
  const done = run.status === "complete";
  const delta =
    run.filmStart !== undefined && base.filmStart !== undefined
      ? run.filmStart - base.filmStart
      : undefined;
  const diff =
    delta === undefined
      ? ""
      : delta === 0
        ? "Same as plant default"
        : mins(Math.abs(delta)) + (delta < 0 ? " earlier" : " later");
  return (
    <section className="bsim-result" aria-label="Result" aria-live="polite">
      <div className="bsim-stats">
        <div>
          <small>
            {done
              ? "Film start · " + route.film.name
              : "Stop · " +
                clock(run.status === "rejected" ? run.labEnd! : run.end)}
          </small>
          <b>{done ? stamp(run.filmStart) : status[run.status]}</b>
          <span>
            {done ? diff || "Cannot run plant default" : "No finished film"}
            {done && !!delta && <> · Baseline {stamp(base.filmStart)}</>}
          </span>
        </div>
        <div>
          <small>Pickup trips</small>
          <b>{run.trips}</b>
          <span>{duration(run.pickupWait)} Waiting time</span>
        </div>
        <div>
          <small>{done ? "Outtime left at start" : "End of run"}</small>
          <b>{done ? duration(run.remainingAtStart!) : clock(run.end)}</b>
          <span>
            {done ? "of " + duration(run.limit) : "after " + duration(run.end)}
          </span>
        </div>
      </div>
      <div className="bsim-reason" data-stop={!done}>
        {done ? <Boxes size={17} /> : <TriangleAlert size={17} />}
        <span>{insight(route, opt, run)}</span>
      </div>
    </section>
  );
}

function Details({ route: r, run, onLocate }: Visit & { run: BatchResult }) {
  const stations = [
    r.mixer,
    r.outbound,
    r.freezer,
    r.thaw,
    r.film,
    ...(r.lab ? [r.lab] : []),
  ];
  return (
    <details className="bsim-panel bsim-model">
      <summary>
        <FlaskConical size={17} />
        Model assumptions and material balance <ChevronDown size={16} />
      </summary>
      <p>
        <b>
          {r.material.name} · {qty(r.kg)} kg
        </b>{" "}
        from “{r.mixRecipe.name}“. {qty(run.usedKg)} kg for “{r.filmRecipe.name}
        ” consumed. {qty(run.remainingKg)} kg remain in the lot
        {run.usedKg > 0
          ? " and are reserved for " + r.film.name + " reserved"
          : ""}
        .
      </p>
      <p>
        The run starts Monday at 06:00.{" "}
        {r.mixRecipe.filling
          ? "Outtime starts at the end of mixing, before filling."
          : "Outtime starts after all mixing phases, including cleaning."}{" "}
        The container with the longest time outside cold storage sets the limit.
        The clock pauses in the freezer.
      </p>
      <p>
        One pallet, crate or standard container occupies one slot. Free pickup
        slots and any vehicle limit determine the load on the way to the
        freezer. From there, the whole lot moves to the thawing area together.{" "}
        {r.mixRecipe.filling
          ? "With partial pickup enabled, each load reserves a slot as filling starts and releases it on departure. The vehicle takes ready loads without waiting for a full trip. Filling can continue in parallel. Cleaning follows the last pickup. A lab hold stops new pickups. Loads already in transit reach the freezer and remain on hold."
          : "The mixer stays occupied until the last departure."}{" "}
        Both the freezer ({r.freezer.capacity} slots) and the thawing area (
        {r.thaw.capacity}) must fit the whole lot.
      </p>
      <p>
        Handoff {duration(r.unload)} · Put away {duration(r.inbound)} · Retrieve{" "}
        {duration(r.outboundMinutes)} · Thaw {duration(r.material.thaw * 60)} ·
        Preheat {duration(r.material.warm * 60)} · Stage material{" "}
        {duration(r.feed)}. Where times are missing, storage and retrieval each
        take 60 minutes. Other missing times default to zero.
      </p>
      <p>
        {r.sample
          ? r.mixRecipe.filling
            ? "Sampling starts when mixing ends. Only a passing result allows the lot to leave the freezer."
            : "At handoff, a retained sample stays at the mixer. Sample preparation and any retest run alongside the material route. Film production starts only after a passing result."
          : "The mixing step has no test plan. This run requires no lab release."}
      </p>
      <p>
        This models one batch through the first film order with one pickup
        vehicle. It assumes other materials, staff and equipment are available.
        It excludes competing lots, shift changes, random failures and annual
        forecasts.
      </p>
      {onLocate && (
        <div>
          {stations.map((a) => (
            <button key={a.id} onClick={() => onLocate(a.id)}>
              <MapPin size={14} />
              {a.name}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}

function PackagingTable({
  route,
  opt,
  variants,
  trials,
}: {
  route: BatchRoute;
  opt: BatchOptions;
  variants: BatchOptions["packaging"][];
  trials: ReturnType<typeof fillingTrials>;
}) {
  const timed = !!route.mixRecipe.filling;
  if (timed && trials.length < 2) return null;
  return (
    <details className="bsim-panel bsim-compare">
      <summary>
        <Boxes size={17} />
        Compare filling methods <ChevronDown size={16} />
      </summary>
      <p>
        {timed
          ? "Each material pack uses the same recipe times and transport settings. Pickup, freezer and thawing space are checked for each carrier."
          : "All three runs use the same transport times, slots and lab conditions. Only packaging changes."}{" "}
        The presets above reset the inputs.
      </p>
      <table>
        <thead>
          <tr>
            <th>Filling</th>
            <th>{timed ? "Mixer free" : "Slots"}</th>
            <th>Trips</th>
            <th>Film production starts</th>
          </tr>
        </thead>
        <tbody>
          {timed
            ? trials.map((t) => {
                const r = simulateBatch(t.route, {
                  ...opt,
                  slots:
                    opt.slots === route.outbound.capacity
                      ? t.route.outbound.capacity
                      : opt.slots,
                });
                return (
                  <tr key={t.container} data-current={route === t.route}>
                    <th scope="row">
                      {t.container}
                      <small>{r.packing.summary}</small>
                    </th>
                    <td>{stamp(r.mixerFree)}</td>
                    <td>{r.trips}</td>
                    <td>
                      {r.status === "complete"
                        ? stamp(r.filmStart)
                        : status[r.status]}
                    </td>
                  </tr>
                );
              })
            : variants.map((packaging) => {
                const r = simulateBatch(route, { ...opt, packaging });
                return (
                  <tr
                    key={packaging?.kind ?? "single"}
                    data-current={opt.packaging?.kind === packaging?.kind}
                  >
                    <th scope="row">
                      {packaging
                        ? r.packing.summary
                        : route.material.container + " · individual"}
                      <small>
                        {packaging?.kind === "drums"
                          ? qty(packaging.kgPerDrum) +
                            " kg/drum · " +
                            packaging.drumsPerPallet +
                            " per pallet"
                          : packaging?.kind === "moulds"
                            ? qty(packaging.kgPerBox) + " kg/crate"
                            : qty(route.material.quantity) + " kg/container"}
                      </small>
                    </th>
                    <td>{qty(r.packing.slots)}</td>
                    <td>{r.trips}</td>
                    <td>
                      {r.status === "complete"
                        ? stamp(r.filmStart)
                        : status[r.status]}
                    </td>
                  </tr>
                );
              })}
        </tbody>
      </table>
    </details>
  );
}
