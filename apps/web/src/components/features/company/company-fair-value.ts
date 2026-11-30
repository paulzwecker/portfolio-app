import type {
  CompanyExpectedReturnHistory,
  CorporateAction,
  ExpectedReturnHistoryPoint,
  ListingMarketData,
} from "@/lib/domain-contracts";

export type FairValueRevision = {
  revisionId: string;
  revisionNumber: number;
  effectiveAt: string;
  recordedAt: string;
  availableAt: number;
  weightedFairValue: string | null;
  source: string | null;
};

export type FairValueModel = {
  modelId: string;
  label: string;
  currency: string;
  revisions: FairValueRevision[];
  current: FairValueRevision | null;
  currentMarker?: {
    weightedFairValue: string;
    at: number;
    quoteAt: string;
    source: string;
    revisionNumber: number;
  };
  cutoffAt: number;
  shareChanges: number[];
};

// Fetch the full supported page. A full response cannot establish a share basis
// before its earliest day, because older actions may have been truncated.
export const CORPORATE_ACTION_LIMIT = 500;
const DAY = 86_400_000;
const dayStart = (time: number) => Math.floor(time / DAY) * DAY;

function positiveDecimal(value: string | null): string | null {
  if (!value || !/^\d+(?:\.\d+)?$/.test(value) || Number(value) <= 0)
    return null;
  const [whole, fraction = ""] = value.split(".");
  return `${whole.replace(/^0+(?=\d)/, "")}.${fraction.replace(/0+$/, "")}`;
}

function priceBasisDay(
  basis: ExpectedReturnHistoryPoint["market_price"],
  listing: ListingMarketData["listing"],
  knownAt: number,
  acceptStale: boolean,
): number | null {
  const quote = positiveDecimal(basis.quote);
  if (
    (basis.status !== "AVAILABLE" &&
      !(acceptStale && basis.status === "STALE")) ||
    !basis.observation_id ||
    !basis.adjustment_basis?.trim() ||
    basis.listing_id !== listing.id ||
    basis.listing_currency !== listing.currency ||
    basis.model_currency !== listing.currency ||
    basis.quote_currency !== listing.currency ||
    !quote ||
    quote !== positiveDecimal(basis.model_reference_price)
  )
    return null;
  const dates = [basis.effective_at, basis.observed_at, basis.recorded_at].map(
    (value) => (value ? Date.parse(value) : NaN),
  );
  if (dates.some((date) => !Number.isFinite(date) || date > knownAt))
    return null;
  return dayStart(dates[0]);
}

function shareHistory(
  actions: CorporateAction[] | undefined,
  listingId: string,
  asOf: number,
  knownAt: number,
) {
  if (!actions || actions.some((action) => action.listing_id !== listingId))
    return null;
  const changes = new Set<number>();
  let earliest = Infinity;
  for (const action of actions) {
    const effective = Date.parse(action.effective_date);
    const observed =
      action.observed_at == null ? null : Date.parse(action.observed_at);
    if (
      !Number.isFinite(effective) ||
      (observed !== null && !Number.isFinite(observed))
    )
      return null;
    earliest = Math.min(earliest, dayStart(effective));
    if (effective > asOf || (observed !== null && observed > knownAt)) continue;
    // Both verified and provisional splits interrupt comparability. An unfamiliar
    // action can change the unit too. Do not infer a conversion factor.
    if (
      !["DIVIDEND", "CASH_DIVIDEND"].includes(
        action.action_type.trim().toUpperCase(),
      )
    ) {
      changes.add(dayStart(effective));
    }
  }
  return {
    changes: [...changes].sort((a, b) => a - b),
    coveredAfter:
      actions.length >= CORPORATE_ACTION_LIMIT ? earliest : -Infinity,
  };
}

