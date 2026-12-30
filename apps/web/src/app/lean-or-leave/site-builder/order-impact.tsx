import { useMemo, useState } from "react";
import type { Replay } from "./monte-carlo-engine";
import { observeTrial } from "./trial-diagnostics";
import { fmt, signed } from "./diagnostic-report";

const minute = (v?: number) => (v === undefined ? "—" : fmt(v));

export function OrderImpact({
  replay,
  focus,
}: {
  replay: Replay;
  focus?: string;
}) {
  const [query, filter] = useState("");
  const { orders, batches } = useMemo(() => {
    const a = observeTrial(replay.a),
      b = observeTrial(replay.b);
    const orders = [...a.orders.values()].map((x) => ({
      x,
      y: b.orders.get(x.id),
    }));
    const batches = [...a.batches.values()].map((x) => ({
      x,
      y: b.batches.get(x.id),
    }));
    return { orders, batches };
  }, [replay]);
  const match = (id: string) =>
    id.toLowerCase().includes(query.trim().toLowerCase());
  const list = orders.filter(({ x }) => match(x.id));
  const lots = batches
    .filter(({ x }) => match(x.id))
    .sort((a, b) => Number(b.x.id === focus) - Number(a.x.id === focus));
  return (
    <details className="dx-impact">
      <summary>Order changes · {orders.length} baseline orders</summary>
      <p>
        Baseline → variant. Times are minutes from the start of the run. A dash
        means no matching event. Open orders accrue overdue time through the
        cutoff. Orders due in warm-up are excluded.
      </p>
      <input
        type="search"
        aria-label="Filter orders and batches"
        placeholder="Find an order or batch"
        value={query}
        onChange={(e) => filter(e.target.value)}
      />
      <div className="dx-scroll">
        <table aria-label="Order changes">
          <thead>
            <tr>
              <th>Order</th>
              <th>Due</th>
              <th>Delivery</th>
              <th>In full</th>
              <th>Overdue · min</th>
              <th>Δ released m²</th>
            </tr>
          </thead>
          <tbody>
            {list.map(({ x, y }) => (
              <tr key={x.id}>
                <th scope="row">{x.id}</th>
                <td>
                  {fmt(x.due)}
                  {y && y.due !== x.due ? " → " + fmt(y.due) : ""}
                </td>
                <td>
                  {x.status} → {y?.status ?? "—"}
                </td>
                <td>
                  {minute(x.completion)} → {minute(y?.completion)}
                </td>
                <td>
                  {minute(x.delay)} → {minute(y?.delay)}
                </td>
                <td>{y ? signed(y.area - x.area) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p>No baseline order matches this filter.</p>}
      </div>
      <p>
        Batch sequence within the measurement window. The receiving time is the
        end of the last Lab task for that batch. Production tests may occur
        later.
      </p>
      <div className="dx-scroll">
        <table aria-label="Batch changes">
          <thead>
            <tr>
              <th>Batch</th>
              <th>Receiving Lab end</th>
              <th>Mixer · position</th>
              <th>Mixing start</th>
              <th>Released m²</th>
            </tr>
          </thead>
          <tbody>
            {lots.map(({ x, y }) => (
              <tr key={x.id} data-focus={x.id === focus}>
                <th scope="row">{x.id}</th>
                <td>
                  {minute(x.release)} → {minute(y?.release)}
                </td>
                <td>
                  {x.position !== undefined
                    ? x.machine + " · " + (x.position + 1)
                    : "—"}{" "}
                  →{" "}
                  {y?.position !== undefined
                    ? y.machine + " · " + (y.position + 1)
                    : "—"}
                </td>
                <td>
                  {minute(x.start)} → {minute(y?.start)}
                </td>
                <td>
                  {fmt(x.area)} → {minute(y?.area)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lots.length && <p>No baseline batch matches this filter.</p>}
      </div>
    </details>
  );
}
