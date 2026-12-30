import { useEffect, useRef, useId, useState, type ReactNode } from "react";
import { Boxes, ListOrdered, PackageCheck, Plus } from "lucide-react";
import { isProductionPhase, type Step } from "./model";
import { Phases } from "./process";
import "./recipe.css";

export type RecipeTab = "bom" | "procedure" | "filling";

export function RecipeTabs({
  bom,
  procedure,
  filling,
  initial = "bom",
  value,
  onSelect,
}: {
  bom: ReactNode;
  procedure: ReactNode;
  filling?: ReactNode;
  initial?: RecipeTab;
  value?: RecipeTab;
  onSelect?: (tab: RecipeTab) => void;
}) {
  const tabs = [
    { key: "bom", name: "Bill of materials", Icon: Boxes, content: bom },
    {
      key: "procedure",
      name: "Procedure",
      Icon: ListOrdered,
      content: procedure,
    },
    { key: "filling", name: "Filling", Icon: PackageCheck, content: filling },
  ] as const;
  const panels = tabs.filter((t) => t.key !== "filling" || filling);
  const [selected, setSelected] = useState(initial);
  const active = panels.find((t) => t.key === (value ?? selected)) ?? panels[0];
  const select = (tab: RecipeTab) => {
    if (value === undefined) setSelected(tab);
    onSelect?.(tab);
  };
  const id = useId();
  const bar = useRef<HTMLDivElement>(null);
  const last = useRef(active.key);
  useEffect(() => {
    if (last.current === active.key) return;
    last.current = active.key;
    // On a phone the equipment header can fill most of the viewport.
    // Keep the new section visible when advancing from the draft footer too.
    if (bar.current && bar.current.clientWidth <= 560)
      bar.current.scrollIntoView({ block: "start" });
  }, [active.key]);
  return (
    <div className="sbr-sections">
      <div
        ref={bar}
        role="tablist"
        className="sbr-tabs"
        aria-label="Recipe details"
      >
        {panels.map(({ key, name, Icon }, i) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={id + key}
            aria-controls={id + key + "-panel"}
            aria-selected={active.key === key}
            tabIndex={active.key === key ? 0 : -1}
            onClick={() => select(key)}
            onKeyDown={(e) => {
              const n = panels.length;
              const j =
                e.key === "ArrowRight"
                  ? (i + 1) % n
                  : e.key === "ArrowLeft"
                    ? (i + n - 1) % n
                    : e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? n - 1
                        : undefined;
              if (j === undefined) return;
              e.preventDefault();
              select(panels[j].key);
              document.getElementById(id + panels[j].key)?.focus();
            }}
          >
            <Icon size={16} aria-hidden />
            {name}
          </button>
        ))}
      </div>
      {panels.map(({ key, content }) => (
        <div
          key={key}
          className="sbr-panel"
          role="tabpanel"
          id={id + key + "-panel"}
          aria-labelledby={id + key}
          hidden={active.key !== key}
        >
          {content}
        </div>
      ))}
    </div>
  );
}

export function ProcedureEditor({
  step,
  update,
  timed,
}: {
  step: Step;
  update: (step: Step) => void;
  timed?: boolean;
}) {
  const [preset, choose] = useState(step.phases.length ? "" : "Production");
  const [minutes, setMinutes] = useState("10");
  const duration = Number(minutes.replace(",", "."));
  const valid = Number.isFinite(duration) && duration > 0;
  const options =
    step.kind === "mixer"
      ? ["Load oven", "Mix", "Heat", "Stir", "Cool", "Fill", "Cleaning"]
      : ["Load", "Set up", "Heat", "Cool", "Inspect", "Unload", "Cleaning"];
  if (!step.phases.some(isProductionPhase)) options.unshift("Production");
  const template = options.includes(preset) ? preset : "";
  const add = () => {
    if (!valid) return;
    const name = template || "Phase " + (step.phases.length + 1);
    update({ ...step, phases: [...step.phases, { name, minutes: duration }] });
    choose("");
  };
  return (
    <div className="sbp-process sbr-fields sbr-procedure">
      <Phases
        step={step}
        update={update}
        timed={timed}
        add={
          <div className="sbr-add-phase">
            <label className="sbi-field">
              Phase template
              <select
                aria-label="Phase template"
                value={template}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Custom phase</option>
                {options.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label className="sbi-field">
              Minutes
              <input
                aria-label="New phase minutes"
                inputMode="decimal"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    add();
                  }
                }}
                aria-invalid={!valid}
              />
            </label>
            <button
              type="button"
              className="sbma-map"
              onClick={add}
              disabled={!valid}
            >
              <Plus size={15} />
              Add phase
            </button>
            {!valid && (
              <span role="alert">Enter a duration greater than zero.</span>
            )}
          </div>
        }
      />
    </div>
  );
}
