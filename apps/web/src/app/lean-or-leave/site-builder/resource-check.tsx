import {
  ChevronDown,
  FlaskConical,
  Truck,
  TriangleAlert,
  Link2,
} from "lucide-react";
import { useMemo } from "react";
import type { Site } from "./model";
import type { WeekOptions } from "./week-model";
import { useAssistantLocation } from "./assistant-preview";
import {
  effectiveDrivers,
  fleetSettings,
  stationSettings,
} from "./resource-capacity";
import {
  fleetLabel,
  resolveResources,
  resourceSources,
} from "./resource-sources";
import { teamCoverageNotes } from "./team-coverage";
import { inventoryIssue } from "./inventory-policy";
import "./resource-check.css";

type Props = {
  site: Site;
  options: WeekOptions;
  frozen?: boolean;
  onChange: (options: WeekOptions) => void;
  openPeople?: () => void;
  locate?: (id: string) => void;
};

export function ResourceCheck({
  site,
  options,
  frozen,
  onChange,
  openPeople,
  locate,
}: Props) {
  const {
    fleet,
    stations,
    fleetLinked,
    stationsLinked,
    differences,
    blocking,
  } = resourceSources(site, options, frozen);
  const notes = useMemo(() => teamCoverageNotes(site), [site]);
  const conflicts = useMemo(
    () =>
      (site.inventory ?? []).flatMap((policy) => {
        const message = inventoryIssue(site, policy);
        return message ? [{ ...policy, message }] : [];
      }),
    [site],
  );
  const showFleet = fleet || options.plantFleet;
  const showLab = stations || options.plantStations;
  const blocked = conflicts.length + blocking.length;
  const alerts = notes.length + differences.length;
  const size = fleetLabel(options.vehicles, options.vehicleSlots);
  const limit = options.labSlots + " per lab";
  const fleetText = fleetLinked && !fleet?.slots ? "Fleet unavailable" : size;
  const labText = stationsLinked && !stations?.slots ? "Check stations" : limit;
  const source = (linked: boolean) =>
    frozen ? "Locked" : linked ? "People" : "Plan";
  useAssistantLocation(
    [
      showFleet && `Fleet ${source(fleetLinked)} · ${fleetText}`,
      showFleet &&
        options.dynamicLogistics &&
        effectiveDrivers(options) + " drivers",
      showLab && `Lab ${source(stationsLinked)} · ${labText}`,
      blocked > 0 && "Run blocked",
      conflicts.length > 0 && `Storage conflicts ${conflicts.length}`,
      notes.length > 0 && `Coverage warnings ${notes.length}`,
      differences.length > 0 && `Capacity differences ${differences.length}`,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  if (!showFleet && !showLab && !blocked && !alerts) return null;
  return (
    <details className="ft-resources" data-alert={!!(blocked || alerts)}>
      <summary>
        <strong>
          {blocked || alerts ? (
            <TriangleAlert size={15} />
          ) : (
            <Link2 size={15} />
          )}
          {blocked ? "Resource conflict" : "Resources"}
        </strong>
        {showFleet && (
          <span>
            <Truck size={15} />
            {fleetText} · {source(fleetLinked)}
          </span>
        )}
        {showLab && (
          <span>
            <FlaskConical size={15} />
            {labText} · {source(stationsLinked)}
          </span>
        )}
        {!!(blocked || alerts) && (
          <b>
            {blocked
              ? "Run blocked"
              : alerts +
                (alerts === 1 ? " item to review" : " items to review")}
          </b>
        )}
        <ChevronDown size={16} />
      </summary>
      <div>
        {blocking.map((problem) => (
          <p key={problem}>{problem}</p>
        ))}
        {conflicts.map(({ locationId, materialId, message }) => (
          <p key={materialId}>
            {message}{" "}
            {locate && site.assets.some((a) => a.id === locationId) && (
              <button onClick={() => locate(locationId)}>Show on map</button>
            )}
          </p>
        ))}
        {[...differences, ...notes].map((line) => (
          <p key={line}>{line}</p>
        ))}
        {showFleet && (
          <section>
            <strong>Transport vehicles</strong>
            <span>
              {fleet
                ? fleet.available + " of " + fleet.total + " available"
                : "No inventory"}
              {fleet?.slots &&
                " · " +
                  fleet.slots +
                  (fleet.slots === 1 ? " slot each" : " slots each") +
                  (fleet.mixed ? " (smallest capacity)" : "")}
            </span>
            {!frozen &&
              (fleetLinked ? (
                <button
                  onClick={() =>
                    onChange(fleetSettings(options, options.vehicles))
                  }
                >
                  Use fixed fleet · {size}
                </button>
              ) : (
                fleet?.slots && (
                  <button
                    onClick={() =>
                      onChange(
                        resolveResources(site, {
                          ...options,
                          plantFleet: true,
                        }),
                      )
                    }
                  >
                    Follow plant fleet
                  </button>
                )
              ))}
          </section>
        )}
        {showLab && (
          <section>
            <strong>Lab equipment</strong>
            <span>
              {stations
                ? stations.available + " of " + stations.total + " available"
                : "No inventory"}
              {stations?.slots &&
                " · " +
                  stations.slots +
                  (stations.slots === 1
                    ? " station per lab"
                    : " stations per lab")}
            </span>
            {!frozen &&
              (stationsLinked ? (
                <button
                  onClick={() =>
                    onChange(stationSettings(options, options.labSlots))
                  }
                >
                  Use fixed stations · {limit}
                </button>
              ) : (
                stations?.slots && (
                  <button
                    onClick={() =>
                      onChange(
                        resolveResources(site, {
                          ...options,
                          plantStations: true,
                        }),
                      )
                    }
                  >
                    Follow lab equipment
                  </button>
                )
              ))}
          </section>
        )}
        {(showFleet || showLab) && (
          <footer>
            <span>
              {frozen
                ? "Unlock the week to refresh linked capacities."
                : "People updates linked capacities. Plan values stay fixed."}{" "}
              Drivers and shift assignments are separate.
            </span>
            {openPeople && <button onClick={openPeople}>Open People</button>}
          </footer>
        )}
      </div>
    </details>
  );
}
