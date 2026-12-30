import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { Microscope, Plus, Snowflake, Trash2, Truck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uid, type Site } from "./model";
import {
  removeResource,
  resourceStatuses,
  vehicleTypes,
  vehicleDescriptions,
  type LabDevice,
  type ResourceStatus,
  type TeamKind,
  type TransportVehicle,
} from "./resources";
import { StorageHelp } from "./storage-help";
import "./plant-table.css";
import "./materials.css";
import { ObjectPreviews, useRowMarks } from "./assistant-preview";
import "./resource-inventory.css";

type Resource = TransportVehicle | LabDevice;
type Props = {
  site: Site;
  kind: TeamKind;
  destination?: import("./intake-summary").Finding["people"];
  onChange: (site: Site) => void;
};

function upsert<T extends Resource>(rows: T[] = [], item: T) {
  return rows.some((r) => r.id === item.id)
    ? rows.map((r) => (r.id === item.id ? item : r))
    : [...rows, item];
}

function StatusOptions() {
  return Object.entries(resourceStatuses).map(([id, label]) => (
    <option value={id} key={id}>
      {label}
    </option>
  ));
}

function ResourceDialog({
  site,
  kind,
  current,
  save,
  remove,
  cancel,
}: Pick<Props, "site" | "kind"> & {
  current?: Resource;
  save: (item: Resource) => void;
  remove: () => void;
  cancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirm, ask] = useState(false);
  const [error, fail] = useState("");
  const vehicle = current && "type" in current ? current : undefined;
  const [type, setType] = useState<TransportVehicle["type"]>(
    vehicle?.type ?? "forklift",
  );
  const fleet = kind === "Warehouse";
  const label = fleet ? "vehicle" : "device";
  const labs = site.assets.filter((a) => a.kind === "lab");
  const linked =
    current &&
    site.teams?.[kind]?.filter(
      (p) => p.skills.includes(current.id) || p.training?.includes(current.id),
    ).length;
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function submit(form: HTMLFormElement) {
    if (confirm) return;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const optional = (key: string) => {
      const raw = text(key).replace(",", ".");
      if (!raw) return undefined;
      return /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
    };
    const name = text("name");
    const rows = fleet ? site.vehicles : site.labDevices;
    if (!name) return fail("Enter a " + label + " name.");
    if (
      rows?.some(
        (r) =>
          r.id !== current?.id &&
          r.name.trim().toLowerCase() === name.toLowerCase(),
      )
    )
      return fail("This " + label + " name is already in use.");
    const base = {
      id: current?.id ?? uid(),
      name,
      status: text("status") as ResourceStatus,
    };
    if (!fleet) return save({ ...base, labId: text("labId") || undefined });
    const payloadKg = optional("payload");
    const speedKmh = optional("speed");
    if (
      payloadKg !== undefined &&
      !(payloadKg >= 0.01 && payloadKg <= 1_000_000)
    )
      return fail(
        "Enter a payload from 0.01 to 1,000,000 kg with up to two decimals.",
      );
    if (speedKmh !== undefined && !(speedKmh >= 0.01 && speedKmh <= 200))
      return fail(
        "Enter a speed from 0.01 to 200 km/h with up to two decimals.",
      );
    save({
      ...base,
      type,
      slots: Number(text("slots")),
      payloadKg,
      speedKmh,
      refrigerated: data.has("refrigerated"),
    });
  }

  return (
    <dialog
      className="sbm-dialog sbi-resource-dialog"
      aria-labelledby="resource-title"
      ref={ref}
      onCancel={cancel}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        <header>
          <h3 id="resource-title">
            {confirm ? "Remove" : current ? "Edit" : "Add"} {label}
          </h3>
          <button type="button" aria-label="Close" onClick={cancel}>
            <X size={19} />
          </button>
        </header>
        <div hidden={confirm}>
          <div className="sbm-fields">
            <label>
              {fleet ? "Vehicle name" : "Device name"}
              <input
                name="name"
                required
                maxLength={60}
                defaultValue={current?.name}
                placeholder={fleet ? "e.g. Forklift 01" : "e.g. Viscometer 01"}
              />
            </label>
            <div className="sbi-resource-pair">
              {fleet ? (
                <label>
                  Vehicle type
                  <select
                    name="type"
                    value={type}
                    onChange={(e) =>
                      setType(e.currentTarget.value as TransportVehicle["type"])
                    }
                  >
                    {Object.entries(vehicleTypes)
                      .filter(
                        ([id]) =>
                          Object.hasOwn(vehicleDescriptions, id) ||
                          id === vehicle?.type,
                      )
                      .map(([key, title]) => (
                        <option key={key} value={key}>
                          {title}
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                labs.length > 0 && (
                  <label>
                    Lab on map
                    <select
                      name="labId"
                      defaultValue={
                        current && "labId" in current ? current.labId : ""
                      }
                    >
                      <option value="">Unassigned</option>
                      {labs.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              )}
              <label>
                Status
                <select
                  name="status"
                  defaultValue={current?.status ?? "available"}
                >
                  <StatusOptions />
                </select>
              </label>
            </div>
            {fleet && (
              <>
                {type in vehicleDescriptions && (
                  <p className="sbt-note">
                    {
                      vehicleDescriptions[
                        type as keyof typeof vehicleDescriptions
                      ]
                    }
                  </p>
                )}
                <div className="sbi-resource-pair">
                  <label>
                    Pallet slots
                    <input
                      name="slots"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={200}
                      required
                      defaultValue={vehicle?.slots ?? 1}
                    />
                  </label>
                  <label>
                    Payload (kg)
                    <input
                      name="payload"
                      inputMode="decimal"
                      placeholder="Optional"
                      defaultValue={vehicle?.payloadKg}
                    />
                  </label>
                </div>
                <div className="sbi-resource-pair">
                  <label>
                    Speed (km/h)
                    <input
                      name="speed"
                      inputMode="decimal"
                      placeholder="Optional"
                      defaultValue={vehicle?.speedKmh}
                    />
                  </label>
                  <label className="sbi-refrigerated">
                    <input
                      name="refrigerated"
                      type="checkbox"
                      defaultChecked={vehicle?.refrigerated}
                    />
                    <Snowflake size={15} aria-hidden /> Refrigerated
                  </label>
                </div>
              </>
            )}
          </div>
        </div>
        {confirm && (
          <div className="sbm-fields">
            <p>
              Remove <strong>{current?.name}</strong> from the inventory?
            </p>
            {!!linked && (
              <p>
                This also clears linked skills, training and assignments for{" "}
                {linked} {linked === 1 ? "person" : "people"}.
              </p>
            )}
          </div>
        )}
        <footer>
          {confirm ? (
            <>
              <button type="button" onClick={() => ask(false)}>
                Back
              </button>
              <button type="button" className="sbm-delete" onClick={remove}>
                Confirm removal
              </button>
            </>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              {current && (
                <button
                  type="button"
                  className="sbm-delete"
                  onClick={() => ask(true)}
                >
                  <Trash2 size={16} /> Remove
                </button>
              )}
              <button type="submit" className="sbm-primary">
                Save
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}

export function ResourceInventory({
  site,
  kind,
  destination,
  onChange,
}: Props) {
  const [editing, edit] = useState<Resource | "new">();
  const fleet = kind === "Warehouse";
  const title = fleet ? "Transport vehicles" : "Lab equipment";
  const unit = fleet ? "vehicle" : "device";
  const rows: Resource[] = (fleet ? site.vehicles : site.labDevices) ?? [];
  const [opened, markOpened] = useState<typeof destination>();
  if (destination?.resourceId && destination !== opened) {
    markOpened(destination);
    edit(rows.find((row) => row.id === destination.resourceId));
  }
  const available = rows.filter((r) => r.status === "available").length;
  const labs = new Map(
    site.assets.filter((a) => a.kind === "lab").map((a) => [a.id, a.name]),
  );
  const detail = (row: Resource) =>
    "type" in row
      ? vehicleTypes[row.type]
      : (row.labId && labs.get(row.labId)) || "Unassigned";
  const columns: TableColumn<Resource>[] = [
    {
      id: "name",
      label: fleet ? "Vehicle" : "Device",
      kind: "text",
      read: (r) => r.name,
    },
    {
      id: "status",
      label: "Status",
      kind: "category",
      align: "left",
      read: (r) => resourceStatuses[r.status],
    },
    {
      id: "detail",
      label: fleet ? "Type" : "Lab on map",
      kind: "category",
      align: "left",
      read: detail,
    },
  ];
  if (fleet)
    columns.push(
      {
        id: "slots",
        label: "Pallet slots",
        kind: "number",
        read: (r) => ("type" in r ? String(r.slots) : null),
      },
      {
        id: "payload",
        label: "Payload",
        kind: "number",
        unit: "kg",
        read: (r) => ("type" in r ? (r.payloadKg?.toString() ?? null) : null),
      },
      {
        id: "speed",
        label: "Speed",
        kind: "number",
        unit: "km/h",
        read: (r) => ("type" in r ? (r.speedKmh?.toString() ?? null) : null),
      },
      {
        id: "cold",
        label: "Refrigerated",
        kind: "category",
        align: "left",
        read: (r) => ("type" in r && r.refrigerated ? "Yes" : "No"),
      },
    );
  const controls = usePortfolioTable(
    "factory-twin:inventory:" + kind,
    columns.filter((c) => c.id !== "speed" && c.id !== "cold").map((c) => c.id),
    "name",
    "ascending",
  );
  function save(item: Resource) {
    onChange(
      "type" in item
        ? { ...site, vehicles: upsert(site.vehicles, item) }
        : { ...site, labDevices: upsert(site.labDevices, item) },
    );
    edit(undefined);
  }
  const field = fleet ? "vehicle" : "device";
  const marks = useRowMarks(field);
  const Icon = fleet ? Truck : Microscope;
  const add = (
    <button
      type="button"
      disabled={rows.length >= 200}
      className="sbt-primary"
      onClick={() => edit("new")}
    >
      <Plus size={17} /> Add {unit}
    </button>
  );
  return (
    <>
      <ObjectPreviews field={field} />
      {rows.length ? (
        <header className="sbt-row sbi-resources">
          <div>
            <h2>{title}</h2>
            <StorageHelp
              label={available + " of " + rows.length + " available"}
            >
              Change status here without losing staff qualifications.{" "}
              {fleet
                ? "Apply the available fleet in Plan → Flow settings."
                : "Link devices to a lab on the map to include them in Plan → Flow settings."}
            </StorageHelp>
          </div>
          {add}
        </header>
      ) : (
        <div className="sbi-resource-empty">
          <Icon size={28} aria-hidden />
          <h2>{title}</h2>
          <p>
            {fleet
              ? "Track the capacity and availability of stackers, forklifts, vans, tugger trains and AGVs."
              : "Track each device’s availability and optionally link it to a lab on the map."}
          </p>
          {add}
        </div>
      )}
      {rows.length >= 200 && (
        <p role="status">Inventory limit reached · 200 {unit}s</p>
      )}
      {rows.length > 0 && (
        <div className="sbt-table sbm-table sbi-resource-table">
          <PortfolioTable
            controls={controls}
            columns={columns}
            rows={rows}
            pinned="name"
            groups={[[title, undefined]]}
            searchLabel={"Search " + unit + "s"}
            searchValues={(r) => columns.map((c) => c.read(r))}
            tableLabel={title}
            paginationLabel={unit + "s"}
            empty={"No " + unit + "s yet."}
            noMatches={"No " + unit + "s match your filters."}
            mobileSummary
            dense
            renderRow={(row, displayed, compact) => {
              const status = (
                <select
                  className="sbi-resource-status"
                  aria-label={"Status · " + row.name}
                  data-status={row.status}
                  value={row.status}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) =>
                    save({
                      ...row,
                      status: event.target.value as ResourceStatus,
                    })
                  }
                >
                  <StatusOptions />
                </select>
              );
              return (
                <tr key={row.id} onClick={() => edit(row)}>
                  {displayed.map((column) => {
                    if (column.id === "name")
                      return (
                        <td
                          key={column.id}
                          className={compact ? "sbm-summary" : "sbm-pinned"}
                        >
                          <div className="sbi-resource-cell">
                            <button
                              className="sbm-open"
                              data-mark={marks.get(row.id)?.tone}
                              title={marks.get(row.id)?.label}
                              type="button"
                              aria-label={row.name + " · Edit"}
                              onClick={(event) => {
                                event.stopPropagation();
                                edit(row);
                              }}
                            >
                              <strong>{row.name}</strong>
                              {compact && (
                                <small>
                                  {detail(row)}
                                  {"type" in row &&
                                    " · " +
                                      row.slots +
                                      (row.slots === 1 ? " slot" : " slots")}
                                </small>
                              )}
                            </button>
                            {compact && status}
                          </div>
                        </td>
                      );
                    const value = column.read(row);
                    return (
                      <td
                        key={column.id}
                        className={
                          column.align === "left" ? "sbm-text" : undefined
                        }
                      >
                        {column.id === "status"
                          ? status
                          : value === null
                            ? "—"
                            : column.unit
                              ? value + " " + column.unit
                              : value}
                      </td>
                    );
                  })}
                </tr>
              );
            }}
          />
        </div>
      )}
      {editing && (
        <ResourceDialog
          site={site}
          kind={kind}
          current={editing === "new" ? undefined : editing}
          cancel={() => edit(undefined)}
          save={save}
          remove={() => {
            if (editing !== "new")
              onChange(removeResource(site, kind, editing.id));
            edit(undefined);
          }}
        />
      )}
    </>
  );
}
