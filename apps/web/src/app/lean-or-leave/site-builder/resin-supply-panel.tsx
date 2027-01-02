import { ChevronDown, Snowflake, Truck } from "lucide-react";
import { clock, duration } from "./batch-engine";
import { Field } from "./fields";
import { qty } from "./packaging";
import {
  WEEK,
  type ResinSupply,
  type WeekLot,
  type WeekOrder,
  type WeekRoute,
} from "./week-model";
import { resinMinutesLeft } from "./week-outtime";
import "./resin-supply.css";

export function ResinSupplyPanel({
  order,
  route,
  frozen,
  save,
}: {
  order: WeekOrder;
  route: WeekRoute;
  frozen?: boolean;
  save: (supply?: ResinSupply) => void;
}) {
  const { mixRecipe, material } = route.upper;
  const current = order.resinSupply;
  const supply = current ?? { advanceMinutes: 0, delayMinutes: 0 };
  function change(patch: Partial<ResinSupply>) {
    if (frozen) return;
    const next = { ...supply, ...patch };
    // On older routes, an explicit zero/zero trial enables pallet handling.
    save(
      !mixRecipe.filling || next.advanceMinutes || next.delayMinutes
        ? next
        : undefined,
    );
  }
  return (
    <details className="resin-supply-trial">
      <summary>
        <Snowflake size={16} />
        Film supply trial · {order.id}
        {current && <small>Custom settings</small>}
        <ChevronDown size={16} />
      </summary>
      <p>
        {mixRecipe.filling
          ? "Timed filling tracks thawing and transport for each pallet."
          : "Enable pallet supply to track thawing and transport for each pallet."}{" "}
        All pallets must reach the line before film production can start.
      </p>
      {frozen && <p>Unlock this week to change the trial.</p>}
      <fieldset disabled={frozen} data-process-fields={order.id}>
        {!mixRecipe.filling && (
          <label className="resin-supply-enable">
            <input
              type="checkbox"
              checked={!!current}
              onChange={(e) => save(e.target.checked ? supply : undefined)}
            />
            Use pallet supply
          </label>
        )}
        {(mixRecipe.filling || current) && (
          <>
            <div className="resin-supply-fields">
              <Field
                label="Earlier withdrawal"
                unit="min"
                min={0}
                max={WEEK}
                integer
                value={supply.advanceMinutes}
                save={(advanceMinutes) => change({ advanceMinutes })}
              />
              <Field
                label="Pickup delay"
                unit="min"
                min={0}
                max={WEEK}
                integer
                value={supply.delayMinutes}
                save={(delayMinutes) => change({ delayMinutes })}
              />
            </div>
            <p>
              Earlier withdrawal brings the request forward only when all film
              runs for the batch are booked. Pickup delay adds a wait after the
              request, before reserving a thawing slot or a vehicle.
            </p>
            <small>
              {material.name} · Thaw {duration(material.thaw * 60)} · Warm{" "}
              {duration(material.warm * 60)}
            </small>
          </>
        )}
        {current && (
          <button className="ft-back" type="button" onClick={() => save()}>
            Reset film supply trial
          </button>
        )}
      </fieldset>
    </details>
  );
}

function Milestone({ label, at }: { label: string; at?: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{at === undefined ? "–" : clock(at)}</dd>
    </div>
  );
}

export function FilmSupplyTrace({
  lot,
  route,
}: {
  lot: WeekLot;
  route: WeekRoute;
}) {
  const supply = lot.supply;
  if (!supply) return null;
  const { material, film } = route.upper;
  const delivered = lot.units.filter((u) => u.atFilm !== undefined).length;
  const late =
    supply.target !== undefined && lot.ready !== undefined
      ? lot.ready - supply.target
      : undefined;
  return (
    <section className="wtrace-box resin-supply" aria-label="Film supply">
      <h4>
        <Truck size={16} />
        Film supply · {film.name}
      </h4>
      <p>
        {delivered} of {lot.units.length}{" "}
        {lot.units.length === 1 ? "pallet" : "pallets"} at the line.{" "}
        {lot.filling?.heldAt !== undefined
          ? "Quality hold stops withdrawal."
          : lot.ready === undefined && lot.status === "expired"
            ? "Outtime expired before the batch was ready for film production."
            : late !== undefined && late > 0
              ? "Material reached the line " +
                duration(late) +
                " after the booking."
              : "Film production needs the full batch."}
      </p>
      <dl>
        <Milestone label="Film booking" at={supply.target} />
        <Milestone label="Planned request" at={supply.planned} />
        <Milestone label="Lab release" at={supply.reservedAt} />
        <Milestone label="Minimum cooling ends" at={supply.coldReady} />
        <Milestone label="Actual request" at={supply.requested} />
        <Milestone label="Ready at line" at={lot.ready} />
        <Milestone label="Film start" at={lot.filmStart} />
      </dl>
      <ul aria-label="Resin pallets">
        {lot.units.map((unit) => {
          // Early arrivals continue ageing while the rest of the batch
          // is in transit, or when the line itself is still occupied.
          const at = lot.filmStart ?? lot.end ?? WEEK;
          const left =
            lot.batchEnd === undefined
              ? undefined
              : resinMinutesLeft(lot, unit, material, at);
          const when =
            lot.filmStart !== undefined
              ? "film start"
              : lot.end !== undefined
                ? "stop · " + clock(at)
                : "week end · " + clock(at);
          return (
            <li key={unit.id}>
              <div>
                <b>
                  {unit.id} · {qty(unit.kg)} kg
                </b>
                {left !== undefined && (
                  <span data-expired={left === 0}>
                    Outtime left at {when} ·{" "}
                    {Number.isFinite(left) ? duration(left) : "No limit"}
                  </span>
                )}
              </div>
              <dl>
                <Milestone label="Thaw slot reserved" at={unit.thawReserved} />
                <Milestone label="Out of freezer" at={unit.exit} />
                <Milestone label="Thawing area" at={unit.arrived} />
                <Milestone label="Thawed" at={unit.thawed} />
                {material.warm > 0 && (
                  <Milestone label="Warmed" at={unit.warmed} />
                )}
                <Milestone label="Line pickup" at={unit.feedPickup} />
                <Milestone label="At line" at={unit.atFilm} />
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
