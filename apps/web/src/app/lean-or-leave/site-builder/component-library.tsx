"use client";

import { useMemo, useState } from "react";
import {
  Boxes,
  ArrowUpRight,
  FlaskConical,
  PanelTopClose,
  PanelTopOpen,
  PanelLeftClose,
  Component,
  Database,
  Factory,
  Layers,
  Link2,
  Plus,
  Search,
} from "lucide-react";
import {
  COMPONENT_DRAG,
  arrivalVariant,
  basicBlock,
  componentCatalog,
  type ComponentSection,
} from "./component-catalog";
import type { ArrivalVariant } from "./arrival-module";
import type { Product, Site } from "./model";
import type { ProcessGraph, ProcessKind } from "./process-v7";
import { kinds } from "./v7-editor-canvas";
import {
  plantWorkflows,
  workflowIds,
  type PlantWorkflow,
} from "./support-workflows";
import { supportSettings } from "./support";
import "./component-library.css";

export { COMPONENT_DRAG };

function basicSection(): ComponentSection {
  return {
    name: "Building blocks",
    items: (Object.keys(kinds) as ProcessKind[]).map((icon) => {
      const [name, , detail] = kinds[icon];
      return { name, detail, icon, part: () => basicBlock(icon, name) };
    }),
  };
}
const icons = {
  group: Layers,
  equipment: Factory,
  pattern: Component,
  data: Database,
};

type Props = {
  site: Site;
  shared?: boolean;
  product?: Product;
  onLink?: (id: string) => void;
  onArrivals?: (variant: ArrivalVariant) => void;
  model: ProcessGraph;
  onInsert: (part: ProcessGraph) => void;
  onClose: () => void;
  onWorkflow?: (key: PlantWorkflow) => void;
};

