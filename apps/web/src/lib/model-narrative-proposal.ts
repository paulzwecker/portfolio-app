import { isRecord, type InvestmentThesisStream } from "./domain-contracts";
import {
  claimStatuses,
  conditionTypes,
  fieldKey,
  sourceLink,
  sourceRelationships,
  type ModelNarrative,
} from "./model-narrative";

const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
function required(v: unknown, label: string) {
  if (typeof v !== "string" || !v.trim())
    throw new Error("Missing " + label + ".");
  return v;
}
function member<T extends Record<string, string>>(
  values: T,
  v: unknown,
  label: string,
) {
  if (typeof v !== "string" || !Object.hasOwn(values, v))
    throw new Error("Invalid " + label + ".");
  return values[v as keyof T];
}
export const proposalByteLimit = 500_000;
export function inspectNarrativeProposal(
  raw: string,
  model: ModelNarrative,
  streams: InvestmentThesisStream[],
) {
  if (new TextEncoder().encode(raw).length > proposalByteLimit)
    throw new Error("Choose a proposal smaller than 500 KB.");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("Paste one complete proposal as JSON.");
  }
  // Accept a candidate's public review envelope as well as an extracted report contract.
  if (isRecord(data) && isRecord(data.preview_data)) data = data.preview_data;
  if (isRecord(data) && Object.hasOwn(data, "narrative_review_contract"))
    data = data.narrative_review_contract;
  if (
    !isRecord(data) ||
    data.contract_type !== "InvestmentThesisContractV1" ||
    !["1.0.0", "1.1.0"].includes(String(data.contract_version))
  )
    throw new Error("Choose an investment thesis proposal.");
  if (
    !model.revision_id ||
    data.company_id !== model.company_id ||
    data.security_id !== model.security_id
  )
    throw new Error(
      "This proposal belongs to another company or security, or the model has no accepted revision.",
    );
  const streamKey = required(data.stream_key, "the model stream");
  const isBrief = streamKey.startsWith("model-brief:");
  if (
    isBrief &&
    streamKey !== `model-brief:${model.model_id}:${model.revision_id}`
  )
    throw new Error(
      "This investment case belongs to another model or revision.",
    );
  if (
    (data.status ?? "PUBLISHED") !== "PUBLISHED" ||
    !Array.isArray(data.claims) ||
    !data.claims.length ||
    !data.claims.every(isRecord)
  )
    throw new Error("Choose a proposal with a condition or investment case.");
  const stream = streams.find((item) => item.stream_key === streamKey);
  const externalId = required(
    data.external_revision_id,
    "the source revision identifier",
  );
  const sourceId = required(data.source_id, "the proposal source");
  if (
    stream?.history.some(
      (r) => r.external_revision_id === externalId && r.source_id === sourceId,
    )
  )
    throw new Error(
      "This source revision is already recorded. Open the condition's history to inspect it.",
    );
  if (
    (data.supersedes_revision_id ?? null) !==
    (stream?.current_revision.id ?? null)
  )
    throw new Error(
      "The condition changed after this proposal was prepared. Request an updated proposal.",
    );
  const author = required(data.author_id, "the proposing author");
  const reference = required(data.source_reference, "the source reference");
  const observed = required(data.observed_at, "the observation time");
  const observedTime = Date.parse(observed);
  if (
    !/(Z|[+-]\d\d:\d\d)$/i.test(observed) ||
    !Number.isFinite(observedTime) ||
    observedTime > Date.now()
  )
    throw new Error("Supply a past observation time with a time zone.");
  const thesis = required(data.thesis_statement, "the thesis statement");
  const rationale = required(data.rationale, "the investment rationale");
  const common = {
    contract: data,
    externalId,
    sourceId,
    author,
    reference,
    observed,
    thesis,
    rationale,
    streamKey,
  };
  if (isBrief) {
    const sections = data.claims.map((point: Record<string, unknown>) => {
      if (!Array.isArray(point.evidence) || !point.evidence.length)
        throw new Error("Each investment case section needs evidence.");
      return {
        statement: required(point.statement, "the argument"),
        category: member(conditionTypes, point.claim_type, "claim type"),
        status: member(claimStatuses, point.status ?? "ACTIVE", "claim status"),
        uncertainty:
          point.uncertainty == null
            ? null
            : required(point.uncertainty, "the uncertainty"),
        sources: point.evidence.map((e: unknown) => {
          if (!isRecord(e) || e.external_identifier != null)
            throw new Error(
              "Use a source link or a canonical citation for the investment case.",
            );
          return citation(e, observedTime);
        }),
      };
    });
    return {
      ...common,
      kind: "case" as const,
      trigger: required(data.uncertainty, "the thesis breaker"),
      sections,
    };
  }
  if (data.claims.length !== 1)
    throw new Error("Choose a proposal to add or revise one condition.");
  const claim = data.claims[0];
  const key = required(claim.claim_key, "a condition key");
  if (
    !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(key) ||
    streamKey !== `model-narrative:${model.model_id}:${key}`
  )
    throw new Error("This condition is linked to a different model.");
  const statement = required(claim.statement, "the condition");
  const trigger = required(claim.uncertainty, "the review trigger");
  const category = member(conditionTypes, claim.claim_type, "condition type");
  const status = member(
    claimStatuses,
    claim.status ?? "ACTIVE",
    "condition status",
  );
  if (
    !Array.isArray(claim.evidence) ||
    !claim.evidence.length ||
    !claim.evidence.every(isRecord)
  )
    throw new Error(
      "Include a model assumption and independently sourced evidence.",
    );
  const evidence = claim.evidence as Record<string, unknown>[];
  if (
    evidence.some(
      (e) =>
        typeof e.external_identifier === "string" &&
        e.external_identifier
          .toLowerCase()
          .startsWith("model-narrative-review:"),
    )
  )
    throw new Error("An agent proposal cannot supply a reviewer receipt.");
  const bindings = evidence.filter(
    (e) =>
      typeof e.external_identifier === "string" &&
      e.external_identifier.toLowerCase().startsWith("model-assumption:"),
  );
  if (bindings.length !== 1 || bindings[0].relationship !== "CONTEXT")
    throw new Error(
      "The proposal must identify exactly one accepted assumption.",
    );
  const assumption = model.assumptions.find(
    (a) =>
      bindings[0].external_identifier ===
      `model-assumption:${model.revision_id}:${fieldKey(a)}`,
  );
  if (!assumption)
    throw new Error(
      "The accepted assumption or model revision changed. Request an updated proposal.",
    );
  const sources = evidence
    .filter((e) => e !== bindings[0])
    .map((e) => citation(e, observedTime));

  if (!sources.length)
    throw new Error("Add independent evidence for the proposed condition.");
  return {
    ...common,
    kind: "condition" as const,
    statement,
    trigger,
    category,
    status,
    sources,
    assumption,
    prior: stream?.current_revision.claims.find((c) => c.claim_key === key)
      ?.statement,
    priorInput: model.conditions.find((c) => c.claim_key === key),
  };
}

function citation(e: Record<string, unknown>, observedTime: number) {
  const url = sourceLink(
    typeof e.source_url === "string" ? e.source_url : null,
  );
  if (
    (e.source_url && !url) ||
    (!url &&
      !uuid(e.source_document_id) &&
      !uuid(e.reported_fundamental_observation_id))
  )
    throw new Error(
      "A citation needs a valid HTTPS link, filing or reported fact.",
    );
  if (
    e.published_at != null &&
    (typeof e.published_at !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(e.published_at) ||
      e.published_at > new Date(observedTime).toISOString().slice(0, 10))
  )
    throw new Error(
      "A citation date is unavailable or follows the observation date.",
    );
  return {
    name: required(e.source_name, "the citation name"),
    url,
    canonical: uuid(e.source_document_id)
      ? "Filing reference"
      : uuid(e.reported_fundamental_observation_id)
        ? "Reported fact"
        : null,
    locator: required(e.note || e.excerpt, "the evidence locator"),
    published: typeof e.published_at === "string" ? e.published_at : null,
    relationship: member(
      sourceRelationships,
      e.relationship,
      "evidence relationship",
    ),
  };
}
