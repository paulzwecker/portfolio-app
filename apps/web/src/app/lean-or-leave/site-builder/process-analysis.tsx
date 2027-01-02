import { ProcessOutlook } from "./process-outlook-panel";
import { VisitReplay } from "./visit-replay";
import { visitLabels } from "./process-visits";
import { trialAt, trialTime } from "./department-staff";
import { rosterAt } from "./shift-model";
import {
  trialFields,
  trialFacts,
  TrialReads,
  type ReadOverrides,
} from "./trial-reads";
import { useMemo, useState } from "react";
import { ArrowLeft, Pencil, Settings2, Users } from "lucide-react";
import { shiftName, type Site, type Shift } from "./model";
import type { Scenario } from "./project-model";
import {
  projectedProcess,
  projectionId,
  sampleStructureChanged,
} from "./process-board";
import { ProcessPath } from "./process-path";
import { ProcessReport } from "./process-report";
import { simulateProcess, type ProcessOptions } from "./process-v7";
import { workflowProduct } from "./werk-process";
import { ApplyToOrder, type OrderPlan } from "./week-process-editor";
import { weekRoutes } from "./week-routes";
import "./process-studio.css";

// Transient assumptions belong to one run. Editing a step and returning to the
// same run preserves them without updating the plant, roster or production week.
export type ProcessTrial = {
  modelId: string;
  blockId?: string;
  options?: ProcessOptions;
  reads?: ReadOverrides;
  signalText?: string;
};

