import { useRef, useState } from "react";
import { Copy, Layers, Link2, Trash2 } from "lucide-react";
import { endpointNames, type groupRemoval } from "./group-actions";
import { linkBlocks, outputs } from "./process-ports";
import type { ProcessGraph, ProcessGroup } from "./process-v7";

type Review = ReturnType<typeof groupRemoval>;
type Props = {
  model: ProcessGraph;
  group: ProcessGroup;
  review: Review;
  copy: (linked: boolean) => void;
  canLink: boolean;
  remove: () => void;
  ungroup: () => void;
  change: (graph: ProcessGraph) => void;
};

export function GroupControls({
  model,
  group,
  review,
  copy,
  canLink,
  remove,
  ungroup,
  change,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { part, crossing, reasons, sharedUses } = review;
  const uses = part.groups.filter((g) => g.shared);
  const names = endpointNames(model);
  return (
    <>
      <div className="ve-group-actions">
        <button type="button" className="ve-button" onClick={() => copy(false)}>
          <Copy /> Duplicate group
        </button>
        {canLink && (
          <button
            type="button"
            className="ve-button"
            onClick={() => copy(true)}
          >
            <Link2 /> Linked copy
          </button>
        )}
        {!group.shared && (
          <button
            type="button"
            className="ve-button"
            onClick={ungroup}
            disabled={!!review.ungroupIssue}
            title={review.ungroupIssue}
          >
            <Layers /> Ungroup
          </button>
        )}
        <button
          type="button"
          className="ve-danger"
          onClick={() => dialog.current?.showModal()}
        >
          <Trash2 /> {group.shared ? "Remove this use" : "Delete group"}
        </button>
      </div>
      {review.ungroupIssue && !group.shared && <p>{review.ungroupIssue}</p>}
      <p>
        Duplicates are independent.{" "}
        {canLink &&
          (group.shared
            ? "Linked copies share the same steps."
            : "A linked copy shares these steps with the original through the library.")}{" "}
        Copies start without external connections or delivery assignments.
      </p>
      <GroupInterfaces
        model={model}
        review={review}
        names={names}
        change={change}
      />
      <dialog
        ref={dialog}
        className="ve-dialog"
        aria-label="Review group removal"
      >
        <form method="dialog">
          <div className="ve-heading">
            <strong>
              {group.shared ? "Remove this use" : "Delete group"} · {group.name}
            </strong>
          </div>
          <p>
            Removes {part.blocks.length} blocks, {part.groups.length - 1} nested
            groups and {part.edges.length} internal connections. The remaining
            steps will not be reconnected.
          </p>
          {part.groups.length > 1 && (
            <p>
              {part.groups
                .filter((g) => g.id !== group.id)
                .map((g) => g.name)
                .join(" · ")}
            </p>
          )}
          {uses.length > 0 && (
            <p>
              Removes {uses.length} linked{" "}
              {uses.length === 1 ? "instance" : "instances"} from this product.
              Library definitions and all other uses stay intact.
            </p>
          )}
          {sharedUses > 0 && (
            <p>
              Applying this shared edit will affect {sharedUses} linked uses.
            </p>
          )}
          <strong>External connections removed · {crossing.length}</strong>
          {crossing.length > 0 && (
            <ul className="ve-connections">
              {crossing.map((e, i) => (
                <li key={i}>
                  {names.get(e.from)} → {names.get(e.to)}
                </li>
              ))}
            </ul>
          )}
          {reasons.map((reason) => (
            <p role="alert" key={reason}>
              {reason}
            </p>
          ))}
          <div className="ve-actions">
            <button type="submit" className="ve-button">
              Cancel
            </button>
            <button
              type="button"
              className="ve-danger"
              disabled={reasons.length > 0}
              onClick={() => {
                dialog.current?.close();
                remove();
              }}
            >
              <Trash2 />{" "}
              {group.shared
                ? "Remove linked instance"
                : "Delete group and contents"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function GroupInterfaces({
  model,
  review,
  names,
  change,
}: {
  model: ProcessGraph;
  review: Review;
  names: Map<string, string>;
  change: Props["change"];
}) {
  const [incoming, setIncoming] = useState(true);
  const [from, source] = useState("");
  const [to, target] = useState("");
  const [port, choose] = useState("");
  const members = new Set(review.part.blocks.map((b) => b.id));
  const inside = review.part.blocks;
  const outside = model.blocks.filter((b) => !members.has(b.id));
  const sources = incoming ? outside : inside;
  const destinations = incoming ? inside : outside;
  const block = sources.find((b) => b.id === from);
  const ports = block ? outputs(model, block) : [];
  const selected = ports.length === 1 ? ports[0].id : port;
  const next =
    block && destinations.some((b) => b.id === to) && selected
      ? linkBlocks(model, block, to, selected)
      : undefined;
  const connections = review.crossing;
  return (
    <details className="ve-box" aria-label="Group interfaces">
      <summary>Group interfaces · {connections.length}</summary>
      {connections.map((e, i) => (
        <section key={i}>
          <b>
            {members.has(e.from) ? "Output" : "Input"} ·{" "}
            {e.name ?? e.kind ?? "Workflow"}
          </b>
          {names.get(e.from)} → {names.get(e.to)}
        </section>
      ))}
      <section>
        {outside.length && inside.length ? (
          <>
            <label>
              Direction
              <select
                value={incoming ? "input" : "output"}
                onChange={(e) => {
                  setIncoming(e.target.value === "input");
                  source("");
                  target("");
                  choose("");
                }}
              >
                <option value="input">Into this group</option>
                <option value="output">Out of this group</option>
              </select>
            </label>
            <label>
              Source step
              <select
                value={from}
                onChange={(e) => {
                  source(e.target.value);
                  choose("");
                }}
              >
                <option value="">Select source</option>
                {sources.map((b) => (
                  <option key={b.id} value={b.id}>
                    {names.get(b.id)}
                  </option>
                ))}
              </select>
            </label>
            {block && ports.length !== 1 && (
              <label>
                Source output
                <select value={port} onChange={(e) => choose(e.target.value)}>
                  <option value="">
                    {ports.length ? "Select output" : "Connect a result first"}
                  </option>
                  {ports.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Destination step
              <select value={to} onChange={(e) => target(e.target.value)}>
                <option value="">Select destination</option>
                {destinations.map((b) => (
                  <option key={b.id} value={b.id}>
                    {names.get(b.id)}
                  </option>
                ))}
              </select>
            </label>
            {typeof next === "string" && <p role="alert">{next}</p>}
            {next && typeof next !== "string" && (
              <p>
                {names.get(from)} → {names.get(to)} ·{" "}
                {next.edges.at(-1)?.kind ?? "Workflow"}
              </p>
            )}
            <button
              type="button"
              className="ve-button"
              disabled={!next || typeof next === "string"}
              onClick={() => {
                if (next && typeof next !== "string") {
                  change(next);
                  target("");
                }
              }}
            >
              <Link2 /> Add connection
            </button>
          </>
        ) : (
          <p>Add steps inside and outside this group to connect them.</p>
        )}
      </section>
    </details>
  );
}
