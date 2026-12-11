-- Bind :portfolio_id as one UUID. Run through an authorized read-only connection.
-- One row per positive listing, with issuer coverage repeated for multiple listings.
WITH parameters AS (
    SELECT CAST(:portfolio_id AS uuid) AS portfolio_id, now() AS cutoff
),
snapshot_scope AS (
    SELECT p.cutoff, pfo.id AS portfolio_id, hs.id AS snapshot_id, hs.effective_at
    FROM parameters p
    LEFT JOIN public.portfolios pfo ON pfo.id = p.portfolio_id
    LEFT JOIN LATERAL (
        SELECT s.id, s.effective_at
        FROM public.holding_snapshots s
        WHERE s.portfolio_id = pfo.id
          AND s.completeness = 'COMPLETE'
          AND s.effective_at <= p.cutoff
          AND s.recorded_at <= p.cutoff
        ORDER BY s.effective_at DESC, s.recorded_at DESC, s.id DESC
        LIMIT 1
    ) hs ON TRUE
),
held_listings AS (
    SELECT l.id AS listing_id, l.venue, l.ticker, l.currency AS trading_currency,
           s.id AS security_id, s.security_type, c.id AS company_id,
           c.reporting_currency, COALESCE(c.name, s.name) AS name
    FROM snapshot_scope scope
    JOIN public.holding_positions h ON h.snapshot_id = scope.snapshot_id AND h.quantity > 0
    JOIN public.listings l ON l.id = h.listing_id
    JOIN public.securities s ON s.id = l.security_id
    LEFT JOIN public.companies c ON c.id = s.company_id
)
SELECT
    scope.cutoff AS checked_at,
    scope.effective_at AS snapshot_effective_at,
    CASE
        WHEN scope.portfolio_id IS NULL THEN 'PORTFOLIO_NOT_FOUND'
        WHEN scope.snapshot_id IS NULL THEN 'NO_COMPLETE_SNAPSHOT'
        WHEN h.listing_id IS NULL THEN 'NO_POSITIVE_LISTINGS'
        WHEN h.company_id IS NULL THEN 'STANDALONE_SECURITY'
        ELSE 'ISSUER_LISTING'
    END AS scope_status,
    h.name, h.venue, h.ticker, h.trading_currency, h.reporting_currency,
    h.listing_id, h.security_id, h.security_type, h.company_id,
    CASE WHEN h.company_id IS NOT NULL THEN
        CASE
            WHEN sec.mappings = 0 THEN 'UNMAPPED'
            WHEN sec.mappings > 1 THEN 'AMBIGUOUS'
            ELSE 'RECORDED'
        END
    END AS sec_cik_catalog_status,
    CASE WHEN h.company_id IS NOT NULL THEN jsonb_build_object(
        'annual', fundamentals.annual,
        'annual_metrics', fundamentals.annual_metrics,
        'annual_latest_period_end', fundamentals.annual_latest_period_end,
        'quarterly', fundamentals.quarterly,
        'quarterly_metrics', fundamentals.quarterly_metrics,
        'quarterly_latest_period_end', fundamentals.quarterly_latest_period_end,
        'instant', fundamentals.instant,
        'data_check_or_invalid', fundamentals.not_pass
    ) END AS issuer_fundamentals,
    CASE WHEN h.company_id IS NOT NULL THEN jsonb_build_object(
        'active_definitions', definitions.active_definitions,
        'kpi_actuals', kpis.actuals,
        'kpi_actual_metrics', kpis.actual_metrics,
        'kpi_latest_period_end', kpis.latest_period_end,
        'guidance_records', guidance.records,
        'active_guidance_records', guidance.active_records,
        'latest_guidance_issued_at', guidance.latest_issued_at,
        'kpi_source_registrations', registrations.records
    ) END AS issuer_operating_data,
    CASE WHEN h.company_id IS NOT NULL THEN jsonb_build_object(
        'documents', documents.records,
        'sec_documents', documents.sec_records,
        'sec_primary_archives', documents.sec_archives,
        'latest_published_at', documents.latest_published
    ) END AS issuer_documents,
    CASE WHEN h.company_id IS NOT NULL THEN jsonb_build_object(
        'total', consensus.records,
        'pass_resolved', consensus.pass_resolved,
        'latest_pass_snapshot_date', consensus.latest_pass_snapshot,
        'latest_pass_period_end', consensus.latest_pass_period_end
    ) END AS exact_listing_provider_consensus,
    CASE WHEN h.company_id IS NOT NULL THEN COALESCE(models.current_revisions, '[]'::jsonb)
    END AS exact_listing_current_model_revisions
