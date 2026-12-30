import { decisions, settingLabel } from "./experiment-design";
import type { TrialPair } from "./monte-carlo-engine";
import type { Series } from "./monte-carlo-panel";
import type { PairEvidence } from "./trial-diagnostics";
import type { MonteRequest } from "./monte-carlo";

const nf = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
export const fmt = (n: number) => nf.format(n);
export const signed = (n: number) => (n > 0 ? "+" : "") + fmt(n);

export function outcomes(rows: readonly TrialPair[]) {
  const n = rows.length;
  let areaA = 0,
    areaB = 0,
    onA = 0,
    onB = 0,
    less = 0,
    more = 0,
    better = 0,
    worse = 0,
    measured = 0;
  for (const { a, b } of rows) {
    areaA += a.area;
    areaB += b.area;
    if (a.area > b.area) less++;
    if (a.area < b.area) more++;
    if (a.otif === undefined || b.otif === undefined) continue;
    measured++;
    onA += a.otif;
    onB += b.otif;
    if (a.otif < b.otif) better++;
    if (a.otif > b.otif) worse++;
  }
  return {
    areaA: areaA / n,
    areaB: areaB / n,
    onA: onA / measured,
    onB: onB / measured,
    measured,
    less,
    more,
    better,
    worse,
    n,
  };
}

export function pairedQueues(rows: readonly TrialPair[]) {
  let staffA = 0,
    staffB = 0,
    stationA = 0,
    stationB = 0,
    count = 0,
    shifted = 0;
  for (const { a, b } of rows) {
    const { labStationMinutes: x, labWaitMinutes: p } = a;
    const { labStationMinutes: y, labWaitMinutes: q } = b;
    if (
      p === undefined ||
      q === undefined ||
      x === undefined ||
      y === undefined
    )
      continue;
    if (p > q && x < y) shifted++;
    staffA += p;
    staffB += q;
    stationA += x;
    stationB += y;
    count++;
  }
  if (!count) return;
  const saved = (staffA - staffB) / count,
    added = (stationB - stationA) / count;
  return {
    staffA: staffA / count,
    staffB: staffB / count,
    stationA: stationA / count,
    stationB: stationB / count,
    count,
    shifted,
    saved,
    added,
    net: saved - added,
    ratio: saved > 0 && added > 0 ? (100 * added) / saved : undefined,
  };
}

function orderEffects(rows: readonly TrialPair[]) {
  const totals: Omit<PairEvidence, "example"> = {
    matched: 0,
    earlier: 0,
    later: 0,
    same: 0,
    gained: 0,
    missed: 0,
    lateA: 0,
    lateB: 0,
    mixedA: 0,
    mixedB: 0,
    inversions: 0,
    releasedEarlier: 0,
    reachedEarlier: 0,
  };
  const keys = Object.keys(totals) as (keyof typeof totals)[];
  const counts = new Map<string, { count: number; index: number }>();
  let count = 0;
  let top: { count: number; index: number } | undefined;
  for (const [index, row] of rows.entries()) {
    const ev = row.evidence;
    if (!ev) continue;
    count++;
    for (const key of keys) totals[key] += ev[key];
    if (!ev.example) continue;
    const { machine, lot, ahead } = ev.example;
    const key = JSON.stringify([machine, lot, ahead]);
    const hit = counts.get(key) ?? { count: 0, index };
    hit.count++;
    counts.set(key, hit);
    if (
      !top ||
      hit.count > top.count ||
      (hit.count === top.count &&
        ev.example.areaDelta <
          (rows[top.index].evidence?.example?.areaDelta ?? 0))
    )
      top = hit;
  }
  if (!count) return;
  const example = top && rows[top.index].evidence?.example;
  return {
    ...totals,
    count,
    trace:
      example && top
        ? { ...example, ...top, seed: rows[top.index].seed }
        : undefined,
  };
}

