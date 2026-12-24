"use client";

import { useMemo, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Component,
  Factory,
  Layers,
  Link2,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  COMPONENT_DRAG,
  basicBlock,
  componentCatalog,
  type ComponentSection,
} from "./component-catalog";
import type { Product, Site } from "./model";
import type { ProcessGraph, ProcessKind } from "./process-v7";
import { kinds } from "./v7-editor-canvas";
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
const icons = { group: Layers, equipment: Factory, pattern: Component };

type Props = {
  site: Site;
  product?: Product;
  onLink?: (id: string) => void;
  model: ProcessGraph;
  onInsert: (part: ProcessGraph) => void;
  onClose: () => void;
};

export function ComponentLibrary({
  site,
  product,
  model,
  onInsert,
  onLink,
  onClose,
}: Props) {
  const sections = useMemo(() => {
    const categories = [
      basicSection(),
      ...componentCatalog(site, product, model),
    ];
    if (onLink) {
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
      categories.splice(1, 0, entries);
    }
    return categories;
  }, [site, product, model, onLink]);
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
  const count = results.reduce((sum, section) => sum + section.items.length, 0);
  return (
    <aside
      className="component-library"
      aria-label="Component library"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          if (query) search("");
          else onClose();
        }
      }}
    >
      <div className="cl-head">
        <strong>
          <Boxes size={17} />
          Component library
          <button
            type="button"
            aria-label="Close component library"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </strong>
        <p>
          {onLink
            ? "Shared processes stay linked. Other items add a copy."
            : "Click or drag to add a copy."}
        </p>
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
        {results.map((section) => (
          <Category
            key={section.name}
            section={section}
            simple={section.name === sections[0].name}
            searching={searching}
            onLink={onLink}
            onInsert={onInsert}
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
  onInsert,
}: {
  section: ComponentSection;
  simple: boolean;
  searching: boolean;
  onInsert: Props["onInsert"];
  onLink?: Props["onLink"];
}) {
  const { name, hint, items: matches } = section;
  const [open, setOpen] = useState(
    simple || searching || name === "Shared processes",
  );
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <ChevronRight size={15} />
        {name}
        <span>{matches.length}</span>
      </summary>
      {open && hint && <p>{hint}</p>}
      {open && !!matches.length && (
        <div className="cl-items" data-simple={simple}>
          {matches.map(({ icon, name, detail, part, sharedId }, index) => {
            const Icon =
              sharedId !== undefined
                ? Link2
                : icon === "group" || icon === "equipment" || icon === "pattern"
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
                  sharedId !== undefined ? onLink?.(sharedId) : onInsert(part())
                }
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "copy";
                  e.dataTransfer.setData(
                    COMPONENT_DRAG,
                    JSON.stringify(
                      sharedId !== undefined ? { sharedId } : part(),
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
          })}
        </div>
      )}
    </details>
  );
}