export function ComponentLibrary({
  site,
  product,
  model,
  onInsert,
  onLink,
  onArrivals,
  onClose,
  onWorkflow,
  shared,
}: Props) {
  const [browse, setBrowse] = useState(false);
  const linked = !!onLink;
  const sections = useMemo(() => {
    const categories = [
      basicSection(),
      ...componentCatalog(site, product, model),
    ];
    if (linked) {
      const entries: ComponentSection = {
        name: "Shared processes",
        items: (site.processComponents ?? []).map((def) => ({
          name: def.name,
          detail: "Linked · " + def.graph.blocks.length + " steps",
          icon: "group",
          sharedId: def.id,
          part: () => def.graph,
        })),
      };
      if (!entries.items.some((item) => item.name === "Receiving"))
        entries.items.push({
          name: "Receiving",
          detail: "Linked example · Check, release and store",
          icon: "group",
          sharedId: "",
          part: () => ({ groups: [], blocks: [], edges: [] }),
        });
      entries.items.push({
        name: "Truck arrivals",
        detail:
          "Example · 3 trucks, 2 docks, 5 storage slots · Adds sample materials, putaway and lab checks",
        icon: "group",
        arrivals: true,
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      entries.items.push({
        name: "One-slot receiving",
        detail:
          "Example · 3 pallets, 1 slot, 1 shared forklift · Adds sample materials and repeated trips",
        icon: "group",
        arrivals: "one-slot",
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      entries.items.push({
        name: "Receiving to production",
        detail:
          "Example · 2 deliveries, 1 dock, 2 slots · Supply a 1200 kg mixing order",
        icon: "group",
        arrivals: "demand",
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      entries.items.push({
        name: "Competing orders",
        detail:
          "Example · Two 800 kg orders share four pallets and two staging slots",
        icon: "group",
        arrivals: "competing",
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      entries.items.push({
        name: "Material preparation",
        detail:
          "Example · Preheat resin during inspection, weigh 405 kg and return 195 kg",
        icon: "group",
        arrivals: "preparation",
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      entries.items.push({
        name: "Staged mixing",
        detail:
          "Example · Weigh separately, share one operator between two mixers and test a corrective dose",
        icon: "group",
        arrivals: "mixing",
        part: () => ({ groups: [], blocks: [], edges: [] }),
      });
      categories.splice(2, 0, entries);
    }
    return categories;
  }, [site, product, model, linked]);
  const [query, search] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const results = sections
    .map((section) => {
      if (!searching) return section;
      const items = section.items.filter((item) => {
        const text = [section.name, item.icon, item.name, item.detail]
          .join(" ")
          .toLowerCase();
        return terms.every((term) => text.includes(term));
      });
      return { ...section, items };
    })
    .filter((section) => section.items.length || (!searching && section.hint));
  const workflows = onWorkflow
    ? workflowIds.filter((id) => {
        const { name, hint } = plantWorkflows[id];
        const label = ("Plant workflows " + name + " " + hint).toLowerCase();
        return terms.every((term) => label.includes(term));
      })
    : [];
  const count = results.reduce(
    (sum, section) => sum + section.items.length,
    workflows.length,
  );
  const settings = supportSettings(site);
  const description = shared
    ? "Adding a step opens a shared draft for review."
    : onLink
      ? onWorkflow
        ? "Open a plant workflow or drag a component into the product."
        : "Click or drag to add. Shared processes stay linked."
      : "Click or drag to add a copy.";
  return (
    <aside
      className="component-library"
      data-browse={browse}
      aria-label="Component library"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          if (query) search("");
          else if (browse) setBrowse(false);
          else onClose();
        }
      }}
    >
      <div className="cl-head">
        <strong>
          <span>
            <Boxes size={17} /> Component library
          </span>
          <button
            type="button"
            className="cl-browse"
            onClick={() => setBrowse(!browse)}
            aria-expanded={browse}
          >
            {browse ? <PanelTopClose /> : <PanelTopOpen />}{" "}
            {browse ? "Compact" : "Browse"}
          </button>
          <button
            type="button"
            className="sb-panel-toggle"
            aria-label="Close component library"
            onClick={onClose}
          >
            <PanelLeftClose size={18} aria-hidden />
          </button>
        </strong>
        <p>{description}</p>
        <div className="cl-search">
          <Search size={15} />
          <input
            type="search"
            aria-label="Search components"
            value={query}
            placeholder="Search components"
            onChange={(e) => search(e.target.value)}
          />
        </div>
      </div>
      <div className="cl-results" key={query}>
        {searching && (
          <p role="status">
            {count
              ? count + (count === 1 ? " match" : " matches")
              : "No matches. Try a block or equipment name."}
          </p>
        )}
        {onWorkflow && workflows.length > 0 && (
          <details className="cl-workflows" open>
            <summary>
              Plant workflows
              <span>{workflows.length}</span>
            </summary>
            <div className="cl-items" data-simple="true">
              {workflows.map((id) => {
                const { name, hint } = plantWorkflows[id];
                const section = settings[id];
                const enabled =
                  settings.enabled &&
                  (!("enabled" in section) || section.enabled);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={"Open plant workflow · " + name}
                    title={hint + (enabled ? " · Active" : " · Off")}
                    onClick={() => {
                      setBrowse(false);
                      onWorkflow(id);
                    }}
                  >
                    <ArrowUpRight size={15} />
                    <span>
                      {name}
                      {!enabled && " · Off"}
                    </span>
                  </button>
                );
              })}
            </div>
          </details>
        )}
        {results.map((section) => (
          <Category
            key={section.name}
            section={section}
            simple={section.name === sections[0].name}
            searching={searching}
            onArrivals={(variant) => {
              setBrowse(false);
              onArrivals?.(variant);
            }}
            onLink={
              onLink &&
              ((id) => {
                setBrowse(false);
                onLink(id);
              })
            }
            onInsert={(part) => {
              setBrowse(false);
              onInsert(part);
            }}
          />
        ))}
      </div>
    </aside>
  );
}

// Keep hundreds of saved components out of the DOM until their section opens.
function Category({
  section,
  simple,
  searching,
  onLink,
  onArrivals,
  onInsert,
}: {
  section: ComponentSection;
  simple: boolean;
  searching: boolean;
  onInsert: Props["onInsert"];
  onLink?: Props["onLink"];
  onArrivals?: Props["onArrivals"];
}) {
  const { name, hint, items: matches } = section;
  const [open, setOpen] = useState(
    simple ||
      searching ||
      name === "Shared processes" ||
      name === "Material & testing",
  );
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {name}
        <span>{matches.length}</span>
      </summary>
      {open && hint && <p>{hint}</p>}
      {open && !!matches.length && (
        <div className="cl-items" data-simple={simple}>
          {matches.map(
            ({ icon, name, detail, part, sharedId, arrivals }, index) => {
              const variant = arrivalVariant(arrivals);
              const Icon =
                name === "Laboratory test" &&
                section.name === "Material & testing"
                  ? FlaskConical
                  : sharedId !== undefined
                    ? Link2
                    : icon === "data" ||
                        icon === "group" ||
                        icon === "equipment" ||
                        icon === "pattern"
                      ? icons[icon]
                      : kinds[icon][1];
              return (
                <button
                  key={index}
                  type="button"
                  draggable
                  title={name + " · " + detail}
                  aria-label={"Add " + name + " · " + detail}
                  onClick={() =>
                    variant !== undefined
                      ? onArrivals?.(variant)
                      : sharedId !== undefined
                        ? onLink?.(sharedId)
                        : onInsert(part())
                  }
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData(
                      COMPONENT_DRAG,
                      JSON.stringify(
                        arrivals
                          ? { arrivals }
                          : sharedId !== undefined
                            ? { sharedId }
                            : part(),
                      ),
                    );
                  }}
                >
                  <Icon size={16} />
                  <span>
                    {name}
                    {!simple && <small>{detail}</small>}
                  </span>
                  {!simple && <Plus size={14} />}
                </button>
              );
            },
          )}
        </div>
      )}
    </details>
  );
}