FROM snapshot_scope scope
LEFT JOIN held_listings h ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS mappings
    FROM public.company_provider_identifiers i
    WHERE i.company_id = h.company_id
      AND i.provider_id = 'sec_edgar'
      AND i.identifier_type = 'SEC_CIK'
      AND i.effective_at <= scope.cutoff
      AND i.recorded_at <= scope.cutoff
) sec ON TRUE
LEFT JOIN LATERAL (
    SELECT
        count(*) FILTER (WHERE f.period_type = 'ANNUAL' AND f.data_quality = 'PASS') AS annual,
        count(DISTINCT f.metric) FILTER (
            WHERE f.period_type = 'ANNUAL' AND f.data_quality = 'PASS'
        ) AS annual_metrics,
        max(f.period_end) FILTER (
            WHERE f.period_type = 'ANNUAL' AND f.data_quality = 'PASS'
        ) AS annual_latest_period_end,
        count(*) FILTER (
            WHERE f.period_type = 'QUARTERLY' AND f.data_quality = 'PASS'
        ) AS quarterly,
        count(DISTINCT f.metric) FILTER (
            WHERE f.period_type = 'QUARTERLY' AND f.data_quality = 'PASS'
        ) AS quarterly_metrics,
        max(f.period_end) FILTER (
            WHERE f.period_type = 'QUARTERLY' AND f.data_quality = 'PASS'
        ) AS quarterly_latest_period_end,
        count(*) FILTER (WHERE f.period_type = 'INSTANT' AND f.data_quality = 'PASS') AS instant,
        count(*) FILTER (WHERE f.data_quality <> 'PASS') AS not_pass
    FROM public.reported_fundamental_observations f
    WHERE f.company_id = h.company_id AND f.recorded_at <= scope.cutoff
) fundamentals ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS active_definitions
    FROM public.company_metric_definitions d
    WHERE d.company_id = h.company_id
      AND d.active
      AND d.created_at <= scope.cutoff
) definitions ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS actuals, count(DISTINCT k.metric_definition_id) AS actual_metrics,
           max(k.period_end) AS latest_period_end
    FROM public.company_metric_observations k
    WHERE k.company_id = h.company_id AND k.recorded_at <= scope.cutoff
) kpis ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS records, count(*) FILTER (WHERE g.status = 'ACTIVE') AS active_records,
           max(g.issued_at) AS latest_issued_at
    FROM public.company_guidance_observations g
    WHERE g.company_id = h.company_id AND g.recorded_at <= scope.cutoff
) guidance ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS records
    FROM public.quarterly_kpi_registrations r
    WHERE r.company_id = h.company_id AND r.authored_at <= scope.cutoff
) registrations ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS records,
           count(*) FILTER (WHERE d.provider_id = 'sec_edgar') AS sec_records,
           count(*) FILTER (
               WHERE d.provider_id = 'sec_edgar' AND EXISTS (
                   SELECT 1
                   FROM public.external_raw_payloads p
                   WHERE p.source_document_batch_id = d.batch_id
                     AND p.source_record_id = 'primary:' || d.external_identifier
                     AND p.provider_id = 'sec_edgar'
                     AND p.domain = 'SOURCE_DOCUMENTS'
                     AND p.retrieved_at <= scope.cutoff
               )
           ) AS sec_archives,
           max(d.published_at) AS latest_published
    FROM public.source_documents d
    WHERE d.company_id = h.company_id AND d.recorded_at <= scope.cutoff
) documents ON TRUE
LEFT JOIN LATERAL (
    SELECT count(*) AS records, count(*) FILTER (WHERE c.comparable) AS pass_resolved,
           max(c.snapshot_date) FILTER (WHERE c.comparable) AS latest_pass_snapshot,
           max(c.period_end) FILTER (WHERE c.comparable) AS latest_pass_period_end
    FROM (
        SELECT e.snapshot_date, e.period_end, (
            e.data_quality = 'PASS' AND e.period_end IS NOT NULL AND e.currency IS NOT NULL
        ) AS comparable
        FROM public.consensus_estimate_observations e
        WHERE e.company_id = h.company_id AND e.listing_id = h.listing_id
          AND e.recorded_at <= scope.cutoff
    ) c
) consensus ON TRUE
LEFT JOIN LATERAL (
    SELECT jsonb_agg(
        jsonb_build_object(
            'id', m.id, 'method', m.model_type, 'revision_id', m.current_revision_id,
            'driver_rows', drivers.records, 'driver_metrics', drivers.metrics,
            'staged_reported_actual', evidence.reported_actual,
            'staged_management_guidance', evidence.management_guidance,
            'staged_analyst_consensus', evidence.analyst_consensus,
            'staged_analyst_estimate', evidence.analyst_estimate,
            'latest_evidence_as_of', evidence.latest_as_of,
            'latest_evidence_retrieved_at', evidence.latest_retrieved_at
        ) ORDER BY m.model_type, m.id
    ) AS current_revisions
    FROM public.financial_models m
    CROSS JOIN LATERAL (
        SELECT count(*) AS records, count(DISTINCT d.metric_definition_id) AS metrics
        FROM public.financial_model_driver_projections d
        WHERE d.model_id = m.id AND d.revision_id = m.current_revision_id
          AND d.recorded_at <= scope.cutoff
    ) drivers
    CROSS JOIN LATERAL (
        SELECT
            count(*) FILTER (WHERE e.kind = 'REPORTED_ACTUAL') AS reported_actual,
            count(*) FILTER (WHERE e.kind = 'MANAGEMENT_GUIDANCE') AS management_guidance,
            count(*) FILTER (WHERE e.kind = 'ANALYST_CONSENSUS') AS analyst_consensus,
            count(*) FILTER (WHERE e.kind = 'ANALYST_ESTIMATE') AS analyst_estimate,
            max(e.as_of) AS latest_as_of,
            max(e.retrieved_at) AS latest_retrieved_at
        FROM public.model_input_evidence e
        WHERE e.revision_id = m.current_revision_id AND e.retrieved_at <= scope.cutoff
    ) evidence
    WHERE m.company_id = h.company_id
      AND m.valuation_listing_id = h.listing_id
      AND m.current_revision_id IS NOT NULL
) models ON TRUE
ORDER BY h.venue, h.ticker, h.listing_id;