function currentMarker(
  data: CompanyExpectedReturnHistory,
  point: ExpectedReturnHistoryPoint,
  listing: ListingMarketData["listing"],
  basis: NonNullable<ReturnType<typeof shareHistory>>,
): FairValueModel["currentMarker"] {
  // A missing accepted quote can be recovered only as a new, dated calculation.
  // A contradictory captured quote or a split across the inputs remains a gap.
  if (
    point.share_price_basis_status !== "UNAVAILABLE" ||
    point.market_price.status !== "NO_DATA" ||
    point.market_price.quote !== null ||
    point.market_price.model_reference_price !== null ||
    point.market_price.observation_id !== null ||
    point.currency_status !== "DOCUMENTED" ||
    point.model_currency !== listing.currency ||
    point.valuation_listing_currency !== listing.currency ||
    point.return_semantics !== "NATIVE_METHOD_OUTPUT" ||
    point.return_methodology_status !== "CLASSIFIED" ||
    !point.effective_at ||
    !point.return_methodology ||
    !point.weighted_fv
  )
    return undefined;
  const matching = (data.current_calculations ?? []).filter(
    (item) => item.model_id === point.model_id,
  );
  if (matching.length !== 1) return undefined;
  const calc = matching[0];
  const outputs = calc.outputs;
  const quote = calc.market_price;
  const effective = Date.parse(point.effective_at);
  const known = Date.parse(data.known_at);
  const calculated = Date.parse(calc.calculated_as_of);
  const method = point.return_methodology;
  // Each native method computes per-share FV from the accepted share inputs.
  // Require its exact valuation-listing denomination and identical stored and
  // recalculated FV before overlaying the one fresh quote.
  const shareBasis = method.share_price_basis
    .toLowerCase()
    .replaceAll("-", " ");
  const acceptedValue = positiveDecimal(point.weighted_fv);
  if (
    calc.revision_id !== point.revision_id ||
    calc.revision_number !== point.revision_number ||
    calc.model_type !== point.model_type ||
    calc.methodology_version !== point.methodology_version ||
    Date.parse(calc.recorded_at) !== Date.parse(point.recorded_at) ||
    Date.parse(calc.effective_at) !== effective ||
    !calc.accepted_output_id ||
    calc.accepted_reference_price !== null ||
    calc.accepted_reference_price_observation_id !== null ||
    calc.accepted_reference_price_effective_at !== null ||
    outputs.return_methodology.id !== method.id ||
    outputs.return_methodology.code !== method.code ||
    outputs.return_methodology.version !== method.version ||
    outputs.return_methodology.share_price_basis !== method.share_price_basis ||
    !shareBasis.includes("exact valuation listing") ||
    !shareBasis.includes("split adjusted") ||
    !acceptedValue ||
    acceptedValue !== positiveDecimal(outputs.weighted_fv) ||
    outputs.model_currency !== listing.currency ||
    outputs.price_status !== "FRESH" ||
    !quote.effective_at ||
    !quote.provider?.trim() ||
    !quote.source_ref?.trim() ||
    outputs.price_observation_id !== quote.observation_id ||
    !outputs.price_effective_at ||
    Date.parse(outputs.price_effective_at) !== Date.parse(quote.effective_at) ||
    positiveDecimal(outputs.current_price) !==
      positiveDecimal(quote.model_reference_price) ||
    Date.parse(calc.known_at) !== known ||
    dayStart(calculated) !== Date.parse(data.as_of) ||
    dayStart(known) !== dayStart(calculated) ||
    Date.parse(quote.effective_at) > calculated
  )
    return undefined;
  const quoteDay = priceBasisDay(quote, listing, known, false);
  if (quoteDay === null) return undefined;
  const firstDay = Math.min(dayStart(effective), quoteDay);
  if (
    firstDay <= basis.coveredAfter ||
    basis.changes.some((day) => day >= firstDay)
  )
    return undefined;
  return {
    weightedFairValue: outputs.weighted_fv,
    at: known,
    quoteAt: quote.effective_at,
    source: quote.provider,
    revisionNumber: calc.revision_number,
  };
}

/** The last accepted revision known at the instant, on the indicated share basis. */
export function fairValueAt(
  model: FairValueModel,
  time: number,
): FairValueRevision | null {
  if (!Number.isFinite(time) || time > model.cutoffAt) return null;
  let selected: FairValueRevision | null = null;
  for (const revision of model.revisions) {
    if (revision.availableAt > time) break;
    if (!selected || revision.revisionNumber > selected.revisionNumber)
      selected = revision;
  }
  if (!selected || selected.weightedFairValue === null) return null;
  const effectiveDay = dayStart(Date.parse(selected.effectiveAt));
  if (
    model.shareChanges.some(
      (change) => effectiveDay <= change && change <= time,
    )
  )
    return null;
  return selected;
}

