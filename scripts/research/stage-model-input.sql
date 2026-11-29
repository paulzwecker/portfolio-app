-- Bind the UTF-8 JSON object as the single text parameter :observation.
-- A zero-row result means the observation already exists or the model changed.
WITH input AS (
    SELECT * FROM jsonb_to_record(CAST(:observation AS jsonb)) AS i(
        company_id uuid, revision_id uuid, metric text, kind text, period_end date,
        fiscal_period text, as_of date, value numeric, unit text, basis text,
        publisher text, source_url text, locator text, retrieved_at timestamptz
    )
)
INSERT INTO model_input_evidence (
    revision_id, metric, kind, period_end, fiscal_period, as_of, value, unit,
    basis, publisher, source_url, locator, retrieved_at
)
SELECT i.revision_id, i.metric, i.kind, i.period_end, i.fiscal_period, i.as_of,
       i.value, i.unit, i.basis, i.publisher, i.source_url, i.locator, i.retrieved_at
FROM input i
JOIN financial_models m ON m.company_id = i.company_id AND m.current_revision_id = i.revision_id
WHERE i.retrieved_at <= now()
ON CONFLICT ON CONSTRAINT uq_model_input_evidence_observation DO NOTHING
RETURNING id;
