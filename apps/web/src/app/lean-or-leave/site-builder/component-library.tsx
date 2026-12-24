"use client";

import { useMemo, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Component,
  Factory,
  Layers,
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
  model: ProcessGraph;
  onInsert: (part: ProcessGraph) => void;
  onClose: () => void;
};

export function ComponentLibrary({
  site,
  product,
  model,
  onInsert,
  onClose,
}: Props) {
  const sections = useMemo(
    () => [basicSection(), ...componentCatalog(site, product, model)],
    [site, product, model],
  );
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
        <p>Click or drag to add an independent copy.</p>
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
  onInsert,
}: {
  section: ComponentSection;
  simple: boolean;
  searching: boolean;
  onInsert: Props["onInsert"];
}) {
  const { name, hint, items: matches } = section;
  const [open, setOpen] = useState(simple || searching);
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
          {matches.map(({ icon, name, detail, part }, index) => {
            const Icon =
              icon === "group" || icon === "equipment" || icon === "pattern"
                ? icons[icon]
                : kinds[icon][1];
            return (
              <button
                key={index}
                type="button"
                draggable
                title={name + " · " + detail}
                aria-label={"Add " + name + " · " + detail}
                onClick={() => onInsert(part())}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "copy";
                  e.dataTransfer.setData(
                    COMPONENT_DRAG,
                    JSON.stringify(part()),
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
