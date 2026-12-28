import { useContext, useMemo, useState, useRef, useLayoutEffect } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardList,
  MessageSquare,
  FlaskConical,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { SimulationContext } from "./simulation-context";
import { SimulationBinding } from "./simulation-binding";
import { SimulationReport } from "./simulation-report";
import {
  assessReadiness,
  type Scope,
  type Readiness,
} from "./simulation-readiness";
import {
  simulationForm,
  discussionDraft,
  needsLab,
  capacityIssue,
} from "./simulation-draft";
import { exampleLab, labExample, requestsInspections } from "./lab-example";
import type { SimulationRequest } from "./assistant-types";
import { processChoices, processId } from "./assistant-process";
import { MonteCarlo, type ExperimentView } from "./monte-carlo-panel";
import type { WeekStudy } from "./week-study";
import type { WeekPlan } from "./week-model";
import type { Period } from "./planning-session";
import "./simulation-workspace.css";

const scopes: Record<Scope, string> = {
  production: "Production & capacity",
  receipt: "Goods receipt",
  lab: "Lab staffing",
  planning: "Production planning",
};
const checks = {
  warning: [AlertTriangle, "Review"],
  ok: [CheckCircle2, "Ready"],
  blocked: [Ban, "Blocked"],
} as const;

function ReadinessList({ report }: { report: Readiness }) {
  const warnings = report.checks.filter(
    (row) => row.level === "warning",
  ).length;
  const count = report.checks.filter((row) => row.level === "blocked").length;
  return (
    <details
      className="sr-readiness"
      key={JSON.stringify(report.checks)}
      open={report.blocked}
    >
      <summary>
        <strong>Simulation readiness</strong>
        <span data-state={count ? "blocked" : warnings ? "warning" : "ok"}>
          {count
            ? count + " blocked"
            : warnings
              ? "Ready with assumptions"
              : "Ready to test"}
        </span>
        <small>
          {report.checks.length} checks · {warnings} to review
        </small>
      </summary>
      <ul>
        {report.checks.map(({ level, label, detail }, index) => {
          const [Icon, title] = checks[level];
          return (
            <li key={index}>
              <strong data-state={level}>
                <Icon size={16} aria-label={title} /> {label}
              </strong>
              <span>{detail}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
type Props = WeekStudy & {
  active: boolean;
  live: boolean;
  period: Period;
  orders: () => void;
  apply: (next: WeekPlan, orderId: string) => void;
};

type Session = {
  proposal?: SimulationRequest;
  mode: "check" | "experiment";
  scope: Scope;
  targetId: string;
  weeks: string;
  includeCost: boolean;
  rate: string;
  demand: Period["demand"];
  example: boolean;
  view: ExperimentView;
};
function init(
  period: Period,
  p?: SimulationRequest,
  prior?: Session,
  preview?: WeekStudy,
): Session {
  return {
    proposal: p,
    mode: p?.mode ?? "check",
    scope: p?.scope ?? "production",
    targetId: p?.targetId ?? "",
    weeks: String(p?.weeks ?? period.weeks),
    includeCost: p?.includeCost ?? false,
    rate: prior?.rate ?? "",
    demand: prior?.demand ?? period.demand,
    example: !!(
      preview &&
      p?.scope === "lab" &&
      !p.targetId &&
      (prior
        ? prior.example
        : p.mode === "experiment" &&
          p.lever === "labStaff" &&
          requestsInspections(p.question) &&
          exampleLab(preview))
    ),
    view: { draft: simulationForm(p, prior?.view.draft) },
  };
}

// Kept per source across tab changes. Never run on receipt of a message.
// The regular Monte Carlo panel owns workers, cancellation, limits and results.
export function SimulationWorkspace(props: Props) {
  const { active, live, period, site, plan, options } = props;
  const chat = useContext(SimulationContext);
  const incoming = live ? chat?.proposal : undefined;
  const [session, set] = useState<Session>();
  const [running, run] = useState(false);
  const [notice, announce] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const [seen, mark] = useState<SimulationRequest>();
  function change(patch: Partial<Session>) {
    set((prev) => (prev ? { ...prev, ...patch } : prev));
    announce("");
  }
  const preview = live && chat?.preview ? props : undefined;
  const current = session ?? init(period, incoming, undefined, preview);
  const {
    view,
    proposal,
    mode,
    scope,
    targetId,
    example,
    rate,
    includeCost,
    demand,
  } = current;
  const weeks = Number(current.weeks);
  const validWeeks = Number.isInteger(weeks) && weeks >= 1 && weeks <= 52;
  const horizon = useMemo(
    () => ({
      weeks: validWeeks ? weeks : 1,
      backlog: demand === "pool",
      repeat: demand === "repeat",
    }),
    [validWeeks, weeks, demand],
  );
  const engaged = active || !!session;
  const source = useMemo(() => {
    if (!engaged) return;
    const study = { site, plan, options };
    try {
      return { study: example ? labExample(study) : study };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [engaged, site, plan, options, example]);
  const study = source?.study;
  const choices = useMemo(
    () => (study ? processChoices(study.site) : []),
    [study],
  );
  const input = useMemo(
    () => (study ? { baseline: study, variant: study } : undefined),
    [study],
  );
  const form =
    view.draft ?? view.series?.request.form ?? simulationForm(proposal);
  const lab = needsLab(form);
  const subject = lab && mode === "experiment" ? "lab" : scope;
  const report = useMemo(() => {
    if (!study) return;
    try {
      return assessReadiness(
        { ...study, period: { weeks: horizon.weeks, week: 1, demand } },
        subject,
        targetId || undefined,
      );
    } catch {
      return {
        blocked: true,
        findings: [],
        checks: [
          {
            label: "Plan",
            level: "blocked" as const,
            detail:
              "Could not check the current orders and process links. Review Plan before running.",
          },
        ],
      };
    }
  }, [study, horizon, demand, subject, targetId]);
  const offered = incoming && incoming !== seen && incoming !== proposal;
  useLayoutEffect(() => {
    if (!active) return;
    const container = host.current?.closest(".ww");
    const focus = host.current?.querySelector<HTMLElement>(
      ".sr-offer, .mc-running, .sr-summary",
    );
    if (focus && container)
      container.scrollTop +=
        focus.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        12;
    else container?.scrollTo(0, 0);
  }, [active, incoming, running]);
  if (!active) return null;
  if (!session) set(current);
  const canEdit = live && !example && !!chat && !chat.busy && !running;
  const same = view.series?.request;
  const results =
    !view.draft &&
    same &&
    same.input.baseline.site === study?.site &&
    same.input.baseline.plan === study?.plan &&
    same.input.baseline.options === study?.options &&
    same.period.weeks === weeks &&
    !!same.period.repeat === horizon.repeat &&
    same.period.backlog === horizon.backlog;
  const locked = running || !!results;
  const canTryExample = !!(
    preview &&
    !example &&
    subject === "lab" &&
    report?.blocked &&
    exampleLab(preview)
  );
  const block = !validWeeks
    ? "Choose a horizon from 1 to 52 weeks."
    : report?.blocked
      ? report.checks
          .filter((row) => row.level === "blocked")
          .map((row) => row.detail)
          .join(" ")
      : study
        ? capacityIssue(form, study)
        : "Check the selected plant.";
  function discuss() {
    try {
      if (!validWeeks) throw Error("Check the horizon first.");
      const draft = discussionDraft(form, {
        weeks,
        scope: subject,
        targetId,
        includeCost,
      });
      chat?.discuss(
        mode === "check"
          ? { ...draft, mode: "check", lever: "current", values: [] }
          : draft,
      );
      announce(
        "Confirm what to share in the drawer. The question, decision values, horizon, sample limit, primary metric and cost flag can be sent. Rates, orders and results stay local.",
      );
    } catch (e) {
      announce((e as Error).message);
    }
  }
  function reset() {
    set(init(period));
    mark(incoming);
    announce("");
    if (live) chat?.clear();
  }
  return (
    <div
      ref={host}
      className="sr-workspace"
      role="region"
      aria-label="Simulation experiments"
    >
      {offered && (
        <div className="sr-offer">
          <Sparkles size={16} />
          <div>
            <strong>
              {chat?.revision ? "Revised suggestion" : "New suggestion"}
            </strong>
            <p>
              {incoming.question} · {incoming.weeks} wk · {incoming.trials}{" "}
              trials.{" "}
              {session?.view.series
                ? "Using this replaces the previous results."
                : !chat?.revision
                  ? "Using this replaces your draft."
                  : ""}
            </p>
          </div>
          <button
            disabled={running}
            onClick={() => {
              set(
                init(
                  period,
                  incoming,
                  chat?.revision ? session : undefined,
                  preview,
                ),
              );
              mark(incoming);
              announce("");
            }}
          >
            Use suggestion
          </button>
          <button onClick={() => mark(incoming)}>Keep current</button>
        </div>
      )}
      {!live && chat?.proposal && (
        <p role="status">
          You are viewing a separate plan. Return to the live plant to review
          the assistant’s proposal.
        </p>
      )}
      <section className="sr-card">
        <div className="sr-top">
          <div>
            <h3>
              {proposal ? <Sparkles size={17} /> : <FlaskConical size={17} />}
              {proposal?.question ?? "Can this plan answer the question?"}
            </h3>
            {report?.blocked && (
              <div className="sr-alert">
                <Ban size={15} />
                Needs a link or correction ·{" "}
                {report.checks
                  .filter((row) => row.level === "blocked")
                  .map((row) => row.label)
                  .join(", ")}
              </div>
            )}
            <p>
              {proposal?.rationale ??
                "Check the links between the process diagram and the orders in this plan."}
            </p>
          </div>
          {!locked && (
            <button onClick={reset} disabled={chat?.busy}>
              {proposal ? "Decline" : "Reset experiment"}
            </button>
          )}
        </div>
        {chat?.pending ? (
          <p className="sr-notice">
            {chat.pending} pending model changes excluded. Only confirmed plant
            data enters a run.
          </p>
        ) : null}
        <fieldset disabled={locked} className="sr-fields">
          <label>
            Question
            <select
              value={subject}
              disabled={lab && mode === "experiment"}
              onChange={(e) =>
                change({ scope: e.target.value as Scope, example: false })
              }
            >
              {Object.entries(scopes).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            Check process links
            <select
              disabled={example}
              value={targetId}
              onChange={(e) => change({ targetId: e.target.value })}
            >
              <option value="">All orders</option>
              {targetId &&
                !choices.some((c) => processId(c.id) === targetId) && (
                  <option value={targetId}>Unavailable process</option>
                )}
              {choices.map((c) => (
                <option key={c.id} value={processId(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Weeks
            <input
              type="number"
              min={1}
              max={52}
              value={current.weeks}
              onChange={(e) => change({ weeks: e.target.value })}
            />
          </label>
          {weeks > 1 && (
            <label>
              Demand
              <select
                value={demand}
                onChange={(e) =>
                  change({ demand: e.target.value as Period["demand"] })
                }
              >
                <option value="carry">Current orders only</option>
                <option value="repeat">Repeat schedule</option>
                <option value="pool">Order pool</option>
              </select>
            </label>
          )}
        </fieldset>
        <p>
          Checks follow the selected process. Results cover the whole plant with
          the same customer demand on both sides.
        </p>
        {source?.error && <p role="alert">{source.error}</p>}
        {report && <ReadinessList report={report} />}
        {example && (
          <p className="sr-notice">
            Example only · Both sides add a receiving check per batch on current
            orders. New orders in the pool have no such check. Warehouse takes a
            sample (5 min) and delivers it (10 min). One Lab person uses one of{" "}
            {study?.options.labSlots} stations for an assumed 150–210 min, most
            likely 180. The plant stays unchanged.
          </p>
        )}
        {!locked && (
          <>
            <div className="sr-actions">
              {mode === "check" && (
                <button
                  className="sr-primary"
                  onClick={() =>
                    change({
                      mode: "experiment",
                      view: {
                        draft:
                          subject === "lab"
                            ? { ...form, lever: "labStaff", values: "1, 2, 3" }
                            : form,
                      },
                    })
                  }
                >
                  Prepare experiment <ArrowRight size={14} />
                </button>
              )}
              {(example || canTryExample) && (
                <button
                  className={example ? undefined : "sr-primary"}
                  onClick={() => change({ example: !example, targetId: "" })}
                >
                  {example
                    ? "Return to current plant"
                    : "Try linked Lab example"}
                </button>
              )}
              {live && chat && (
                <button disabled={chat.busy} onClick={discuss}>
                  <MessageSquare size={14} /> Discuss experiment
                </button>
              )}
              {chat && live && !example && !!report?.findings.length && (
                <button
                  disabled={!canEdit}
                  onClick={() => announce(chat.add(report.findings))}
                >
                  <ClipboardList size={15} /> Add findings to backlog (
                  {report.findings.length})
                </button>
              )}
              {chat && live && !example && (
                <button onClick={() => chat.showBacklog()}>Open backlog</button>
              )}
              {report?.blocked && (
                <button onClick={props.orders}>Review orders</button>
              )}
            </div>
            {notice && (
              <p role="status" className="sr-notice">
                {notice}
              </p>
            )}
            {live &&
              chat &&
              !example &&
              study &&
              targetId &&
              ["lab", "receipt"].includes(subject) && (
                <SimulationBinding
                  study={study}
                  targetId={targetId}
                  apply={props.apply}
                />
              )}
            {mode === "experiment" && (
              <div className="sr-cost">
                <label>
                  <input
                    type="checkbox"
                    checked={includeCost}
                    onChange={(e) => change({ includeCost: e.target.checked })}
                  />{" "}
                  Include added Lab staffing cost
                </label>
                {includeCost && (
                  <>
                    <label>
                      € per extra staffed shift post per week
                      <input
                        type="text"
                        inputMode="decimal"
                        value={rate}
                        placeholder="Unknown"
                        onChange={(e) => change({ rate: e.target.value })}
                      />
                    </label>
                    <p>
                      {!/^\d{1,9}([.,]\d{1,2})?$/.test(rate.trim())
                        ? "Cost unavailable. Enter a weekly rate to estimate added Lab cost."
                        : "Rate × extra shift posts × weeks. Only the Lab staffing decision has a cost model."}
                    </p>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </section>
      {mode === "experiment" && input && (
        <>
          {results && view.series && !running && (
            <SimulationReport
              example={example}
              series={view.series}
              rate={rate}
              includeCost={includeCost}
            />
          )}
          <MonteCarlo
            input={input}
            period={horizon}
            view={view}
            keep={(v) => change({ view: v })}
            readiness={{
              blocked: block,
              example,
              action:
                validWeeks && report?.blocked
                  ? canTryExample
                    ? {
                        label: "Use sample inspections",
                        onClick: () => change({ example: true, targetId: "" }),
                      }
                    : {
                        label: "Review blocked checks",
                        onClick: () => {
                          const details =
                            host.current?.querySelector<HTMLDetailsElement>(
                              ".sr-readiness",
                            );
                          if (details) {
                            details.open = true;
                            details
                              .querySelector("summary")
                              ?.focus({ preventScroll: true });
                            details.scrollIntoView({ block: "center" });
                          }
                        },
                      }
                  : undefined,
            }}
            onRunning={run}
          />
        </>
      )}
    </div>
  );
}
