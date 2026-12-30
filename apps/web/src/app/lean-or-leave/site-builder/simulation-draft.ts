import type { SimulationRequest } from "./assistant-types";
import { fixedRanges } from "./experiment-file";
import {
  isOption,
  decisions,
  labCoverage,
  type Setting,
} from "./experiment-design";
import { departmentStaff } from "./department-staff";
import {
  automaticForm,
  initialForm,
  parseForm,
  type MonteForm,
} from "./monte-carlo";
import { metrics } from "./monte-carlo-stats";
import type { WeekStudy } from "./week-study";

// Use the model distributions without silently introducing the three
// illustrative run-wide ranges from the introductory MC example.
export function simulationForm(
  request?: SimulationRequest,
  prior?: MonteForm,
): MonteForm {
  const form = prior ?? automaticForm(request?.weeks ?? 1);
  if (!prior) form.inputs = { ...form.inputs, ...fixedRanges };
  if (!request) return form;
  const { lever, metric } = request;
  return {
    ...form,
    name: prior?.name ?? request.question.slice(0, 90).trim(),
    description: prior?.description ?? request.rationale,
    lever,
    unit: "hours",
    values: request.values.join(", "),
    trials: String(request.trials),
    monitor: {
      ...form.monitor,
      metric,
      target:
        metric === form.monitor.metric
          ? form.monitor.target
          : metrics[metric].unit === "%"
            ? "90"
            : "0",
    },
  };
}

export function discussionDraft(
  form: MonteForm,
  base: Pick<SimulationRequest, "scope" | "targetId" | "weeks" | "includeCost">,
): SimulationRequest {
  const { gaps, count } = parseForm(form);
  const metric = form.monitor.metric;
  if (
    ![
      "otif",
      "dueRate",
      "area",
      "staffWaitMinutes",
      "labWaitMinutes",
      "freezerPeak",
      "releaseHours",
      "blocked",
    ].includes(metric)
  )
    throw Error("Choose a supported primary metric for Discuss.");
  const values = gaps.flatMap((s) =>
    s ? ["hours" in s ? s.hours : s.value] : [],
  );
  if (form.extra.length)
    throw Error(
      "Discuss supports one decision at a time. Keep additional decisions in the manual builder.",
    );
  // The wire contract requires a fixed count. A larger grid may have
  // invalidated this inactive value while convergence controlled the run.
  const fixed = Number(form.trials);
  return {
    scope: base.scope,
    targetId: base.targetId,
    weeks: base.weeks,
    includeCost: base.includeCost,
    mode: "experiment",
    question: form.name.trim(),
    rationale: form.monitor.automatic
      ? "Run until convergence. The trials field applies only if the user switches to a fixed count."
      : "Compare the confirmed plant with the selected settings.",
    trials: fixed <= count ? fixed : Number(initialForm(base.weeks).trials),
    lever: form.lever,
    values,
    metric: metric as SimulationRequest["metric"],
  };
}

// This check requires a staffed task. An automated Lab station can have a
// queue without ever needing a person.
export function needsLab(form: MonteForm) {
  return (
    [form, ...form.extra].some((a) => a.lever === "labStaff") ||
    form.monitor.metric === "labWaitMinutes" ||
    form.goals.some((g) => g.metric === "labWaitMinutes")
  );
}

export function staffedShifts(s?: Setting) {
  if (!s) return [];
  const d = decisions(s).find((d) => d.key === "labStaff");
  return d && "value" in d ? labCoverage(d.value) : [];
}

export function capacityIssue(form: MonteForm, study: WeekStudy) {
  try {
    const { gaps } = parseForm(form);
    const staff = departmentStaff(study.site).Lab;
    if (
      gaps.some(
        (s) =>
          (study.site.teams?.Lab?.length ?? 0) + staffedShifts(s).length > 297,
      )
    )
      return "Extra Lab staff would exceed the 297-profile limit.";
    if (gaps.some((s) => staffedShifts(s).some((k) => staff[k] >= 99)))
      return "One of these shifts already has 99 Lab staff.";
    for (const axis of [form, ...form.extra]) {
      if (axis.lever === "current" || isOption(axis.lever)) continue;
      if (study.plan.frozen)
        return "Unlock the plan in Plan before testing different booking gaps.";
    }
  } catch {
    /* The regular experiment form displays detailed validation errors. */
  }
}

export function weeklyCost(rate: string, weeks: number, setting?: Setting) {
  const shifts = staffedShifts(setting).length;
  if (!shifts || !/^\d{1,9}([.,]\d{1,2})?$/.test(rate.trim())) return;
  return (
    (Math.round(Number(rate.replace(",", ".")) * 100) * weeks * shifts) / 100
  );
}