export function ProcessAnalysis({
  site,
  study,
  trial,
  onTrial,
  tryWeek,
  orderPlan,
  back,
  edit,
}: {
  site: Site;
  study?: Scenario;
  trial?: ProcessTrial;
  onTrial: (trial: ProcessTrial, productId?: string) => void;
  tryWeek: (modelId: string, seed: number) => void;
  orderPlan?: OrderPlan;
  back: () => void;
  edit: (modelId?: string, blockId?: string) => void;
}) {
  const [applying, setApplying] = useState<string>();
  const routes = useMemo(() => weekRoutes(site).routes, [site]);
  const models = useMemo(() => {
    const saved = site.workflows ?? [];
    const product = site.products.find(
      (p) => projectionId(site, p.id) === trial?.modelId,
    );
    return product && !saved.some((w) => w.id === trial?.modelId)
      ? [...saved, projectedProcess(site, product, routes)]
      : saved;
  }, [site, routes, trial?.modelId]);
  const item = models.find((m) => m.id === trial?.modelId) ?? models[0];
  const run = item && trial?.modelId === item.id ? trial : undefined;
  const options = run?.options;
  const base = workflowProduct(item, routes);
  const product =
    site.products.find((p) => p.id === (options?.productId ?? base)) ??
    site.products[0];
  const shift = options?.shift ?? "Früh";
  const roster = rosterAt(site, site.people, trialAt[shift]).length;
  const rotating = [site.people, site.teams?.Lab, site.teams?.Warehouse].some(
    (group) => group?.some((p) => p.rotation),
  );
  const when = rotating
    ? "on duty at " + trialTime(shift)
    : "on the " + shiftName[shift].toLowerCase() + " shift";
  const maxTeam = Math.min(roster, 30);
  const limit = Math.min(maxTeam, options?.crewLimit ?? 4);
  const fields = useMemo(() => (item ? trialFields(item.graph) : []), [item]);
  const settings = useMemo<ProcessOptions>(
    () => ({
      ...options,
      facts: trialFacts(fields, run?.reads) ?? options?.facts,
      shift,
      crewLimit: limit,
      productId: product?.id,
      signals: run?.signalText
        ?.split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }),
    [options, product, run?.signalText, shift, limit, fields, run?.reads],
  );
  const result = useMemo(
    () => item && simulateProcess(site, item.graph, settings),
    [site, item, settings],
  );
  const backButton = (
    <button className="ps-link" onClick={back}>
      <ArrowLeft size={15} /> Back to production week
    </button>
  );
  if (!item || !result)
    return (
      <div className="ps-page">
        <div className="ps-shell">
          {backButton}
          <section className="ps-panel">
            <h2>Bottleneck analysis</h2>
            <p>
              Open a product in Processes and select Simulate to test one run.
            </p>
            <button className="ps-link" onClick={() => edit()}>
              Open processes
            </button>
          </section>
        </div>
      </div>
    );
  const inspect = (blockId?: string) => edit(item.id, blockId);
  const set = (change: ProcessOptions) =>
    onTrial({ ...run, modelId: item.id, options: { ...options, ...change } });
  const rules = item.graph.blocks.flatMap((b) => [b, ...(b.states ?? [])]);
  const warm = rules.some((b) => b.condition === "warm");
  const check = rules.some((b) => b.condition === "suspect");
  const byProduct =
    warm ||
    fields.some((f) => f.key === "demand") ||
    rules.some((b) => b.condition === "product");
  const signals = rules.some(
    (b) =>
      b.condition === "signal" ||
      (b.signal && (!("kind" in b) || b.kind === "wait")),
  );
  const labels = visitLabels(site, item.graph);
  const tests = item.graph.blocks.filter((b) => b.outcomes?.length);
  const sampling =
    tests.length > 0 ||
    item.graph.blocks.some((b) => b.maxMinutes !== undefined);
  const changed = !!(
    run?.reads ||
    options?.seed !== undefined ||
    Object.values(options?.forcedOutcomes ?? {}).some(Boolean) ||
    options?.productId ||
    options?.warm !== undefined ||
    options?.suspect ||
    run?.signalText?.trim()
  );
  return (
    <div className="ps-page" key={item.id}>
      <div className="ps-shell ps-analysis">
        {backButton}
        <header className="ps-head" data-process-fields={item.id}>
          <h2>Bottleneck analysis</h2>
          <select
            aria-label="Process model"
            value={item.id}
            onChange={(e) => {
              setApplying(undefined);
              const modelId = e.target.value;
              onTrial(
                { modelId },
                workflowProduct(
                  models.find((m) => m.id === modelId),
                  routes,
                ),
              );
            }}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button className="ps-btn" onClick={() => inspect(run?.blockId)}>
            <Pencil size={15} /> Edit model
          </button>
          {site.workflows?.some((w) => w.id === item.id) && (
            <>
              <button
                className="ps-btn"
                onClick={() => tryWeek(item.id, settings.seed ?? 1)}
              >
                Try in empty week
              </button>
              <button
                className="ps-btn"
                aria-expanded={applying === item.id}
                onClick={() =>
                  setApplying(applying === item.id ? undefined : item.id)
                }
              >
                Apply to order
              </button>
            </>
          )}
        </header>
        {applying === item.id &&
          (orderPlan ? (
            <ApplyToOrder
              key={item.id}
              site={site}
              target={orderPlan}
              trial={result}
              initialModel={{ id: item.id, seed: settings.seed ?? 1 }}
              cancel={() => setApplying(undefined)}
            />
          ) : (
            <p className="ps-alert" role="status">
              Return to the plant plan and resolve any missing routes before
              attaching this check.
            </p>
          ))}
        {((item.routeId && !routes.some((r) => r.id === item.routeId)) ||
          (base && !site.products.some((p) => p.id === base))) && (
          <p role="alert" className="ps-alert">
            The original route or product is unavailable. Check the model before
            using these results.
          </p>
        )}
        {sampleStructureChanged(
          site,
          item,
          routes.find((r) => r.id === item.routeId),
        ) && (
          <p role="alert" className="ps-alert">
            This run uses the custom lab steps on the canvas. They differ from
            the current sample plan.
          </p>
        )}
        <section
          className="ps-panel ps-settings"
          aria-label="Process run settings"
          data-process-fields={item.id}
        >
          <div className="ps-staff">
            <div>
              <h3>
                <Users size={16} /> Who can work on this run?
              </h3>
              <p aria-live="polite">
                {roster ? (
                  <>
                    Up to{" "}
                    <strong>
                      {limit} of {roster}
                    </strong>{" "}
                    production operators {when} can work at once.
                  </>
                ) : (
                  <>
                    No production operators {when}. Choose another team or check
                    the schedule in People.
                  </>
                )}{" "}
                Other departments use their own staffing from People.{" "}
                {rotating
                  ? "This trial uses the selected roster from the first Monday throughout."
                  : "This trial uses one shift throughout."}
              </p>
            </div>
            <div className="ps-tools">
              <label>
                Use team from
                <select
                  value={shift}
                  onChange={(e) => set({ shift: e.target.value as Shift })}
                >
                  {(Object.keys(shiftName) as Shift[]).map((s) => (
                    <option key={s} value={s}>
                      {rotating
                        ? "Monday · " + trialTime(s)
                        : shiftName[s] + " shift"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Max. working at once
                <select
                  disabled={!maxTeam}
                  value={limit}
                  onChange={(e) => set({ crewLimit: Number(e.target.value) })}
                >
                  {!maxTeam && <option value={0}>No team</option>}
                  {Array.from({ length: maxTeam }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1} {i === 0 ? "person" : "people"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {(sampling ||
            !!fields.length ||
            byProduct ||
            check ||
            signals ||
            changed) && (
            <details className="ps-extra">
              <summary>
                <Settings2 size={15} /> Scenario inputs
                {changed && <strong>Modified</strong>}
              </summary>
              <div className="ps-tools">
                {sampling && (
                  <>
                    <label>
                      Random seed
                      <input
                        type="number"
                        step={1}
                        min={1}
                        max={2147483647}
                        key={settings.seed ?? 1}
                        defaultValue={settings.seed ?? 1}
                        onBlur={(e) => {
                          const el = e.currentTarget;
                          if (el.validity.valid && el.valueAsNumber > 0)
                            set({ seed: el.valueAsNumber });
                          else el.value = String(settings.seed ?? 1);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="ps-btn"
                      onClick={() =>
                        set({ seed: ((settings.seed ?? 1) % 2147483647) + 1 })
                      }
                    >
                      Next draw
                    </button>
                    {tests.map((b) => (
                      <label key={b.id}>
                        {labels.has(b.id) && labels.get(b.id) + " · "}
                        {b.name} · First result
                        <select
                          value={settings.forcedOutcomes?.[b.id] ?? ""}
                          onChange={(e) => {
                            const forcedOutcomes = {
                              ...settings.forcedOutcomes,
                            };
                            if (e.target.value)
                              forcedOutcomes[b.id] = e.target.value;
                            else delete forcedOutcomes[b.id];
                            set({ forcedOutcomes });
                          }}
                        >
                          <option value="">Sample by probability</option>
                          {b.outcomes!.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} · {o.probability}%
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </>
                )}
                {byProduct && (
                  <label>
                    Product for decision rules
                    <select
                      value={product?.id ?? ""}
                      onChange={(e) => set({ productId: e.target.value })}
                    >
                      {!product && <option value="">No product</option>}
                      {site.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {warm && (
                  <label>
                    Preheating
                    <select
                      value={
                        settings.warm === undefined
                          ? "recipe"
                          : settings.warm
                            ? "heat"
                            : "direct"
                      }
                      onChange={(e) =>
                        set({
                          warm:
                            e.target.value === "recipe"
                              ? undefined
                              : e.target.value === "heat",
                        })
                      }
                    >
                      <option value="recipe">Based on material</option>
                      <option value="heat">Oven required</option>
                      <option value="direct">Already preheated</option>
                    </select>
                  </label>
                )}
                {check && (
                  <label>
                    Inspection result
                    <select
                      value={settings.suspect ? "hold" : "ok"}
                      onChange={(e) =>
                        set({ suspect: e.target.value === "hold" })
                      }
                    >
                      <option value="ok">Clear</option>
                      <option value="hold">Suspect</option>
                    </select>
                  </label>
                )}
                {signals && (
                  <label>
                    Initial signals
                    <input
                      placeholder="Separate with commas"
                      maxLength={240}
                      value={run?.signalText ?? ""}
                      onChange={(e) =>
                        onTrial({
                          ...run,
                          modelId: item.id,
                          signalText: e.target.value,
                        })
                      }
                    />
                  </label>
                )}
              </div>
              <TrialReads
                fields={fields}
                site={site}
                values={run?.reads}
                change={(reads) => onTrial({ ...run, modelId: item.id, reads })}
              />
              {sampling && (
                <p>
                  The same seed repeats the same draws. Override the first
                  result to try a path. Retests still use the configured
                  probabilities.
                </p>
              )}
              <p>
                These inputs change the path through the model. The step times
                come from the model. A weekly run uses its own shift schedule
                and draws. These scenario overrides apply here only.
              </p>
              {item.id === "training" && (
                <p>
                  Try H1-A Glass for a preheated delivery, then compare one and
                  two operators with a different product.
                </p>
              )}
              {changed && (
                <button
                  className="ps-link"
                  onClick={() =>
                    onTrial({
                      ...run,
                      modelId: item.id,
                      signalText: "",
                      reads: undefined,
                      options: { shift, crewLimit: options?.crewLimit },
                    })
                  }
                >
                  Reset scenario inputs
                </button>
              )}
            </details>
          )}
        </section>
        <ProcessOutlook
          key={item.id}
          site={site}
          graph={item.graph}
          options={settings}
          actual={result}
        >
          {labels.size
            ? (minute) => (
                <VisitReplay
                  site={site}
                  graph={item.graph}
                  result={result}
                  minute={minute}
                />
              )
            : undefined}
        </ProcessOutlook>
        <ProcessReport
          maxTeam={maxTeam}
          site={site}
          study={study}
          model={item}
          result={result}
          options={settings}
          inspect={inspect}
          onLimit={(crewLimit) => set({ crewLimit })}
        />
        {!!result.steps.length && (
          <details className="ps-executed">
            <summary>View path through the model</summary>
            <ProcessPath
              model={item.graph}
              steps={result.steps}
              inspect={inspect}
            />
          </details>
        )}
      </div>
    </div>
  );
}