// Facts for both the report and the in-tab assistant. Nothing here is an LLM
// estimate. Sample-level reversals are explicitly separated from follow-up tests.
export function diagnose(series: Series) {
  const { request, selected, output } = series;
  const { period, form } = request;
  const setting = output.gaps[selected],
    label = settingLabel(setting, form);
  const rows = output.rows[selected],
    queues = pairedQueues(rows),
    orders = orderEffects(rows);
  const trace = orders?.trace,
    result = outcomes(rows),
    { n, areaA, areaB, onA, onB } = result;
  const cap = trace
    ? (request.input.variant.plan.campaigns?.[trace.machine] ??
      request.input.variant.plan.campaign)
    : undefined;
  const baseline = request.input.baseline.plan;
  const canCheck = !!(
    trace &&
    cap &&
    (baseline.campaigns?.[trace.machine] ?? baseline.campaign) === cap &&
    request.input.variant.plan.orders.length &&
    !request.input.variant.plan.frozen &&
    !request.input.baseline.plan.frozen &&
    setting &&
    !decisions(setting).some((d) => d.key === "campaign")
  );
  const context =
    label +
    " · " +
    fmt(n) +
    " paired runs · " +
    period.weeks +
    " wk" +
    (period.warmupWeeks ? " incl. " + period.warmupWeeks + " warm-up" : "") +
    " · first seed " +
    form.seed;
  const headline =
    queues && queues.count < n
      ? "Partial Lab evidence · check the missing pairs"
      : queues && queues.ratio !== undefined
        ? queues.stationB > queues.staffB && queues.staffA > queues.stationA
          ? "The larger Lab queue shifted from people to test stations"
          : "Less waiting for Lab staff, more waiting for test stations"
        : queues && queues.saved > 0
          ? "Less waiting for Lab staff"
          : areaB === areaA && onA === onB
            ? "Average delivery and output are unchanged"
            : "How delivery and output changed";
  const losses =
    (["open", "blocked", "loss", "setupHours"] as const)
      .map((key, i) => {
        let a = 0,
          b = 0;
        for (const pair of rows) {
          a += pair.a[key];
          b += pair.b[key];
        }
        return (
          ["Open lots", "Blocked lots", "Outtime losses", "Changeover hours"][
            i
          ] +
          " " +
          fmt(a / n) +
          " → " +
          fmt(b / n)
        );
      })
      .join(" · ") + ".";
  const otif = result.measured
    ? `OTIF ${fmt(onA)}% → ${fmt(onB)}% (${signed(onB - onA)} pp, ${fmt(result.measured)} pairs).`
    : "OTIF unavailable.";
  const delivery = [
    otif,
    `Released tape ${fmt(areaA)} → ${fmt(areaB)} m² (${signed(areaB - areaA)} m²).`,
    `The variant released more tape in ${fmt(result.more)} runs and less in ${fmt(result.less)}.`,
  ].join(" ");
  const takeaway =
    queues &&
    queues.saved > 0 &&
    queues.count === n &&
    result.measured === n &&
    areaB <= areaA &&
    onB <= onA
      ? "In these runs, shorter staff queues did not improve average output or on-time delivery."
      : "";
  const queue = queues
    ? [
        `Lab queues observed in ${fmt(queues.count)} of ${fmt(n)} pairs.`,
        `Lab staff wait ${fmt(queues.staffA)} → ${fmt(queues.staffB)} min. Station wait ${fmt(queues.stationA)} → ${fmt(queues.stationB)} min.`,
        queues.ratio !== undefined &&
          `${fmt(queues.ratio)}% of the drop in staff wait was offset by higher station wait. Both changes occurred together in ${fmt(queues.shifted)} of ${fmt(queues.count)} pairs.`,
        `Combined change ${signed(-queues.net)} min across tasks. Overlapping waits count separately. A busy station is checked before staff availability.`,
      ]
        .filter(Boolean)
        .join(" ")
    : "No complete pairs for both Lab queues. A missing measurement cannot establish that staffing has no effect.";
  const timing = orders
    ? [
        `Across ${fmt(orders.count)} matched runs, an average of ${fmt(orders.earlier / orders.count)} orders finished earlier, ${fmt(orders.same / orders.count)} at the same time and ${fmt(orders.later / orders.count)} later.`,
        `${fmt((orders.matched - orders.earlier - orders.same - orders.later) / orders.count)} lacked a full completion on at least one side.`,
        `${fmt(orders.gained / orders.count)} became on time, ${fmt(orders.missed / orders.count)} lost on-time status.`,
        `Total overdue order-hours through cutoff ${fmt(orders.lateA / 60 / orders.count)} → ${fmt(orders.lateB / 60 / orders.count)} per run.`,
      ].join(" ")
    : "No comparable order histories available.";
  const flow = orders
    ? [
        `Batches mixed ${fmt(orders.mixedA / orders.count)} → ${fmt(orders.mixedB / orders.count)} per run.`,
        orders.releasedEarlier > 0 &&
          `Of ${fmt(orders.releasedEarlier)} batches with earlier receiving Lab completion and comparable mixer starts, ${fmt(orders.reachedEarlier)} also started mixing earlier.`,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const sequence = trace
    ? [
        `In run ${trace.index + 1} (seed ${trace.seed}), ${trace.ahead} moved ahead of ${trace.lot} on ${trace.machine}.`,
        (trace.earlierRelease ?? 0) > 0 &&
          `Receiving Lab work on ${trace.lot} ended ${fmt(trace.earlierRelease!)} min earlier.`,
        `Mixing ${trace.lot} started ${fmt(trace.laterBy)} min later. Tape released by cutoff changed by ${signed(trace.areaDelta)} m² for this lot.`,
        `This sequence was the highlighted reversal in ${fmt(trace.count)} of ${fmt(n)} runs.`,
      ]
        .filter(Boolean)
        .join(" ")
    : "No later mixer start with a verified sequence reversal was identified.";
  const hypothesis =
    canCheck && trace
      ? `Test the campaign rule on ${trace.machine} with the same demand and random draws. Compare output and OTIF on both plans before attributing the difference to scheduling.`
      : queues?.ratio !== undefined
        ? "Hold staffing fixed and vary the available Lab stations within installed capacity. Check the effect on overdue hours and released output."
        : "Replay a paired run and compare order releases and deadlines before changing capacity.";
  const monitoring = series.snapshot;
  const checkpoint = monitoring.distribution?.latest;
  const coverage = monitoring.coverage;
  const caveat =
    coverage && !monitoring.missing && !monitoring.autoReady
      ? "Exploratory result. Automatic convergence is still pending. " +
        coverage.ready +
        " of " +
        coverage.total +
        " input distributions covered across plans, " +
        monitoring.ready +
        " of " +
        monitoring.comparisons +
        " outcome checks stable. " +
        (coverage.truncated
          ? "Input records were incomplete. "
          : !coverage.complete && coverage.worst
            ? "Review " +
              coverage.worst.label +
              " · " +
              coverage.worst.side +
              ". "
            : "")
      : monitoring.missing
        ? "Some monitored pairs lack measurements. Check process links before drawing conclusions. "
        : checkpoint
          ? monitoring.ready === monitoring.comparisons
            ? "Distributions met the stability rule at " +
              fmt(checkpoint.n) +
              " runs. " +
              (monitoring.autoReady && coverage
                ? "All settings have matched trials. " +
                  coverage.ready +
                  " of " +
                  coverage.total +
                  " input distributions passed the coverage check. "
                : "") +
              "This does not establish a meaningful benefit. "
            : "Exploratory result. Distribution stability is pending." +
              (monitoring.projected
                ? " The next possible confirmation is at " +
                  fmt(monitoring.projected) +
                  " trials per setting. "
                : " ")
          : "This experiment monitors target hit rates only. Distribution stability has not been tested. ";
  const summary = [
    context,
    [headline + ".", takeaway, delivery].filter(Boolean).join(" "),
    queues ? queue : undefined,
    timing,
    losses,
    flow,
    trace ? sequence : undefined,
    caveat + hypothesis,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    context,
    headline,
    takeaway,
    flow,
    losses,
    summary,
    delivery,
    queue,
    timing,
    sequence,
    hypothesis,
    caveat,
    result,
    queues,
    orders,
    trace,
    cap,
    canCheck,
  };
}
export type Diagnosis = ReturnType<typeof diagnose>;

export function campaignRequest(
  series: Series,
  machine: string,
  limit: number,
): MonteRequest {
  const { request, selected, output } = series;
  const { input, form } = request;
  if (
    !input.variant.site.assets.some(
      (a) => a.kind === "mixer" && a.id === machine,
    ) ||
    !input.baseline.site.assets.some(
      (a) => a.kind === "mixer" && a.id === machine,
    ) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 8 ||
    input.variant.plan.frozen ||
    input.baseline.plan.frozen
  )
    throw Error("Check the mixer, campaign length and frozen plan.");
  const setting = output.gaps[selected];
  const a = input.baseline.plan,
    b = input.variant.plan;
  if (
    (a.campaigns?.[machine] ?? a.campaign) !==
    (b.campaigns?.[machine] ?? b.campaign)
  )
    throw Error("Choose plans with the same campaign limit.");
  if (!setting || decisions(setting).some((d) => d.key === "campaign"))
    throw Error("Choose a setting without a campaign override.");
  const override = (s: typeof input.baseline) => ({
    ...s,
    plan: { ...s.plan, campaigns: { ...s.plan.campaigns, [machine]: limit } },
  });
  const [axis, ...extra] = decisions(setting).map((d) => ({
    lever: d.key,
    values: String("hours" in d ? d.hours : d.value),
    unit: "hours" as const,
  }));
  return {
    ...request,
    input: {
      baseline: override(input.baseline),
      variant: override(input.variant),
    },
    form: {
      ...form,
      ...axis,
      extra,
      trials: String(output.rows[selected].length),
      monitor: { ...form.monitor, automatic: false, early: false },
    },
  };
}

export function diagnosticQuestion(text: string) {
  if (
    /^(?:(?:please|bitte|can you|could you|kannst du|würdest du)\s+)*(?:add|replace|edit|create|set|change|compare|prepare|run|start|füge|ändere|erstelle|setze|vergleiche|starte|simuliere)\b|(?:neue[nrs]?|another|new)\s+(?:simulation|experiment|versuch)|\b(?:starten|anlegen|hinzufügen|einplanen)\b/i.test(
      text.trim(),
    )
  )
    return;
  if (
    /stabil|converg|konverg|mehr samples|mehr durchläufe|more trials|more samples|präzision/i.test(
      text,
    )
  )
    return "precision";
  if (
    /bottleneck|engpass|engpässe|wartezeit|warteschlange|prüfplatz|prüfplätze|queue|waiting|staff wait|stations? busy/i.test(
      text,
    )
  )
    return "queue";
  if (/reihenfolge|sequenz|sequence|overtook|overtaken|vorgezogen/i.test(text))
    return "sequence";
  if (
    /tardiness|late orders|affected orders|termintreu|verspät|aufträge|pünktlich/i.test(
      text,
    )
  )
    return "timing";
  if (
    /next test|next experiment|hypothes|what next|als nächstes|gegenprobe|gegenversuch/i.test(
      text,
    )
  )
    return "hypothesis";
  if (
    /\b(interpret|analy[sz]e|diagnose|analysier\w*|auswert\w*)\b|analyse|ergebnis|results?|was hat sich|fazit/i.test(
      text,
    )
  )
    return "summary";
  if (
    /zeitverlust|verlust|loss|blocked lots|outtime|rüstzeit|changeover/i.test(
      text,
    )
  )
    return "losses";
  if (
    /otif|output|durchsatz|verbessert|verschlechtert|why did|warum ist|wieso ist|erklär.*(lauf|versuch|simulation)|explain.*(run|experiment|simulation)/i.test(
      text,
    )
  )
    return "summary";
}

export function analysisReply(d: Diagnosis, text: string) {
  const key = diagnosticQuestion(text) ?? "summary";
  if (key === "summary") return d.summary;
  if (key === "precision")
    return (
      d.context +
      "\n\n" +
      d.caveat +
      " The accuracy setting for distributions limits uncertainty in the share below each cutoff. The mean needs its own assessment."
    );
  const details = {
    losses: [d.losses, d.delivery, d.timing],
    queue: [d.headline + ". " + d.queue, d.takeaway, d.flow, d.delivery],
    timing: [d.timing, d.delivery, d.trace ? d.sequence : ""],
    sequence: [d.flow, d.sequence],
    hypothesis: [d.delivery, d.trace ? d.sequence : d.queue],
  };
  return [d.context, ...details[key], d.caveat + d.hypothesis]
    .filter(Boolean)
    .join("\n\n");
}