export function fairValueModels(
  data: CompanyExpectedReturnHistory | undefined,
  listing: ListingMarketData["listing"],
  actions: CorporateAction[] | undefined,
  native = false,
): FairValueModel[] {
  if (!data || !listing.currency) return [];
  const knownAt = Date.parse(data.known_at);
  const asOf = Date.parse(`${data.as_of}T23:59:59.999Z`);
  const cutoffAt = Math.min(knownAt, asOf);
  if (!Number.isFinite(cutoffAt)) return [];
  // A later knowledge snapshot can include a backdated split which already
  // restated the earlier adjusted closes, even when no model was aware of it.
  const basis = shareHistory(actions, listing.id, asOf, knownAt);
  if (!basis) return [];
  const byModel = new Map<string, ExpectedReturnHistoryPoint[]>();
  for (const point of data.history) {
    if (
      point.source_kind !== "NATIVE_MODEL_REVISION" ||
      point.valuation_listing_id !== listing.id ||
      !point.model_id
    )
      continue;
    const group = byModel.get(point.model_id) ?? [];
    group.push(point);
    byModel.set(point.model_id, group);
  }

  const models: FairValueModel[] = [];
  for (const [modelId, points] of byModel) {
    const currentIds = new Set<string | null>();
    const revisions: FairValueRevision[] = [];
    let validChronology = true;
    const seen = new Set<number>();
    for (const point of points) {
      if (
        point.event_status !== "DATED" ||
        !point.effective_at ||
        !point.revision_id ||
        !Number.isInteger(point.revision_number) ||
        point.revision_number === null ||
        point.revision_number < 1
      ) {
        validChronology = false;
        break;
      }
      const effective = Date.parse(point.effective_at);
      const availableAt = Math.max(effective, Date.parse(point.recorded_at));
      if (!Number.isFinite(availableAt)) {
        validChronology = false;
        break;
      }
      if (availableAt > cutoffAt) continue;
      if (seen.has(point.revision_number)) {
        validChronology = false;
        break;
      }
      seen.add(point.revision_number);
      if (point.is_current_at_cutoff) currentIds.add(point.revision_id);
      const effectiveDay = dayStart(effective);
      const lastChange = basis.changes.at(-1);
      const quoteDay =
        point.share_price_basis_status === "CAPTURED"
          ? priceBasisDay(
              point.market_price,
              listing,
              Date.parse(point.recorded_at),
              true,
            )
          : null;
      // Adjusted price history may already have been restated for a later split.
      // Native closes retain the then-traded unit, so only crossings are blocked.
      const comparableBasis =
        quoteDay !== null &&
        quoteDay > basis.coveredAfter &&
        effectiveDay > basis.coveredAfter &&
        !basis.changes.some(
          (day) =>
            Math.min(quoteDay, effectiveDay) <= day &&
            day <= Math.max(quoteDay, effectiveDay),
        ) &&
        (native || lastChange == null || effectiveDay > lastChange);
      // Only link the accepted per-share output to a market chart when the model
      // retained a comparable price. Standalone valuation reads stay independent.
      const usable =
        comparableBasis &&
        point.currency_status === "DOCUMENTED" &&
        point.model_currency === listing.currency &&
        point.valuation_listing_currency === listing.currency &&
        point.return_semantics === "NATIVE_METHOD_OUTPUT" &&
        ["COMPLETE", "PARTIAL"].includes(point.output_status ?? "") &&
        ["COMPLETE", "PARTIAL"].includes(point.output_quality ?? "") &&
        point.weighted_fv !== null &&
        point.weighted_fv.trim() !== "" &&
        Number.isFinite(Number(point.weighted_fv));
      revisions.push({
        revisionId: point.revision_id,
        revisionNumber: point.revision_number,
        effectiveAt: point.effective_at,
        recordedAt: point.recorded_at,
        availableAt,
        weightedFairValue: usable ? point.weighted_fv : null,
        source: point.source,
      });
    }
    const latest = revisions.reduce<FairValueRevision | null>(
      (last, item) =>
        !last || item.revisionNumber > last.revisionNumber ? item : last,
      null,
    );
    if (
      !validChronology ||
      !latest ||
      currentIds.size !== 1 ||
      !currentIds.has(latest.revisionId)
    )
      continue;
    revisions.sort(
      (a, b) =>
        a.availableAt - b.availableAt || a.revisionNumber - b.revisionNumber,
    );
    const model: FairValueModel = {
      modelId,
      label: points[0].model_label,
      currency: listing.currency,
      revisions,
      current: null,
      cutoffAt,
      shareChanges: basis.changes,
    };
    const current = fairValueAt(model, cutoffAt);
    if (current && currentIds.size === 1 && currentIds.has(current.revisionId))
      model.current = current;
    if (!model.current) {
      const accepted = points.find(
        (point) => point.revision_id === latest.revisionId,
      );
      if (accepted)
        model.currentMarker = currentMarker(data, accepted, listing, basis);
    }
    if (
      !model.currentMarker &&
      !revisions.some((rev) => rev.weightedFairValue !== null)
    )
      continue;
    models.push(model);
  }
  return models.sort(
    (a, b) =>
      a.label.localeCompare(b.label) || a.modelId.localeCompare(b.modelId),
  );
}
