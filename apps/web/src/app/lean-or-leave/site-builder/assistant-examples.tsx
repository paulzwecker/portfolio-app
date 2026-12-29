import {
  Boxes,
  ArrowUpRight,
  CircleHelp,
  Factory,
  Timer,
  Warehouse,
  GitBranch,
  ClipboardCheck,
  ListChecks,
  FlaskConical,
  ScanSearch,
  Plus,
  BookOpen,
  Repeat2,
  Settings2,
  Map,
} from "lucide-react";
import { useState } from "react";
import { findingEditors, type Finding } from "./intake-summary";
import { examples } from "./assistant-local";
import type { AssistantProps } from "./assistant-types";
import { localProcess } from "./assistant-process-examples";
import { exampleRequest } from "./lab-example";
import "./assistant-examples.css";

const icons = [Factory, Boxes, Warehouse, Timer, GitBranch, ClipboardCheck];
const starterIcons = {
  guide: CircleHelp,
  add: Plus,
  sketch: Map,
  details: Settings2,
  recipe: BookOpen,
  matrix: Repeat2,
  materials: Boxes,
};
type Props = {
  chat: AssistantProps;
  onChoose: (message: string) => void;
};

function gapTitle(gap: Finding) {
  if (gap.field === "recipe")
    return gap.asset?.recipes?.length ? "Finish recipe" : "Missing recipe";
  if (gap.shift) return "Staffing gap";
  if (!gap.field) return "Review gaps";
  return {
    conditions: "Check rack slots",
    approval: "Check approvals",
    storage: "Set storage conditions",
    unit: "Check units",
    machine: "Check assignment",
    material: "Check material",
    additional: "Link material",
    newEquipment: "First machine",
    newMaterial: "First material",
    newProduct: "First product",
  }[gap.field];
}

export function Starters({
  chat,
  onChoose,
  gaps,
}: Props & { gaps: () => void }) {
  const first = chat.gaps[0];
  const cards = chat.starters.map(({ kind, title, detail, message }) => {
    const Icon = starterIcons[kind];
    return (
      <button
        type="button"
        key={title}
        onClick={() => onChoose(message)}
        title={message}
      >
        <Icon size={16} aria-hidden />
        <span>
          {title}
          <small>{detail}</small>
        </span>
      </button>
    );
  });
  // Keep the most relevant gap visible on a phone. An empty map needs its
  // two alternative entry paths first. The toolbar also works during review.
  if (first && !(chat.emptyMap && chat.section === "Plant map"))
    cards.splice(
      1,
      0,
      <button
        type="button"
        key="gaps"
        className="fta-first-gap"
        onClick={gaps}
        title={first.label + " · " + first.message}
      >
        <ListChecks size={16} aria-hidden />
        <span>
          {gapTitle(first)}
          <small>{first.label}</small>
        </span>
      </button>,
    );
  return (
    <section
      key={chat.context}
      className="fta-examples fta-starters"
      aria-label="Suggested conversations"
    >
      {cards}
    </section>
  );
}

export function SetupGaps({ chat }: Pick<Props, "chat">) {
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term
    ? chat.gaps.filter((g) =>
        [g.label, g.message, findingEditors[g.tab]]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
    : chat.gaps;
  return (
    <section className="fta-scroll" aria-label="Setup gaps">
      <div className="fta-body">
        <strong>Setup gaps · {chat.gaps.length}</strong>
        <p>
          These checks use your current plant. Pending changes are excluded.
          Open an item to continue in its editor.
        </p>
        {!!(chat.gaps.length > 4 || query) && (
          <label className="fta-filter">
            <input
              type="search"
              aria-label="Filter setup gaps"
              value={query}
              onChange={(event) => search(event.target.value)}
              placeholder="Find a machine, material or editor…"
            />
            <span>
              {matches.length} of {chat.gaps.length}
            </span>
          </label>
        )}
        {!matches.length && (
          <p className="fta-note">
            {chat.gaps.length
              ? "No matching gaps."
              : "No gaps found by the current checks."}
          </p>
        )}
        {matches.map((gap, i) => (
          <button
            type="button"
            className="fta-gap"
            key={i}
            onClick={() => chat.onFinding(gap)}
          >
            <span>
              <strong>{gap.label}</strong> {gap.message}
            </span>
            <b>
              {findingEditors[gap.tab]} <ArrowUpRight size={15} aria-hidden />
            </b>
          </button>
        ))}
      </div>
    </section>
  );
}

export function PreviewExamples({ chat, onChoose }: Props) {
  const { targets } = chat;
  const has = (name: string) =>
    targets.some((t) => t.label.toLowerCase() === name.toLowerCase());
  const m2 = targets.some(
    (t) => t.id === "equipment:M2" && t.label === "Equipment · M2",
  );
  const cycle =
    m2 &&
    targets.some(
      (t) => t.id.startsWith("cycle:M2:") && t.label.includes(" · Resin H1 · "),
    );
  if (!cycle) return null;
  const available = (index: number) => {
    if (index === 0) return !has("Equipment · M4");
    if (index === 1) return !has("Material · R42");
    if (index === 2) return !has("Location · Cold store B");
    if (index === 3) return true;
    try {
      localProcess(targets, "10", index === 4);
      return true;
    } catch {
      return false;
    }
  };
  return (
    <section className="fta-try" aria-label="Try the assistant">
      <strong>What would you like to try?</strong>
      <p>Choose an example, edit its values and send it.</p>
      <div>
        <button
          type="button"
          onClick={() =>
            onChoose(
              "Add supplier escalation after 3 late deliveries to the backlog.",
            )
          }
        >
          <ListChecks size={19} aria-hidden />
          <span>
            <b>Record a missing component</b>
            <small>Supplier escalation · add to the backlog</small>
          </span>
        </button>
        {targets.some(
          (t) => t.kind === "process" && t.current.includes('"equipment:M2"'),
        ) && (
          <button
            type="button"
            onClick={() =>
              onChoose(
                "Check whether goods receipt at M2 can affect the weekly plan.",
              )
            }
          >
            <ScanSearch size={19} aria-hidden />
            <span>
              <b>Check simulation readiness</b>
              <small>M2 · Goods receipt and weekly demand</small>
            </span>
          </button>
        )}
        <button type="button" onClick={() => onChoose(exampleRequest)}>
          <FlaskConical size={19} aria-hidden />
          <span>
            <b>Compare Lab shifts</b>
            <small>Trial copy with sample inspections</small>
          </span>
        </button>
        {[4, 5, 0, 1, 2, 3].filter(available).map((index) => {
          const { title, message, detail } = examples[index];
          const Icon = icons[index];
          return (
            <button type="button" key={title} onClick={() => onChoose(message)}>
              <Icon size={19} aria-hidden />
              <span>
                <b>{title}</b>
                <small>{detail}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
