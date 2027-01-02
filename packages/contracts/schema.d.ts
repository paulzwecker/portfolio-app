export interface paths {
    "/health/live": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Liveness */
        get: operations["liveness_health_live_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/health/ready": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Readiness */
        get: operations["readiness_health_ready_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/attention": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Attention Feed */
        get: operations["get_attention_feed_v1_attention_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/candidate-pipeline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Candidate Pipeline */
        get: operations["get_candidate_pipeline_v1_candidate_pipeline_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Extended Financial Model */
        get: operations["get_extended_financial_model_v1_canonical_financial_models__model_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/contract": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Additional Model Contract */
        get: operations["get_additional_model_contract_v1_canonical_financial_models__model_id__contract_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/contract/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Additional Model Contract Import */
        post: operations["post_additional_model_contract_import_v1_canonical_financial_models__model_id__contract_import_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/contract/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Additional Model Contract Preview */
        post: operations["post_additional_model_contract_preview_v1_canonical_financial_models__model_id__contract_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/owner-cash-flow/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Owner Cash Flow Revision */
        post: operations["post_owner_cash_flow_revision_v1_canonical_financial_models__model_id__owner_cash_flow_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/owner-cash-flow/revisions/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Owner Cash Flow Revision Preview */
        post: operations["post_owner_cash_flow_revision_preview_v1_canonical_financial_models__model_id__owner_cash_flow_revisions_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/residual-income/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Residual Income Revision */
        post: operations["post_residual_income_revision_v1_canonical_financial_models__model_id__residual_income_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/residual-income/revisions/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Residual Income Revision Preview */
        post: operations["post_residual_income_revision_preview_v1_canonical_financial_models__model_id__residual_income_revisions_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/revisions/{revision_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Extended Financial Model Revision */
        get: operations["get_extended_financial_model_revision_v1_canonical_financial_models__model_id__revisions__revision_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/source-scenarios/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Source Revision */
        post: operations["post_source_revision_v1_canonical_financial_models__model_id__source_scenarios_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/canonical-financial-models/{model_id}/source-scenarios/revisions/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Source Preview */
        post: operations["post_source_preview_v1_canonical_financial_models__model_id__source_scenarios_revisions_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Company */
        post: operations["post_company_v1_companies_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company */
        get: operations["get_company_v1_companies__company_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/agent-context": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Agent Context */
        get: operations["get_company_agent_context_v1_companies__company_id__agent_context_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/candidate-pipeline": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Candidate Pipeline */
        get: operations["get_company_candidate_pipeline_v1_companies__company_id__candidate_pipeline_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/candidate-pipeline-revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Candidate Pipeline Revision */
        post: operations["post_candidate_pipeline_revision_v1_companies__company_id__candidate_pipeline_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/canonical-financial-models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Extended Financial Models */
        get: operations["get_company_extended_financial_models_v1_companies__company_id__canonical_financial_models_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/canonical-financial-models/owner-cash-flow": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Owner Cash Flow Model */
        post: operations["post_owner_cash_flow_model_v1_companies__company_id__canonical_financial_models_owner_cash_flow_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/canonical-financial-models/owner-cash-flow/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Owner Cash Flow Initial Preview */
        post: operations["post_owner_cash_flow_initial_preview_v1_companies__company_id__canonical_financial_models_owner_cash_flow_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/canonical-financial-models/residual-income": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Residual Income Model */
        post: operations["post_residual_income_model_v1_companies__company_id__canonical_financial_models_residual_income_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/canonical-financial-models/residual-income/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Residual Income Initial Preview */
        post: operations["post_residual_income_initial_preview_v1_companies__company_id__canonical_financial_models_residual_income_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/consensus-estimates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Consensus Estimates */
        get: operations["get_company_consensus_estimates_v1_companies__company_id__consensus_estimates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/decision-evaluation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Decision Evaluation */
        get: operations["get_company_decision_evaluation_v1_companies__company_id__decision_evaluation_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/documents/discuss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discuss Research Document */
        post: operations["discuss_research_document_v1_companies__company_id__documents_discuss_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/earnings-expectations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Earnings Expectations */
        get: operations["get_earnings_expectations_v1_companies__company_id__earnings_expectations_get"];
        put?: never;
        /** Freeze Earnings Expectations */
        post: operations["freeze_earnings_expectations_v1_companies__company_id__earnings_expectations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/earnings-expectations/{capture_id}/decisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Expectation Decisions */
        get: operations["get_expectation_decisions_v1_companies__company_id__earnings_expectations__capture_id__decisions_get"];
        put?: never;
        /** Post Expectation Decision */
        post: operations["post_expectation_decision_v1_companies__company_id__earnings_expectations__capture_id__decisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/estimate-momentum": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Estimate Momentum */
        get: operations["get_company_estimate_momentum_v1_companies__company_id__estimate_momentum_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/execution-pace": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Execution Pace */
        get: operations["get_company_execution_pace_v1_companies__company_id__execution_pace_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/expected-return-attribution": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Expected Return Attribution */
        get: operations["get_company_expected_return_attribution_v1_companies__company_id__expected_return_attribution_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/expected-return-history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Expected Return History */
        get: operations["get_company_expected_return_history_v1_companies__company_id__expected_return_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/filing-documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Filing Documents */
        get: operations["get_filing_documents_v1_companies__company_id__filing_documents_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/filing-history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Filing History */
        get: operations["get_filing_history_v1_companies__company_id__filing_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/financial-models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Financial Models */
        get: operations["get_company_financial_models_v1_companies__company_id__financial_models_get"];
        put?: never;
        /** Post Company Financial Model */
        post: operations["post_company_financial_model_v1_companies__company_id__financial_models_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/financial-models/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Financial Model Initial Calculation Preview */
        post: operations["post_financial_model_initial_calculation_preview_v1_companies__company_id__financial_models_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/financial-statements": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Financial Statements */
        get: operations["get_company_financial_statements_v1_companies__company_id__financial_statements_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/forecast-accuracy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Forecast Accuracy */
        get: operations["get_company_forecast_accuracy_v1_companies__company_id__forecast_accuracy_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/guidance-observations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Guidance Observations */
        get: operations["get_company_guidance_observations_v1_companies__company_id__guidance_observations_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/job-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Job Requests */
        get: operations["get_company_job_requests_v1_companies__company_id__job_requests_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/lifecycle-transitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Transition */
        post: operations["post_transition_v1_companies__company_id__lifecycle_transitions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/market-data": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Market Data */
        get: operations["get_company_market_data_v1_companies__company_id__market_data_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/metric-observations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Metric Observations */
        get: operations["get_company_metric_observations_v1_companies__company_id__metric_observations_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/model-input-evidence": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Model Input Evidence */
        get: operations["get_model_input_evidence_v1_companies__company_id__model_input_evidence_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/model-migration-status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Model Migration Status */
        get: operations["get_company_model_migration_status_v1_companies__company_id__model_migration_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/model-outputs/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Current Model Outputs */
        get: operations["get_current_model_outputs_v1_companies__company_id__model_outputs_current_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/model-outputs/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Model Output History */
        get: operations["get_model_output_history_v1_companies__company_id__model_outputs_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/paper-data/{listing_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Paper Data */
        get: operations["get_paper_data_v1_companies__company_id__paper_data__listing_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/rankings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Rankings */
        get: operations["get_company_rankings_v1_companies__company_id__rankings_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/refresh-options": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Refresh Options */
        get: operations["get_company_refresh_options_v1_companies__company_id__refresh_options_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/reported-fundamentals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Reported Fundamentals */
        get: operations["get_company_reported_fundamentals_v1_companies__company_id__reported_fundamentals_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/research": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Research */
        get: operations["get_company_research_v1_companies__company_id__research_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/risk-assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Risk Assessments */
        get: operations["get_company_risk_assessments_v1_companies__company_id__risk_assessments_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/score-assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Score Assessment */
        post: operations["post_score_assessment_v1_companies__company_id__score_assessments_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/scores/current": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Current Scores */
        get: operations["get_current_scores_v1_companies__company_id__scores_current_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/scores/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Score History */
        get: operations["get_score_history_v1_companies__company_id__scores_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/sec-coverage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Sec Coverage */
        get: operations["get_company_sec_coverage_v1_companies__company_id__sec_coverage_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/securities": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Security */
        post: operations["post_security_v1_companies__company_id__securities_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/source-documents": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Source Documents */
        get: operations["get_company_source_documents_v1_companies__company_id__source_documents_get"];
        put?: never;
        /** Post Company Source Document */
        post: operations["post_company_source_document_v1_companies__company_id__source_documents_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/temporal-alignment": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Temporal Alignment */
        get: operations["get_company_temporal_alignment_v1_companies__company_id__temporal_alignment_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/thesis": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Investment Thesis */
        get: operations["get_company_investment_thesis_v1_companies__company_id__thesis_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/companies/{company_id}/thesis/edit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Revise Thesis Document */
        post: operations["revise_thesis_document_v1_companies__company_id__thesis_edit_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-metric-definitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Metric Definitions */
        get: operations["get_company_metric_definitions_v1_company_metric_definitions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-observation-proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Observation Proposals */
        get: operations["get_company_observation_proposals_v1_company_observation_proposals_get"];
        put?: never;
        /** Post Company Observation Proposal */
        post: operations["post_company_observation_proposal_v1_company_observation_proposals_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-observation-proposals/{proposal_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Company Observation Proposal */
        get: operations["get_company_observation_proposal_v1_company_observation_proposals__proposal_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-observation-proposals/{proposal_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Company Observation Proposal Accept */
        post: operations["post_company_observation_proposal_accept_v1_company_observation_proposals__proposal_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-observation-proposals/{proposal_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Company Observation Proposal Preview */
        post: operations["post_company_observation_proposal_preview_v1_company_observation_proposals__proposal_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/company-observation-proposals/{proposal_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Company Observation Proposal Reject */
        post: operations["post_company_observation_proposal_reject_v1_company_observation_proposals__proposal_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/execution-pace-runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Execution Pace Runs */
        get: operations["get_execution_pace_runs_v1_execution_pace_runs_get"];
        put?: never;
        /** Post Execution Pace Run */
        post: operations["post_execution_pace_run_v1_execution_pace_runs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/execution-pace-runs/{run_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Execution Pace Run */
        get: operations["get_execution_pace_run_v1_execution_pace_runs__run_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Financial Model */
        get: operations["get_financial_model_v1_financial_models__model_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/agents/market-expectations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Market Expectations History */
        get: operations["get_market_expectations_history_v1_financial_models__model_id__agents_market_expectations_get"];
        put?: never;
        /** Run Market Expectations Analyst */
        post: operations["run_market_expectations_analyst_v1_financial_models__model_id__agents_market_expectations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/contract": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Financial Model Contract */
        get: operations["get_financial_model_contract_v1_financial_models__model_id__contract_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/contract/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Financial Model Contract Import */
        post: operations["post_financial_model_contract_import_v1_financial_models__model_id__contract_import_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/contract/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Financial Model Contract Preview */
        post: operations["post_financial_model_contract_preview_v1_financial_models__model_id__contract_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/expectations/{capture_id}/comparisons": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Comparisons */
        get: operations["comparisons_v1_financial_models__model_id__expectations__capture_id__comparisons_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/expectations/{capture_id}/cross-checks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Cross Checks */
        get: operations["cross_checks_v1_financial_models__model_id__expectations__capture_id__cross_checks_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/expectations/{capture_id}/releases": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Releases */
        get: operations["releases_v1_financial_models__model_id__expectations__capture_id__releases_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/narrative": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Model Narrative */
        get: operations["get_model_narrative_v1_financial_models__model_id__narrative_get"];
        put?: never;
        /** Post Model Narrative */
        post: operations["post_model_narrative_v1_financial_models__model_id__narrative_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/return-hurdle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Return Hurdle */
        get: operations["get_return_hurdle_v1_financial_models__model_id__return_hurdle_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Financial Model History */
        get: operations["get_financial_model_history_v1_financial_models__model_id__revisions_get"];
        put?: never;
        /** Post Financial Model Revision */
        post: operations["post_financial_model_revision_v1_financial_models__model_id__revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/revisions/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Financial Model Revision Calculation Preview */
        post: operations["post_financial_model_revision_calculation_preview_v1_financial_models__model_id__revisions_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/revisions/{revision_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Financial Model Revision */
        get: operations["get_financial_model_revision_v1_financial_models__model_id__revisions__revision_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/revisions/{revision_id}/driver-projections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Financial Model Driver Projections */
        get: operations["get_financial_model_driver_projections_v1_financial_models__model_id__revisions__revision_id__driver_projections_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/financial-models/{model_id}/sensitivity": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Dcf Sensitivity */
        get: operations["get_dcf_sensitivity_v1_financial_models__model_id__sensitivity_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/fx-observations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Fx Observations */
        get: operations["get_fx_observations_v1_fx_observations_get"];
        put?: never;
        /** Post Fx Observation */
        post: operations["post_fx_observation_v1_fx_observations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-agent-operations/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Agent Acknowledgment Check */
        post: operations["post_google_sheets_agent_acknowledgment_check_v1_google_sheets_agent_operations_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-agent-operations/{agent_role}/work/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Agent Work Publish */
        post: operations["post_google_sheets_agent_work_publish_v1_google_sheets_agent_operations__agent_role__work_publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-observation-sync/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Observation Sync Check */
        post: operations["post_google_sheets_observation_sync_check_v1_google_sheets_observation_sync_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Research Sync Candidates */
        get: operations["get_google_sheets_research_sync_candidates_v1_google_sheets_research_sync_candidates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/candidates/{candidate_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Research Candidate Accept */
        post: operations["post_google_sheets_research_candidate_accept_v1_google_sheets_research_sync_candidates__candidate_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/candidates/{candidate_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Research Candidate Preview */
        post: operations["post_google_sheets_research_candidate_preview_v1_google_sheets_research_sync_candidates__candidate_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/candidates/{candidate_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Research Candidate Reject */
        post: operations["post_google_sheets_research_candidate_reject_v1_google_sheets_research_sync_candidates__candidate_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Research Sync Check */
        post: operations["post_google_sheets_research_sync_check_v1_google_sheets_research_sync_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/connection-test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Research Connection Test */
        post: operations["post_google_sheets_research_connection_test_v1_google_sheets_research_sync_connection_test_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Research Sync Runs */
        get: operations["get_google_sheets_research_sync_runs_v1_google_sheets_research_sync_runs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-research-sync/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Research Sync Status */
        get: operations["get_google_sheets_research_sync_status_v1_google_sheets_research_sync_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Risk Sync Candidates */
        get: operations["get_google_sheets_risk_sync_candidates_v1_google_sheets_risk_sync_candidates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/candidates/{candidate_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Risk Candidate Accept */
        post: operations["post_google_sheets_risk_candidate_accept_v1_google_sheets_risk_sync_candidates__candidate_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/candidates/{candidate_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Risk Candidate Preview */
        post: operations["post_google_sheets_risk_candidate_preview_v1_google_sheets_risk_sync_candidates__candidate_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/candidates/{candidate_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Risk Candidate Reject */
        post: operations["post_google_sheets_risk_candidate_reject_v1_google_sheets_risk_sync_candidates__candidate_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Risk Sync Check */
        post: operations["post_google_sheets_risk_sync_check_v1_google_sheets_risk_sync_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/connection-test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Risk Connection Test */
        post: operations["post_google_sheets_risk_connection_test_v1_google_sheets_risk_sync_connection_test_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Risk Sync Runs */
        get: operations["get_google_sheets_risk_sync_runs_v1_google_sheets_risk_sync_runs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-risk-sync/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Risk Sync Status */
        get: operations["get_google_sheets_risk_sync_status_v1_google_sheets_risk_sync_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Sync Candidates */
        get: operations["get_google_sheets_sync_candidates_v1_google_sheets_sync_candidates_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/candidates/{candidate_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Candidate Accept */
        post: operations["post_google_sheets_candidate_accept_v1_google_sheets_sync_candidates__candidate_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/candidates/{candidate_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Candidate Preview */
        post: operations["post_google_sheets_candidate_preview_v1_google_sheets_sync_candidates__candidate_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/candidates/{candidate_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Candidate Reject */
        post: operations["post_google_sheets_candidate_reject_v1_google_sheets_sync_candidates__candidate_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/check": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Sync Check */
        post: operations["post_google_sheets_sync_check_v1_google_sheets_sync_check_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/connection-test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Connection Test */
        post: operations["post_google_sheets_connection_test_v1_google_sheets_sync_connection_test_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/portfolio-state/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Portfolio State Publish */
        post: operations["post_google_sheets_portfolio_state_publish_v1_google_sheets_sync_portfolio_state_publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Sync Runs */
        get: operations["get_google_sheets_sync_runs_v1_google_sheets_sync_runs_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Google Sheets Sync Status */
        get: operations["get_google_sheets_sync_status_v1_google_sheets_sync_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/google-sheets-sync/thesis-watch/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Google Sheets Thesis Watch Publish */
        post: operations["post_google_sheets_thesis_watch_publish_v1_google_sheets_sync_thesis_watch_publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/investment-thesis-revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Investment Thesis Revision */
        post: operations["post_investment_thesis_revision_v1_investment_thesis_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/assistant/chat": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discuss Twin */
        post: operations["discuss_twin_v1_lean_or_leave_assistant_chat_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/assistant/lookup": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Lookup Saved Plant
         * @description Get matching saved records only, using the authenticated owner's read connection.
         */
        post: operations["lookup_saved_plant_v1_lean_or_leave_assistant_lookup_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/demo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Read Lean Demo */
        post: operations["read_lean_demo_v1_lean_or_leave_demo_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/factory-twin": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read Twin */
        get: operations["read_twin_v1_lean_or_leave_factory_twin_get"];
        /**
         * Save Twin
         * @description Save a private revision. Only revision zero can create the first draft.
         */
        put: operations["save_twin_v1_lean_or_leave_factory_twin_put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/factory-twin/public": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Read Public Twin
         * @description Service-only read of the current public copy. Never falls back to a draft.
         */
        get: operations["read_public_twin_v1_lean_or_leave_factory_twin_public_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/factory-twin/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Publish Twin
         * @description Publish exactly the saved revision. A later draft save cannot change it.
         */
        post: operations["publish_twin_v1_lean_or_leave_factory_twin_publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/projects": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Lean Projects */
        get: operations["list_lean_projects_v1_lean_or_leave_projects_get"];
        put?: never;
        /** Create Lean Project */
        post: operations["create_lean_project_v1_lean_or_leave_projects_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/projects/{project_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read Lean Project */
        get: operations["read_lean_project_v1_lean_or_leave_projects__project_id__get"];
        /** Save Lean Project */
        put: operations["save_lean_project_v1_lean_or_leave_projects__project_id__put"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/projects/{project_id}/share": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publish Lean Demo */
        post: operations["publish_lean_demo_v1_lean_or_leave_projects__project_id__share_post"];
        /** Revoke Lean Demo */
        delete: operations["revoke_lean_demo_v1_lean_or_leave_projects__project_id__share_delete"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/projects/{project_id}/versions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List Lean Versions */
        get: operations["list_lean_versions_v1_lean_or_leave_projects__project_id__versions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/projects/{project_id}/versions/{revision}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read Lean Version */
        get: operations["read_lean_version_v1_lean_or_leave_projects__project_id__versions__revision__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/lean-or-leave/vsm/draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Propose Process */
        post: operations["propose_process_v1_lean_or_leave_vsm_draft_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/listings/{listing_id}/corporate-actions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Listing Corporate Actions */
        get: operations["get_listing_corporate_actions_v1_listings__listing_id__corporate_actions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/listings/{listing_id}/market-data": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Listing Market Data */
        get: operations["get_listing_market_data_v1_listings__listing_id__market_data_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/market-data/bootstrap-scope": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get Market Bootstrap Scope
         * @description Preview only; never contact a provider or prepare a run.
         */
        get: operations["get_market_bootstrap_scope_v1_market_data_bootstrap_scope_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/market-data/historical-bootstrap": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Historical Bootstrap Review */
        get: operations["get_historical_bootstrap_review_v1_market_data_historical_bootstrap_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/market-data/historical-bootstrap/{run_id}/checkpoints/{checkpoint_id}/reconciliation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Historical Checkpoint Reconciliation */
        get: operations["get_historical_checkpoint_reconciliation_v1_market_data_historical_bootstrap__run_id__checkpoints__checkpoint_id__reconciliation_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/market-data/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Market Refresh Status */
        get: operations["get_market_refresh_status_v1_market_data_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Model Revision Proposals */
        get: operations["get_model_revision_proposals_v1_model_revision_proposals_get"];
        put?: never;
        /** Post Model Revision Proposal */
        post: operations["post_model_revision_proposal_v1_model_revision_proposals_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals/{proposal_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Model Revision Proposal */
        get: operations["get_model_revision_proposal_v1_model_revision_proposals__proposal_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals/{proposal_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Model Revision Proposal Accept */
        post: operations["post_model_revision_proposal_accept_v1_model_revision_proposals__proposal_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals/{proposal_id}/allocation": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Proposal Allocation */
        get: operations["get_proposal_allocation_v1_model_revision_proposals__proposal_id__allocation_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals/{proposal_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Model Revision Proposal Preview */
        post: operations["post_model_revision_proposal_preview_v1_model_revision_proposals__proposal_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/model-revision-proposals/{proposal_id}/reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Model Revision Proposal Reject */
        post: operations["post_model_revision_proposal_reject_v1_model_revision_proposals__proposal_id__reject_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/operations/job-requests": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Operational Job Requests */
        get: operations["get_operational_job_requests_v1_operations_job_requests_get"];
        put?: never;
        /** Post Operational Job Request */
        post: operations["post_operational_job_request_v1_operations_job_requests_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/operations/job-requests/{request_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Operational Job Request */
        get: operations["get_operational_job_request_v1_operations_job_requests__request_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/operations/job-requests/{request_id}/retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Operational Job Request Retry */
        post: operations["post_operational_job_request_retry_v1_operations_job_requests__request_id__retry_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/plants/analyze": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Analyze Plant */
        post: operations["analyze_plant_v1_plants_analyze_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Portfolios */
        get: operations["get_portfolios_v1_portfolios_get"];
        put?: never;
        /** Post Portfolio */
        post: operations["post_portfolio_v1_portfolios_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/activity-captures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Activity Captures */
        get: operations["get_activity_captures_v1_portfolios__portfolio_id__activity_captures_get"];
        put?: never;
        /** Approve Activity Capture */
        post: operations["approve_activity_capture_v1_portfolios__portfolio_id__activity_captures_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/activity-captures/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Activity Capture */
        post: operations["preview_activity_capture_v1_portfolios__portfolio_id__activity_captures_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/activity-captures/{receipt_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Activity Capture */
        get: operations["get_activity_capture_v1_portfolios__portfolio_id__activity_captures__receipt_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/agents/execution-review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Execution Review */
        get: operations["get_execution_review_v1_portfolios__portfolio_id__agents_execution_review_get"];
        put?: never;
        /** Request Execution Review */
        post: operations["request_execution_review_v1_portfolios__portfolio_id__agents_execution_review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/agents/shared-exposures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Shared Exposures History */
        get: operations["get_shared_exposures_history_v1_portfolios__portfolio_id__agents_shared_exposures_get"];
        put?: never;
        /** Run Shared Exposure Analyst */
        post: operations["run_shared_exposure_analyst_v1_portfolios__portfolio_id__agents_shared_exposures_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/assumption-history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Assumption History Read */
        get: operations["assumption_history_read_v1_portfolios__portfolio_id__assumption_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/assumption-reviews": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Assumption Reviews Read */
        get: operations["assumption_reviews_read_v1_portfolios__portfolio_id__assumption_reviews_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/decisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Portfolio Decisions */
        get: operations["get_portfolio_decisions_v1_portfolios__portfolio_id__decisions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-calendar/{month}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Portfolio Calendar */
        get: operations["portfolio_calendar_v1_portfolios__portfolio_id__earnings_calendar__month__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Earnings Inbox */
        get: operations["get_earnings_inbox_v1_portfolios__portfolio_id__earnings_inbox_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/check/{listing_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Check Issuer Release */
        post: operations["check_issuer_release_v1_portfolios__portfolio_id__earnings_inbox_check__listing_id__post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/drafts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Release Drafts */
        get: operations["get_release_drafts_v1_portfolios__portfolio_id__earnings_inbox_drafts_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/drafts/{draft_id}/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Release Draft */
        post: operations["preview_release_draft_v1_portfolios__portfolio_id__earnings_inbox_drafts__draft_id__preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/drafts/{draft_id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publish Release Draft */
        post: operations["publish_release_draft_v1_portfolios__portfolio_id__earnings_inbox_drafts__draft_id__publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Earnings Batch */
        post: operations["preview_earnings_batch_v1_portfolios__portfolio_id__earnings_inbox_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Publish Earnings Batch */
        post: operations["publish_earnings_batch_v1_portfolios__portfolio_id__earnings_inbox_publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/sensitivity/{listing_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Earnings Sensitivity */
        post: operations["preview_earnings_sensitivity_v1_portfolios__portfolio_id__earnings_inbox_sensitivity__listing_id__post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/earnings-inbox/workspaces/{assessment_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Review Workspace */
        get: operations["get_review_workspace_v1_portfolios__portfolio_id__earnings_inbox_workspaces__assessment_id__get"];
        put?: never;
        /** Update Review Workspace */
        post: operations["update_review_workspace_v1_portfolios__portfolio_id__earnings_inbox_workspaces__assessment_id__post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/execution-challenges": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Execution Challenges */
        get: operations["get_execution_challenges_v1_portfolios__portfolio_id__execution_challenges_get"];
        put?: never;
        /** Request Execution Challenge */
        post: operations["request_execution_challenge_v1_portfolios__portfolio_id__execution_challenges_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/execution-challenges/{challenge_id}/decision": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Decide Execution Challenge */
        post: operations["decide_execution_challenge_v1_portfolios__portfolio_id__execution_challenges__challenge_id__decision_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/gain-history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Gain History */
        get: operations["get_gain_history_v1_portfolios__portfolio_id__gain_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/holding-confirmations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Confirm Holdings */
        post: operations["confirm_holdings_v1_portfolios__portfolio_id__holding_confirmations_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/holding-snapshots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Snapshots */
        get: operations["get_snapshots_v1_portfolios__portfolio_id__holding_snapshots_get"];
        put?: never;
        /** Post Snapshot */
        post: operations["post_snapshot_v1_portfolios__portfolio_id__holding_snapshots_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/anchor": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Anchor */
        get: operations["get_ledger_anchor_v1_portfolios__portfolio_id__ledger_anchor_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/candidates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Candidates */
        get: operations["get_ledger_candidates_v1_portfolios__portfolio_id__ledger_candidates_get"];
        put?: never;
        /** Post Ledger Candidate */
        post: operations["post_ledger_candidate_v1_portfolios__portfolio_id__ledger_candidates_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Candidate */
        get: operations["get_ledger_candidate_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/publication-preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Publication Preview */
        get: operations["get_ledger_publication_preview_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__publication_preview_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/publish": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Ledger Publication */
        post: operations["post_ledger_publication_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__publish_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Ledger Review */
        post: operations["post_ledger_review_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__review_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/listings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Listings */
        get: operations["get_ledger_listings_v1_portfolios__portfolio_id__ledger_listings_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/ownership": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ledger Ownership */
        get: operations["get_ledger_ownership_v1_portfolios__portfolio_id__ledger_ownership_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/ledger/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Ledger Preview */
        post: operations["post_ledger_preview_v1_portfolios__portfolio_id__ledger_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/market-refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Portfolio Market Refresh */
        get: operations["get_portfolio_market_refresh_v1_portfolios__portfolio_id__market_refresh_get"];
        put?: never;
        /** Post Portfolio Market Refresh */
        post: operations["post_portfolio_market_refresh_v1_portfolios__portfolio_id__market_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/operations-coverage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Operations Coverage */
        get: operations["get_operations_coverage_v1_portfolios__portfolio_id__operations_coverage_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Overview */
        get: operations["get_overview_v1_portfolios__portfolio_id__overview_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/risk": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Portfolio Risk */
        get: operations["get_portfolio_risk_v1_portfolios__portfolio_id__risk_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/risk-assessments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Portfolio Risk Assessments */
        get: operations["get_portfolio_risk_assessments_v1_portfolios__portfolio_id__risk_assessments_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/strategy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Read Strategy */
        get: operations["read_strategy_v1_portfolios__portfolio_id__strategy_get"];
        put?: never;
        /** Publish Strategy */
        post: operations["publish_strategy_v1_portfolios__portfolio_id__strategy_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/strategy/discuss": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Discuss Strategy */
        post: operations["discuss_strategy_v1_portfolios__portfolio_id__strategy_discuss_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/target-revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Targets */
        get: operations["get_targets_v1_portfolios__portfolio_id__target_revisions_get"];
        put?: never;
        /** Post Targets */
        post: operations["post_targets_v1_portfolios__portfolio_id__target_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/target-revisions/{revision_id}/accept": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Accept */
        post: operations["post_accept_v1_portfolios__portfolio_id__target_revisions__revision_id__accept_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/transactions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Transactions */
        get: operations["get_transactions_v1_portfolios__portfolio_id__transactions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/transactions/{transaction_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Transaction */
        get: operations["get_transaction_v1_portfolios__portfolio_id__transactions__transaction_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/transactions/{transaction_id}/corrections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Correct Transaction */
        post: operations["correct_transaction_v1_portfolios__portfolio_id__transactions__transaction_id__corrections_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/portfolios/{portfolio_id}/transactions/{transaction_id}/corrections/preview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Preview Transaction Correction */
        post: operations["preview_transaction_correction_v1_portfolios__portfolio_id__transactions__transaction_id__corrections_preview_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/ranking-definitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ranking Definitions */
        get: operations["get_ranking_definitions_v1_ranking_definitions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/ranking-runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ranking Runs */
        get: operations["get_ranking_runs_v1_ranking_runs_get"];
        put?: never;
        /** Post Ranking Run */
        post: operations["post_ranking_run_v1_ranking_runs_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/ranking-runs/{run_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Ranking Run */
        get: operations["get_ranking_run_v1_ranking_runs__run_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/recurring-operations/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Recurring Operations Status */
        get: operations["get_recurring_operations_status_v1_recurring_operations_status_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/reported-fundamental-definitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Reported Fundamental Definitions */
        get: operations["get_reported_fundamental_definitions_v1_reported_fundamental_definitions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-agent-operations/acknowledgments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Agent Acknowledgment */
        post: operations["post_research_agent_acknowledgment_v1_research_agent_operations_acknowledgments_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-agent-operations/delivery-failures": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Agent Delivery Failure */
        post: operations["post_research_agent_delivery_failure_v1_research_agent_operations_delivery_failures_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-agent-operations/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Agent Events */
        get: operations["get_research_agent_events_v1_research_agent_operations_events_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-agent-operations/proposals/{proposal_domain}/{candidate_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Agent Proposal Status */
        get: operations["get_research_agent_proposal_status_v1_research_agent_operations_proposals__proposal_domain___candidate_id__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-agent-operations/{agent_role}/work": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Agent Work */
        post: operations["post_research_agent_work_v1_research_agent_operations__agent_role__work_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-queue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Review Queue */
        get: operations["get_research_review_queue_v1_research_queue_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-queue/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Review History */
        get: operations["get_research_review_history_v1_research_queue_history_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-queue/{task_id}/complete": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Queue Completion */
        post: operations["post_research_queue_completion_v1_research_queue__task_id__complete_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-revisions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Revision */
        post: operations["post_research_revision_v1_research_revisions_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-triggers": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Triggers */
        get: operations["get_research_triggers_v1_research_triggers_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-triggers/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Research Triggers Refresh */
        post: operations["post_research_triggers_refresh_v1_research_triggers_refresh_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/research-triggers/{trigger_id}/context": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Research Trigger Context */
        get: operations["get_research_trigger_context_v1_research_triggers__trigger_id__context_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/return-methodologies": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Return Methodologies */
        get: operations["get_return_methodologies_v1_return_methodologies_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/score-definitions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Score Definitions */
        get: operations["get_score_definitions_v1_score_definitions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/securities/{security_id}/listings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Post Listing */
        post: operations["post_listing_v1_securities__security_id__listings_post"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe */
        get: operations["get_universe_v1_universe_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/earnings-calendar/{month}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Universe Calendar */
        get: operations["universe_calendar_v1_universe_earnings_calendar__month__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/estimate-momentum-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Estimate Momentum Summary */
        get: operations["get_universe_estimate_momentum_summary_v1_universe_estimate_momentum_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/execution-pace-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Execution Pace Summary */
        get: operations["get_universe_execution_pace_summary_v1_universe_execution_pace_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/market-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Market Summary */
        get: operations["get_universe_market_summary_v1_universe_market_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/model-output-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Model Output Summary */
        get: operations["get_universe_model_output_summary_v1_universe_model_output_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/ranking-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Ranking Summary */
        get: operations["get_universe_ranking_summary_v1_universe_ranking_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/universe/score-summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get Universe Score Summary */
        get: operations["get_universe_score_summary_v1_universe_score_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Portfolio */
        get: operations["visitor_portfolio_v1_visitor_portfolio_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/calendar/{month}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Calendar */
        get: operations["visitor_calendar_v1_visitor_portfolio_calendar__month__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/companies/{issuer}/{listing}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Company */
        get: operations["visitor_company_v1_visitor_portfolio_companies__issuer___listing__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/comparison": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Comparison */
        get: operations["visitor_comparison_v1_visitor_portfolio_comparison_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/directory": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Directory */
        get: operations["visitor_directory_v1_visitor_portfolio_directory_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/performance": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Performance */
        get: operations["visitor_performance_v1_visitor_portfolio_performance_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/review": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Review */
        get: operations["visitor_review_v1_visitor_portfolio_review_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/risk/{window}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Risk */
        get: operations["visitor_risk_v1_visitor_portfolio_risk__window__get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/summary": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Summary */
        get: operations["visitor_summary_v1_visitor_portfolio_summary_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/v1/visitor/portfolio/transactions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Visitor Transactions */
        get: operations["visitor_transactions_v1_visitor_portfolio_transactions_get"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** AcceptedAssumption */
        AcceptedAssumption: {
            /** Field */
            field: string;
            /**
             * Unit
             * @enum {string}
             */
            unit: "ratio" | "billion shares";
            /** Value */
            value: string;
        };
        /** AccountPerformancePoint */
        AccountPerformancePoint: {
            /** Cash Balance */
            cash_balance?: string | null;
            /** Confirmed Holdings Value */
            confirmed_holdings_value?: string | null;
            /** Cumulative Return */
            cumulative_return: string | null;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Drawdown */
            drawdown: string | null;
            /** Estimated Cumulative Return */
            estimated_cumulative_return?: string | null;
            /** Estimated Drawdown */
            estimated_drawdown?: string | null;
            /** Estimated Net Gain */
            estimated_net_gain?: string | null;
            /** Estimated Portfolio Value */
            estimated_portfolio_value?: string | null;
            /** Estimated Since */
            estimated_since?: string | null;
            /** Holdings Confirmed Day */
            holdings_confirmed_day?: string | null;
            /** Net Contributed Capital */
            net_contributed_capital?: string | null;
            /** Net Dividends */
            net_dividends?: string | null;
            /** Net Gain */
            net_gain: string | null;
            /** Portfolio Value */
            portfolio_value: string | null;
        };
        /** @enum {string} */
        ActivityKind: "BUY" | "SELL" | "DIVIDEND" | "SPLIT" | "DEPOSIT" | "WITHDRAWAL" | "INTEREST" | "FEE" | "TAX" | "CASH_TRANSFER" | "SECURITY_TRANSFER";
        /**
         * Actor
         * @enum {string}
         */
        Actor: "LOCAL_USER" | "SYSTEM" | "IMPORT";
        /** AdditionalModelContractCandidate */
        "AdditionalModelContractCandidate-Input": {
            /**
             * Actor
             * @default IMPORT
             * @constant
             */
            actor: "IMPORT";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            owner_cash_flow?: components["schemas"]["OwnerCashFlowInput-Input"] | null;
            /** Rationale */
            rationale?: string | null;
            residual_income?: components["schemas"]["ResidualIncomeInput-Input"] | null;
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id: string;
        };
        /** AdditionalModelContractCandidate */
        "AdditionalModelContractCandidate-Output": {
            /**
             * Actor
             * @default IMPORT
             * @constant
             */
            actor: "IMPORT";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            owner_cash_flow?: components["schemas"]["OwnerCashFlowInput-Output"] | null;
            /** Rationale */
            rationale?: string | null;
            residual_income?: components["schemas"]["ResidualIncomeInput-Output"] | null;
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id: string;
        };
        /** AdditionalModelContractFieldChange */
        AdditionalModelContractFieldChange: {
            /** Path */
            path: string;
            /** Previous */
            previous: string | null;
            /** Proposed */
            proposed: string | null;
        };
        /** AdditionalModelContractImportRead */
        AdditionalModelContractImportRead: {
            model: components["schemas"]["ExtendedFinancialModelRead"];
            /** Revision */
            revision: components["schemas"]["OwnerCashFlowRevisionRead"] | components["schemas"]["ResidualIncomeRevisionRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "IMPORTED" | "ALREADY_IMPORTED";
        };
        /** AdditionalModelContractPreviewRead */
        AdditionalModelContractPreviewRead: {
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            calculated_outputs: components["schemas"]["FinancialModelCalculationOutputsRead"] | null;
            /** Changes */
            changes: components["schemas"]["AdditionalModelContractFieldChange"][];
            current_outputs: components["schemas"]["FinancialModelCalculationOutputsRead"];
            /**
             * Current Revision Id
             * Format: uuid
             */
            current_revision_id: string;
            /** Current Revision Number */
            current_revision_number: number;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Output Changes */
            output_changes: components["schemas"]["AdditionalModelContractFieldChange"][];
            /** Projection Changes */
            projection_changes: components["schemas"]["AdditionalModelContractFieldChange"][];
            /** Reason */
            reason: string | null;
            /** Source Revision Id */
            source_revision_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "NO_CHANGES" | "RATIONALE_REQUIRED" | "CONFLICT" | "ALREADY_IMPORTED";
        };
        /** AdditionalModelPortableContractV2 */
        "AdditionalModelPortableContractV2-Input": {
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Base Revision Number */
            base_revision_number: number;
            candidate_revision: components["schemas"]["AdditionalModelContractCandidate-Input"];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Version
             * @default 2.1.0
             * @enum {string}
             */
            contract_version: "2.0.0" | "2.1.0";
            /**
             * Exported At
             * Format: date-time
             */
            exported_at: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /**
             * Model Type
             * @enum {string}
             */
            model_type: "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE";
            proposal?: components["schemas"]["FinancialModelProposalProvenance"] | null;
            /** Source Model Key */
            source_model_key: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceReference"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** AdditionalModelPortableContractV2 */
        "AdditionalModelPortableContractV2-Output": {
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Base Revision Number */
            base_revision_number: number;
            candidate_revision: components["schemas"]["AdditionalModelContractCandidate-Output"];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Version
             * @default 2.1.0
             * @enum {string}
             */
            contract_version: "2.0.0" | "2.1.0";
            /**
             * Exported At
             * Format: date-time
             */
            exported_at: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /**
             * Model Type
             * @enum {string}
             */
            model_type: "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE";
            proposal?: components["schemas"]["FinancialModelProposalProvenance"] | null;
            /** Source Model Key */
            source_model_key: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceReference"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** AgentContextCoverage */
        AgentContextCoverage: {
            /** Latest Recorded At */
            latest_recorded_at?: string | null;
            /** Reason */
            reason?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "PARTIAL" | "NO_DATA" | "AMBIGUOUS" | "UNSUPPORTED";
            /**
             * Truncated
             * @default false
             */
            truncated: boolean;
        };
        /** AgentContextNativeModel */
        AgentContextNativeModel: {
            accepted_revision: components["schemas"]["FinancialModelRevisionSummary"];
            /** Driver Projections */
            driver_projections: components["schemas"]["FinancialModelDriverProjectionRead"][];
            /** Drivers Truncated */
            drivers_truncated: boolean;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /** Model Type */
            model_type: string;
            /** Revision History Href */
            revision_history_href: string;
            source_scenario?: components["schemas"]["SourceScenarioInput"] | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /**
         * AgentContextSecIdentity
         * @description Point-in-time reviewed SEC mapping; public issuer identity only.
         */
        AgentContextSecIdentity: {
            /** Cik */
            cik?: string | null;
            /** Evidence Source */
            evidence_source?: string | null;
            /** Recorded At */
            recorded_at?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "MAPPED" | "UNMAPPED" | "AMBIGUOUS" | "INVALID";
        };
        /** @enum {string} */
        AgentKind: "MARKET_EXPECTATIONS" | "SHARED_EXPOSURES";
        /** AgentOwnerCashFlowProposalMethod */
        "AgentOwnerCashFlowProposalMethod-Input": {
            inputs: components["schemas"]["OwnerCashFlowInput-Input"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "OWNER_CASH_FLOW_10Y";
        };
        /** AgentOwnerCashFlowProposalMethod */
        "AgentOwnerCashFlowProposalMethod-Output": {
            inputs: components["schemas"]["OwnerCashFlowInput-Output"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "OWNER_CASH_FLOW_10Y";
        };
        /** AgentReceipt */
        AgentReceipt: {
            /** Cached Tokens */
            cached_tokens: number | null;
            /** Comparison */
            comparison: boolean;
            /** Duration Ms */
            duration_ms: number;
            /** Estimated Usd */
            estimated_usd: number | null;
            /** Input Tokens */
            input_tokens: number | null;
            /** Model */
            model: string;
            /** Output Tokens */
            output_tokens: number | null;
            /** Policy Version */
            policy_version: string;
            /**
             * Profile
             * @enum {string}
             */
            profile: "auto" | "quick" | "standard" | "deep";
            /** Prompt Version */
            prompt_version: string;
            /** Reasoning */
            reasoning: ("none" | "low" | "medium" | "high" | "xhigh" | "max") | null;
            /** Reasoning Tokens */
            reasoning_tokens: number | null;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            task: components["schemas"]["Task"];
        };
        /** AgentResidualIncomeProposalMethod */
        "AgentResidualIncomeProposalMethod-Input": {
            inputs: components["schemas"]["ResidualIncomeInput-Input"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "RESIDUAL_INCOME_10Y_FADE";
        };
        /** AgentResidualIncomeProposalMethod */
        "AgentResidualIncomeProposalMethod-Output": {
            inputs: components["schemas"]["ResidualIncomeInput-Output"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "RESIDUAL_INCOME_10Y_FADE";
        };
        /** @enum {string} */
        AgentTrigger: "MANUAL" | "INPUT_CHANGE";
        /** AgentUfcfDcfProposalMethod */
        "AgentUfcfDcfProposalMethod-Input": {
            inputs: components["schemas"]["DcfCalculationInput-Input"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "UFCF_DCF_10Y_FADE";
        };
        /** AgentUfcfDcfProposalMethod */
        "AgentUfcfDcfProposalMethod-Output": {
            inputs: components["schemas"]["DcfCalculationInput-Output"];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            methodology: "UFCF_DCF_10Y_FADE";
        };
        /** AllocationInput */
        "AllocationInput-Input": {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Weight */
            weight: number | string;
        };
        /** AllocationInput */
        "AllocationInput-Output": {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Weight */
            weight: string;
        };
        /** AssumptionQueue */
        AssumptionQueue: {
            /** Items */
            items: components["schemas"]["AssumptionReview"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
        };
        /** AssumptionReview */
        AssumptionReview: {
            /** Draft */
            draft: {
                [key: string]: string;
            };
            /** Driver */
            driver: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Replacement */
            replacement: string | null;
            report: components["schemas"]["Review"];
            /** Updated At */
            updated_at: string | null;
            /** Value */
            value: string;
            /** Version */
            version: number;
        };
        /** AttentionEventRead */
        AttentionEventRead: {
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /** Current Value */
            current_value?: string | null;
            /** Effective At */
            effective_at: string | null;
            /**
             * Event Type
             * @enum {string}
             */
            event_type: "MODEL_REVISION" | "MODEL_OUTPUT_IMPORT" | "EXPECTED_IRR_CHANGE" | "CONSENSUS_REVISION" | "NEW_FILING" | "PRICE_MOVE" | "RANK_CHANGE" | "EXECUTION_PACE_CHANGE" | "DATA_QUALITY" | "RISK_ASSESSMENT" | "RESEARCH_PROPOSAL";
            /** Explanation */
            explanation: string;
            /** Href */
            href: string | null;
            /** Id */
            id: string;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Prior Value */
            prior_value?: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /**
             * Severity
             * @enum {string}
             */
            severity: "HIGH" | "MEDIUM" | "LOW";
            /** Source Domain */
            source_domain: string;
            /** Source Id */
            source_id: string | null;
            /** Source Reference */
            source_reference: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "REVIEW" | "INFORMATIONAL";
            /**
             * Time Precision
             * @enum {string}
             */
            time_precision: "TIMESTAMP" | "DATE" | "UNKNOWN";
            /** Title */
            title: string;
            /** Unit */
            unit?: string | null;
        };
        /** AttentionFeedRead */
        AttentionFeedRead: {
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Events */
            events: components["schemas"]["AttentionEventRead"][];
            /** Lookback Days */
            lookback_days: number;
            /** Total */
            total: number;
        };
        /** BatchInput */
        BatchInput: {
            /** Assessments */
            assessments: {
                [key: string]: unknown;
            }[];
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
        };
        /** BatchResult */
        BatchResult: {
            /** Digest */
            digest: string;
            /** Items */
            items: components["schemas"]["PreviewItem"][];
            /** Revision Ids */
            revision_ids: string[];
        };
        /** BookingReplay */
        BookingReplay: {
            /** Actual Tenths */
            actual_tenths: number | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Correction Ids */
            correction_ids: string[];
            /** Gap Tenths */
            gap_tenths: number | null;
            /** High Tenths */
            high_tenths: number;
            /** Low Tenths */
            low_tenths: number;
            /**
             * Report Id
             * Format: uuid
             */
            report_id: string;
            /**
             * State
             * @enum {string}
             */
            state: "REVIEW" | "IN_RANGE" | "MISSING" | "CORRECTION";
        };
        /** CalculationEntryPriceRead */
        CalculationEntryPriceRead: {
            /** Required Return */
            required_return: string;
            /** Unavailable Reason */
            unavailable_reason: string | null;
            /** Weighted Entry Price */
            weighted_entry_price: string | null;
        };
        /** CalendarEvent */
        CalendarEvent: {
            /**
             * Actuals
             * @default []
             */
            actuals: components["schemas"]["ReportedValue"][];
            /**
             * Assumptions
             * @default []
             */
            assumptions: components["schemas"]["AcceptedAssumption"][];
            /** Captured At */
            captured_at?: string | null;
            /** Company */
            company: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Expected */
            expected: boolean;
            /** Form */
            form: string;
            /** Listing Id */
            listing_id: string | null;
            /** Period End */
            period_end: string | null;
            /** Ticker */
            ticker: string | null;
            /** Title */
            title: string;
            /** Url */
            url: string | null;
        };
        /**
         * CandidateGateEvidenceType
         * @enum {string}
         */
        CandidateGateEvidenceType: "RESEARCH_REVISION" | "THESIS_REVISION" | "THESIS_CLAIM" | "SCORE_ASSESSMENT" | "FINANCIAL_MODEL_OUTPUT" | "LEGACY_MODEL_OUTPUT" | "SOURCE_DOCUMENT" | "SOURCE_URL";
        /**
         * CandidateGateOutcome
         * @enum {string}
         */
        CandidateGateOutcome: "NOT_ASSESSED" | "INCOMPLETE" | "PASS" | "FAIL" | "DATA_CHECK";
        /** CandidatePipelineEvidenceInput */
        CandidatePipelineEvidenceInput: {
            evidence_type: components["schemas"]["CandidateGateEvidenceType"];
            /** Note */
            note?: string | null;
            /** Reference Id */
            reference_id?: string | null;
            /** @default SUPPORTS */
            relationship: components["schemas"]["ThesisEvidenceRelationship"];
            /** Source Url */
            source_url?: string | null;
        };
        /** CandidatePipelineEvidenceOption */
        CandidatePipelineEvidenceOption: {
            /** Availability Status */
            availability_status: string;
            /** Current */
            current: boolean;
            evidence_type: components["schemas"]["CandidateGateEvidenceType"];
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr?: string | null;
            /** Label */
            label: string;
            /**
             * Reference Id
             * Format: uuid
             */
            reference_id: string;
        };
        /** CandidatePipelineEvidenceRead */
        CandidatePipelineEvidenceRead: {
            evidence_type: components["schemas"]["CandidateGateEvidenceType"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Note */
            note?: string | null;
            /** Reference Id */
            reference_id?: string | null;
            /** @default SUPPORTS */
            relationship: components["schemas"]["ThesisEvidenceRelationship"];
            /** Source Url */
            source_url?: string | null;
        };
        /** CandidatePipelineGateInput */
        CandidatePipelineGateInput: {
            /** Evidence */
            evidence?: components["schemas"]["CandidatePipelineEvidenceInput"][];
            gate: components["schemas"]["CandidateResearchStage"];
            /**
             * Normalized Per Share Basis Confirmed
             * @default false
             */
            normalized_per_share_basis_confirmed: boolean;
            outcome: components["schemas"]["CandidateGateOutcome"];
            /** Rationale */
            rationale?: string | null;
        };
        /** CandidatePipelineGateRead */
        CandidatePipelineGateRead: {
            /** Evidence */
            evidence?: components["schemas"]["CandidatePipelineEvidenceRead"][];
            gate: components["schemas"]["CandidateResearchStage"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Normalized Per Share Basis Confirmed
             * @default false
             */
            normalized_per_share_basis_confirmed: boolean;
            outcome: components["schemas"]["CandidateGateOutcome"];
            /** Rationale */
            rationale?: string | null;
        };
        /** CandidatePipelinePublicationResult */
        CandidatePipelinePublicationResult: {
            /**
             * Result
             * @enum {string}
             */
            result: "RECORDED" | "ALREADY_RECORDED";
            revision: components["schemas"]["CandidatePipelineRevisionRead"];
        };
        /** CandidatePipelineQueueEntry */
        CandidatePipelineQueueEntry: {
            /** Candidate Tier */
            candidate_tier: ("HIGH" | "LOW") | null;
            company: components["schemas"]["CompanyRead"];
            current_revision: components["schemas"]["CandidatePipelineRevisionSummaryRead"] | null;
            disposition: components["schemas"]["CandidateResearchDisposition"] | null;
            /** Priority Recorded At */
            priority_recorded_at: string | null;
            /** Priority Seed */
            priority_seed: string | null;
            /** Research Rank Position */
            research_rank_position: number | null;
            /** Research Rank Reason */
            research_rank_reason: string | null;
            research_rank_status: components["schemas"]["RankingEntryStatus"] | null;
            stage: components["schemas"]["CandidateResearchStage"] | null;
            /**
             * Status
             * @enum {string}
             */
            status: "NOT_STARTED" | "IN_PROGRESS" | "BLOCKED" | "COMPLETE";
        };
        /** CandidatePipelineRevisionCreate */
        CandidatePipelineRevisionCreate: {
            actor: components["schemas"]["Actor"];
            /** Author Id */
            author_id: string;
            disposition?: components["schemas"]["CandidateResearchDisposition"] | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Expected Revision Id */
            expected_revision_id?: string | null;
            /** Gates */
            gates: components["schemas"]["CandidatePipelineGateInput"][];
            /** Next Action */
            next_action?: string | null;
            /** Rationale */
            rationale: string;
            /** Source */
            source?: string | null;
            stage: components["schemas"]["CandidateResearchStage"];
            /**
             * Submission Id
             * Format: uuid
             */
            submission_id: string;
            /** Unresolved Questions */
            unresolved_questions?: string[];
        };
        /** CandidatePipelineRevisionRead */
        CandidatePipelineRevisionRead: {
            actor: components["schemas"]["Actor"];
            /** Author Id */
            author_id: string;
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Content Fingerprint */
            content_fingerprint: string;
            disposition: components["schemas"]["CandidateResearchDisposition"] | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Gates */
            gates: components["schemas"]["CandidatePipelineGateRead"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Next Action */
            next_action: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Source */
            source: string | null;
            stage: components["schemas"]["CandidateResearchStage"];
            /**
             * Submission Id
             * Format: uuid
             */
            submission_id: string;
            /** Unresolved Questions */
            unresolved_questions: string[];
        };
        /** CandidatePipelineRevisionSummaryRead */
        CandidatePipelineRevisionSummaryRead: {
            /** Author Id */
            author_id: string;
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            current_gate_outcome: components["schemas"]["CandidateGateOutcome"];
            disposition: components["schemas"]["CandidateResearchDisposition"] | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Next Action */
            next_action: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            stage: components["schemas"]["CandidateResearchStage"];
            /** Unresolved Questions */
            unresolved_questions: string[];
        };
        /**
         * CandidateResearchDisposition
         * @enum {string}
         */
        CandidateResearchDisposition: "WATCHLIST" | "INCUBATE" | "DROP";
        /**
         * CandidateResearchStage
         * @enum {string}
         */
        CandidateResearchStage: "DISCOVERY" | "INITIAL_SCREEN" | "QUALITY_DURABILITY" | "FUNDAMENTAL_COMPOUNDING" | "DEEP_DIVE" | "RESOLUTION";
        /** CaptureApproval */
        CaptureApproval: {
            /** Acknowledged Duplicate Id */
            acknowledged_duplicate_id?: string | null;
            /** Draft */
            draft: components["schemas"]["CashBooking-Input"] | components["schemas"]["DividendBooking-Input"] | components["schemas"]["NetDividendBooking-Input"] | components["schemas"]["TradeBooking-Input"];
            /** Expected Review Sha256 */
            expected_review_sha256: string;
        };
        /** CaptureAudit */
        CaptureAudit: {
            /** Original */
            original: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"];
            /** Revisions */
            revisions: components["schemas"]["RevisionRead"][];
        };
        /** CaptureHistory */
        CaptureHistory: {
            /** Has More */
            has_more: boolean;
            /** Items */
            items: components["schemas"]["CaptureReceipt"][];
        };
        /** CapturePreview */
        CapturePreview: {
            /** Cash Effect */
            cash_effect: string;
            /** Draft */
            draft: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"];
            /** Existing Id */
            existing_id: string | null;
            listing: components["schemas"]["LedgerListingRead"] | null;
            /** Possible Duplicate Id */
            possible_duplicate_id: string | null;
            /** Possible Duplicate Origin */
            possible_duplicate_origin?: ("ACCEPTED_LEDGER" | "BROKER_HISTORY" | "AMENDED_CAPTURE") | null;
            /** Quantity Effect */
            quantity_effect: string | null;
            /** Review Sha256 */
            review_sha256: string;
        };
        /** CaptureReceipt */
        CaptureReceipt: {
            /**
             * Approved At
             * Format: date-time
             */
            approved_at: string;
            /** Cash Effect */
            cash_effect: string;
            /** Draft */
            draft: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            listing: components["schemas"]["LedgerListingRead"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Quantity Effect */
            quantity_effect: string | null;
            /** Review Sha256 */
            review_sha256: string;
            /**
             * Revision
             * @default 0
             */
            revision: number;
        };
        /** CapturedObservation */
        CapturedObservation: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /** Basis */
            basis: string;
            /** Fiscal Period */
            fiscal_period: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ANALYST_CONSENSUS" | "ANALYST_ESTIMATE" | "REPORTED_ACTUAL" | "MANAGEMENT_GUIDANCE";
            /** Locator */
            locator: string;
            /** Metric */
            metric: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Publisher */
            publisher: string;
            /**
             * Retrieved At
             * Format: date-time
             */
            retrieved_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Source Url */
            source_url: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** CaseInputs */
        CaseInputs: {
            /** Probability */
            probability: string;
            /** Terminal Growth */
            terminal_growth: string;
            /** Year10 Ufcf Growth */
            year10_ufcf_growth: string;
        };
        /** CashBooking */
        "CashBooking-Input": {
            /** Account Label */
            account_label: string;
            /** Amount */
            amount: number | string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "DEPOSIT" | "WITHDRAWAL" | "FEE" | "TAX";
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
        };
        /** CashBooking */
        "CashBooking-Output": {
            /** Account Label */
            account_label: string;
            /** Amount */
            amount: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "DEPOSIT" | "WITHDRAWAL" | "FEE" | "TAX";
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
        };
        /** CashInput */
        "CashInput-Input": {
            /** Balance */
            balance: (number | string) | null;
            /** Currency */
            currency: string;
        };
        /** CashInput */
        "CashInput-Output": {
            /** Balance */
            balance: string | null;
            /** Currency */
            currency: string;
        };
        /** CashValuation */
        CashValuation: {
            /** Balance */
            balance: string | null;
            /** Base Market Value */
            base_market_value: string | null;
            /** Currency */
            currency: string;
            /** Fx Effective At */
            fx_effective_at?: string | null;
            /** Fx Rate */
            fx_rate?: string | null;
            /** Portfolio Weight */
            portfolio_weight?: string | null;
            /**
             * Valuation Status
             * @enum {string}
             */
            valuation_status: "VALUED" | "FX_UNAVAILABLE" | "BALANCE_UNAVAILABLE";
        };
        /** @enum {string} */
        ChallengeAction: "ACCEPT" | "REJECT";
        /** ChallengeDecisionRead */
        ChallengeDecisionRead: {
            action: components["schemas"]["ChallengeAction"];
            /**
             * Decided At
             * Format: date-time
             */
            decided_at: string;
            /** Note */
            note?: string | null;
            /** Reviewer Id */
            reviewer_id: string;
            /** Thesis Revision Id */
            thesis_revision_id: string | null;
        };
        /** ChallengeDecisionRequest */
        ChallengeDecisionRequest: {
            action: components["schemas"]["ChallengeAction"];
            /** Note */
            note?: string | null;
        };
        /** ChallengeEvidenceRead */
        ChallengeEvidenceRead: {
            /** Detail */
            detail: string;
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Published At */
            published_at: string | null;
            /** Recorded At */
            recorded_at: string | null;
            relationship: components["schemas"]["SourceRelationship"];
            /** Source Url */
            source_url: string | null;
        };
        /** ChallengeFindingRead */
        ChallengeFindingRead: {
            /** Evidence */
            evidence: components["schemas"]["ChallengeEvidenceRead"][];
            outcome: components["schemas"]["ChallengeOutcome"];
            proposal: components["schemas"]["ChallengeProposalRead"] | null;
            /** Provider Model */
            provider_model: string | null;
            /** Summary */
            summary: string;
        };
        /** @enum {string} */
        ChallengeOutcome: "VIEW_HOLDS" | "INCONCLUSIVE" | "PROPOSED_UPDATE";
        /** ChallengeProposalRead */
        ChallengeProposalRead: {
            /** Claim Key */
            claim_key?: string | null;
            /** Previous Statement */
            previous_statement: string | null;
            /** Rationale */
            rationale: string;
            /** Statement */
            statement: string;
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** @enum {string} */
        ChallengeStatus: "QUEUED" | "RUNNING" | "COMPLETE" | "FAILED";
        /** CheckResult */
        CheckResult: {
            /** Listing */
            listing: string;
            /** Message */
            message: string;
        };
        /** ClaimText */
        ClaimText: {
            /** Statement */
            statement: string;
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** CompanyAgentContextV1 */
        CompanyAgentContextV1: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            company: components["schemas"]["CompanyRead"];
            /** Consensus Continuity Status */
            consensus_continuity_status: string;
            /** Consensus Periods */
            consensus_periods: components["schemas"]["ConsensusEstimatePeriodRead"][];
            /** Consensus Provider Id */
            consensus_provider_id: string | null;
            consensus_status: components["schemas"]["AgentContextCoverage"];
            /**
             * Contract Type
             * @default CompanyAgentContextV1
             * @constant
             */
            contract_type: "CompanyAgentContextV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** Current Research */
            current_research: components["schemas"]["ResearchRevisionRead"][];
            /** Current Theses */
            current_theses: components["schemas"]["InvestmentThesisRevisionRead"][];
            /**
             * Generated At
             * Format: date-time
             */
            generated_at: string;
            /** Guidance Observations */
            guidance_observations: components["schemas"]["CompanyGuidanceObservationRead"][];
            guidance_status: components["schemas"]["AgentContextCoverage"];
            identity: components["schemas"]["AgentContextCoverage"];
            imported_model_outputs: components["schemas"]["CompanyModelOutputsCurrentRead"] | null;
            imported_outputs_status: components["schemas"]["AgentContextCoverage"];
            /**
             * Known At
             * Format: date-time
             */
            known_at: string;
            /** Listings */
            listings: components["schemas"]["ListingRead"][];
            mandate?: components["schemas"]["MandateRevision"] | null;
            /** Metric Definitions */
            metric_definitions: components["schemas"]["CompanyMetricDefinitionRead"][];
            /** Metric Observations */
            metric_observations: components["schemas"]["CompanyMetricObservationRead"][];
            metrics_status: components["schemas"]["AgentContextCoverage"];
            /** Native Models */
            native_models: components["schemas"]["AgentContextNativeModel"][];
            native_models_status: components["schemas"]["AgentContextCoverage"];
            portfolio: components["schemas"]["CompanyPortfolioContext"] | null;
            portfolio_holdings_authority: components["schemas"]["HoldingsAuthorityRead"] | null;
            /** Portfolio Id */
            portfolio_id: string | null;
            /** Portfolio Snapshot Id */
            portfolio_snapshot_id: string | null;
            portfolio_status: components["schemas"]["AgentContextCoverage"];
            /** Portfolio Target Revision Id */
            portfolio_target_revision_id: string | null;
            research_status: components["schemas"]["AgentContextCoverage"];
            /** Resource Links */
            resource_links: {
                [key: string]: string;
            };
            sec_identity?: components["schemas"]["AgentContextSecIdentity"] | null;
            /** Securities */
            securities: components["schemas"]["SecurityRead"][];
            thesis_status: components["schemas"]["AgentContextCoverage"];
        };
        /** CompanyCandidatePipelineRead */
        CompanyCandidatePipelineRead: {
            company: components["schemas"]["CompanyRead"];
            /** Evidence Options */
            evidence_options: components["schemas"]["CandidatePipelineEvidenceOption"][];
            /** History */
            history: components["schemas"]["CandidatePipelineRevisionRead"][];
            lifecycle: components["schemas"]["Lifecycle"] | null;
            queue_entry: components["schemas"]["CandidatePipelineQueueEntry"];
        };
        /** CompanyConsensusEstimatesRead */
        CompanyConsensusEstimatesRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Continuity Status
             * @enum {string}
             */
            continuity_status: "PRIMARY_SELECTED" | "FALLBACK_SELECTED" | "PRIMARY_NO_DATA" | "NO_MAPPING" | "AMBIGUOUS_FALLBACK";
            /** Known At */
            known_at: string | null;
            /** Providers */
            providers: components["schemas"]["ConsensusEstimateProviderRead"][];
            /** Selected Provider Id */
            selected_provider_id: string | null;
        };
        /** CompanyCreate */
        CompanyCreate: {
            /** Name */
            name: string;
            /** Reporting Currency */
            reporting_currency?: string | null;
        };
        /** CompanyDecisionEvaluationRead */
        CompanyDecisionEvaluationRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Horizon Days */
            horizon_days: number[];
            /** Limitations */
            limitations: string[];
            /** Minimum Cross Section Sample */
            minimum_cross_section_sample: number;
            /**
             * Outcome Known At
             * Format: date-time
             */
            outcome_known_at: string;
            /** Portfolio Implementation Reason */
            portfolio_implementation_reason: string;
            /** Portfolio Implementation Status */
            portfolio_implementation_status: string;
            /** Scenario Evaluations */
            scenario_evaluations: components["schemas"]["ScenarioEvaluationRead"][];
            /** Signals */
            signals: components["schemas"]["DecisionSignalEvaluationRead"][];
            /** Summaries */
            summaries: components["schemas"]["DecisionEvaluationSummaryRead"][];
            /** Valuation Scenarios */
            valuation_scenarios: components["schemas"]["ValuationScenarioContextRead"][];
        };
        /** CompanyDetail */
        CompanyDetail: {
            company: components["schemas"]["CompanyRead"];
            holding_snapshot: components["schemas"]["SnapshotRead"] | null;
            /** Lifecycle History */
            lifecycle_history: components["schemas"]["LifecycleEventRead"][];
            /** Listings */
            listings: components["schemas"]["ListingRead"][];
            portfolio: components["schemas"]["PortfolioRead"] | null;
            portfolio_context: components["schemas"]["CompanyPortfolioContext"] | null;
            /** Positions */
            positions: components["schemas"]["HoldingContext"][];
            /** Securities */
            securities: components["schemas"]["SecurityRead"][];
            /** Target Revision Id */
            target_revision_id: string | null;
            /** Target Weight */
            target_weight: string | null;
        };
        /** CompanyEstimateMomentumRead */
        CompanyEstimateMomentumRead: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /**
             * Availability
             * @enum {string}
             */
            availability: "AVAILABLE" | "DIRECTION_ONLY" | "INSUFFICIENT_HISTORY" | "NO_MAPPING" | "AMBIGUOUS_SOURCE";
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Confidence */
            confidence: string;
            /** Confidence Adjusted Score */
            confidence_adjusted_score: string | null;
            /**
             * Confidence Band
             * @enum {string}
             */
            confidence_band: "HIGH" | "MEDIUM" | "LOW" | "COLLECTING" | "NO_DATA";
            /** Coverage Count */
            coverage_count: number;
            /** Coverage Fraction */
            coverage_fraction: string;
            /** Coverage Total */
            coverage_total: number;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID" | "NO_DATA";
            /** Direction */
            direction: ("POSITIVE" | "MILD_POSITIVE" | "NEUTRAL_MIXED" | "MILD_NEGATIVE" | "NEGATIVE") | null;
            /**
             * Freshness
             * @enum {string}
             */
            freshness: "FRESH" | "STALE" | "DATA_CHECK" | "NO_DATA";
            /** Known At */
            known_at: string | null;
            /** Latest Snapshot Date */
            latest_snapshot_date: string | null;
            /** Methodology Version */
            methodology_version: string;
            /** Periods */
            periods: components["schemas"]["EstimateMomentumPeriodRead"][];
            /** Provider Id */
            provider_id: string | null;
            /** Raw Score */
            raw_score: string | null;
            /** Reason */
            reason: string | null;
        };
        /** CompanyExecutionPaceRead */
        CompanyExecutionPaceRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            current: components["schemas"]["ExecutionPaceHistoryEntry"] | null;
            /** History */
            history: components["schemas"]["ExecutionPaceHistoryEntry"][];
        };
        /** CompanyExpectedReturnAttributionRead */
        CompanyExpectedReturnAttributionRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            context_changes: components["schemas"]["ExpectedReturnAttributionContextChangesRead"];
            current: components["schemas"]["ExpectedReturnAttributionStateRead"];
            /** Drivers */
            drivers: components["schemas"]["ExpectedReturnAttributionDriverRead"][];
            /** Estimate Context Note */
            estimate_context_note: string;
            /** Expected Irr Change */
            expected_irr_change: string | null;
            /**
             * Method
             * @enum {string}
             */
            method: "SYMMETRIC_COUNTERFACTUAL_SHAPLEY" | "UNAVAILABLE";
            prior: components["schemas"]["ExpectedReturnAttributionStateRead"];
            /** Residual */
            residual: string | null;
            /** Residual Reason */
            residual_reason: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ATTRIBUTED" | "OUTPUTS_ONLY" | "MISSING_RETURN" | "RETURN_SEMANTICS_CHANGE" | "RETURN_BASIS_UNAVAILABLE" | "MODEL_SERIES_CHANGE" | "METHODOLOGY_CHANGE" | "INPUTS_UNAVAILABLE" | "RECALCULATION_MISMATCH" | "UNDATED";
        };
        /** CompanyExpectedReturnHistoryRead */
        CompanyExpectedReturnHistoryRead: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Current Calculations */
            current_calculations?: components["schemas"]["CurrentNativeModelCalculationRead"][];
            /** History */
            history: components["schemas"]["ExpectedReturnHistoryPointRead"][];
            /**
             * Known At
             * Format: date-time
             */
            known_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "PARTIAL" | "NO_HISTORY";
        };
        /** CompanyFilingPage */
        CompanyFilingPage: {
            /** Filings */
            filings: components["schemas"]["FilingDocumentLink"][];
            /** Latest Results */
            latest_results: components["schemas"]["FilingDocumentLink"][];
            /** Next Cursor */
            next_cursor: string | null;
        };
        /** CompanyFinancialModelMigrationItemRead */
        CompanyFinancialModelMigrationItemRead: {
            /** Blockers */
            blockers: string[];
            /** Canonical Ticker */
            canonical_ticker: string | null;
            /** Company Name */
            company_name: string;
            /**
             * Inventory Status
             * @enum {string}
             */
            inventory_status: "READY_FOR_NATIVE_IMPORT" | "NEEDS_MAPPING" | "UNSUPPORTED_METHOD" | "DATA_CHECK" | "LEGACY_ONLY";
            /** Legacy Return Semantics */
            legacy_return_semantics: string | null;
            /** Lifecycle */
            lifecycle: string;
            /** Methodology Family */
            methodology_family: string;
            /** Model Currency */
            model_currency: string | null;
            /** Model Key */
            model_key: string;
            /** Native Model Id */
            native_model_id: string | null;
            /** Native Revision Number */
            native_revision_number: number | null;
            /** Output Contract Status */
            output_contract_status: string;
            /** Output Snapshot Available */
            output_snapshot_available: boolean;
            /** Outputs Compared */
            outputs_compared: number | null;
            /** Outputs Passed */
            outputs_passed: number | null;
            /** Parity Status */
            parity_status: ("PARITY_PASS" | "PARTIAL_MAPPING" | "DATA_CHECK" | "BLOCKED") | null;
            /** Projections Compared */
            projections_compared: number | null;
            /** Projections Passed */
            projections_passed: number | null;
            /**
             * Representation Status
             * @enum {string}
             */
            representation_status: "NATIVE_EDITABLE" | "NATIVE_WITH_PARITY_ISSUE" | "IMPORTED_OUTPUT_ONLY" | "UNSUPPORTED_LEGACY" | "LEGACY_ONLY" | "NOT_IMPORTED";
        };
        /** CompanyFinancialModelMigrationRead */
        CompanyFinancialModelMigrationRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Inventory Available */
            inventory_available: boolean;
            /** Models */
            models: components["schemas"]["CompanyFinancialModelMigrationItemRead"][];
        };
        /** CompanyFinancialStatementsRead */
        CompanyFinancialStatementsRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            consensus: components["schemas"]["CompanyConsensusEstimatesRead"];
            /** Known At */
            known_at: string | null;
            /** Latest Observed At */
            latest_observed_at: string | null;
            /** Limitations */
            limitations: components["schemas"]["FinancialStatementLimitationRead"][];
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "ANNUAL" | "HALF_YEAR" | "QUARTERLY";
            /** Periods */
            periods: components["schemas"]["FinancialStatementColumnRead"][];
            /** Reported Period Types */
            reported_period_types?: ("ANNUAL" | "HALF_YEAR" | "QUARTERLY")[];
            /** Reported Periods */
            reported_periods: components["schemas"]["ReportedFundamentalPeriodRead"][];
            research: components["schemas"]["CompanyResearchRead"];
            /** Rows */
            rows: components["schemas"]["FinancialStatementRowRead"][];
        };
        /** CompanyForecastAccuracyRead */
        CompanyForecastAccuracyRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Observations */
            observations: components["schemas"]["ForecastAccuracyObservationRead"][];
            /**
             * Outcome Known At
             * Format: date-time
             */
            outcome_known_at: string;
            /** Returned Count */
            returned_count: number;
            /** Selected Fiscal Period */
            selected_fiscal_period: string | null;
            /** Selected Fiscal Year */
            selected_fiscal_year: number | null;
            selected_metric: components["schemas"]["ForecastAccuracyMetric"] | null;
            selected_period_type: components["schemas"]["ResearchPeriodType"] | null;
            selected_source: components["schemas"]["ForecastAccuracySourceType"] | null;
            /** Summaries */
            summaries: components["schemas"]["ForecastAccuracySummaryRead"][];
            /** Total Count */
            total_count: number;
            /** Truncated */
            truncated: boolean;
        };
        /** CompanyGuidanceObservationRead */
        CompanyGuidanceObservationRead: {
            /** Basis */
            basis: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Currency */
            currency: string | null;
            /** External Guidance Id */
            external_guidance_id: string;
            /** Fiscal Quarter */
            fiscal_quarter: number | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Current */
            is_current: boolean;
            /** Issued At */
            issued_at: string | null;
            /** Lower Value */
            lower_value: string | null;
            /**
             * Metric Definition Id
             * Format: uuid
             */
            metric_definition_id: string;
            /** Metric Id */
            metric_id: string;
            /** Midpoint Value */
            midpoint_value: string | null;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /** Period Type */
            period_type: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Scale */
            scale: string;
            /** Scope Json */
            scope_json: {
                [key: string]: unknown;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /** Status */
            status: string;
            /** Supersedes Guidance Id */
            supersedes_guidance_id: string | null;
            /** Unit */
            unit: string;
            /** Upper Value */
            upper_value: string | null;
            /** Value Qualifier */
            value_qualifier: string;
        };
        /** CompanyInvestmentThesisRead */
        CompanyInvestmentThesisRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Known At */
            known_at: string | null;
            /** Streams */
            streams: components["schemas"]["InvestmentThesisStreamRead"][];
        };
        /** CompanyMetricDefinitionRead */
        CompanyMetricDefinitionRead: {
            /** Active */
            active: boolean;
            /** Actuals Allowed */
            actuals_allowed: boolean;
            /** Aggregation Semantics */
            aggregation_semantics: string;
            /** Canonical Scale */
            canonical_scale: string;
            /** Canonical Unit */
            canonical_unit: string;
            /** Category */
            category: string;
            /** Company Id */
            company_id: string | null;
            /** Consensus Allowed */
            consensus_allowed: boolean;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Currency Policy */
            currency_policy: string;
            /** Default Basis */
            default_basis: string | null;
            /** Default Period Type */
            default_period_type: string;
            /** Deprecated At */
            deprecated_at: string | null;
            /** Description */
            description: string;
            /** Display Name */
            display_name: string;
            /** Guidance Allowed */
            guidance_allowed: boolean;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Metric Id */
            metric_id: string;
            /** Model Driver Allowed */
            model_driver_allowed: boolean;
            /** Scope Dimensions */
            scope_dimensions: string[];
            /** Source Reference */
            source_reference: string | null;
            /** Value Kind */
            value_kind: string;
        };
        /** CompanyMetricObservationRead */
        CompanyMetricObservationRead: {
            /** Basis */
            basis: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Currency */
            currency: string | null;
            /** External Observation Id */
            external_observation_id: string;
            /** Fiscal Quarter */
            fiscal_quarter: number | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Current */
            is_current: boolean;
            /**
             * Metric Definition Id
             * Format: uuid
             */
            metric_definition_id: string;
            /** Metric Id */
            metric_id: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /** Period Type */
            period_type: string;
            /** Quality Reason */
            quality_reason: string | null;
            /** Quality Status */
            quality_status: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Reported At */
            reported_at: string | null;
            /** Scale */
            scale: string;
            /** Scope Json */
            scope_json: {
                [key: string]: unknown;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /** Supersedes Observation Id */
            supersedes_observation_id: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
            /** Value Qualifier */
            value_qualifier: string;
        };
        /** CompanyModelOutputsCurrentRead */
        CompanyModelOutputsCurrentRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** History Count */
            history_count: number;
            /** Models */
            models: components["schemas"]["ModelOutputCurrentModelRead"][];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "PARTIAL" | "NOT_MAPPED" | "NO_CONTRACT" | "DATA_CHECK" | "NO_MODEL";
        };
        /** CompanyPortfolioContext */
        CompanyPortfolioContext: {
            /** Allocation Gap */
            allocation_gap: string | null;
            /**
             * Allocation Status
             * @default PORTFOLIO_TOTAL_UNAVAILABLE
             * @enum {string}
             */
            allocation_status: "VALUED" | "PRICE_COVERAGE_INCOMPLETE" | "FX_UNAVAILABLE" | "PORTFOLIO_TOTAL_UNAVAILABLE";
            company: components["schemas"]["CompanyRead"];
            /** Current Market Currency */
            current_market_currency: string | null;
            /** Current Market Value */
            current_market_value: string | null;
            /** Current Weight */
            current_weight: string | null;
            /** Positions */
            positions: components["schemas"]["HoldingContext"][];
            /** Target Weight */
            target_weight: string | null;
        };
        /** CompanyRankingsRead */
        CompanyRankingsRead: {
            /** Current */
            current: components["schemas"]["RankingCurrentRead"][];
            /** History */
            history: components["schemas"]["RankingHistoryEntry"][];
        };
        /** CompanyRead */
        CompanyRead: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Demo */
            is_demo: boolean;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Lifecycle Event Id */
            lifecycle_event_id: string | null;
            /** Name */
            name: string;
            /** Reporting Currency */
            reporting_currency?: string | null;
        };
        /** CompanyRefreshOptionsRead */
        CompanyRefreshOptionsRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Company Name */
            company_name: string;
            /** Eligible Job Names */
            eligible_job_names: ("COMPANY_REFRESH" | "SEC_FUNDAMENTALS" | "SEC_FILINGS" | "MARKET_DATA")[];
            /**
             * Execution Mode
             * @enum {string}
             */
            execution_mode: "WORKER" | "OPERATOR" | "DISABLED";
            /** Holding Snapshot Id */
            holding_snapshot_id: string | null;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Portfolio Id */
            portfolio_id: string | null;
            /** Sec Eligibility Basis */
            sec_eligibility_basis: ("ACTIVE_LIFECYCLE" | "VERIFIED_HOLDING") | null;
            /** Sec Unavailable Reason */
            sec_unavailable_reason: string | null;
        };
        /** CompanyReportedFundamentalsRead */
        CompanyReportedFundamentalsRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Coverage */
            coverage: components["schemas"]["ReportedFundamentalCoverageRead"][];
            /** Known At */
            known_at: string | null;
            /** Latest Observed At */
            latest_observed_at: string | null;
            /** Periods */
            periods: components["schemas"]["ReportedFundamentalPeriodRead"][];
            /** Provider Identity Issue */
            provider_identity_issue?: string | null;
            /**
             * Provider Identity Status
             * @enum {string}
             */
            provider_identity_status: "MAPPED" | "UNMAPPED" | "AMBIGUOUS";
            /** Provider Ids */
            provider_ids: string[];
        };
        /** CompanyResearchRead */
        CompanyResearchRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Known At */
            known_at: string | null;
            /** Streams */
            streams: components["schemas"]["ResearchStreamRead"][];
        };
        /** CompanyRiskAssessmentsRead */
        CompanyRiskAssessmentsRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Current */
            current: components["schemas"]["RiskAssessmentRevisionRead"][];
            /** History */
            history: components["schemas"]["RiskAssessmentRevisionRead"][];
        };
        /** CompanySecCoverageRead */
        CompanySecCoverageRead: {
            /** Cik */
            cik: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Company Name */
            company_name: string;
            filings: components["schemas"]["SecDomainCoverageRead"];
            fundamental_identity_counts?: components["schemas"]["SecFundamentalIdentityCountsRead"] | null;
            fundamentals: components["schemas"]["SecDomainCoverageRead"];
            /** Identity Evidence Url */
            identity_evidence_url: string | null;
            /**
             * Mapping Status
             * @enum {string}
             */
            mapping_status: "MAPPED" | "UNMAPPED" | "AMBIGUOUS" | "INVALID";
            /** Metrics Missing */
            metrics_missing: components["schemas"]["FundamentalMetric"][];
            /** Metrics Present */
            metrics_present: components["schemas"]["FundamentalMetric"][];
            /** Provider Company Name */
            provider_company_name: string | null;
        };
        /** CompanySourceDocumentsRead */
        CompanySourceDocumentsRead: {
            /** As Of */
            as_of: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Documents */
            documents: components["schemas"]["SourceDocumentRead"][];
            /** Known At */
            known_at: string | null;
            /** Sec Identity Issue */
            sec_identity_issue?: string | null;
            /**
             * Sec Identity Status
             * @enum {string}
             */
            sec_identity_status: "MAPPED" | "UNMAPPED" | "AMBIGUOUS";
            /** Source Count */
            source_count: number;
        };
        /** CompanyTemporalAlignmentRead */
        CompanyTemporalAlignmentRead: {
            actual: components["schemas"]["TemporalAlignedValueRead"];
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Comparison Status */
            comparison_status: string;
            consensus: components["schemas"]["TemporalAlignedValueRead"];
            /** Fiscal Year */
            fiscal_year: number;
            /** Fiscal Year Mapping Basis */
            fiscal_year_mapping_basis: string;
            /**
             * Forecast Known At
             * Format: date-time
             */
            forecast_known_at: string;
            /** Horizon Days */
            horizon_days: number;
            /**
             * Metric
             * @constant
             */
            metric: "REVENUE";
            /** Model Forecasts */
            model_forecasts: components["schemas"]["TemporalModelForecastRead"][];
            /**
             * Outcome Known At
             * Format: date-time
             */
            outcome_known_at: string;
        };
        /** ComparisonRow */
        ComparisonRow: {
            actual: components["schemas"]["CapturedObservation"];
            /** Comparison Digest */
            comparison_digest: string;
            /** Decision Key */
            decision_key: string;
            /** Delta */
            delta: string | null;
            /** Event Key */
            event_key: string;
            /** Event Source Url */
            event_source_url: string;
            expectation: components["schemas"]["CapturedObservation"] | null;
            /** Field */
            field: string | null;
            /**
             * Published At
             * Format: date
             */
            published_at: string;
            /** Reason */
            reason: string;
            /** Relative Delta */
            relative_delta: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "MATCHED" | "CONTEXT_ONLY" | "INCOMPATIBLE" | "NO_EXPECTATION" | "LATE_CAPTURE" | "CONFLICT";
        };
        /** ComparisonSelection */
        ComparisonSelection: {
            /**
             * Actual Id
             * Format: uuid
             */
            actual_id: string;
            /** Expectation Id */
            expectation_id?: string | null;
        };
        /** ConcentrationPosition */
        ConcentrationPosition: {
            /** Company Id */
            company_id?: string | null;
            /** Listing Id */
            listing_id?: string | null;
            /** Name */
            name: string;
            /** Weight */
            weight: string;
        };
        /** ConsensusEstimateObservationRead */
        ConsensusEstimateObservationRead: {
            /** Analyst Count */
            analyst_count: number | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Currency */
            currency: string | null;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID";
            /** Forecast Period */
            forecast_period: string;
            /** High Value */
            high_value: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Listing Id */
            listing_id: string | null;
            /** Low Value */
            low_value: string | null;
            /**
             * Metric
             * @enum {string}
             */
            metric: "REVENUE" | "EPS";
            /** Observed At */
            observed_at: string | null;
            /** Period End */
            period_end: string | null;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "ANNUAL" | "QUARTERLY";
            /** Provider Id */
            provider_id: string;
            /**
             * Provider Mapping Id
             * Format: uuid
             */
            provider_mapping_id: string;
            /** Quality Reason */
            quality_reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Revision Context
             * @enum {string}
             */
            revision_context: "SNAPSHOT" | "REVISED" | "LEGACY_BASELINE";
            /**
             * Snapshot Date
             * Format: date
             */
            snapshot_date: string;
            /** Source Record Id */
            source_record_id: string;
            /** Source Ref */
            source_ref: string;
            /** Supersedes Observation Id */
            supersedes_observation_id: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** ConsensusEstimatePeriodRead */
        ConsensusEstimatePeriodRead: {
            /** Currency */
            currency: string | null;
            current_observation: components["schemas"]["ConsensusEstimateObservationRead"] | null;
            /** Forecast Period */
            forecast_period: string;
            /** History */
            history: components["schemas"]["ConsensusEstimateObservationRead"][];
            /**
             * Metric
             * @enum {string}
             */
            metric: "REVENUE" | "EPS";
            /** Period End */
            period_end: string | null;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "ANNUAL" | "QUARTERLY";
            /** Unit */
            unit: string;
        };
        /** ConsensusEstimateProviderRead */
        ConsensusEstimateProviderRead: {
            /** Currency */
            currency: string | null;
            /** Currency Evidence Source */
            currency_evidence_source: string | null;
            /**
             * Effective From
             * Format: date-time
             */
            effective_from: string;
            /**
             * Freshness
             * @enum {string}
             */
            freshness: "FRESH" | "STALE" | "DATA_CHECK" | "NO_DATA";
            /** Identity Evidence Source */
            identity_evidence_source: string;
            /** Latest Observed At */
            latest_observed_at: string | null;
            /** Latest Snapshot Date */
            latest_snapshot_date: string | null;
            /**
             * Mapping Status
             * @enum {string}
             */
            mapping_status: "SELECTED" | "ALTERNATE" | "AMBIGUOUS";
            /** Missing Metrics */
            missing_metrics: ("REVENUE" | "EPS")[];
            /** Observation Count */
            observation_count: number;
            /** Periods */
            periods: components["schemas"]["ConsensusEstimatePeriodRead"][];
            /** Priority */
            priority: number;
            /** Provider Id */
            provider_id: string;
            /** Provider Symbol */
            provider_symbol: string;
            /**
             * Role
             * @enum {string}
             */
            role: "PRIMARY" | "FALLBACK";
            /** Selected */
            selected: boolean;
        };
        /** CorporateActionRead */
        CorporateActionRead: {
            /** Action Type */
            action_type: string;
            /** Cash Amount */
            cash_amount: string | null;
            /** Cash Currency */
            cash_currency: string | null;
            /**
             * Effective Date
             * Format: date-time
             */
            effective_date: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Notes */
            notes: string | null;
            /** Observed At */
            observed_at: string | null;
            /** Provider */
            provider: string;
            /** Provider Cash Amount */
            provider_cash_amount: string | null;
            /** Provider Cash Currency */
            provider_cash_currency: string | null;
            /** Ratio After */
            ratio_after: string | null;
            /** Ratio Before */
            ratio_before: string | null;
            /** Source Action Id */
            source_action_id: string;
            /** Source Url */
            source_url: string | null;
            /** Verified */
            verified: boolean;
        };
        /** CorrectionCreate */
        CorrectionCreate: {
            /** Draft */
            draft: components["schemas"]["CashBooking-Input"] | components["schemas"]["DividendBooking-Input"] | components["schemas"]["NetDividendBooking-Input"] | components["schemas"]["TradeBooking-Input"] | components["schemas"]["HistoricBooking-Input"] | components["schemas"]["ExportBooking-Input"];
            /** Expected Review Sha256 */
            expected_review_sha256?: string | null;
            /** Expected Version Sha256 */
            expected_version_sha256: string;
            /** Reason */
            reason: string;
        };
        /** CorrectionPreview */
        CorrectionPreview: {
            /** Draft */
            draft: components["schemas"]["CashBooking-Input"] | components["schemas"]["DividendBooking-Input"] | components["schemas"]["NetDividendBooking-Input"] | components["schemas"]["TradeBooking-Input"] | components["schemas"]["HistoricBooking-Input"] | components["schemas"]["ExportBooking-Input"];
            /** Expected Version Sha256 */
            expected_version_sha256: string;
        };
        /** CoverageGap */
        CoverageGap: {
            /** Checked At */
            checked_at?: string | null;
            /** Fiscal Period */
            fiscal_period: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ANALYST_CONSENSUS" | "ANALYST_ESTIMATE" | "MANAGEMENT_GUIDANCE";
            /** Metric */
            metric: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Reason */
            reason: string;
            /** Source Url */
            source_url: string;
        };
        /** CoveragePoint */
        CoveragePoint: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source */
            source: string;
        };
        /** CrossCheck */
        CrossCheck: {
            /** Expectation Ids */
            expectation_ids: string[];
            /** Reason */
            reason: string;
            /** Source Urls */
            source_urls: string[];
        };
        /**
         * CurrentNativeModelCalculationRead
         * @description Ephemeral current quote calculation; it is not an accepted model revision.
         */
        CurrentNativeModelCalculationRead: {
            /**
             * Accepted Output Id
             * Format: uuid
             */
            accepted_output_id: string;
            /** Accepted Reference Price */
            accepted_reference_price: string | null;
            /** Accepted Reference Price Effective At */
            accepted_reference_price_effective_at: string | null;
            /** Accepted Reference Price Observation Id */
            accepted_reference_price_observation_id: string | null;
            /**
             * Calculated As Of
             * Format: date-time
             */
            calculated_as_of: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Known At
             * Format: date-time
             */
            known_at: string;
            market_price: components["schemas"]["ExpectedReturnMarketPriceRead"];
            /** Methodology Version */
            methodology_version: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /**
             * Model Type
             * @enum {string}
             */
            model_type: "UFCF_DCF_10Y_FADE" | "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE" | "SOURCE_SCENARIO_V1";
            outputs: components["schemas"]["FinancialModelCalculationOutputsRead"];
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
        };
        /** DcfCalculationInput */
        "DcfCalculationInput-Input": {
            base: components["schemas"]["DcfOperatingBase-Input"];
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Input"][];
        };
        /** DcfCalculationInput */
        "DcfCalculationInput-Output": {
            base: components["schemas"]["DcfOperatingBase-Output"];
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Output"][];
        };
        /** DcfOperatingBase */
        "DcfOperatingBase-Input": {
            /** Base Capex To Revenue */
            base_capex_to_revenue: number | string;
            /** Base Da To Revenue */
            base_da_to_revenue: number | string;
            /** Base Ebit Margin */
            base_ebit_margin: number | string;
            /** Base Nwc To Revenue */
            base_nwc_to_revenue: number | string;
            /** Base Revenue */
            base_revenue: number | string;
            /** Base Tax Rate */
            base_tax_rate: number | string;
            /** Diluted Shares */
            diluted_shares: number | string;
            /** Net Cash Debt */
            net_cash_debt: number | string;
        };
        /** DcfOperatingBase */
        "DcfOperatingBase-Output": {
            /** Base Capex To Revenue */
            base_capex_to_revenue: string;
            /** Base Da To Revenue */
            base_da_to_revenue: string;
            /** Base Ebit Margin */
            base_ebit_margin: string;
            /** Base Nwc To Revenue */
            base_nwc_to_revenue: string;
            /** Base Revenue */
            base_revenue: string;
            /** Base Tax Rate */
            base_tax_rate: string;
            /** Diluted Shares */
            diluted_shares: string;
            /** Net Cash Debt */
            net_cash_debt: string;
        };
        /** DcfOperatingBaseRead */
        DcfOperatingBaseRead: {
            /** Base Capex To Revenue */
            base_capex_to_revenue: string;
            /** Base Da To Revenue */
            base_da_to_revenue: string;
            /** Base Ebit Margin */
            base_ebit_margin: string;
            /** Base Nwc To Revenue */
            base_nwc_to_revenue: string;
            /** Base Revenue */
            base_revenue: string;
            /** Base Tax Rate */
            base_tax_rate: string;
            /** Diluted Shares */
            diluted_shares: string;
            /** Net Cash Debt */
            net_cash_debt: string;
        };
        /** DcfProjectionCalculationPreviewRead */
        DcfProjectionCalculationPreviewRead: {
            /** Capex */
            capex: string | null;
            /** Change In Nwc */
            change_in_nwc: string | null;
            /** Depreciation Amortization */
            depreciation_amortization: string | null;
            /** Discount Factor */
            discount_factor: string;
            /** Discount Rate */
            discount_rate: string;
            /** Ebit */
            ebit: string | null;
            /** Forecast Year */
            forecast_year: number;
            /** Net Working Capital */
            net_working_capital: string | null;
            /** Nopat */
            nopat: string | null;
            /** Present Value Ufcf */
            present_value_ufcf: string;
            /** Revenue */
            revenue: string | null;
            /** Revenue Growth */
            revenue_growth: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Value */
            terminal_value: string | null;
            /** Unlevered Free Cash Flow */
            unlevered_free_cash_flow: string;
        };
        /** DcfProjectionRead */
        "DcfProjectionRead-Input": {
            /** Capex */
            capex: (number | string) | null;
            /** Change In Nwc */
            change_in_nwc: (number | string) | null;
            /** Depreciation Amortization */
            depreciation_amortization: (number | string) | null;
            /** Discount Factor */
            discount_factor: number | string;
            /** Discount Rate */
            discount_rate: number | string;
            /** Ebit */
            ebit: (number | string) | null;
            /** Forecast Year */
            forecast_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Net Working Capital */
            net_working_capital: (number | string) | null;
            /** Nopat */
            nopat: (number | string) | null;
            /** Present Value Ufcf */
            present_value_ufcf: number | string;
            /** Revenue */
            revenue: (number | string) | null;
            /** Revenue Growth */
            revenue_growth: number | string;
            /**
             * Scenario Id
             * Format: uuid
             */
            scenario_id: string;
            /** Terminal Value */
            terminal_value: (number | string) | null;
            /** Unlevered Free Cash Flow */
            unlevered_free_cash_flow: number | string;
        };
        /** DcfProjectionRead */
        "DcfProjectionRead-Output": {
            /** Capex */
            capex: string | null;
            /** Change In Nwc */
            change_in_nwc: string | null;
            /** Depreciation Amortization */
            depreciation_amortization: string | null;
            /** Discount Factor */
            discount_factor: string;
            /** Discount Rate */
            discount_rate: string;
            /** Ebit */
            ebit: string | null;
            /** Forecast Year */
            forecast_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Net Working Capital */
            net_working_capital: string | null;
            /** Nopat */
            nopat: string | null;
            /** Present Value Ufcf */
            present_value_ufcf: string;
            /** Revenue */
            revenue: string | null;
            /** Revenue Growth */
            revenue_growth: string;
            /**
             * Scenario Id
             * Format: uuid
             */
            scenario_id: string;
            /** Terminal Value */
            terminal_value: string | null;
            /** Unlevered Free Cash Flow */
            unlevered_free_cash_flow: string;
        };
        /**
         * DcfScenario
         * @enum {string}
         */
        DcfScenario: "BEAR" | "BASE" | "BULL";
        /** DcfScenarioInput */
        "DcfScenarioInput-Input": {
            /** Probability */
            probability: number | string;
            /** Rationale */
            rationale: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Tail Ufcf Growth */
            tail_ufcf_growth?: components["schemas"]["DcfTailGrowthAssumptionInput-Input"][] | null;
            /** Terminal Growth */
            terminal_growth: number | string;
            /** Year10 Ufcf Growth */
            year10_ufcf_growth: number | string;
            /** Years */
            years: components["schemas"]["DcfYearAssumptionInput-Input"][];
        };
        /** DcfScenarioInput */
        "DcfScenarioInput-Output": {
            /** Probability */
            probability: string;
            /** Rationale */
            rationale: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Tail Ufcf Growth */
            tail_ufcf_growth?: components["schemas"]["DcfTailGrowthAssumptionInput-Output"][] | null;
            /** Terminal Growth */
            terminal_growth: string;
            /** Year10 Ufcf Growth */
            year10_ufcf_growth: string;
            /** Years */
            years: components["schemas"]["DcfYearAssumptionInput-Output"][];
        };
        /** DcfScenarioRead */
        DcfScenarioRead: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Probability */
            probability: string;
            /** Rationale */
            rationale: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Tail Ufcf Growth */
            tail_ufcf_growth: components["schemas"]["DcfTailGrowthAssumptionRead"][] | null;
            /** Terminal Growth */
            terminal_growth: string;
            /** Year10 Ufcf Growth */
            year10_ufcf_growth: string;
            /** Years */
            years: components["schemas"]["DcfYearAssumptionRead"][];
        };
        /** DcfSensitivityCellRead */
        DcfSensitivityCellRead: {
            /** Base Fv */
            base_fv: string | null;
            /** Bear Fv */
            bear_fv: string | null;
            /** Bull Fv */
            bull_fv: string | null;
            /** Discount Rate Shift */
            discount_rate_shift: string;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "INVALID_ASSUMPTIONS";
            /** Terminal Growth Shift */
            terminal_growth_shift: string;
            /** Unavailable Reason */
            unavailable_reason: string | null;
            /** Weighted Fv */
            weighted_fv: string | null;
        };
        /** DcfSensitivityRead */
        DcfSensitivityRead: {
            /**
             * Calculation Version
             * @constant
             */
            calculation_version: "ufcf-dcf-sensitivity-v1";
            /** Cells */
            cells: components["schemas"]["DcfSensitivityCellRead"][];
            /** Discount Rate Shifts */
            discount_rate_shifts: string[];
            /** Methodology Version */
            methodology_version: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["DcfSensitivityScenarioRead"][];
            /** Terminal Growth Shifts */
            terminal_growth_shifts: string[];
        };
        /** DcfSensitivityScenarioRead */
        DcfSensitivityScenarioRead: {
            /** Probability */
            probability: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Growth */
            terminal_growth: string;
            /** Year5 Discount Rate */
            year5_discount_rate: string;
        };
        /** DcfTailGrowthAssumptionInput */
        "DcfTailGrowthAssumptionInput-Input": {
            /** Forecast Year */
            forecast_year: number;
            /** Ufcf Growth */
            ufcf_growth: number | string;
        };
        /** DcfTailGrowthAssumptionInput */
        "DcfTailGrowthAssumptionInput-Output": {
            /** Forecast Year */
            forecast_year: number;
            /** Ufcf Growth */
            ufcf_growth: string;
        };
        /** DcfTailGrowthAssumptionRead */
        DcfTailGrowthAssumptionRead: {
            /** Forecast Year */
            forecast_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Scenario Id
             * Format: uuid
             */
            scenario_id: string;
            /** Ufcf Growth */
            ufcf_growth: string;
        };
        /** DcfYearAssumptionInput */
        "DcfYearAssumptionInput-Input": {
            /** Capex To Revenue */
            capex_to_revenue: number | string;
            /** Da To Revenue */
            da_to_revenue: number | string;
            /** Discount Rate */
            discount_rate: number | string;
            /** Ebit Margin */
            ebit_margin: number | string;
            /** Forecast Year */
            forecast_year: number;
            /** Nwc To Revenue */
            nwc_to_revenue: number | string;
            /** Revenue Growth */
            revenue_growth: number | string;
            /** Tax Rate */
            tax_rate: number | string;
        };
        /** DcfYearAssumptionInput */
        "DcfYearAssumptionInput-Output": {
            /** Capex To Revenue */
            capex_to_revenue: string;
            /** Da To Revenue */
            da_to_revenue: string;
            /** Discount Rate */
            discount_rate: string;
            /** Ebit Margin */
            ebit_margin: string;
            /** Forecast Year */
            forecast_year: number;
            /** Nwc To Revenue */
            nwc_to_revenue: string;
            /** Revenue Growth */
            revenue_growth: string;
            /** Tax Rate */
            tax_rate: string;
        };
        /** DcfYearAssumptionRead */
        DcfYearAssumptionRead: {
            /** Capex To Revenue */
            capex_to_revenue: string;
            /** Da To Revenue */
            da_to_revenue: string;
            /** Discount Rate */
            discount_rate: string;
            /** Ebit Margin */
            ebit_margin: string;
            /** Forecast Year */
            forecast_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Nwc To Revenue */
            nwc_to_revenue: string;
            /** Revenue Growth */
            revenue_growth: string;
            /**
             * Scenario Id
             * Format: uuid
             */
            scenario_id: string;
            /** Tax Rate */
            tax_rate: string;
        };
        /** DecisionEvaluationSummaryRead */
        DecisionEvaluationSummaryRead: {
            /** Group Value */
            group_value: string;
            /** Grouping */
            grouping: string;
            /** Horizon Days */
            horizon_days: number;
            /** Interpretation */
            interpretation: string;
            /** Listing Currency */
            listing_currency: string | null;
            /** Mean Annualized Return */
            mean_annualized_return: string | null;
            /** Median Annualized Return */
            median_annualized_return: string | null;
            /** Minimum Sample Count */
            minimum_sample_count: number;
            /**
             * Run As Of
             * Format: date-time
             */
            run_as_of: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /** Sample Count */
            sample_count: number;
            /** Signal Type */
            signal_type: string;
            /** Source Methodology */
            source_methodology: string;
            /** Spearman Correlation */
            spearman_correlation: string | null;
            /** Status */
            status: string;
        };
        /** DecisionInput */
        DecisionInput: {
            comparison: components["schemas"]["ComparisonSelection"];
            /** Comparison Digest */
            comparison_digest: string;
            /** Missing Evidence */
            missing_evidence?: string | null;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "KEEP" | "REVISE" | "WAIT";
            /** Previous Decision Id */
            previous_decision_id?: string | null;
            /** Rationale */
            rationale: string;
            /** Reopen On */
            reopen_on?: string | null;
            /** Reopen Trigger */
            reopen_trigger: string;
            /** Replacement */
            replacement?: (number | string) | null;
        };
        /** DecisionModel */
        DecisionModel: {
            /** Currency */
            currency: string;
            /** Fair Value */
            fair_value: string;
            /** Hurdle Met */
            hurdle_met: boolean | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Listing */
            listing: string;
            /** Listing Id */
            listing_id?: string | null;
            metrics?: components["schemas"]["DecisionModelMetrics"] | null;
            /** Model Type */
            model_type?: string | null;
            /** Modeled Return */
            modeled_return: string | null;
            /** Name */
            name: string;
            /** Price */
            price: string | null;
            /** Price Date */
            price_date: string | null;
            /** Price Status */
            price_status: string;
            /** Return Label */
            return_label: string;
            /** Review Date */
            review_date: string | null;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
        };
        /** DecisionModelMetrics */
        DecisionModelMetrics: {
            /** Enterprise Irr */
            enterprise_irr: string | null;
            /** Equity Irr */
            equity_irr: string | null;
            /** Fair Value Upside */
            fair_value_upside: string | null;
            /** Scenarios */
            scenarios: components["schemas"]["DecisionScenarioMetrics"][];
        };
        /** DecisionOutcomeRead */
        DecisionOutcomeRead: {
            /** Annualized Return */
            annualized_return: string | null;
            /** Basis */
            basis: string;
            /** Currency */
            currency: string | null;
            /** End Market Date */
            end_market_date: string | null;
            /** End Observation Id */
            end_observation_id: string | null;
            /** End Provider */
            end_provider: string | null;
            /** Horizon Days */
            horizon_days: number;
            /** Reason */
            reason: string | null;
            /** Start Market Date */
            start_market_date: string | null;
            /** Start Observation Id */
            start_observation_id: string | null;
            /** Start Provider */
            start_provider: string | null;
            /** Status */
            status: string;
            /**
             * Target Date
             * Format: date
             */
            target_date: string;
            /** Total Return */
            total_return: string | null;
        };
        /** DecisionReason */
        DecisionReason: {
            /** Date */
            date: string | null;
            /** Evidence */
            evidence: string;
            /** Priority */
            priority: number;
            /** Title */
            title: string;
        };
        /** DecisionReceipt */
        DecisionReceipt: {
            /** Accepted Value */
            accepted_value: string | null;
            /**
             * Actual Id
             * Format: uuid
             */
            actual_id: string;
            /**
             * Capture Id
             * Format: uuid
             */
            capture_id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Comparison Digest */
            comparison_digest: string;
            /** Decision Key */
            decision_key: string;
            /** Event Key */
            event_key: string;
            /** Expectation Id */
            expectation_id: string | null;
            /** Field */
            field: string | null;
            /** Fiscal Period */
            fiscal_period: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Metric */
            metric: string;
            /** Missing Evidence */
            missing_evidence: string | null;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /**
             * Outcome
             * @enum {string}
             */
            outcome: "KEEP" | "REVISE" | "WAIT";
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Previous Decision Id */
            previous_decision_id: string | null;
            /** Proposal Id */
            proposal_id: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Reopen On */
            reopen_on: string | null;
            /** Reopen Trigger */
            reopen_trigger: string;
            /** Replacement */
            replacement: string | null;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Source Url */
            source_url: string;
            /** Unit */
            unit: string | null;
        };
        /** DecisionScenarioMetrics */
        DecisionScenarioMetrics: {
            /** Probability */
            probability: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Growth */
            terminal_growth: string | null;
            /** Year One Revenue Growth */
            year_one_revenue_growth: string | null;
        };
        /** DecisionSignalEvaluationRead */
        DecisionSignalEvaluationRead: {
            /** Estimate Momentum Availability */
            estimate_momentum_availability: string | null;
            /** Estimate Momentum Direction */
            estimate_momentum_direction: string | null;
            /** Estimate Momentum Freshness */
            estimate_momentum_freshness: string | null;
            /** Estimate Momentum Quality */
            estimate_momentum_quality: string | null;
            /** Expected Irr */
            expected_irr: string | null;
            /** Listing Currency */
            listing_currency: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Outcomes */
            outcomes: components["schemas"]["DecisionOutcomeRead"][];
            /** Position */
            position: number | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Return Methodology */
            return_methodology: string | null;
            /** Return Methodology Version */
            return_methodology_version: number | null;
            /** Return Perspective */
            return_perspective: string | null;
            /**
             * Run As Of
             * Format: date-time
             */
            run_as_of: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /**
             * Signal Id
             * Format: uuid
             */
            signal_id: string;
            /** Signal Type */
            signal_type: string;
            /** Source Methodology */
            source_methodology: string;
            /** Status */
            status: string;
            /** Valuation Listing Id */
            valuation_listing_id: string | null;
            /** Valuation Ticker */
            valuation_ticker: string | null;
            /** Valuation Venue */
            valuation_venue: string | null;
            /** Value */
            value: string | null;
        };
        /** @enum {string} */
        Disposition: "CREATED" | "UNCHANGED";
        /** DividendBooking */
        "DividendBooking-Input": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /** Fees */
            fees: number | string;
            /** Gross Cash */
            gross_cash: number | string;
            /**
             * Kind
             * @constant
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
            /** Taxes */
            taxes: number | string;
        };
        /** DividendBooking */
        "DividendBooking-Output": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /** Fees */
            fees: string;
            /** Gross Cash */
            gross_cash: string;
            /**
             * Kind
             * @constant
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
            /** Taxes */
            taxes: string;
        };
        /** Draft */
        Draft: {
            /** Accession */
            accession: string;
            /**
             * Amendment
             * @default false
             */
            amendment: boolean;
            /** Assessment */
            assessment: {
                [key: string]: unknown;
            };
            /**
             * Conclusion
             * @enum {string}
             */
            conclusion: "CHANGE" | "RETAIN" | "INSUFFICIENT_EVIDENCE";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Listing */
            listing: string;
            /** Replacement */
            replacement: string | null;
            /** Revision */
            revision: number;
            /** Source Url */
            source_url: string;
            /** Superseded By */
            superseded_by?: string | null;
        };
        /** DraftDecision */
        DraftDecision: {
            /** Digest */
            digest: string;
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
        };
        /** DraftPreview */
        DraftPreview: {
            /** Digest */
            digest: string;
            /**
             * Draft Id
             * Format: uuid
             */
            draft_id: string;
            impact: components["schemas"]["ReleaseImpact"] | null;
            /** Items */
            items: components["schemas"]["PreviewItem"][];
            /** Revision Ids */
            revision_ids: string[];
            /** Uncertainty */
            uncertainty: string;
        };
        /** DraftPreviewRequest */
        DraftPreviewRequest: {
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
        };
        /** @enum {string} */
        DriverField: "revenue_growth" | "ebit_margin" | "owner_cash_flow_margin";
        /** EarningsAssessment */
        "EarningsAssessment-Input": {
            /** Accepted Base Year One */
            accepted_base_year_one: number | string;
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Comparable Period */
            comparable_period: string;
            /**
             * Conclusion
             * @enum {string}
             */
            conclusion: "CHANGE" | "RETAIN" | "INSUFFICIENT_EVIDENCE";
            /**
             * Driver
             * @enum {string}
             */
            driver: "revenue_growth" | "ebit_margin" | "capex_to_revenue";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Period */
            period: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
        };
        /** EarningsAssessment */
        "EarningsAssessment-Output": {
            /** Accepted Base Year One */
            accepted_base_year_one: string;
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Comparable Period */
            comparable_period: string;
            /**
             * Conclusion
             * @enum {string}
             */
            conclusion: "CHANGE" | "RETAIN" | "INSUFFICIENT_EVIDENCE";
            /**
             * Driver
             * @enum {string}
             */
            driver: "revenue_growth" | "ebit_margin" | "capex_to_revenue";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Period */
            period: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
        };
        /** EarningsCalendar */
        EarningsCalendar: {
            /** Events */
            events: components["schemas"]["CalendarEvent"][];
            /** Month */
            month: string;
            /** Portfolio Id */
            portfolio_id: string | null;
        };
        /** EstimateMomentumPeriodRead */
        EstimateMomentumPeriodRead: {
            /** Analyst Count */
            analyst_count: number | null;
            /** Currency */
            currency: string | null;
            /** Current Snapshot Date */
            current_snapshot_date: string | null;
            /** Current Value */
            current_value: string | null;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID";
            /** Forecast Period */
            forecast_period: string;
            /**
             * Horizon
             * @enum {string}
             */
            horizon: "FY+1" | "FY+2";
            /**
             * Metric
             * @enum {string}
             */
            metric: "REVENUE" | "EPS";
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Quality Reason */
            quality_reason: string | null;
            /** Unit */
            unit: string;
            /** Windows */
            windows: components["schemas"]["EstimateMomentumWindowRead"][];
        };
        /** EstimateMomentumSummaryRead */
        EstimateMomentumSummaryRead: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /**
             * Availability
             * @enum {string}
             */
            availability: "AVAILABLE" | "DIRECTION_ONLY" | "INSUFFICIENT_HISTORY" | "NO_MAPPING" | "AMBIGUOUS_SOURCE";
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Confidence */
            confidence: string;
            /** Confidence Adjusted Score */
            confidence_adjusted_score: string | null;
            /**
             * Confidence Band
             * @enum {string}
             */
            confidence_band: "HIGH" | "MEDIUM" | "LOW" | "COLLECTING" | "NO_DATA";
            /** Coverage Count */
            coverage_count: number;
            /** Coverage Fraction */
            coverage_fraction: string;
            /** Coverage Total */
            coverage_total: number;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID" | "NO_DATA";
            /** Direction */
            direction: ("POSITIVE" | "MILD_POSITIVE" | "NEUTRAL_MIXED" | "MILD_NEGATIVE" | "NEGATIVE") | null;
            /**
             * Freshness
             * @enum {string}
             */
            freshness: "FRESH" | "STALE" | "DATA_CHECK" | "NO_DATA";
            /** Known At */
            known_at: string | null;
            /** Latest Snapshot Date */
            latest_snapshot_date: string | null;
            /** Methodology Version */
            methodology_version: string;
            /** Provider Id */
            provider_id: string | null;
            /** Raw Score */
            raw_score: string | null;
            /** Reason */
            reason: string | null;
        };
        /** EstimateMomentumWindowRead */
        EstimateMomentumWindowRead: {
            /** Component Score */
            component_score: string | null;
            /** Reason */
            reason: string | null;
            /** Reference Days Before Target */
            reference_days_before_target: number | null;
            /** Reference Snapshot Date */
            reference_snapshot_date: string | null;
            /** Reference Value */
            reference_value: string | null;
            /** Revision Fraction */
            revision_fraction: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "MISSING_REFERENCE" | "STALE_REFERENCE" | "DATA_CHECK" | "INVALID_BASELINE";
            /**
             * Window
             * @enum {string}
             */
            window: "12M" | "6M" | "3M";
        };
        /** Exchange */
        Exchange: {
            /** Question */
            question: string;
            /** Reply */
            reply: string;
        };
        /** ExecutionAgentChoice */
        ExecutionAgentChoice: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Evidence Keys */
            evidence_keys: string[];
            /** Next Check */
            next_check: string;
            pace: components["schemas"]["ExecutionPace"];
            /** Rationale */
            rationale: string;
        };
        /** ExecutionChallengeRead */
        ExecutionChallengeRead: {
            /** Attempts */
            attempts: number;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Company Name */
            company_name: string;
            /** Completed At */
            completed_at: string | null;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            decision: components["schemas"]["ChallengeDecisionRead"] | null;
            /** Error Message */
            error_message: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Market Session
             * Format: date
             */
            market_session: string;
            original_pace: components["schemas"]["ExecutionPace"];
            /** Original Rationale */
            original_rationale: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Question */
            question: string;
            result: components["schemas"]["ChallengeFindingRead"] | null;
            /** Retryable */
            retryable: boolean;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            status: components["schemas"]["ChallengeStatus"];
            /** Ticker */
            ticker: string;
        };
        /** ExecutionChallengeRequest */
        ExecutionChallengeRequest: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Question */
            question: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
        };
        /** ExecutionChallengesRead */
        ExecutionChallengesRead: {
            /** Acceptance Enabled */
            acceptance_enabled: boolean;
            /** Enabled */
            enabled: boolean;
            /** Items */
            items: components["schemas"]["ExecutionChallengeRead"][];
        };
        /** ExecutionEvidence */
        ExecutionEvidence: {
            /** Detail */
            detail: string;
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Record Id */
            record_id?: string | null;
            /** Recorded At */
            recorded_at?: string | null;
        };
        /**
         * ExecutionPace
         * @enum {string}
         */
        ExecutionPace: "ACCELERATE" | "BUILD" | "NORMAL_BUILD" | "SMALL_LADDER" | "LADDER" | "HOLD" | "SLOW_LIMIT" | "WAIT_LIMIT" | "PATIENT_TRIM" | "TRIM_FASTER" | "NORMAL_TRIM" | "PATIENT_EXIT" | "NORMAL_EXIT";
        /** ExecutionPaceDecisionRead */
        ExecutionPaceDecisionRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            decision_status: components["schemas"]["ExecutionPaceDecisionStatus"];
            /** Holding Snapshot Id */
            holding_snapshot_id: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            input_snapshot: components["schemas"]["ExecutionPaceInputSnapshot"];
            /** Model Output Snapshot Id */
            model_output_snapshot_id: string | null;
            /** Model Revision Id */
            model_revision_id: string | null;
            pace: components["schemas"]["ExecutionPace"] | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /** Reason */
            reason: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /** Target Revision Id */
            target_revision_id: string | null;
        };
        /**
         * ExecutionPaceDecisionStatus
         * @enum {string}
         */
        ExecutionPaceDecisionStatus: "AVAILABLE" | "REVIEW" | "UNAVAILABLE" | "NOT_APPLICABLE";
        /** ExecutionPaceHistoryEntry */
        ExecutionPaceHistoryEntry: {
            decision: components["schemas"]["ExecutionPaceDecisionRead"];
            run: components["schemas"]["ExecutionPaceRunRead"];
        };
        /** ExecutionPaceInputSnapshot */
        ExecutionPaceInputSnapshot: {
            /** Accepted Reference Price */
            accepted_reference_price?: string | null;
            /** Accepted Reference Price Effective At */
            accepted_reference_price_effective_at?: string | null;
            /** Accepted Reference Price Observation Id */
            accepted_reference_price_observation_id?: string | null;
            /** Allocation Gap */
            allocation_gap: string | null;
            /** Allocation Status */
            allocation_status: string | null;
            /** Context Notes */
            context_notes: string[];
            /**
             * Context Version
             * @enum {string}
             */
            context_version: "execution-pace-inputs-v1" | "execution-pace-inputs-v2";
            /** Current Weight */
            current_weight: string | null;
            /** Estimate Latest Snapshot Date */
            estimate_latest_snapshot_date: string | null;
            /** Estimate Momentum Availability */
            estimate_momentum_availability: ("AVAILABLE" | "DIRECTION_ONLY" | "INSUFFICIENT_HISTORY" | "NO_MAPPING" | "AMBIGUOUS_SOURCE") | null;
            /** Estimate Momentum Direction */
            estimate_momentum_direction: ("POSITIVE" | "MILD_POSITIVE" | "NEUTRAL_MIXED" | "MILD_NEGATIVE" | "NEGATIVE") | null;
            /** Estimate Momentum Freshness */
            estimate_momentum_freshness: ("FRESH" | "STALE" | "DATA_CHECK" | "NO_DATA") | null;
            /** Estimate Momentum Quality */
            estimate_momentum_quality: ("PASS" | "DATA_CHECK" | "INVALID" | "NO_DATA") | null;
            /** Estimate Momentum Reason */
            estimate_momentum_reason: string | null;
            /** Estimate Provider Id */
            estimate_provider_id: string | null;
            /** Expected Irr */
            expected_irr: string | null;
            /** Holding Effective At */
            holding_effective_at: string | null;
            /** Holding Snapshot Id */
            holding_snapshot_id: string | null;
            /** Holdings Age Days */
            holdings_age_days?: number | null;
            /**
             * Holdings Freshness
             * @default NO_DATA
             * @enum {string}
             */
            holdings_freshness: "FRESH" | "STALE" | "NO_DATA";
            /** Hurdle */
            hurdle: string | null;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Model Contract Status */
            model_contract_status: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Effective At */
            model_effective_at: string | null;
            /** Model Key */
            model_key: string | null;
            /** Model Output Quality */
            model_output_quality: string | null;
            /** Model Output Snapshot Id */
            model_output_snapshot_id: string | null;
            /** Model Price Currency */
            model_price_currency: string | null;
            /** Model Price Effective At */
            model_price_effective_at: string | null;
            /** Model Price Observation Id */
            model_price_observation_id: string | null;
            /** Model Price Status */
            model_price_status: string | null;
            /** Model Recorded At */
            model_recorded_at: string | null;
            /** Model Reference Price */
            model_reference_price: string | null;
            /** Model Review Flag */
            model_review_flag: string | null;
            /** Model Revision Id */
            model_revision_id: string | null;
            /** Model Source Id */
            model_source_id: string | null;
            /** Model Source Kind */
            model_source_kind: ("NATIVE_MODEL_REVISION" | "IMPORTED_CURRENT_CONTRACT") | null;
            /** Price */
            price: string | null;
            /** Price Currency */
            price_currency: string | null;
            /**
             * Price Freshness
             * @enum {string}
             */
            price_freshness: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA";
            /** Price Market Date */
            price_market_date: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /** Price Provider */
            price_provider: string | null;
            /** Price Quality */
            price_quality: string | null;
            /** Price Recorded At */
            price_recorded_at: string | null;
            /** Price Regime */
            price_regime: string | null;
            /** Price Regime As Of */
            price_regime_as_of: string | null;
            /**
             * Price Regime Freshness
             * @enum {string}
             */
            price_regime_freshness: "FRESH" | "STALE" | "DATA_CHECK" | "NO_DATA";
            /** Price Regime Quality */
            price_regime_quality: ("PASS" | "DATA_CHECK" | "UNSPECIFIED") | null;
            /** Price Regime Raw */
            price_regime_raw: string | null;
            /** Price Regime Source Ref */
            price_regime_source_ref: string | null;
            /** Return Semantics */
            return_semantics: ("NATIVE_METHOD_OUTPUT" | "LEGACY_NORMALIZED_FIELD") | null;
            /** Target Effective At */
            target_effective_at: string | null;
            /** Target Revision Id */
            target_revision_id: string | null;
            /** Target Weight */
            target_weight: string | null;
            /** Valuation Currency */
            valuation_currency: string | null;
            /** Valuation Listing Id */
            valuation_listing_id: string | null;
            /** Valuation Range Ratio */
            valuation_range_ratio: string | null;
            /** Valuation Ticker */
            valuation_ticker: string | null;
            /** Valuation Venue */
            valuation_venue: string | null;
            /** Valuation Zone */
            valuation_zone: ("DEEP_DISCOUNT" | "DISCOUNT" | "NEAR_FAIR" | "RICH" | "VERY_RICH") | null;
            /** Weighted Fair Value */
            weighted_fair_value: string | null;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** ExecutionPaceRunCreate */
        ExecutionPaceRunCreate: {
            actor: components["schemas"]["Actor"];
            /** As Of */
            as_of?: string | null;
            /** Reason */
            reason: string;
            /** Source */
            source?: string | null;
        };
        /** ExecutionPaceRunDecisionRead */
        ExecutionPaceRunDecisionRead: {
            company: components["schemas"]["CompanyRead"];
            decision: components["schemas"]["ExecutionPaceDecisionRead"];
        };
        /** ExecutionPaceRunDetailRead */
        ExecutionPaceRunDetailRead: {
            /** Decisions */
            decisions: components["schemas"]["ExecutionPaceRunDecisionRead"][];
            run: components["schemas"]["ExecutionPaceRunRead"];
        };
        /** ExecutionPaceRunRead */
        ExecutionPaceRunRead: {
            actor: components["schemas"]["Actor"];
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Available Count */
            available_count: number;
            /** Company Count */
            company_count: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Methodology Version */
            methodology_version: string;
            /** Not Applicable Count */
            not_applicable_count: number;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Review Count */
            review_count: number;
            /** Source */
            source: string | null;
            status: components["schemas"]["ExecutionPaceRunStatus"];
            /** Unavailable Count */
            unavailable_count: number;
        };
        /**
         * ExecutionPaceRunStatus
         * @enum {string}
         */
        ExecutionPaceRunStatus: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
        /** ExecutionReviewRead */
        ExecutionReviewRead: {
            current: components["schemas"]["ExecutionReviewRunRead"] | null;
            /** Enabled */
            enabled: boolean;
            /**
             * Expected Session
             * Format: date
             */
            expected_session: string;
            /** History */
            history: components["schemas"]["ExecutionReviewRunRead"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            result: components["schemas"]["ExecutionReviewResult"] | null;
            /**
             * State
             * @enum {string}
             */
            state: "NOT_RUN" | "QUEUED" | "RUNNING" | "CURRENT" | "OUTDATED" | "FAILED" | "HISTORICAL";
        };
        /** ExecutionReviewResult */
        ExecutionReviewResult: {
            /** Blocker */
            blocker: string | null;
            /** Calculator Version */
            calculator_version: string;
            /** Holdings Snapshot Id */
            holdings_snapshot_id: string | null;
            /**
             * Market Session
             * Format: date
             */
            market_session: string;
            /** Policy Version */
            policy_version: string;
            /** Priority Company Ids */
            priority_company_ids?: string[];
            /** Provider Model */
            provider_model?: string | null;
            /** Rows */
            rows: components["schemas"]["ExecutionReviewRow"][];
            /** Source Fingerprint */
            source_fingerprint: string;
            /** Target Revision Id */
            target_revision_id: string | null;
        };
        /** ExecutionReviewRow */
        ExecutionReviewRow: {
            /** Allowed Paces */
            allowed_paces?: components["schemas"]["ExecutionPace"][];
            baseline_pace?: components["schemas"]["ExecutionPace"] | null;
            /** Baseline Reason */
            baseline_reason: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Company Name */
            company_name: string;
            /** Current Weight */
            current_weight: string | null;
            /** Evidence */
            evidence?: components["schemas"]["ExecutionEvidence"][];
            /** Gap */
            gap: string | null;
            inputs?: components["schemas"]["ExecutionPaceInputSnapshot"] | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            recommendation?: components["schemas"]["ExecutionAgentChoice"] | null;
            /** Target Weight */
            target_weight: string | null;
            /** Ticker */
            ticker: string;
            urgency?: components["schemas"]["ReviewUrgency"] | null;
        };
        /** ExecutionReviewRunRead */
        ExecutionReviewRunRead: {
            /** Completed At */
            completed_at: string | null;
            /** Failure Code */
            failure_code: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Requested At
             * Format: date-time
             */
            requested_at: string;
            status: components["schemas"]["ReviewStatus"];
            trigger: components["schemas"]["ReviewTrigger"];
        };
        /** ExpectationCaptureCreate */
        ExpectationCaptureCreate: {
            /** Context Actual Ids */
            context_actual_ids?: string[];
            /** Evidence Ids */
            evidence_ids?: string[];
            /**
             * Expected Release Date
             * Format: date
             */
            expected_release_date: string;
            /** Gaps */
            gaps?: components["schemas"]["CoverageGap"][];
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Release Source Url */
            release_source_url: string;
            /**
             * Reporting Period End
             * Format: date
             */
            reporting_period_end: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            year_one_anchor?: components["schemas"]["FiscalAnchor"] | null;
        };
        /** ExpectationCaptureRead */
        ExpectationCaptureRead: {
            /** Assumptions */
            assumptions: components["schemas"]["AcceptedAssumption"][];
            /**
             * Captured At
             * Format: date-time
             */
            captured_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Context Actuals */
            context_actuals?: components["schemas"]["CapturedObservation"][];
            /**
             * Expected Release Date
             * Format: date
             */
            expected_release_date: string;
            /** Gaps */
            gaps: components["schemas"]["CoverageGap"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Type */
            model_type: string;
            /** Observations */
            observations: components["schemas"]["CapturedObservation"][];
            /** Release Source Url */
            release_source_url: string | null;
            /**
             * Reporting Period End
             * Format: date
             */
            reporting_period_end: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            year_one_anchor: components["schemas"]["FiscalAnchor"] | null;
        };
        /** ExpectedReturnAttributionContextChangesRead */
        ExpectedReturnAttributionContextChangesRead: {
            /** Base Fv */
            base_fv: string | null;
            /** Base Probability */
            base_probability: string | null;
            /** Bear Fv */
            bear_fv: string | null;
            /** Bear Probability */
            bear_probability: string | null;
            /** Bull Fv */
            bull_fv: string | null;
            /** Bull Probability */
            bull_probability: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Hurdle */
            hurdle: string | null;
            /** Weighted Fv */
            weighted_fv: string | null;
        };
        /** ExpectedReturnAttributionDriverRead */
        ExpectedReturnAttributionDriverRead: {
            /**
             * Code
             * @enum {string}
             */
            code: "MARKET_PRICE" | "MODEL_ASSUMPTIONS" | "REQUIRED_RETURN_ASSUMPTIONS" | "SCENARIO_PROBABILITIES";
            /** Effect */
            effect: string;
            /** Explanation */
            explanation: string;
            /** Label */
            label: string;
        };
        /**
         * ExpectedReturnAttributionStateRead
         * @description A source-linked endpoint state used by a derived return comparison.
         */
        ExpectedReturnAttributionStateRead: {
            /** Base Fv */
            base_fv: string | null;
            /** Base Probability */
            base_probability: string | null;
            /** Bear Fv */
            bear_fv: string | null;
            /** Bear Probability */
            bear_probability: string | null;
            /** Bull Fv */
            bull_fv: string | null;
            /** Bull Probability */
            bull_probability: string | null;
            /** Effective At */
            effective_at: string | null;
            estimate_context: components["schemas"]["ExpectedReturnEstimateContextRead"];
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Hurdle */
            hurdle: string | null;
            market_price: components["schemas"]["ExpectedReturnMarketPriceRead"];
            /** Methodology Version */
            methodology_version: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Id */
            model_id: string | null;
            /** Model Type */
            model_type: ("UFCF_DCF_10Y_FADE" | "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE" | "SOURCE_SCENARIO_V1") | null;
            /** Point Id */
            point_id: string;
            /** Rationale */
            rationale: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            return_methodology?: components["schemas"]["ReturnMethodologyRead"] | null;
            /**
             * Return Methodology Status
             * @default UNCLASSIFIED
             * @enum {string}
             */
            return_methodology_status: "CLASSIFIED" | "UNCLASSIFIED";
            /**
             * Return Semantics
             * @enum {string}
             */
            return_semantics: "NATIVE_METHOD_OUTPUT" | "LEGACY_NORMALIZED_FIELD";
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /** Series Id */
            series_id: string;
            /**
             * Share Price Basis Status
             * @enum {string}
             */
            share_price_basis_status: "CAPTURED" | "NOT_RETAINED" | "UNAVAILABLE";
            /** Source */
            source: string | null;
            /**
             * Source Kind
             * @enum {string}
             */
            source_kind: "IMPORTED_CURRENT_CONTRACT" | "IMPORTED_LEGACY_REVISION" | "NATIVE_MODEL_REVISION";
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Valuation Listing Currency */
            valuation_listing_currency: string | null;
            /** Valuation Listing Id */
            valuation_listing_id: string | null;
            /** Valuation Ticker */
            valuation_ticker: string | null;
            /** Valuation Venue */
            valuation_venue: string | null;
            /** Weighted Fv */
            weighted_fv: string | null;
        };
        /** ExpectedReturnEstimateContextRead */
        ExpectedReturnEstimateContextRead: {
            /** Periods */
            periods: components["schemas"]["ExpectedReturnEstimateRead"][];
            /** Provider Id */
            provider_id: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "NO_MAPPING" | "AMBIGUOUS_SOURCE" | "NO_OBSERVATIONS" | "UNDATED";
        };
        /** ExpectedReturnEstimateRead */
        ExpectedReturnEstimateRead: {
            /** Analyst Count */
            analyst_count: number | null;
            /** Currency */
            currency: string | null;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID";
            /** Forecast Period */
            forecast_period: string;
            /**
             * Metric
             * @enum {string}
             */
            metric: "REVENUE" | "EPS";
            /**
             * Observation Id
             * Format: uuid
             */
            observation_id: string;
            /** Observed At */
            observed_at: string | null;
            /** Period End */
            period_end: string | null;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "ANNUAL" | "QUARTERLY";
            /** Provider Id */
            provider_id: string;
            /** Quality Reason */
            quality_reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Snapshot Date
             * Format: date
             */
            snapshot_date: string;
            /** Source Ref */
            source_ref: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** ExpectedReturnHistoryPointRead */
        ExpectedReturnHistoryPointRead: {
            /** Actor */
            actor: string;
            /** Base Fv */
            base_fv: string | null;
            /** Base Probability */
            base_probability: string | null;
            /** Bear Fv */
            bear_fv: string | null;
            /** Bear Probability */
            bear_probability: string | null;
            /** Bull Fv */
            bull_fv: string | null;
            /** Bull Probability */
            bull_probability: string | null;
            /** Contract Status */
            contract_status: string | null;
            /**
             * Currency Status
             * @enum {string}
             */
            currency_status: "DOCUMENTED" | "UNKNOWN";
            /** Effective At */
            effective_at: string | null;
            estimate_context: components["schemas"]["ExpectedReturnEstimateContextRead"];
            /**
             * Event Status
             * @enum {string}
             */
            event_status: "DATED" | "EFFECTIVE_DATE_UNKNOWN";
            /** Evidence */
            evidence: string | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: string | null;
            /** Hurdle */
            hurdle: string | null;
            /** Is Current At Cutoff */
            is_current_at_cutoff: boolean;
            market_price: components["schemas"]["ExpectedReturnMarketPriceRead"];
            /** Methodology Version */
            methodology_version: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Id */
            model_id: string | null;
            /** Model Key */
            model_key: string | null;
            /** Model Label */
            model_label: string;
            /** Model Type */
            model_type: ("UFCF_DCF_10Y_FADE" | "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE" | "SOURCE_SCENARIO_V1") | null;
            /** Output Quality */
            output_quality: string | null;
            /** Output Status */
            output_status: string | null;
            /** Point Id */
            point_id: string;
            /** Rationale */
            rationale: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            return_methodology?: components["schemas"]["ReturnMethodologyRead"] | null;
            /**
             * Return Methodology Status
             * @default UNCLASSIFIED
             * @enum {string}
             */
            return_methodology_status: "CLASSIFIED" | "UNCLASSIFIED";
            /**
             * Return Semantics
             * @enum {string}
             */
            return_semantics: "NATIVE_METHOD_OUTPUT" | "LEGACY_NORMALIZED_FIELD";
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /** Revision Source */
            revision_source: string | null;
            /** Revision Type */
            revision_type: string | null;
            /** Series Id */
            series_id: string;
            /**
             * Share Price Basis Status
             * @default UNAVAILABLE
             * @enum {string}
             */
            share_price_basis_status: "CAPTURED" | "NOT_RETAINED" | "UNAVAILABLE";
            /** Source */
            source: string | null;
            /** Source Actor */
            source_actor: string | null;
            /**
             * Source Kind
             * @enum {string}
             */
            source_kind: "IMPORTED_CURRENT_CONTRACT" | "IMPORTED_LEGACY_REVISION" | "NATIVE_MODEL_REVISION";
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Valuation Listing Currency */
            valuation_listing_currency: string | null;
            /** Valuation Listing Id */
            valuation_listing_id: string | null;
            /** Valuation Ticker */
            valuation_ticker: string | null;
            /** Valuation Venue */
            valuation_venue: string | null;
            /** Weighted Fv */
            weighted_fv: string | null;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** ExpectedReturnMarketPriceRead */
        ExpectedReturnMarketPriceRead: {
            /** Adjustment Basis */
            adjustment_basis: string | null;
            /** Effective At */
            effective_at: string | null;
            /** Listing Currency */
            listing_currency: string | null;
            /** Listing Id */
            listing_id: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Reference Price */
            model_reference_price: string | null;
            /** Observation Id */
            observation_id: string | null;
            /** Observed At */
            observed_at: string | null;
            /** Provider */
            provider: string | null;
            /** Quote */
            quote: string | null;
            /** Quote Currency */
            quote_currency: string | null;
            /** Reason */
            reason: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Source Ref */
            source_ref: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "STALE" | "DATA_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN" | "LISTING_UNMAPPED" | "PRICE_NOT_CAPTURED" | "UNDATED";
            /** Ticker */
            ticker: string | null;
            /** Venue */
            venue: string | null;
        };
        /** ExportBooking */
        "ExportBooking-Input": {
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Currency */
            currency: string;
            /** Export Row */
            export_row: number;
            /** Fees */
            fees: number | string;
            /** Gross Cash */
            gross_cash: number | string;
            /** Isin */
            isin: string | null;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL" | "DIVIDEND" | "INTEREST" | "DEPOSIT" | "WITHDRAWAL";
            /** Listing Id */
            listing_id: string | null;
            /** Price */
            price: (number | string) | null;
            /** Quantity */
            quantity: (number | string) | null;
            /** Taxes */
            taxes: number | string;
        };
        /** ExportBooking */
        "ExportBooking-Output": {
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Currency */
            currency: string;
            /** Export Row */
            export_row: number;
            /** Fees */
            fees: string;
            /** Gross Cash */
            gross_cash: string;
            /** Isin */
            isin: string | null;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL" | "DIVIDEND" | "INTEREST" | "DEPOSIT" | "WITHDRAWAL";
            /** Listing Id */
            listing_id: string | null;
            /** Price */
            price: string | null;
            /** Quantity */
            quantity: string | null;
            /** Taxes */
            taxes: string;
        };
        /** ExportCorrectionReview */
        ExportCorrectionReview: {
            /** Cash Effect */
            cash_effect: string;
            draft: components["schemas"]["ExportBooking-Output"];
            /** Existing Id */
            existing_id?: null;
            listing: components["schemas"]["LedgerListingRead"] | null;
            /** Possible Duplicate Id */
            possible_duplicate_id?: null;
            /** Quantity Effect */
            quantity_effect: string | null;
            /** Review Sha256 */
            review_sha256: string;
        };
        /** ExposureBreakdown */
        ExposureBreakdown: {
            /** Coverage */
            coverage: number;
            /** Slices */
            slices: components["schemas"]["ExposureSlice"][];
            /** Total Value */
            total_value: number;
            /** Unvalued Count */
            unvalued_count: number;
        };
        /** ExposureContributor */
        ExposureContributor: {
            /** Basis */
            basis: string;
            /** Holding Share */
            holding_share?: number | null;
            /** Name */
            name: string;
            /** Period */
            period?: string | null;
            /** Source Label */
            source_label?: string | null;
            /** Source Url */
            source_url?: string | null;
            /** Ticker */
            ticker: string;
            /** Weight */
            weight: number;
        };
        /** ExposureCoverage */
        ExposureCoverage: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Name */
            name: string;
            /** Reason */
            reason: string;
            /** Review Leads */
            review_leads: components["schemas"]["ExposureEvidence"][];
            /**
             * Status
             * @enum {string}
             */
            status: "MATCHED" | "SEARCHED" | "NO_EVIDENCE";
        };
        /** ExposureEvidence */
        ExposureEvidence: {
            /** Claim Key */
            claim_key?: string | null;
            /** Excerpt */
            excerpt: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ACCEPTED_CONDITION" | "ISSUER_DISCLOSURE";
            /** Locator */
            locator: string;
            /** Model Id */
            model_id?: string | null;
            /** Model Revision Id */
            model_revision_id?: string | null;
            /** Published On */
            published_on: string | null;
            /**
             * Relationship
             * @default CONTEXT
             * @enum {string}
             */
            relationship: "SUPPORTS" | "CONTRADICTS" | "CONTEXT";
            /** Title */
            title: string;
            /** Url */
            url: string;
        };
        /** ExposureHolding */
        ExposureHolding: {
            /**
             * Basis
             * @enum {string}
             */
            basis: "REVIEWED_CONDITION" | "ISSUER_STATEMENT";
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Evidence */
            evidence: components["schemas"]["ExposureEvidence"][];
            /** Name */
            name: string;
            /** Tickers */
            tickers: string[];
            /** Weight */
            weight: string | null;
        };
        /** ExposureSlice */
        ExposureSlice: {
            /** Contributors */
            contributors: components["schemas"]["ExposureContributor"][];
            /** Label */
            label: string;
            /** Unknown */
            unknown: boolean;
            /** Value */
            value: number;
            /** Weight */
            weight: number;
        };
        /** ExposureTheme */
        ExposureTheme: {
            /** Company Count */
            company_count: number;
            /** Holdings */
            holdings: components["schemas"]["ExposureHolding"][];
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Portfolio Weight */
            portfolio_weight: string | null;
        };
        /** ExtendedFinancialModelRead */
        ExtendedFinancialModelRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Current Revision */
            current_revision: components["schemas"]["OwnerCashFlowRevisionRead"] | components["schemas"]["ResidualIncomeRevisionRead"];
            /**
             * Current Revision Id
             * Format: uuid
             */
            current_revision_id: string;
            /** History */
            history: components["schemas"]["FinancialModelRevisionSummary"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Model Currency */
            model_currency: string;
            /** Model Name */
            model_name: string;
            /**
             * Model Type
             * @enum {string}
             */
            model_type: "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE";
            /** Source Model Key */
            source_model_key: string | null;
            valuation_listing: components["schemas"]["ListingRead"];
        };
        /** FilingDocumentLink */
        FilingDocumentLink: {
            /** Accession */
            accession: string;
            /**
             * Filed
             * Format: date
             */
            filed: string;
            /** Form */
            form: string;
            /** Period End */
            period_end: string | null;
            /** Review Required */
            review_required: boolean;
            /** Source Url */
            source_url: string;
        };
        /** FilingInspectionRead */
        FilingInspectionRead: {
            /** Accession */
            accession: string;
            /** Facts */
            facts: components["schemas"]["FilingNumericOccurrence"][];
            /**
             * Filed
             * Format: date
             */
            filed: string;
            /**
             * Form
             * @default 10-Q
             */
            form: string;
            /** Materials */
            materials?: components["schemas"]["FilingMaterial"][];
            /**
             * Period
             * Format: date
             */
            period: string;
            /**
             * Source
             * Format: uri
             */
            source: string;
            /** Statements */
            statements: components["schemas"]["FilingStatement"][];
        };
        /** FilingMaterial */
        FilingMaterial: {
            /** Label */
            label: string;
            /**
             * Published
             * Format: date
             */
            published: string;
            /** Sections */
            sections: string[];
            /** Sha256 */
            sha256: string;
            /**
             * Source
             * Format: uri
             */
            source: string;
        };
        /** FilingNumericOccurrence */
        FilingNumericOccurrence: {
            /** Accession */
            accession: string;
            /** Concept */
            concept: string;
            /** Context Id */
            context_id: string;
            /** Decimals */
            decimals: string;
            /** Dimensions */
            dimensions: string;
            /** Displayed */
            displayed: string;
            /** End */
            end: string;
            /** Filing Period */
            filing_period: string;
            /**
             * Source
             * Format: uri
             */
            source: string;
            /** Start */
            start: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** FilingStatement */
        FilingStatement: {
            /** Excerpt */
            excerpt: string;
            /** Source */
            source?: string | null;
            /** Summary */
            summary: string;
            /** Topic */
            topic: string;
        };
        /** FinancialModelCalculationOutputsRead */
        FinancialModelCalculationOutputsRead: {
            /** Base Fv */
            base_fv: string;
            /** Base Probability */
            base_probability: string;
            /** Bear Fv */
            bear_fv: string;
            /** Bear Probability */
            bear_probability: string;
            /** Bull Fv */
            bull_fv: string;
            /** Bull Probability */
            bull_probability: string;
            /** Current Price */
            current_price: string | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: string | null;
            /** Hurdle */
            hurdle: string;
            /** Irr Unavailable Reason */
            irr_unavailable_reason: string | null;
            /** Model Currency */
            model_currency: string;
            /** Price Effective At */
            price_effective_at: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /**
             * Price Status
             * @enum {string}
             */
            price_status: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN";
            /** Price Unavailable Reason */
            price_unavailable_reason: string | null;
            return_methodology: components["schemas"]["ReturnMethodologyRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "COMPLETE" | "PARTIAL";
            /** Weighted Fv */
            weighted_fv: string;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** FinancialModelCalculationPreviewRead */
        FinancialModelCalculationPreviewRead: {
            /** Base Revision Id */
            base_revision_id: string | null;
            /** Current Revision Id */
            current_revision_id: string | null;
            /** Current Revision Number */
            current_revision_number: number | null;
            entry_price?: components["schemas"]["CalculationEntryPriceRead"] | null;
            /** Model Currency */
            model_currency: string;
            /** Model Id */
            model_id: string | null;
            outputs: components["schemas"]["FinancialModelCalculationOutputsRead"];
            /** Projections */
            projections: components["schemas"]["DcfProjectionCalculationPreviewRead"][];
        };
        /** FinancialModelContractBaseRevision */
        FinancialModelContractBaseRevision: {
            /**
             * Methodology Version
             * @enum {string}
             */
            methodology_version: "ufcf-dcf-fade-v1" | "ufcf-dcf-explicit-tail-v1";
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
        };
        /** FinancialModelContractCalculation */
        "FinancialModelContractCalculation-Input": {
            outputs: components["schemas"]["FinancialModelOutputsRead-Input"];
            /** Projections */
            projections: components["schemas"]["DcfProjectionRead-Input"][];
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
        };
        /** FinancialModelContractCalculation */
        "FinancialModelContractCalculation-Output": {
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Projections */
            projections: components["schemas"]["DcfProjectionRead-Output"][];
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
        };
        /** FinancialModelContractCandidateRevision */
        "FinancialModelContractCandidateRevision-Input": {
            /**
             * Actor
             * @default IMPORT
             * @constant
             */
            actor: "IMPORT";
            base: components["schemas"]["DcfOperatingBase-Input"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Input"][];
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id: string;
        };
        /** FinancialModelContractCandidateRevision */
        "FinancialModelContractCandidateRevision-Output": {
            /**
             * Actor
             * @default IMPORT
             * @constant
             */
            actor: "IMPORT";
            base: components["schemas"]["DcfOperatingBase-Output"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Output"][];
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id: string;
        };
        /** FinancialModelContractFieldChange */
        FinancialModelContractFieldChange: {
            /** Path */
            path: string;
            /** Previous */
            previous: string | null;
            /** Proposed */
            proposed: string | null;
        };
        /** FinancialModelContractIdentity */
        FinancialModelContractIdentity: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            model_type: components["schemas"]["FinancialModelType"];
            /** Source Model Key */
            source_model_key: string | null;
            valuation_listing: components["schemas"]["ListingRead"];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** FinancialModelContractImportRead */
        FinancialModelContractImportRead: {
            model: components["schemas"]["FinancialModelRead"];
            revision: components["schemas"]["FinancialModelRevisionRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "IMPORTED" | "ALREADY_IMPORTED";
        };
        /** FinancialModelContractOutputSummary */
        FinancialModelContractOutputSummary: {
            /** Base Fv */
            base_fv: string;
            /** Bear Fv */
            bear_fv: string;
            /** Bull Fv */
            bull_fv: string;
            /** Current Price */
            current_price: string | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Hurdle */
            hurdle: string;
            /** Irr Unavailable Reason */
            irr_unavailable_reason: string | null;
            /** Model Currency */
            model_currency: string;
            /** Price Effective At */
            price_effective_at: string | null;
            /**
             * Price Status
             * @enum {string}
             */
            price_status: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN";
            /** Price Unavailable Reason */
            price_unavailable_reason: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "COMPLETE" | "PARTIAL";
            /** Weighted Fv */
            weighted_fv: string;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** FinancialModelContractPreviewRead */
        FinancialModelContractPreviewRead: {
            /**
             * Actor
             * @default IMPORT
             * @constant
             */
            actor: "IMPORT";
            /** Already Imported Revision Id */
            already_imported_revision_id: string | null;
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            calculated_outputs: components["schemas"]["FinancialModelContractOutputSummary"] | null;
            /** Changes */
            changes: components["schemas"]["FinancialModelContractFieldChange"][];
            current_outputs: components["schemas"]["FinancialModelContractOutputSummary"];
            /**
             * Current Revision Id
             * Format: uuid
             */
            current_revision_id: string;
            /** Current Revision Number */
            current_revision_number: number;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Output Changes */
            output_changes: components["schemas"]["FinancialModelContractFieldChange"][];
            /** Projection Changes */
            projection_changes: components["schemas"]["FinancialModelContractFieldChange"][];
            /** Proposed Revision Number */
            proposed_revision_number: number | null;
            /** Reason */
            reason: string | null;
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "NO_CHANGES" | "RATIONALE_REQUIRED" | "CONFLICT" | "INVALID_BASE_SNAPSHOT" | "ALREADY_IMPORTED";
        };
        /** FinancialModelContractV1 */
        "FinancialModelContractV1-Input": {
            base_calculation: components["schemas"]["FinancialModelContractCalculation-Input"];
            base_revision: components["schemas"]["FinancialModelContractBaseRevision"];
            candidate_revision: components["schemas"]["FinancialModelContractCandidateRevision-Input"];
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "1.0.0" | "1.1.0" | "1.2.0" | "1.3.0";
            /** Driver Projections */
            driver_projections?: components["schemas"]["FinancialModelDriverProjectionInput-Input"][];
            /**
             * Exported At
             * Format: date-time
             */
            exported_at: string;
            model: components["schemas"]["FinancialModelContractIdentity"];
            proposal?: components["schemas"]["FinancialModelProposalProvenance"] | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceReference"][];
        };
        /** FinancialModelContractV1 */
        "FinancialModelContractV1-Output": {
            base_calculation: components["schemas"]["FinancialModelContractCalculation-Output"];
            base_revision: components["schemas"]["FinancialModelContractBaseRevision"];
            candidate_revision: components["schemas"]["FinancialModelContractCandidateRevision-Output"];
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "1.0.0" | "1.1.0" | "1.2.0" | "1.3.0";
            /** Driver Projections */
            driver_projections?: components["schemas"]["FinancialModelDriverProjectionInput-Output"][];
            /**
             * Exported At
             * Format: date-time
             */
            exported_at: string;
            model: components["schemas"]["FinancialModelContractIdentity"];
            proposal?: components["schemas"]["FinancialModelProposalProvenance"] | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceReference"][];
        };
        /** FinancialModelCreate */
        FinancialModelCreate: {
            initial_revision: components["schemas"]["FinancialModelRevisionCreate"];
            /** Model Currency */
            model_currency: string;
            /** Model Name */
            model_name: string;
            /**
             * Model Type
             * @default UFCF_DCF_10Y_FADE
             * @constant
             */
            model_type: "UFCF_DCF_10Y_FADE";
            /** Source Model Key */
            source_model_key?: string | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /**
         * FinancialModelDriverProjectionInput
         * @description Explicit company operating path authored with a portable model revision.
         */
        "FinancialModelDriverProjectionInput-Input": {
            /**
             * Basis
             * @default MODEL_DRIVER
             * @constant
             */
            basis: "MODEL_DRIVER";
            /** Currency */
            currency?: string | null;
            /** External Driver Id */
            external_driver_id: string;
            /** Forecast Year */
            forecast_year: number;
            /** Metric Key */
            metric_key: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Rationale */
            rationale: string;
            /** Scale */
            scale: number | string;
            /**
             * Scenario
             * @enum {string}
             */
            scenario: "BEAR" | "BASE" | "BULL";
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Unit */
            unit: string;
            /** Value */
            value: number | string;
            /**
             * Value Qualifier
             * @default EQ
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE";
        };
        /**
         * FinancialModelDriverProjectionInput
         * @description Explicit company operating path authored with a portable model revision.
         */
        "FinancialModelDriverProjectionInput-Output": {
            /**
             * Basis
             * @default MODEL_DRIVER
             * @constant
             */
            basis: "MODEL_DRIVER";
            /** Currency */
            currency?: string | null;
            /** External Driver Id */
            external_driver_id: string;
            /** Forecast Year */
            forecast_year: number;
            /** Metric Key */
            metric_key: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Rationale */
            rationale: string;
            /** Scale */
            scale: string;
            /**
             * Scenario
             * @enum {string}
             */
            scenario: "BEAR" | "BASE" | "BULL";
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Unit */
            unit: string;
            /** Value */
            value: string;
            /**
             * Value Qualifier
             * @default EQ
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE";
        };
        /** FinancialModelDriverProjectionRead */
        FinancialModelDriverProjectionRead: {
            /** Basis */
            basis: string;
            /** Currency */
            currency: string | null;
            /** External Driver Id */
            external_driver_id: string;
            /** Forecast Year */
            forecast_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Metric Definition Id
             * Format: uuid
             */
            metric_definition_id: string;
            /** Metric Id */
            metric_id: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /** Period Type */
            period_type: string;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Scale */
            scale: string;
            /**
             * Scenario
             * @enum {string}
             */
            scenario: "BEAR" | "BASE" | "BULL";
            /** Scope Json */
            scope_json: {
                [key: string]: unknown;
            };
            /** Unit */
            unit: string;
            /** Value */
            value: string;
            /** Value Qualifier */
            value_qualifier: string;
        };
        /** FinancialModelEvidenceRead */
        FinancialModelEvidenceRead: {
            /** Author Id */
            author_id: string | null;
            /** Evidence Status */
            evidence_status: string;
            evidence_type: components["schemas"]["ModelEvidenceType"];
            /** Note */
            note?: string | null;
            /** Observed At */
            observed_at: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Reference Id
             * Format: uuid
             */
            reference_id: string;
            relationship: components["schemas"]["ModelEvidenceRelationship"];
            /** Resolution Issue */
            resolution_issue?: string | null;
            /**
             * Resolution Status
             * @default VERIFIED
             * @enum {string}
             */
            resolution_status: "VERIFIED" | "UNRESOLVED";
            /** Source Reference */
            source_reference: string | null;
            /** Summary */
            summary: string | null;
            /** Trigger References */
            trigger_references?: components["schemas"]["ResearchTriggerReferenceRead"][];
        };
        /** FinancialModelEvidenceReference */
        FinancialModelEvidenceReference: {
            evidence_type: components["schemas"]["ModelEvidenceType"];
            /** Note */
            note?: string | null;
            /**
             * Reference Id
             * Format: uuid
             */
            reference_id: string;
            relationship: components["schemas"]["ModelEvidenceRelationship"];
        };
        /** FinancialModelInitialCalculationPreviewCreate */
        FinancialModelInitialCalculationPreviewCreate: {
            base: components["schemas"]["DcfOperatingBase-Input"];
            /** Model Currency */
            model_currency: string;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Input"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** FinancialModelOutputsRead */
        "FinancialModelOutputsRead-Input": {
            /** Base Fv */
            base_fv: number | string;
            /** Base Probability */
            base_probability: number | string;
            /** Bear Fv */
            bear_fv: number | string;
            /** Bear Probability */
            bear_probability: number | string;
            /** Bull Fv */
            bull_fv: number | string;
            /** Bull Probability */
            bull_probability: number | string;
            /** Current Price */
            current_price: (number | string) | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: (number | string) | null;
            /** Expected Excess */
            expected_excess: (number | string) | null;
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: (number | string) | null;
            /** Hurdle */
            hurdle: number | string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Irr Unavailable Reason */
            irr_unavailable_reason: string | null;
            /** Model Currency */
            model_currency: string;
            /** Price Effective At */
            price_effective_at: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /**
             * Price Status
             * @enum {string}
             */
            price_status: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN";
            /** Price Unavailable Reason */
            price_unavailable_reason: string | null;
            return_methodology: components["schemas"]["ReturnMethodologyRead"];
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "COMPLETE" | "PARTIAL";
            /** Weighted Fv */
            weighted_fv: number | string;
            /** Weighted Upside */
            weighted_upside: (number | string) | null;
        };
        /** FinancialModelOutputsRead */
        "FinancialModelOutputsRead-Output": {
            /** Base Fv */
            base_fv: string;
            /** Base Probability */
            base_probability: string;
            /** Bear Fv */
            bear_fv: string;
            /** Bear Probability */
            bear_probability: string;
            /** Bull Fv */
            bull_fv: string;
            /** Bull Probability */
            bull_probability: string;
            /** Current Price */
            current_price: string | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: string | null;
            /** Hurdle */
            hurdle: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Irr Unavailable Reason */
            irr_unavailable_reason: string | null;
            /** Model Currency */
            model_currency: string;
            /** Price Effective At */
            price_effective_at: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /**
             * Price Status
             * @enum {string}
             */
            price_status: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN";
            /** Price Unavailable Reason */
            price_unavailable_reason: string | null;
            return_methodology: components["schemas"]["ReturnMethodologyRead"];
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "COMPLETE" | "PARTIAL";
            /** Weighted Fv */
            weighted_fv: string;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** FinancialModelProposalProvenance */
        FinancialModelProposalProvenance: {
            /** Author Id */
            author_id: string;
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /** Source Reference */
            source_reference: string;
        };
        /** FinancialModelRead */
        FinancialModelRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            current_revision: components["schemas"]["FinancialModelRevisionRead"];
            /**
             * Current Revision Id
             * Format: uuid
             */
            current_revision_id: string;
            /** History */
            history: components["schemas"]["FinancialModelRevisionSummary"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Model Currency */
            model_currency: string;
            /** Model Name */
            model_name: string;
            model_type: components["schemas"]["FinancialModelType"];
            /** Source Model Key */
            source_model_key: string | null;
            valuation_listing: components["schemas"]["ListingRead"];
        };
        /** FinancialModelRevisionCalculationPreviewCreate */
        FinancialModelRevisionCalculationPreviewCreate: {
            base: components["schemas"]["DcfOperatingBase-Input"];
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Required Return */
            required_return?: (number | string) | null;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Input"][];
        };
        /** FinancialModelRevisionCreate */
        FinancialModelRevisionCreate: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["DcfOperatingBase-Input"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioInput-Input"][];
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id?: string | null;
        };
        /**
         * FinancialModelRevisionProposalV1
         * @description Producer-neutral, inputs-only proposal envelope; outputs are always server-calculated.
         */
        "FinancialModelRevisionProposalV1-Input": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Base Revision Number */
            base_revision_number: number;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Type
             * @constant
             */
            contract_type: "FinancialModelRevisionProposalV1";
            /**
             * Contract Version
             * @constant
             */
            contract_version: "1.0.0";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** External Revision Id */
            external_revision_id: string;
            /** Method */
            method: components["schemas"]["AgentUfcfDcfProposalMethod-Input"] | components["schemas"]["AgentOwnerCashFlowProposalMethod-Input"] | components["schemas"]["AgentResidualIncomeProposalMethod-Input"];
            /** Methodology Version */
            methodology_version: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Rationale */
            rationale: string;
            /** Source Reference */
            source_reference: string;
            /** Supporting Evidence */
            supporting_evidence: components["schemas"]["FinancialModelEvidenceReference"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /**
         * FinancialModelRevisionProposalV1
         * @description Producer-neutral, inputs-only proposal envelope; outputs are always server-calculated.
         */
        "FinancialModelRevisionProposalV1-Output": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Base Revision Number */
            base_revision_number: number;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Type
             * @constant
             */
            contract_type: "FinancialModelRevisionProposalV1";
            /**
             * Contract Version
             * @constant
             */
            contract_version: "1.0.0";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** External Revision Id */
            external_revision_id: string;
            /** Method */
            method: components["schemas"]["AgentUfcfDcfProposalMethod-Output"] | components["schemas"]["AgentOwnerCashFlowProposalMethod-Output"] | components["schemas"]["AgentResidualIncomeProposalMethod-Output"];
            /** Methodology Version */
            methodology_version: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Rationale */
            rationale: string;
            /** Source Reference */
            source_reference: string;
            /** Supporting Evidence */
            supporting_evidence: components["schemas"]["FinancialModelEvidenceReference"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** FinancialModelRevisionRead */
        FinancialModelRevisionRead: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["DcfOperatingBaseRead"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Methodology Version */
            methodology_version: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Projections */
            projections: components["schemas"]["DcfProjectionRead-Output"][];
            /** Proposal Author Id */
            proposal_author_id?: string | null;
            /** Proposal Authored At */
            proposal_authored_at?: string | null;
            /** Proposal Source Reference */
            proposal_source_reference?: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["DcfScenarioRead"][];
            /** Source */
            source: string | null;
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
        };
        /** FinancialModelRevisionSummary */
        FinancialModelRevisionSummary: {
            actor: components["schemas"]["Actor"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Methodology Version */
            methodology_version: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Proposal Author Id */
            proposal_author_id?: string | null;
            /** Proposal Authored At */
            proposal_authored_at?: string | null;
            /** Proposal Source Reference */
            proposal_source_reference?: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Source */
            source: string | null;
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
        };
        /**
         * FinancialModelType
         * @enum {string}
         */
        FinancialModelType: "UFCF_DCF_10Y_FADE" | "OWNER_CASH_FLOW_10Y" | "RESIDUAL_INCOME_10Y_FADE";
        /** FinancialStatementCellRead */
        FinancialStatementCellRead: {
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Reason */
            reason?: string | null;
            /** Selected Source Id */
            selected_source_id?: string | null;
            /** Source Ids */
            source_ids?: string[];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "CONFLICT" | "DATA_CHECK" | "UNAVAILABLE";
            /** Value */
            value: string | null;
        };
        /** FinancialStatementColumnRead */
        FinancialStatementColumnRead: {
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /** Is Forecast */
            is_forecast: boolean;
            /** Label */
            label: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
        };
        /** FinancialStatementLimitationRead */
        FinancialStatementLimitationRead: {
            /** Reason */
            reason: string;
            /** Reference Id */
            reference_id?: string | null;
            /** Source Name */
            source_name: string;
        };
        /** FinancialStatementRowRead */
        FinancialStatementRowRead: {
            /** Availability Reason */
            availability_reason?: string | null;
            /** Cells */
            cells: components["schemas"]["FinancialStatementCellRead"][];
            /** Currency */
            currency: string | null;
            /** Id */
            id: string;
            /** Label */
            label: string;
            /** Metric */
            metric: string;
            /** Scenario */
            scenario?: string | null;
            /**
             * Source Kind
             * @enum {string}
             */
            source_kind: "REPORTED_ACTUAL" | "CONSENSUS" | "AGENT_FORECAST";
            /** Source Name */
            source_name: string;
            /**
             * Statement
             * @enum {string}
             */
            statement: "INCOME_STATEMENT" | "BALANCE_SHEET" | "CASH_FLOW_STATEMENT";
            /** Unit */
            unit: string;
        };
        /**
         * FiscalAnchor
         * @description An explicitly sourced fiscal end for the selected model's first forecast year.
         */
        FiscalAnchor: {
            /** Locator */
            locator: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Source Url */
            source_url: string;
        };
        /** ForecastAccuracyActualRead */
        ForecastAccuracyActualRead: {
            /** Currency */
            currency: string | null;
            /** Data Quality */
            data_quality: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /** Metric */
            metric: string | null;
            /** Observed At */
            observed_at: string | null;
            /** Period End */
            period_end: string | null;
            /** Period Type */
            period_type: string | null;
            /** Provider Id */
            provider_id: string | null;
            /** Published At */
            published_at: string | null;
            /** Reason */
            reason: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Revision Context */
            revision_context: string | null;
            /** Source Observation Id */
            source_observation_id: string | null;
            /** Source Reference */
            source_reference: string | null;
            /** Status */
            status: string;
            /** Supersedes Observation Id */
            supersedes_observation_id: string | null;
            /** Unit */
            unit: string | null;
            /** Value */
            value: string | null;
        };
        /** ForecastAccuracyErrorRead */
        ForecastAccuracyErrorRead: {
            /** Absolute Error */
            absolute_error: string | null;
            /** Absolute Percentage Error */
            absolute_percentage_error: string | null;
            /** Reason */
            reason: string | null;
            /** Signed Error */
            signed_error: string | null;
            /** Signed Percentage Error */
            signed_percentage_error: string | null;
            /** Status */
            status: string;
        };
        /**
         * ForecastAccuracyMetric
         * @enum {string}
         */
        ForecastAccuracyMetric: "REVENUE" | "EPS" | "EBIT" | "EBITDA" | "FREE_CASH_FLOW";
        /** ForecastAccuracyObservationRead */
        ForecastAccuracyObservationRead: {
            actual: components["schemas"]["ForecastAccuracyActualRead"];
            /** Analyst Count */
            analyst_count: number | null;
            /** Author Id */
            author_id: string | null;
            /** Confidence */
            confidence: string | null;
            /** Currency */
            currency: string | null;
            /** Effective At */
            effective_at: string | null;
            error: components["schemas"]["ForecastAccuracyErrorRead"];
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /** Forecast Basis */
            forecast_basis: string | null;
            /** Forecast Id */
            forecast_id: string | null;
            /** Forecast Known At */
            forecast_known_at: string | null;
            /** Forecast Period Label */
            forecast_period_label: string | null;
            /** Forecast Year */
            forecast_year: number | null;
            /** Horizon Bucket */
            horizon_bucket: string | null;
            /** Horizon Days */
            horizon_days: number | null;
            /** Methodology */
            methodology: string | null;
            /** Methodology Version */
            methodology_version: string | null;
            metric: components["schemas"]["ForecastAccuracyMetric"];
            /** Model Type */
            model_type: components["schemas"]["FinancialModelType"] | "SOURCE_SCENARIO_V1" | null;
            /** Observed At */
            observed_at: string | null;
            /** Period End */
            period_end: string | null;
            period_type: components["schemas"]["ResearchPeriodType"] | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /** Scenario */
            scenario: string | null;
            /** Scenario Probability */
            scenario_probability: string | null;
            /** Source Name */
            source_name: string;
            /** Source Reference */
            source_reference: string | null;
            source_type: components["schemas"]["ForecastAccuracySourceType"];
            /** Status */
            status: string;
            /** Status Reason */
            status_reason: string | null;
            /** Stream Key */
            stream_key: string | null;
            /** Supersedes Observation Id */
            supersedes_observation_id: string | null;
            /** Supersedes Revision Id */
            supersedes_revision_id: string | null;
            /** Unit */
            unit: string | null;
            /** Value */
            value: string | null;
        };
        /**
         * ForecastAccuracySourceType
         * @enum {string}
         */
        ForecastAccuracySourceType: "AGENT_RESEARCH" | "FINANCIAL_MODEL" | "ANALYST_CONSENSUS";
        /** ForecastAccuracySummaryRead */
        ForecastAccuracySummaryRead: {
            /** Horizon Bucket */
            horizon_bucket: string;
            /** Mean Absolute Percentage Error */
            mean_absolute_percentage_error: string | null;
            /** Mean Signed Percentage Error */
            mean_signed_percentage_error: string | null;
            /** Methodology */
            methodology: string | null;
            /** Methodology Version */
            methodology_version: string | null;
            metric: components["schemas"]["ForecastAccuracyMetric"];
            /** Minimum Sample Count */
            minimum_sample_count: number;
            period_type: components["schemas"]["ResearchPeriodType"];
            /** Reason */
            reason: string | null;
            /** Sample Count */
            sample_count: number;
            /** Source Name */
            source_name: string;
            source_type: components["schemas"]["ForecastAccuracySourceType"];
            /** Status */
            status: string;
        };
        /** ForecastYearLink */
        ForecastYearLink: {
            /**
             * Comparable Revenue
             * @default false
             */
            comparable_revenue: boolean;
            /** Fiscal Year */
            fiscal_year: number;
            /** Locator */
            locator: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Source Url */
            source_url: string;
        };
        /**
         * FundamentalDataQuality
         * @enum {string}
         */
        FundamentalDataQuality: "PASS" | "DATA_CHECK" | "INVALID";
        /**
         * FundamentalMetric
         * @enum {string}
         */
        FundamentalMetric: "REVENUE" | "GROSS_PROFIT" | "OPERATING_INCOME" | "NET_INCOME" | "CASH_AND_CASH_EQUIVALENTS" | "CURRENT_DEBT" | "NONCURRENT_DEBT" | "OPERATING_CASH_FLOW" | "CAPITAL_EXPENDITURES" | "DILUTED_WEIGHTED_AVERAGE_SHARES";
        /**
         * FundamentalPeriodType
         * @enum {string}
         */
        FundamentalPeriodType: "ANNUAL" | "HALF_YEAR" | "QUARTERLY" | "INSTANT";
        /**
         * FundamentalRevisionContext
         * @enum {string}
         */
        FundamentalRevisionContext: "ORIGINAL" | "COMPARATIVE_REPORTED" | "POTENTIAL_RESTATEMENT" | "AMENDED_FILING";
        /**
         * FundamentalStatement
         * @enum {string}
         */
        FundamentalStatement: "INCOME_STATEMENT" | "BALANCE_SHEET" | "CASH_FLOW_STATEMENT";
        /** FxObservationCreate */
        FxObservationCreate: {
            actor: components["schemas"]["Actor"];
            /** Base Currency */
            base_currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Provider */
            provider: string;
            /** Quote Currency */
            quote_currency: string;
            /** Rate */
            rate: number | string;
            /** Reason */
            reason: string;
            /** Source */
            source: string;
        };
        /** FxObservationRead */
        FxObservationRead: {
            actor: components["schemas"]["Actor"];
            /** Base Currency */
            base_currency: string;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "INVALID";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Observed At */
            observed_at: string | null;
            /** Provider */
            provider: string;
            /** Quote Currency */
            quote_currency: string;
            /** Rate */
            rate: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source */
            source: string;
            /** Source Ref */
            source_ref: string | null;
        };
        /** GainHistory */
        GainHistory: {
            /** Account Coverage Issues */
            account_coverage_issues?: string[];
            /** Account Export Through */
            account_export_through?: string | null;
            /** Account Points */
            account_points?: components["schemas"]["AccountPerformancePoint"][];
            /** Account Source */
            account_source?: "PARQET_EXPORT" | null;
            /** Closed Positions */
            closed_positions: number;
            /** Excluded */
            excluded: string[];
            /**
             * Has Published Securities
             * @default false
             */
            has_published_securities: boolean;
            /** Open Positions */
            open_positions: number;
            /** Period Kpis */
            period_kpis?: components["schemas"]["PortfolioPeriodKpis"][];
            /** Points */
            points: components["schemas"]["GainPoint"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Provisional */
            provisional: string[];
            /** Quantity Differences */
            quantity_differences?: string[];
            /**
             * Securities Source
             * @default PUBLISHED
             * @enum {string}
             */
            securities_source: "PUBLISHED" | "TRANSACTIONS";
            shadow_benchmark?: components["schemas"]["ShadowBenchmark"] | null;
        };
        /** GainPoint */
        GainPoint: {
            /** Covered Cumulative Return */
            covered_cumulative_return?: string | null;
            /** Covered Drawdown */
            covered_drawdown?: string | null;
            /** Covered Market Value */
            covered_market_value?: string | null;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Gain */
            gain: string | null;
            /** Gain Drawdown */
            gain_drawdown?: string | null;
            /** Net Dividends */
            net_dividends?: string | null;
            /** Return On Purchases */
            return_on_purchases?: string | null;
        };
        /** GoogleSheetsAgentWorkPublishRead */
        GoogleSheetsAgentWorkPublishRead: {
            /** Added Count */
            added_count: number;
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /** Content Fingerprint */
            content_fingerprint: string | null;
            /**
             * Contract Version
             * @constant
             */
            contract_version: "1.0.0";
            /** Message */
            message: string;
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
            /** Read Back Verified */
            read_back_verified: boolean;
            /** Row Count */
            row_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PUBLISHED" | "UNCHANGED" | "NO_WORK" | "BLOCKED";
            /** Status Reason */
            status_reason: string | null;
            /**
             * Tab
             * @constant
             */
            tab: "Application Agent Work Feed";
            /** Work Item Count */
            work_item_count: number;
        };
        /**
         * GoogleSheetsAgentWorkPublishRequest
         * @description Bounded, manually requested publication of one agent role's work to Sheets.
         */
        GoogleSheetsAgentWorkPublishRequest: {
            /** As Of */
            as_of?: string | null;
            /**
             * Limit
             * @default 10
             */
            limit: number;
            /**
             * Offset
             * @default 0
             */
            offset: number;
            /** Portfolio Id */
            portfolio_id?: string | null;
        };
        /** GoogleSheetsConnectionTestRead */
        GoogleSheetsConnectionTestRead: {
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /** Connected */
            connected: boolean;
            /** Message */
            message: string;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /** Sync Tab Exists */
            sync_tab_exists: boolean;
        };
        /** GoogleSheetsPortfolioStatePublishRead */
        GoogleSheetsPortfolioStatePublishRead: {
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string;
            /** Message */
            message: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
            /** Read Back Verified */
            read_back_verified: boolean;
            /** Row Count */
            row_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string;
            /** Spreadsheet Title */
            spreadsheet_title: string;
            /**
             * Status
             * @enum {string}
             */
            status: "PUBLISHED" | "UNCHANGED";
            /** Tab */
            tab: string;
            /** Valuation As Of */
            valuation_as_of: string | null;
            /** Valuation Status */
            valuation_status: string;
        };
        /** GoogleSheetsPortfolioStatePublishRequest */
        GoogleSheetsPortfolioStatePublishRequest: {
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
        };
        /** GoogleSheetsResearchCandidateRead */
        GoogleSheetsResearchCandidateRead: {
            /** Accepted At */
            accepted_at: string | null;
            /** Accepted Research Revision Id */
            accepted_research_revision_id: string | null;
            /** Accepted Thesis Revision Id */
            accepted_thesis_revision_id: string | null;
            /** Author Id */
            author_id: string | null;
            /** Base Revision Id */
            base_revision_id: string | null;
            /** Company Id */
            company_id: string | null;
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string | null;
            /**
             * Domain
             * @enum {string}
             */
            domain: "RESEARCH" | "THESIS";
            /** Evidence Count */
            evidence_count: number;
            /** External Revision Id */
            external_revision_id: string | null;
            /**
             * First Observed At
             * Format: date-time
             */
            first_observed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            /** Item Count */
            item_count: number;
            /**
             * Last Observed At
             * Format: date-time
             */
            last_observed_at: string;
            /** Observed At */
            observed_at: string | null;
            /** Preview Data */
            preview_data: {
                [key: string]: unknown;
            } | null;
            /** Rationale */
            rationale: string | null;
            /** Rejected At */
            rejected_at: string | null;
            /** Reviewer */
            reviewer: string | null;
            /** Reviewer Note */
            reviewer_note: string | null;
            /** Security Id */
            security_id: string | null;
            /** Sheet Title */
            sheet_title: string;
            /** Source Id */
            source_id: string | null;
            /** Source Reference */
            source_reference: string | null;
            /** Source Row Number */
            source_row_number: number;
            /** Source Url */
            source_url: string;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED";
            /** Stream Key */
            stream_key: string | null;
        };
        /** GoogleSheetsResearchConnectionTestRead */
        GoogleSheetsResearchConnectionTestRead: {
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /** Connected */
            connected: boolean;
            /** Message */
            message: string;
            /** Research Inbox Exists */
            research_inbox_exists: boolean;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /** Thesis Inbox Exists */
            thesis_inbox_exists: boolean;
        };
        /** GoogleSheetsResearchSyncCheckRead */
        GoogleSheetsResearchSyncCheckRead: {
            /** New Candidates */
            new_candidates: components["schemas"]["GoogleSheetsResearchCandidateRead"][];
            run: components["schemas"]["GoogleSheetsResearchSyncRunRead"];
        };
        /** GoogleSheetsResearchSyncRejectRequest */
        GoogleSheetsResearchSyncRejectRequest: {
            /** Reviewer */
            reviewer: string;
            /** Reviewer Note */
            reviewer_note: string;
        };
        /** GoogleSheetsResearchSyncReviewRequest */
        GoogleSheetsResearchSyncReviewRequest: {
            /** Reviewer */
            reviewer: string;
            /** Reviewer Note */
            reviewer_note: string;
        };
        /** GoogleSheetsResearchSyncRunRead */
        GoogleSheetsResearchSyncRunRead: {
            /** Candidate Count */
            candidate_count: number;
            /** Completed At */
            completed_at: string | null;
            /** Error Code */
            error_code: string | null;
            /** Error Message */
            error_message: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue Count */
            issue_count: number;
            /** New Count */
            new_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED";
            /** Unchanged Count */
            unchanged_count: number;
        };
        /** GoogleSheetsResearchSyncStatusRead */
        GoogleSheetsResearchSyncStatusRead: {
            /** Configured */
            configured: boolean;
            /** Credentials Available */
            credentials_available: boolean;
            last_run: components["schemas"]["GoogleSheetsResearchSyncRunRead"] | null;
            /** Research Inbox Tab */
            research_inbox_tab: string;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Url */
            spreadsheet_url: string | null;
            /** Thesis Inbox Tab */
            thesis_inbox_tab: string;
        };
        /** GoogleSheetsRiskCandidateRead */
        GoogleSheetsRiskCandidateRead: {
            /** Accepted At */
            accepted_at: string | null;
            /** Accepted Revision Id */
            accepted_revision_id: string | null;
            /** Author Id */
            author_id: string | null;
            /** Authored At */
            authored_at: string | null;
            /** Baseline Status */
            baseline_status: ("CURRENT" | "STALE_PORTFOLIO_STATE" | "STALE_HOLDINGS" | "INCOMPLETE_VALUATION") | null;
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string | null;
            /** External Revision Id */
            external_revision_id: string | null;
            /** Findings Count */
            findings_count: number;
            /**
             * First Observed At
             * Format: date-time
             */
            first_observed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            /**
             * Last Observed At
             * Format: date-time
             */
            last_observed_at: string;
            /** Portfolio Id */
            portfolio_id: string | null;
            /** Preview Data */
            preview_data: {
                [key: string]: unknown;
            } | null;
            /** Published At */
            published_at: string | null;
            /** Rejected At */
            rejected_at: string | null;
            /** Reviewer */
            reviewer: string | null;
            /** Reviewer Note */
            reviewer_note: string | null;
            /** Sheet Title */
            sheet_title: string;
            /** Source Id */
            source_id: string | null;
            /** Source Reference */
            source_reference: string | null;
            /** Source Row Number */
            source_row_number: number;
            /** Source Url */
            source_url: string;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "STALE_BASELINE" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED";
            /** Stream Key */
            stream_key: string | null;
            /** Summary */
            summary: string | null;
        };
        /** GoogleSheetsRiskSyncCheckRead */
        GoogleSheetsRiskSyncCheckRead: {
            /** New Candidates */
            new_candidates: components["schemas"]["GoogleSheetsRiskCandidateRead"][];
            run: components["schemas"]["GoogleSheetsRiskSyncRunRead"];
        };
        /** GoogleSheetsRiskSyncRejectRequest */
        GoogleSheetsRiskSyncRejectRequest: {
            /** Reviewer */
            reviewer: string;
            /** Reviewer Note */
            reviewer_note: string;
        };
        /** GoogleSheetsRiskSyncReviewRequest */
        GoogleSheetsRiskSyncReviewRequest: {
            /**
             * Acknowledge Stale Baseline
             * @default false
             */
            acknowledge_stale_baseline: boolean;
            /** Reviewer */
            reviewer: string;
            /** Reviewer Note */
            reviewer_note: string;
        };
        /** GoogleSheetsRiskSyncRunRead */
        GoogleSheetsRiskSyncRunRead: {
            /** Candidate Count */
            candidate_count: number;
            /** Completed At */
            completed_at: string | null;
            /** Error Code */
            error_code: string | null;
            /** Error Message */
            error_message: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue Count */
            issue_count: number;
            /** New Count */
            new_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "CONNECTED" | "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED";
            /** Unchanged Count */
            unchanged_count: number;
        };
        /** GoogleSheetsRiskSyncStatusRead */
        GoogleSheetsRiskSyncStatusRead: {
            /** Configured */
            configured: boolean;
            /** Credentials Available */
            credentials_available: boolean;
            /** Inbox Tab */
            inbox_tab: string;
            last_run: components["schemas"]["GoogleSheetsRiskSyncRunRead"] | null;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Url */
            spreadsheet_url: string | null;
        };
        /** GoogleSheetsSyncCandidateRead */
        GoogleSheetsSyncCandidateRead: {
            /** Accepted At */
            accepted_at: string | null;
            /** Accepted Revision Id */
            accepted_revision_id: string | null;
            /** Base Revision Id */
            base_revision_id: string | null;
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string | null;
            /** Decision Note */
            decision_note: string | null;
            /** External Revision Id */
            external_revision_id: string | null;
            /**
             * First Observed At
             * Format: date-time
             */
            first_observed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            /**
             * Last Observed At
             * Format: date-time
             */
            last_observed_at: string;
            /** Model Currency */
            model_currency: string | null;
            /** Model Id */
            model_id: string | null;
            /** Model Name */
            model_name: string | null;
            /** Model Type */
            model_type: string | null;
            /** Preview Data */
            preview_data: {
                [key: string]: unknown;
            } | null;
            /** Preview Fingerprint */
            preview_fingerprint?: string | null;
            /** Preview Status */
            preview_status: string | null;
            /** Previewed At */
            previewed_at: string | null;
            proposal?: components["schemas"]["FinancialModelProposalProvenance"] | null;
            publication?: components["schemas"]["ModelPublicationParityRead"] | null;
            /** Rationale */
            rationale: string | null;
            /** Rejected At */
            rejected_at: string | null;
            /** Reviewer */
            reviewer: string | null;
            /** Sheet Id */
            sheet_id: number;
            /** Sheet Title */
            sheet_title: string;
            /** Source Model Key */
            source_model_key: string | null;
            /** Source Row Number */
            source_row_number: number;
            /** Source Url */
            source_url: string;
            /** Spreadsheet Id */
            spreadsheet_id: string;
            /** Spreadsheet Title */
            spreadsheet_title: string;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "CONFLICT" | "INVALID" | "NO_CHANGES" | "ACCEPTED" | "REJECTED";
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
            /** Valuation Listing Id */
            valuation_listing_id: string | null;
        };
        /** GoogleSheetsSyncCheckRead */
        GoogleSheetsSyncCheckRead: {
            /** New Candidates */
            new_candidates: components["schemas"]["GoogleSheetsSyncCandidateRead"][];
            run: components["schemas"]["GoogleSheetsSyncRunRead"];
        };
        /** GoogleSheetsSyncRejectRequest */
        GoogleSheetsSyncRejectRequest: {
            /** Decision Note */
            decision_note: string;
            /** Reviewer */
            reviewer: string;
        };
        /** GoogleSheetsSyncReviewRequest */
        GoogleSheetsSyncReviewRequest: {
            /** Decision Note */
            decision_note?: string | null;
            /** Preview Fingerprint */
            preview_fingerprint?: string | null;
            /** Reviewer */
            reviewer: string;
        };
        /** GoogleSheetsSyncRunRead */
        GoogleSheetsSyncRunRead: {
            /** Candidate Count */
            candidate_count: number;
            /** Completed At */
            completed_at: string | null;
            /** Error Code */
            error_code: string | null;
            /** Error Message */
            error_message: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue Count */
            issue_count: number;
            /** New Count */
            new_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "CONNECTED" | "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED";
            /** Unchanged Count */
            unchanged_count: number;
        };
        /** GoogleSheetsSyncStatusRead */
        GoogleSheetsSyncStatusRead: {
            /** Configured */
            configured: boolean;
            /** Credentials Available */
            credentials_available: boolean;
            last_run: components["schemas"]["GoogleSheetsSyncRunRead"] | null;
            /** Polling Interval Seconds */
            polling_interval_seconds: number;
            /** Spreadsheet Id */
            spreadsheet_id: string | null;
            /** Spreadsheet Url */
            spreadsheet_url: string | null;
            /** Sync Tab */
            sync_tab: string;
        };
        /** GoogleSheetsThesisWatchPublishRead */
        GoogleSheetsThesisWatchPublishRead: {
            /** Added Count */
            added_count: number;
            /** Content Fingerprint */
            content_fingerprint: string;
            /**
             * Contract Version
             * @constant
             */
            contract_version: "1.0.0";
            /** Message */
            message: string;
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
            /** Read Back Verified */
            read_back_verified: boolean;
            /** Row Count */
            row_count: number;
            /** Spreadsheet Id */
            spreadsheet_id: string;
            /** Spreadsheet Title */
            spreadsheet_title: string;
            /**
             * Status
             * @enum {string}
             */
            status: "PUBLISHED" | "UNCHANGED";
            /**
             * Tab
             * @constant
             */
            tab: "Application Thesis Watch Feed";
            /** Trigger Ids */
            trigger_ids: string[];
        };
        /** GoogleSheetsThesisWatchPublishRequest */
        GoogleSheetsThesisWatchPublishRequest: {
            /**
             * Limit
             * @default 50
             */
            limit: number;
            /**
             * Offset
             * @default 0
             */
            offset: number;
        };
        /** GuidanceObservationBatchV1 */
        "GuidanceObservationBatchV1-Input": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "GuidanceObservationBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["GuidanceObservationItem-Input"][];
            /** Rationale */
            rationale: string;
        };
        /** GuidanceObservationBatchV1 */
        "GuidanceObservationBatchV1-Output": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "GuidanceObservationBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["GuidanceObservationItem-Output"][];
            /** Rationale */
            rationale: string;
        };
        /** GuidanceObservationItem */
        "GuidanceObservationItem-Input": {
            /** Basis */
            basis: string;
            /** Currency */
            currency?: string | null;
            /** External Guidance Id */
            external_guidance_id: string;
            /** Fiscal Quarter */
            fiscal_quarter?: number | null;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /** Issued At */
            issued_at?: string | null;
            /** Lower Value */
            lower_value?: (number | string) | null;
            /** Metric Key */
            metric_key: string;
            /** Midpoint Value */
            midpoint_value?: (number | string) | null;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Scale */
            scale: number | string;
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /**
             * Status
             * @default ACTIVE
             * @enum {string}
             */
            status: "ACTIVE" | "WITHDRAWN" | "ACHIEVED";
            /** Supersedes Guidance Id */
            supersedes_guidance_id?: string | null;
            /** Unit */
            unit: string;
            /** Upper Value */
            upper_value?: (number | string) | null;
            /**
             * Value Qualifier
             * @default RANGE
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE" | "RANGE";
        };
        /** GuidanceObservationItem */
        "GuidanceObservationItem-Output": {
            /** Basis */
            basis: string;
            /** Currency */
            currency?: string | null;
            /** External Guidance Id */
            external_guidance_id: string;
            /** Fiscal Quarter */
            fiscal_quarter?: number | null;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /** Issued At */
            issued_at?: string | null;
            /** Lower Value */
            lower_value?: string | null;
            /** Metric Key */
            metric_key: string;
            /** Midpoint Value */
            midpoint_value?: string | null;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Scale */
            scale: string;
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /**
             * Status
             * @default ACTIVE
             * @enum {string}
             */
            status: "ACTIVE" | "WITHDRAWN" | "ACHIEVED";
            /** Supersedes Guidance Id */
            supersedes_guidance_id?: string | null;
            /** Unit */
            unit: string;
            /** Upper Value */
            upper_value?: string | null;
            /**
             * Value Qualifier
             * @default RANGE
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE" | "RANGE";
        };
        /** HTTPValidationError */
        HTTPValidationError: {
            /** Detail */
            detail?: components["schemas"]["ValidationError"][];
        };
        /** HealthResponse */
        HealthResponse: {
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /**
             * Database
             * @enum {string}
             */
            database: "connected" | "unavailable";
            /**
             * Schema
             * @enum {string}
             */
            schema: "current" | "outdated" | "unavailable";
            /**
             * Status
             * @enum {string}
             */
            status: "ok" | "error";
        };
        /**
         * HistoricBooking
         * @description Net settled base-currency cash; splits instead report new shares per old share.
         */
        "HistoricBooking-Input": {
            /** Amount */
            amount: number | string;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL" | "DIVIDEND" | "SPLIT";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity?: (number | string) | null;
        };
        /**
         * HistoricBooking
         * @description Net settled base-currency cash; splits instead report new shares per old share.
         */
        "HistoricBooking-Output": {
            /** Amount */
            amount: string;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL" | "DIVIDEND" | "SPLIT";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity?: string | null;
        };
        /** HistoricalBootstrapCheckpointDiagnosticsRead */
        HistoricalBootstrapCheckpointDiagnosticsRead: {
            /**
             * Failure Kind
             * @enum {string}
             */
            failure_kind: "NO_PROVIDER_DATA" | "OTHER" | "NONE";
            /** Normalization Rejection Count */
            normalization_rejection_count: number | null;
            /** Normalization Warning Count */
            normalization_warning_count: number | null;
            /** Normalized Daily Rows */
            normalized_daily_rows: number | null;
            /** Provider Failure Count */
            provider_failure_count: number | null;
            /** Raw Response Count */
            raw_response_count: number | null;
            /** Retryable */
            retryable: boolean;
        };
        /** HistoricalBootstrapListingReviewRead */
        HistoricalBootstrapListingReviewRead: {
            checkpoint_diagnostics?: components["schemas"]["HistoricalBootstrapCheckpointDiagnosticsRead"] | null;
            /**
             * Checkpoint Id
             * Format: uuid
             */
            checkpoint_id: string;
            /** Checkpoint Status */
            checkpoint_status: string;
            /**
             * Reason
             * @enum {string}
             */
            reason: "AVAILABLE" | "CHECKPOINT_NOT_COMPLETE" | "CHECKPOINT_UNAVAILABLE" | "CHECKPOINT_FAILED" | "CHECKPOINT_BLOCKED" | "IDENTITY_CHANGED" | "LISTING_CURRENCY_UNAVAILABLE" | "BATCH_UNVERIFIED" | "NO_DAILY_CLOSES" | "NO_SCHEDULE" | "DATE_LIMIT_EXCEEDED";
            requested_window_review?: components["schemas"]["ScheduledSessionReviewRead"] | null;
            scheduled_session_review: components["schemas"]["ScheduledSessionReviewRead"] | null;
            /** Subject Key */
            subject_key: string;
        };
        /** HistoricalBootstrapReconciliationRead */
        HistoricalBootstrapReconciliationRead: {
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /**
             * Checkpoint Id
             * Format: uuid
             */
            checkpoint_id: string;
            /** Issue Codes */
            issue_codes: string[];
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "MATCHED" | "MISMATCH" | "NOT_RECORDED" | "INCOMPLETE" | "LIMIT_EXCEEDED";
        };
        /** HistoricalBootstrapReviewRead */
        HistoricalBootstrapReviewRead: {
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /** Fx Checkpoint Count */
            fx_checkpoint_count: number;
            /** Listing Count */
            listing_count: number;
            /** Listings */
            listings: components["schemas"]["HistoricalBootstrapListingReviewRead"][];
            /** Offset */
            offset: number;
            /** Omitted Listing Count */
            omitted_listing_count: number;
            /** Prepared At */
            prepared_at: string | null;
            /** Requested End */
            requested_end: string | null;
            /** Requested Start */
            requested_start: string | null;
            /** Run Id */
            run_id: string | null;
            /** Run Status */
            run_status: string | null;
        };
        /** HoldingContext */
        HoldingContext: {
            /** Base Market Value */
            base_market_value: string | null;
            /** Currency */
            currency: string | null;
            /** Fx Effective At */
            fx_effective_at?: string | null;
            /** Fx Rate */
            fx_rate?: string | null;
            /** Latest Price */
            latest_price: string | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Native Market Value */
            native_market_value: string | null;
            /** Portfolio Weight */
            portfolio_weight?: string | null;
            /** Price Currency */
            price_currency: string | null;
            /** Price Date */
            price_date: string | null;
            /**
             * Price Freshness
             * @default NO_DATA
             * @enum {string}
             */
            price_freshness: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA";
            /** Price Observed At */
            price_observed_at?: string | null;
            /** Price Provider */
            price_provider?: string | null;
            /** Quantity */
            quantity: string | null;
            reviewed_return?: components["schemas"]["HoldingReturn"] | null;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
            /** Security Name */
            security_name: string;
            /** Ticker */
            ticker: string;
            /** Valuation Price Basis */
            valuation_price_basis?: ("SPLIT_ADJUSTED_CLOSE" | "UNADJUSTED_NATIVE_CLOSE") | null;
            /**
             * Valuation Status
             * @default PRICE_UNAVAILABLE
             * @enum {string}
             */
            valuation_status: "VALUED" | "PRICE_UNAVAILABLE" | "FX_UNAVAILABLE" | "QUANTITY_UNAVAILABLE";
            /**
             * Valuation Sync Status
             * @default NOT_REQUIRED
             * @enum {string}
             */
            valuation_sync_status: "NOT_REQUIRED" | "SYNCHRONOUS" | "NON_SYNCHRONOUS" | "TIMING_UNKNOWN" | "UNAVAILABLE";
            /** Venue */
            venue: string;
        };
        /** HoldingDecision */
        HoldingDecision: {
            /** Actual Weight */
            actual_weight: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Gap */
            gap: string | null;
            /** Models */
            models: components["schemas"]["DecisionModel"][];
            /** Name */
            name: string;
            /** Positions */
            positions: components["schemas"]["HoldingContext"][];
            /** Reasons */
            reasons: components["schemas"]["DecisionReason"][];
            /** Target Weight */
            target_weight: string | null;
        };
        /** HoldingReturn */
        HoldingReturn: {
            /** Annualized Money Weighted Return */
            annualized_money_weighted_return: string | null;
            /** Cumulative Return */
            cumulative_return: string;
            /** Currency */
            currency: string;
            /** Dividends */
            dividends: string;
            /** Gain */
            gain: string;
            /** Market Value */
            market_value: string;
            /** Purchases */
            purchases: string;
            /** Sales */
            sales: string;
            /** Shares */
            shares: string;
            /**
             * Through
             * Format: date
             */
            through: string;
        };
        /** HoldingsAuthorityRead */
        HoldingsAuthorityRead: {
            /** Cutover At */
            cutover_at: string | null;
            /** Opening Snapshot Id */
            opening_snapshot_id: string | null;
            /** Publication Id */
            publication_id: string | null;
            /**
             * Source
             * @enum {string}
             */
            source: "OBSERVED_SNAPSHOT" | "ACCEPTED_LEDGER";
        };
        /** HoldingsConfirmation */
        HoldingsConfirmation: {
            /** Cash Positions */
            cash_positions: components["schemas"]["CashInput-Input"][];
            /**
             * Expected Snapshot Id
             * Format: uuid
             */
            expected_snapshot_id: string;
            /** Positions */
            positions: components["schemas"]["PositionInput-Input"][];
            /** Reason */
            reason: string;
        };
        /** ImpliedDriver */
        ImpliedDriver: {
            /** Accepted */
            accepted: string;
            field: components["schemas"]["DriverField"];
            /** Label */
            label: string;
            /** Lower */
            lower: string;
            /** Reason */
            reason?: string | null;
            /** Required */
            required?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "SOLVED" | "NO_SOLUTION" | "UNAVAILABLE";
            /** Upper */
            upper: string;
            /** Years */
            years: number;
        };
        /** Inbox */
        Inbox: {
            booking_replay?: components["schemas"]["BookingReplay"] | null;
            /** Effective At */
            effective_at: string | null;
            /** Listing Count */
            listing_count: number;
            /** Modeled Count */
            modeled_count: number;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Rows */
            rows: components["schemas"]["Review"][];
            /** Snapshot Id */
            snapshot_id: string | null;
        };
        /** InvestmentThesisClaimInput */
        InvestmentThesisClaimInput: {
            /** Claim Key */
            claim_key: string;
            claim_type: components["schemas"]["ThesisClaimType"];
            /** @default UNASSESSED */
            confidence: components["schemas"]["ResearchConfidence"];
            /** Evidence */
            evidence?: components["schemas"]["InvestmentThesisEvidenceInput"][];
            /** Statement */
            statement: string;
            /** @default ACTIVE */
            status: components["schemas"]["ThesisClaimStatus"];
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** InvestmentThesisClaimRead */
        InvestmentThesisClaimRead: {
            /** Claim Key */
            claim_key: string;
            claim_type: components["schemas"]["ThesisClaimType"];
            confidence: components["schemas"]["ResearchConfidence"];
            /** Evidence */
            evidence: components["schemas"]["InvestmentThesisEvidenceRead"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Statement */
            statement: string;
            status: components["schemas"]["ThesisClaimStatus"];
            /** Uncertainty */
            uncertainty: string | null;
        };
        /** InvestmentThesisEvidenceInput */
        InvestmentThesisEvidenceInput: {
            /** Excerpt */
            excerpt?: string | null;
            /** External Identifier */
            external_identifier?: string | null;
            /** Note */
            note?: string | null;
            /** Published At */
            published_at?: string | null;
            relationship: components["schemas"]["ThesisEvidenceRelationship"];
            /** Reported Fundamental Observation Id */
            reported_fundamental_observation_id?: string | null;
            /** Source Document Id */
            source_document_id?: string | null;
            /** Source Name */
            source_name: string;
            /** Source Url */
            source_url?: string | null;
        };
        /** InvestmentThesisEvidenceRead */
        InvestmentThesisEvidenceRead: {
            /** Excerpt */
            excerpt: string | null;
            /** External Identifier */
            external_identifier: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Note */
            note: string | null;
            /** Published At */
            published_at: string | null;
            relationship: components["schemas"]["ThesisEvidenceRelationship"];
            reported_fundamental: components["schemas"]["InvestmentThesisFactRead"] | null;
            /** Reported Fundamental Observation Id */
            reported_fundamental_observation_id: string | null;
            /** Source Document Id */
            source_document_id: string | null;
            /** Source Document Title */
            source_document_title: string | null;
            source_document_type: components["schemas"]["SourceDocumentType"] | null;
            /** Source Document Url */
            source_document_url: string | null;
            /** Source Name */
            source_name: string;
            /** Source Url */
            source_url: string | null;
        };
        /** InvestmentThesisFactRead */
        InvestmentThesisFactRead: {
            /** Currency */
            currency: string | null;
            data_quality: components["schemas"]["FundamentalDataQuality"];
            /** Filed At */
            filed_at: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            metric: components["schemas"]["FundamentalMetric"];
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /**
             * Period End
             * Format: date-time
             */
            period_end: string;
            /** Period Start */
            period_start: string | null;
            period_type: components["schemas"]["FundamentalPeriodType"];
            /** Provider Id */
            provider_id: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source Url */
            source_url: string;
            statement: components["schemas"]["FundamentalStatement"];
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** InvestmentThesisPublicationResult */
        InvestmentThesisPublicationResult: {
            /**
             * Result
             * @enum {string}
             */
            result: "PUBLISHED" | "ALREADY_PUBLISHED";
            revision: components["schemas"]["InvestmentThesisRevisionRead"];
        };
        /**
         * InvestmentThesisRevisionPublishContract
         * @description Portable v1 full-snapshot thesis contract for external research authors.
         */
        InvestmentThesisRevisionPublishContract: {
            /** Author Id */
            author_id: string;
            /** Claims */
            claims?: components["schemas"]["InvestmentThesisClaimInput"][];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** @default UNASSESSED */
            confidence: components["schemas"]["ResearchConfidence"];
            /**
             * Contract Type
             * @constant
             */
            contract_type: "InvestmentThesisContractV1";
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "1.0.0" | "1.1.0";
            /** External Revision Id */
            external_revision_id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Rationale */
            rationale: string;
            /** Security Id */
            security_id?: string | null;
            /** Source Id */
            source_id: string;
            /** Source Reference */
            source_reference: string;
            /** @default PUBLISHED */
            status: components["schemas"]["ThesisRevisionStatus"];
            /** Stream Key */
            stream_key: string;
            /** Supersedes Revision Id */
            supersedes_revision_id?: string | null;
            /** Thesis Statement */
            thesis_statement?: string | null;
            /** Trigger References */
            trigger_references?: components["schemas"]["ResearchTriggerReferenceInput"][];
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** InvestmentThesisRevisionRead */
        InvestmentThesisRevisionRead: {
            /** Author Id */
            author_id: string;
            /** Claims */
            claims: components["schemas"]["InvestmentThesisClaimRead"][];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            confidence: components["schemas"]["ResearchConfidence"];
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string;
            /** External Revision Id */
            external_revision_id: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Security Id */
            security_id: string | null;
            /** Source Id */
            source_id: string;
            /** Source Reference */
            source_reference: string;
            status: components["schemas"]["ThesisRevisionStatus"];
            /** Stream Key */
            stream_key: string;
            /** Supersedes Revision Id */
            supersedes_revision_id: string | null;
            /** Thesis Statement */
            thesis_statement: string | null;
            /** Trigger References */
            trigger_references?: components["schemas"]["ResearchTriggerReferenceRead"][];
            /** Uncertainty */
            uncertainty: string | null;
        };
        /** InvestmentThesisStreamRead */
        InvestmentThesisStreamRead: {
            current_revision: components["schemas"]["InvestmentThesisRevisionRead"];
            /** History */
            history: components["schemas"]["InvestmentThesisRevisionRead"][];
            /** Stream Key */
            stream_key: string;
        };
        /** InvestorAgentHistory[MarketExpectationsResult] */
        InvestorAgentHistory_MarketExpectationsResult_: {
            agent: components["schemas"]["AgentKind"];
            disposition?: components["schemas"]["Disposition"] | null;
            /** History */
            history: components["schemas"]["InvestorAgentRunSummary"][];
            latest: components["schemas"]["InvestorAgentRunRead_MarketExpectationsResult_"] | null;
            previous: components["schemas"]["InvestorAgentRunRead_MarketExpectationsResult_"] | null;
            /**
             * Subject Id
             * Format: uuid
             */
            subject_id: string;
        };
        /** InvestorAgentHistory[SharedExposuresResult] */
        InvestorAgentHistory_SharedExposuresResult_: {
            agent: components["schemas"]["AgentKind"];
            disposition?: components["schemas"]["Disposition"] | null;
            /** History */
            history: components["schemas"]["InvestorAgentRunSummary"][];
            latest: components["schemas"]["InvestorAgentRunRead_SharedExposuresResult_"] | null;
            previous: components["schemas"]["InvestorAgentRunRead_SharedExposuresResult_"] | null;
            /**
             * Subject Id
             * Format: uuid
             */
            subject_id: string;
        };
        /** InvestorAgentRunRead[MarketExpectationsResult] */
        InvestorAgentRunRead_MarketExpectationsResult_: {
            /**
             * Completed At
             * Format: date-time
             */
            completed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Fingerprint */
            input_fingerprint: string;
            result: components["schemas"]["MarketExpectationsResult"];
            trigger: components["schemas"]["AgentTrigger"];
        };
        /** InvestorAgentRunRead[SharedExposuresResult] */
        InvestorAgentRunRead_SharedExposuresResult_: {
            /**
             * Completed At
             * Format: date-time
             */
            completed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Fingerprint */
            input_fingerprint: string;
            result: components["schemas"]["SharedExposuresResult"];
            trigger: components["schemas"]["AgentTrigger"];
        };
        /** InvestorAgentRunSummary */
        InvestorAgentRunSummary: {
            /**
             * Completed At
             * Format: date-time
             */
            completed_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Fingerprint */
            input_fingerprint: string;
            trigger: components["schemas"]["AgentTrigger"];
        };
        /**
         * InvestorAgentStart
         * @description The authenticated caller selects the subject in the path; inputs come from the app.
         */
        InvestorAgentStart: Record<string, never>;
        /** KPIObservationBatchV1 */
        "KPIObservationBatchV1-Input": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "KPIObservationBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["KPIObservationItem-Input"][];
            /** Rationale */
            rationale: string;
        };
        /** KPIObservationBatchV1 */
        "KPIObservationBatchV1-Output": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "KPIObservationBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["KPIObservationItem-Output"][];
            /** Rationale */
            rationale: string;
        };
        /** KPIObservationItem */
        "KPIObservationItem-Input": {
            /** Basis */
            basis: string;
            /** Currency */
            currency?: string | null;
            /** External Observation Id */
            external_observation_id: string;
            /** Fiscal Quarter */
            fiscal_quarter?: number | null;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /** Metric Key */
            metric_key: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Quality Reason */
            quality_reason?: string | null;
            /**
             * Quality Status
             * @default VERIFIED
             * @enum {string}
             */
            quality_status: "VERIFIED" | "PROVISIONAL" | "CONFLICTED" | "RESTATED";
            /** Reported At */
            reported_at?: string | null;
            /** Scale */
            scale: number | string;
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /** Supersedes Observation Id */
            supersedes_observation_id?: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: number | string;
            /**
             * Value Qualifier
             * @default EQ
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE";
        };
        /** KPIObservationItem */
        "KPIObservationItem-Output": {
            /** Basis */
            basis: string;
            /** Currency */
            currency?: string | null;
            /** External Observation Id */
            external_observation_id: string;
            /** Fiscal Quarter */
            fiscal_quarter?: number | null;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /** Metric Key */
            metric_key: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Period Start
             * Format: date
             */
            period_start: string;
            /**
             * Period Type
             * @enum {string}
             */
            period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Quality Reason */
            quality_reason?: string | null;
            /**
             * Quality Status
             * @default VERIFIED
             * @enum {string}
             */
            quality_status: "VERIFIED" | "PROVISIONAL" | "CONFLICTED" | "RESTATED";
            /** Reported At */
            reported_at?: string | null;
            /** Scale */
            scale: string;
            /** Scope Json */
            scope_json?: {
                [key: string]: string;
            };
            /** Source Reference */
            source_reference: string;
            /** Source Type */
            source_type: string;
            /** Supersedes Observation Id */
            supersedes_observation_id?: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
            /**
             * Value Qualifier
             * @default EQ
             * @enum {string}
             */
            value_qualifier: "EQ" | "APPROX" | "GT" | "GTE" | "LT" | "LTE";
        };
        /** LeanAsset */
        LeanAsset: {
            /** Height */
            height: number;
            /**
             * Kind
             * @enum {string}
             */
            kind: "mixer" | "film" | "tape" | "slitter" | "rewinder" | "hall" | "wall" | "road" | "freezer" | "cold" | "rack" | "buffer" | "lab" | "inbound" | "outbound" | "kanban" | "room";
            /** Width */
            width: number;
            /** X */
            x: number;
            /** Y */
            y: number;
        };
        /** LeanBacklogEntry */
        LeanBacklogEntry: {
            /** Blockid */
            blockId: string;
            /** Component */
            component: string;
            /** Id */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "component" | "model" | "evidence";
            /**
             * Priority
             * @enum {string}
             */
            priority: "high" | "medium" | "low";
            /** Purpose */
            purpose: string;
            /** Question */
            question: string;
            /** Rationale */
            rationale: string;
            /** Rule */
            rule: string;
            /** Scope */
            scope: string;
            /**
             * Source
             * @enum {string}
             */
            source: "check" | "assistant" | "manual";
            /**
             * Status
             * @enum {string}
             */
            status: "open" | "resolved" | "dismissed";
            /** Targetid */
            targetId: string;
        };
        /** LeanBaseline */
        LeanBaseline: {
            /** Options */
            options: {
                [key: string]: unknown;
            };
            /** Plan */
            plan: {
                [key: string]: unknown;
            };
            /** Site */
            site: {
                [key: string]: unknown;
            };
        };
        /** LeanCreate */
        LeanCreate: {
            document: components["schemas"]["LeanDocument"];
            /**
             * Kind
             * @enum {string}
             */
            kind: "work" | "draft" | "variant";
            /** Name */
            name: string;
            /** Parent Id */
            parent_id?: string | null;
        };
        /**
         * LeanDemo
         * @description No identifiers, labels, raw coordinates, inputs, recipes or free text.
         */
        LeanDemo: {
            /** Area */
            area?: number | null;
            /** Assets */
            assets: components["schemas"]["LeanAsset"][];
            /** Baseline Area */
            baseline_area?: number | null;
            /** Baseline On Time */
            baseline_on_time?: number | null;
            /** Completed */
            completed?: number | null;
            /** Lots */
            lots?: number | null;
            /** Materials */
            materials: number;
            /** On Time */
            on_time?: number | null;
            /** Orders */
            orders?: number | null;
            /** People */
            people: number;
            /** Products */
            products: number;
            /** Quality */
            quality: number;
        };
        /** LeanDocument */
        LeanDocument: {
            /** Backlog */
            backlog?: components["schemas"]["LeanBacklogEntry"][] | null;
            /** Site */
            site: {
                [key: string]: unknown;
            };
            study?: components["schemas"]["LeanStudy"] | null;
        };
        /** LeanPeriod */
        LeanPeriod: {
            /**
             * Demand
             * @enum {string}
             */
            demand: "carry" | "pool" | "repeat";
            /** Week */
            week: number;
            /** Weeks */
            weeks: number;
        };
        /** LeanProject */
        LeanProject: {
            document: components["schemas"]["LeanDocument"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "work" | "draft" | "variant";
            /** Name */
            name: string;
            /** Parent Id */
            parent_id: string | null;
            /** Revision */
            revision: number;
            /** Shared */
            shared: boolean;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Work Id
             * Format: uuid
             */
            work_id: string;
        };
        /** LeanPublish */
        LeanPublish: {
            demo: components["schemas"]["LeanDemo"];
            /** Revision */
            revision: number;
        };
        /** LeanSave */
        LeanSave: {
            document: components["schemas"]["LeanDocument"];
            /** Label */
            label?: string | null;
            /** Name */
            name: string;
            /** Revision */
            revision: number;
        };
        /** LeanStudy */
        LeanStudy: {
            /** Options */
            options: {
                [key: string]: unknown;
            };
            period?: components["schemas"]["LeanPeriod"] | null;
            pinned?: components["schemas"]["LeanBaseline"] | null;
            /** Plan */
            plan: {
                [key: string]: unknown;
            };
        };
        /** LeanSummary */
        LeanSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "work" | "draft" | "variant";
            /** Name */
            name: string;
            /** Parent Id */
            parent_id: string | null;
            /** Revision */
            revision: number;
            /** Shared */
            shared: boolean;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Work Id
             * Format: uuid
             */
            work_id: string;
        };
        /** LeanToken */
        LeanToken: {
            /** Token */
            token: string;
        };
        /** LeanVersion */
        LeanVersion: {
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Label */
            label: string;
            /** Revision */
            revision: number;
        };
        /** LedgerAcceptCreate */
        LedgerAcceptCreate: {
            /**
             * Account Allocation Reviewed
             * @constant
             */
            account_allocation_reviewed: true;
            /** Acknowledged Changed Activity Ids */
            acknowledged_changed_activity_ids: string[];
            /** Acknowledged Removed Activity Ids */
            acknowledged_removed_activity_ids: string[];
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            decision: "ACCEPT";
            /** Expected Base Candidate Id */
            expected_base_candidate_id: string | null;
            /** Expected Input Sha256 */
            expected_input_sha256: string;
            /** Expected Preview Sha256 */
            expected_preview_sha256: string;
            /**
             * Full Replacement Reviewed
             * @constant
             */
            full_replacement_reviewed: true;
            /** Reason */
            reason: string;
            /**
             * Settled Balance Basis Reviewed
             * @constant
             */
            settled_balance_basis_reviewed: true;
            /**
             * Source Evidence Reviewed
             * @constant
             */
            source_evidence_reviewed: true;
        };
        /** LedgerAccountProjectionRead */
        LedgerAccountProjectionRead: {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Cash */
            cash: components["schemas"]["LedgerCashRead"][];
            /** Positions */
            positions: components["schemas"]["LedgerPositionRead"][];
        };
        /** LedgerActivityChangesRead */
        LedgerActivityChangesRead: {
            /** Added Activity Ids */
            added_activity_ids: string[];
            /** Changed Activity Ids */
            changed_activity_ids: string[];
            /** Opening Changed */
            opening_changed: boolean;
            /** Removed Activity Ids */
            removed_activity_ids: string[];
        };
        /** LedgerCandidateCreate */
        LedgerCandidateCreate: {
            /** Expected Base Candidate Id */
            expected_base_candidate_id: string | null;
            /** Expected Input Sha256 */
            expected_input_sha256: string;
            proposal: components["schemas"]["PortfolioLedgerPreviewCreate-Input"];
            /** Reason */
            reason: string;
            /**
             * Submission Id
             * Format: uuid
             */
            submission_id: string;
        };
        /** LedgerCandidateRead */
        LedgerCandidateRead: {
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Base Candidate Id */
            base_candidate_id: string | null;
            changes: components["schemas"]["LedgerActivityChangesRead"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Sha256 */
            input_sha256: string;
            packet: components["schemas"]["PortfolioLedgerPreviewCreate-Output"];
            /** Packet Sha256 */
            packet_sha256: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            preview: components["schemas"]["PortfolioLedgerPreviewRead"];
            /** Preview Sha256 */
            preview_sha256: string;
            /**
             * Preview Status
             * @enum {string}
             */
            preview_status: "BLOCKED" | "OPENING_RECONCILED" | "ENDING_RECONCILED";
            /** Reason */
            reason: string;
            /**
             * Replayed
             * @default false
             */
            replayed: boolean;
            review: components["schemas"]["LedgerReviewRead"] | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "ACCEPTED" | "REJECTED";
            /**
             * Submitted At
             * Format: date-time
             */
            submitted_at: string;
            /**
             * Submitted By
             * @constant
             */
            submitted_by: "LOCAL_USER";
        };
        /** LedgerCandidateSummaryRead */
        LedgerCandidateSummaryRead: {
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Base Candidate Id */
            base_candidate_id: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Sha256 */
            input_sha256: string;
            /** Packet Sha256 */
            packet_sha256: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Preview Sha256 */
            preview_sha256: string;
            /**
             * Preview Status
             * @enum {string}
             */
            preview_status: "BLOCKED" | "OPENING_RECONCILED" | "ENDING_RECONCILED";
            /** Reason */
            reason: string;
            review: components["schemas"]["LedgerReviewRead"] | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "ACCEPTED" | "REJECTED";
            /**
             * Submitted At
             * Format: date-time
             */
            submitted_at: string;
            /**
             * Submitted By
             * @constant
             */
            submitted_by: "LOCAL_USER";
        };
        /** LedgerCandidatesRead */
        LedgerCandidatesRead: {
            /** Candidates */
            candidates: components["schemas"]["LedgerCandidateSummaryRead"][];
            /** Current Accepted Candidate Id */
            current_accepted_candidate_id: string | null;
            /** Current Revision Number */
            current_revision_number: number;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
        };
        /** LedgerCashActivity */
        "LedgerCashActivity-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: number | string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "DEPOSIT" | "FEE" | "TAX" | "WITHDRAWAL";
            /** Sequence */
            sequence: number;
        };
        /** LedgerCashActivity */
        "LedgerCashActivity-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "DEPOSIT" | "FEE" | "TAX" | "WITHDRAWAL";
            /** Sequence */
            sequence: number;
        };
        /** LedgerCashInput */
        "LedgerCashInput-Input": {
            /** Balance */
            balance: number | string;
            /** Currency */
            currency: string;
        };
        /** LedgerCashInput */
        "LedgerCashInput-Output": {
            /** Balance */
            balance: string;
            /** Currency */
            currency: string;
        };
        /** LedgerCashRead */
        LedgerCashRead: {
            /** Balance */
            balance: string;
            /** Currency */
            currency: string;
        };
        /** LedgerCashTransfer */
        "LedgerCashTransfer-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: number | string;
            /** Currency */
            currency: string;
            destination: components["schemas"]["LedgerTransferReceipt-Input"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "CASH_TRANSFER";
            /** Sequence */
            sequence: number;
        };
        /** LedgerCashTransfer */
        "LedgerCashTransfer-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: string;
            /** Currency */
            currency: string;
            destination: components["schemas"]["LedgerTransferReceipt-Output"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "CASH_TRANSFER";
            /** Sequence */
            sequence: number;
        };
        /**
         * LedgerDividend
         * @description Observed account cash in one settlement currency, independently of quote currency.
         */
        "LedgerDividend-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /** Fees */
            fees: number | string;
            /** Gross Cash */
            gross_cash: number | string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Sequence */
            sequence: number;
            /** Taxes */
            taxes: number | string;
        };
        /**
         * LedgerDividend
         * @description Observed account cash in one settlement currency, independently of quote currency.
         */
        "LedgerDividend-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /** Fees */
            fees: string;
            /** Gross Cash */
            gross_cash: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Sequence */
            sequence: number;
            /** Taxes */
            taxes: string;
        };
        /** LedgerEndingAccount */
        "LedgerEndingAccount-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Cash */
            cash: components["schemas"]["LedgerCashInput-Input"][];
            evidence: components["schemas"]["LedgerEvidence"];
            /** Positions */
            positions: components["schemas"]["LedgerPositionInput-Input"][];
        };
        /** LedgerEndingAccount */
        "LedgerEndingAccount-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Cash */
            cash: components["schemas"]["LedgerCashInput-Output"][];
            evidence: components["schemas"]["LedgerEvidence"];
            /** Positions */
            positions: components["schemas"]["LedgerPositionInput-Output"][];
        };
        /** LedgerEndingReconciliationRead */
        LedgerEndingReconciliationRead: {
            /** Account Id */
            account_id: string | null;
            /** Difference */
            difference: string | null;
            /**
             * Domain
             * @enum {string}
             */
            domain: "POSITION" | "CASH";
            /** Key */
            key: string;
            /** Observed */
            observed: string | null;
            /** Projected */
            projected: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "MATCH" | "MISSING_OBSERVATION" | "EXTRA_OBSERVATION" | "DIFFERENCE";
        };
        /** LedgerEndingStatement */
        "LedgerEndingStatement-Input": {
            /** Accounts */
            accounts: components["schemas"]["LedgerEndingAccount-Input"][];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
        };
        /** LedgerEndingStatement */
        "LedgerEndingStatement-Output": {
            /** Accounts */
            accounts: components["schemas"]["LedgerEndingAccount-Output"][];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
        };
        /** LedgerEvidence */
        LedgerEvidence: {
            /** Source Record Id */
            source_record_id: string;
            /** Source Sha256 */
            source_sha256: string;
        };
        /** LedgerIssueRead */
        LedgerIssueRead: {
            /** Account Id */
            account_id: string | null;
            /** Activity Id */
            activity_id: string | null;
            /** Asset Key */
            asset_key: string | null;
            /**
             * Code
             * @enum {string}
             */
            code: "OPENING_MISMATCH" | "NEGATIVE_POSITION" | "NEGATIVE_CASH" | "BALANCE_OUT_OF_RANGE" | "ENDING_MISMATCH" | "ENDING_ACCOUNT_MISSING";
        };
        /** LedgerListingRead */
        LedgerListingRead: {
            /** Company Id */
            company_id: string | null;
            /** Currency */
            currency: string;
            /** Identity Source Ref */
            identity_source_ref: string | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
            /** Security Type */
            security_type: string;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** LedgerListingSearchItem */
        LedgerListingSearchItem: {
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /** Currency */
            currency: string;
            /** Identity Source Ref */
            identity_source_ref: string | null;
            /** Is Demo */
            is_demo: boolean;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
            /** Security Name */
            security_name: string;
            /** Security Type */
            security_type: string;
            /** Share Class */
            share_class: string | null;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** LedgerListingSearchRead */
        LedgerListingSearchRead: {
            /** Results */
            results: components["schemas"]["LedgerListingSearchItem"][];
            /** Truncated */
            truncated: boolean;
            /** Unsupported Results */
            unsupported_results: boolean;
        };
        /** LedgerOpeningAccount */
        "LedgerOpeningAccount-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Broker Name */
            broker_name: string | null;
            /** Cash */
            cash: components["schemas"]["LedgerCashInput-Input"][];
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Kind
             * @enum {string}
             */
            kind: "BROKERAGE" | "UNALLOCATED_OPENING";
            /** Name */
            name: string;
            /** Positions */
            positions: components["schemas"]["LedgerPositionInput-Input"][];
        };
        /** LedgerOpeningAccount */
        "LedgerOpeningAccount-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Broker Name */
            broker_name: string | null;
            /** Cash */
            cash: components["schemas"]["LedgerCashInput-Output"][];
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Kind
             * @enum {string}
             */
            kind: "BROKERAGE" | "UNALLOCATED_OPENING";
            /** Name */
            name: string;
            /** Positions */
            positions: components["schemas"]["LedgerPositionInput-Output"][];
        };
        /** LedgerOwnershipRead */
        LedgerOwnershipRead: {
            latest_publication: components["schemas"]["LedgerPublicationRead"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /**
             * Scope
             * @constant
             */
            scope: "WHOLE_PORTFOLIO";
            /**
             * Source
             * @enum {string}
             */
            source: "OBSERVED_SNAPSHOT" | "ACCEPTED_LEDGER";
        };
        /** LedgerPositionInput */
        "LedgerPositionInput-Input": {
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: number | string;
        };
        /** LedgerPositionInput */
        "LedgerPositionInput-Output": {
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
        };
        /** LedgerPositionRead */
        LedgerPositionRead: {
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
        };
        /** LedgerPublicationCreate */
        LedgerPublicationCreate: {
            /** Confirmation */
            confirmation: string;
            /**
             * Current State Recovery Verified
             * @constant
             */
            current_state_recovery_verified: true;
            /** Expected Plan Sha256 */
            expected_plan_sha256: string;
            /** Expected Previous Publication Id */
            expected_previous_publication_id: string | null;
            /**
             * Holdings Confirmation
             * @constant
             */
            holdings_confirmation: true;
            /**
             * Ownership Transfer Reviewed
             * @constant
             */
            ownership_transfer_reviewed: true;
            /** Reason */
            reason: string;
            /** Statement Activity Complete */
            statement_activity_complete?: true | null;
            /**
             * Whole Portfolio Scope Reviewed
             * @constant
             */
            whole_portfolio_scope_reviewed: true;
        };
        /** LedgerPublicationPreviewRead */
        LedgerPublicationPreviewRead: {
            /** Account Ids */
            account_ids: string[];
            /** Anchor Sha256 */
            anchor_sha256: string;
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * Candidate Id
             * Format: uuid
             */
            candidate_id: string;
            /** Candidate Input Sha256 */
            candidate_input_sha256: string;
            /** Candidate Preview Sha256 */
            candidate_preview_sha256: string;
            /** Cash */
            cash: components["schemas"]["LedgerCashRead"][];
            /** Confirmation Phrase */
            confirmation_phrase: string;
            /**
             * Contract Version
             * @constant
             */
            contract_version: "portfolio-ledger-publication-v1";
            current_snapshot: components["schemas"]["SnapshotRead"];
            /** Current Snapshot Sha256 */
            current_snapshot_sha256: string;
            /**
             * Cutover At
             * Format: date-time
             */
            cutover_at: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Ownership Scope
             * @constant
             */
            ownership_scope: "WHOLE_PORTFOLIO";
            /** Plan Sha256 */
            plan_sha256: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Positions */
            positions: components["schemas"]["LedgerPositionRead"][];
            /** Previous Publication Id */
            previous_publication_id: string | null;
            /** Publication Id */
            publication_id: string | null;
            /**
             * Review Id
             * Format: uuid
             */
            review_id: string;
            /** Review Revision Number */
            review_revision_number: number;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "ALREADY_PUBLISHED";
        };
        /** LedgerPublicationRead */
        LedgerPublicationRead: {
            /**
             * Candidate Id
             * Format: uuid
             */
            candidate_id: string;
            command: components["schemas"]["LedgerPublicationCreate"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            plan: components["schemas"]["LedgerPublicationPreviewRead"];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Previous Publication Id */
            previous_publication_id: string | null;
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
            /**
             * Published By
             * @constant
             */
            published_by: "LOCAL_USER";
            /**
             * Replayed
             * @default false
             */
            replayed: boolean;
            /** Sequence */
            sequence: number;
            snapshot: components["schemas"]["SnapshotRead"];
            /** Snapshot Sha256 */
            snapshot_sha256: string;
        };
        /** LedgerReconciliationRead */
        LedgerReconciliationRead: {
            /** Difference */
            difference: string | null;
            /**
             * Domain
             * @enum {string}
             */
            domain: "POSITION" | "CASH";
            /** Key */
            key: string;
            /** Observed */
            observed: string | null;
            /** Opening */
            opening: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "MATCH" | "MISSING_OPENING" | "EXTRA_OPENING" | "DIFFERENCE";
        };
        /** LedgerRejectCreate */
        LedgerRejectCreate: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            decision: "REJECT";
            /** Expected Base Candidate Id */
            expected_base_candidate_id: string | null;
            /** Expected Input Sha256 */
            expected_input_sha256: string;
            /** Expected Preview Sha256 */
            expected_preview_sha256: string;
            /** Reason */
            reason: string;
        };
        /** LedgerReviewRead */
        LedgerReviewRead: {
            /** Command */
            command: components["schemas"]["LedgerAcceptCreate"] | components["schemas"]["LedgerRejectCreate"];
            /**
             * Decision
             * @enum {string}
             */
            decision: "ACCEPT" | "REJECT";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Reviewed At
             * Format: date-time
             */
            reviewed_at: string;
            /**
             * Reviewed By
             * @constant
             */
            reviewed_by: "LOCAL_USER";
            /** Revision Number */
            revision_number: number | null;
        };
        /** LedgerSecurityTransfer */
        "LedgerSecurityTransfer-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /**
             * Basis Status
             * @constant
             */
            basis_status: "UNAVAILABLE";
            destination: components["schemas"]["LedgerSecurityTransferReceipt-Input"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "SECURITY_TRANSFER";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: number | string;
            /** Sequence */
            sequence: number;
        };
        /** LedgerSecurityTransfer */
        "LedgerSecurityTransfer-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /**
             * Basis Status
             * @constant
             */
            basis_status: "UNAVAILABLE";
            destination: components["schemas"]["LedgerSecurityTransferReceipt-Output"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "SECURITY_TRANSFER";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
            /** Sequence */
            sequence: number;
        };
        /** LedgerSecurityTransferReceipt */
        "LedgerSecurityTransferReceipt-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: number | string;
        };
        /** LedgerSecurityTransferReceipt */
        "LedgerSecurityTransferReceipt-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
        };
        /** LedgerTrade */
        "LedgerTrade-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /** Fees */
            fees: number | string;
            /** Gross Cash */
            gross_cash: number | string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "BUY" | "SELL";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: number | string;
            /** Sequence */
            sequence: number;
            /**
             * Settlement Date
             * Format: date
             */
            settlement_date: string;
            /** Taxes */
            taxes: number | string;
            /**
             * Trade Date
             * Format: date
             */
            trade_date: string;
        };
        /** LedgerTrade */
        "LedgerTrade-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
            /** Fees */
            fees: string;
            /** Gross Cash */
            gross_cash: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            kind: "BUY" | "SELL";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
            /** Sequence */
            sequence: number;
            /**
             * Settlement Date
             * Format: date
             */
            settlement_date: string;
            /** Taxes */
            taxes: string;
            /**
             * Trade Date
             * Format: date
             */
            trade_date: string;
        };
        /** LedgerTransferReceipt */
        "LedgerTransferReceipt-Input": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: number | string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
        };
        /** LedgerTransferReceipt */
        "LedgerTransferReceipt-Output": {
            /**
             * Account Id
             * Format: uuid
             */
            account_id: string;
            /** Amount */
            amount: string;
            /** Currency */
            currency: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            evidence: components["schemas"]["LedgerEvidence"];
        };
        /**
         * Lifecycle
         * @enum {string}
         */
        Lifecycle: "PORTFOLIO" | "WATCHLIST" | "CANDIDATE" | "DROP";
        /** LifecycleChange */
        LifecycleChange: {
            actor: components["schemas"]["Actor"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Expected Event Id */
            expected_event_id: string | null;
            new_state: components["schemas"]["Lifecycle"];
            /** Reason */
            reason: string;
            /** Source */
            source?: string | null;
        };
        /** LifecycleEventRead */
        LifecycleEventRead: {
            actor: components["schemas"]["Actor"];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            new_state: components["schemas"]["Lifecycle"];
            previous_state: components["schemas"]["Lifecycle"] | null;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Sequence */
            sequence: number;
            /** Source */
            source?: string | null;
        };
        /** ListingCoverage */
        ListingCoverage: {
            /** Company Id */
            company_id: string | null;
            consensus: components["schemas"]["CoveragePoint"] | null;
            daily_close: components["schemas"]["CoveragePoint"] | null;
            financials: components["schemas"]["CoveragePoint"] | null;
            guidance: components["schemas"]["CoveragePoint"] | null;
            kpis: components["schemas"]["CoveragePoint"] | null;
            /** Last Booking */
            last_booking: string | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Models */
            models: components["schemas"]["CoveragePoint"][];
            research: components["schemas"]["CoveragePoint"] | null;
            /** Sec Mapped */
            sec_mapped: boolean;
        };
        /** ListingCreate */
        ListingCreate: {
            /** Currency */
            currency?: string | null;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** ListingMarketData */
        ListingMarketData: {
            /** Age Days */
            age_days: number | null;
            analytics: components["schemas"]["PriceHistoryAnalyticsRead"];
            /**
             * Availability
             * @enum {string}
             */
            availability: "AVAILABLE" | "STALE" | "REFRESHING" | "PARTIAL" | "UNAVAILABLE";
            /**
             * Freshness
             * @enum {string}
             */
            freshness: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA";
            /** History */
            history: components["schemas"]["PriceObservationRead"][];
            /** Last Market Update */
            last_market_update: string | null;
            latest: components["schemas"]["PriceObservationRead"] | null;
            listing: components["schemas"]["ListingRead"];
            /**
             * Native Freshness
             * @default NO_DATA
             * @enum {string}
             */
            native_freshness: "FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA";
            /** Native History */
            native_history?: components["schemas"]["PriceObservationRead"][];
            /** Native History Reason */
            native_history_reason?: string | null;
            price_regime: components["schemas"]["PriceRegimeRead"] | null;
        };
        /** ListingRead */
        ListingRead: {
            /** Currency */
            currency?: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Identity Source Ref */
            identity_source_ref: string | null;
            /** Is Demo */
            is_demo: boolean;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** LivenessResponse */
        LivenessResponse: {
            /**
             * Status
             * @default ok
             * @constant
             */
            status: "ok";
        };
        /** MandateCreate */
        MandateCreate: {
            /** Agent Edits */
            agent_edits?: components["schemas"]["StrategyEdit"][];
            /** Base Version */
            base_version: number;
            /** Reason */
            reason: string;
            /** Rules */
            rules: components["schemas"]["MandateRules-Input"] | components["schemas"]["MandateDocument-Input"];
        };
        /** MandateDocument */
        "MandateDocument-Input": {
            /** Annual Return Pct */
            annual_return_pct: number | string;
            /** Horizon Years */
            horizon_years: number;
            /** Markdown */
            markdown: string;
            /** Max Position Pct */
            max_position_pct?: number | string | null;
        };
        /** MandateDocument */
        "MandateDocument-Output": {
            /** Annual Return Pct */
            annual_return_pct: string;
            /** Horizon Years */
            horizon_years: number;
            /** Markdown */
            markdown: string;
            /** Max Position Pct */
            max_position_pct?: string | null;
        };
        /** MandateHistory */
        MandateHistory: {
            /**
             * Agent Available
             * @default false
             */
            agent_available: boolean;
            /** Agent Edits */
            agent_edits?: {
                [key: string]: components["schemas"]["StrategyEdit"][];
            };
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Revisions */
            revisions: components["schemas"]["MandateRevision"][];
        };
        /** MandateRevision */
        MandateRevision: {
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Rules */
            rules: components["schemas"]["MandateRules-Output"] | components["schemas"]["MandateDocument-Output"];
            /** Version */
            version: number;
        };
        /**
         * MandateRules
         * @description Original seven-section mandates remain readable at their recorded version.
         */
        "MandateRules-Input": {
            /** Annual Return Pct */
            annual_return_pct: number | string;
            /** Durability */
            durability: string;
            /** Horizon Years */
            horizon_years: number;
            /** Pipeline */
            pipeline: string;
            /** Quality */
            quality: string;
            /** Risk */
            risk: string;
            /** Screening */
            screening: string;
            /** Sizing */
            sizing: string;
            /** Valuation */
            valuation: string;
        };
        /**
         * MandateRules
         * @description Original seven-section mandates remain readable at their recorded version.
         */
        "MandateRules-Output": {
            /** Annual Return Pct */
            annual_return_pct: string;
            /** Durability */
            durability: string;
            /** Horizon Years */
            horizon_years: number;
            /** Pipeline */
            pipeline: string;
            /** Quality */
            quality: string;
            /** Risk */
            risk: string;
            /** Screening */
            screening: string;
            /** Sizing */
            sizing: string;
            /** Valuation */
            valuation: string;
        };
        /** MarketBootstrapCanonicalReadinessRead */
        MarketBootstrapCanonicalReadinessRead: {
            /** Bootstrap Status */
            bootstrap_status: string | null;
            /** Ready */
            ready: boolean;
            /** Reconciliation Status */
            reconciliation_status: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Run Id */
            run_id: string | null;
            /** Source Gap Count */
            source_gap_count: number | null;
            /** Status */
            status: string;
        };
        /** MarketBootstrapHoldingsSnapshotRead */
        MarketBootstrapHoldingsSnapshotRead: {
            /**
             * Completeness
             * @enum {string}
             */
            completeness: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
        };
        /** MarketBootstrapScopeListingRead */
        MarketBootstrapScopeListingRead: {
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /** Currency */
            currency: string | null;
            /** Held Quantity */
            held_quantity: string | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Mapping Verified */
            mapping_verified: boolean;
            /**
             * Priority
             * @enum {string}
             */
            priority: "HELD" | "PORTFOLIO" | "WATCHLIST" | "OTHER";
            /** Provider Symbol */
            provider_symbol: string | null;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
            /** Security Type */
            security_type: string;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** MarketBootstrapScopePreviewRead */
        MarketBootstrapScopePreviewRead: {
            /** Allowlisted Fx Pairs */
            allowlisted_fx_pairs: string[];
            canonical_import_readiness: components["schemas"]["MarketBootstrapCanonicalReadinessRead"] | null;
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /** Company Scope */
            company_scope: string | null;
            /** Crosswalk Sha256 */
            crosswalk_sha256: string;
            /**
             * Database Writes
             * @constant
             */
            database_writes: 0;
            date_window: components["schemas"]["MarketBootstrapWindowRead"];
            holdings_snapshot: components["schemas"]["MarketBootstrapHoldingsSnapshotRead"] | null;
            /** Lifecycle Counts */
            lifecycle_counts: {
                [key: string]: number;
            };
            /** Listing Priority Counts */
            listing_priority_counts: {
                [key: string]: number;
            };
            /** Listing Review */
            listing_review: components["schemas"]["MarketBootstrapScopeListingRead"][];
            /** Listing Scope */
            listing_scope: string;
            /** Omitted Listing Count */
            omitted_listing_count: number;
            /** Portfolio Base Currency */
            portfolio_base_currency: string | null;
            /** Provider Id */
            provider_id: string;
            /**
             * Provider Requests
             * @constant
             */
            provider_requests: 0;
            /** Provider Requests Planned */
            provider_requests_planned: number;
            /** Provider Schema Version */
            provider_schema_version: string;
            /** Required Fx Pairs */
            required_fx_pairs: string[];
            /** Selected Listing Count */
            selected_listing_count: number;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "BLOCKED" | "BLOCKED_CANONICAL_IMPORT";
            /**
             * Target Environment
             * @enum {string}
             */
            target_environment: "development" | "rehearsal" | "production";
            /** Unmapped Fx Pairs */
            unmapped_fx_pairs: string[];
            /** Unresolved Listings */
            unresolved_listings: components["schemas"]["MarketBootstrapUnresolvedListingRead"][];
            /** Verified Listing Mapping Count */
            verified_listing_mapping_count: number;
        };
        /** MarketBootstrapUnresolvedListingRead */
        MarketBootstrapUnresolvedListingRead: {
            /** Code */
            code: string;
            /**
             * Subject Key
             * Format: uuid
             */
            subject_key: string;
            /**
             * Subject Kind
             * @constant
             */
            subject_kind: "LISTING";
        };
        /** MarketBootstrapWindowRead */
        MarketBootstrapWindowRead: {
            /**
             * End
             * Format: date
             */
            end: string;
            /**
             * Start
             * Format: date
             */
            start: string;
        };
        /** MarketEvidence */
        MarketEvidence: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /** Basis */
            basis: string;
            /** Comparison */
            comparison: string;
            /** Difference From Required */
            difference_from_required?: string | null;
            /** Fiscal Period */
            fiscal_period: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ANALYST_CONSENSUS" | "ANALYST_ESTIMATE" | "REPORTED_ACTUAL" | "MANAGEMENT_GUIDANCE";
            /** Locator */
            locator: string;
            /** Metric */
            metric: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Publisher */
            publisher: string;
            /**
             * Retrieved At
             * Format: date-time
             */
            retrieved_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Source Url */
            source_url: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** MarketExpectationsResult */
        MarketExpectationsResult: {
            /** Accepted Return */
            accepted_return?: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Currency */
            currency: string;
            /** Drivers */
            drivers: components["schemas"]["ImpliedDriver"][];
            /** Evidence */
            evidence: components["schemas"]["MarketEvidence"][];
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            market_price?: components["schemas"]["ExpectedReturnMarketPriceRead"] | null;
            /** Methodology */
            methodology?: string | null;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /** Model Type */
            model_type: string;
            /** Reason */
            reason?: string | null;
            /** Required Return */
            required_return?: string | null;
            /** Return Basis */
            return_basis?: ("ENTERPRISE" | "SHAREHOLDER") | null;
            /** Revision Id */
            revision_id: string | null;
            /**
             * Status
             * @default UNAVAILABLE
             * @enum {string}
             */
            status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
        };
        /** MarketRefreshAttemptRead */
        MarketRefreshAttemptRead: {
            /** Attempt Number */
            attempt_number: number;
            /** Failure Code */
            failure_code: string | null;
            /** Failure Message */
            failure_message: string | null;
            /**
             * Finished At
             * Format: date-time
             */
            finished_at: string;
            /** Retryable */
            retryable: boolean;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /** Status */
            status: string;
        };
        /** MarketRefreshRunRead */
        MarketRefreshRunRead: {
            /** Attempt Count */
            attempt_count: number;
            /** Attempts */
            attempts: components["schemas"]["MarketRefreshAttemptRead"][];
            /**
             * Domain
             * @enum {string}
             */
            domain: "MARKET_DATA" | "FX" | "CORPORATE_ACTIONS";
            /** Failure Code */
            failure_code: string | null;
            /** Failure Message */
            failure_message: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Last Attempt At
             * Format: date-time
             */
            last_attempt_at: string;
            /** Last Successful At */
            last_successful_at: string | null;
            /** Max Attempts */
            max_attempts: number;
            /** Report */
            report: {
                [key: string]: unknown;
            };
            /** Request Scope */
            request_scope: {
                [key: string]: unknown;
            };
            /** Retry Eligible At */
            retry_eligible_at: string | null;
            /**
             * Retry State
             * @enum {string}
             */
            retry_state: "RUNNING" | "COOLDOWN" | "ELIGIBLE" | "EXHAUSTED" | "REVIEW_REQUIRED" | "NONE";
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /** Status */
            status: string;
        };
        /** MarketRefreshStatusRead */
        MarketRefreshStatusRead: {
            /** Fx Run Id */
            fx_run_id: string | null;
            /** Last Attempt At */
            last_attempt_at: string | null;
            /** Last Successful Update */
            last_successful_update: string | null;
            /** Market Run Id */
            market_run_id: string | null;
            /** Message */
            message: string | null;
            /** Runs */
            runs?: components["schemas"]["MarketRefreshRunRead"][];
            /**
             * State
             * @enum {string}
             */
            state: "AVAILABLE" | "STALE" | "REFRESHING" | "PARTIAL" | "UNAVAILABLE";
        };
        /** MetricDefinitionBatchV1 */
        "MetricDefinitionBatchV1-Input": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "MetricDefinitionBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["MetricDefinitionItem-Input"][];
            /** Rationale */
            rationale: string;
        };
        /** MetricDefinitionBatchV1 */
        "MetricDefinitionBatchV1-Output": {
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            contract_type: "MetricDefinitionBatchV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** External Batch Id */
            external_batch_id: string;
            /** Items */
            items: components["schemas"]["MetricDefinitionItem-Output"][];
            /** Rationale */
            rationale: string;
        };
        /** MetricDefinitionItem */
        "MetricDefinitionItem-Input": {
            /**
             * Actuals Allowed
             * @default true
             */
            actuals_allowed: boolean;
            /** Aggregation Semantics */
            aggregation_semantics: string;
            /** Canonical Scale */
            canonical_scale: number | string;
            /** Canonical Unit */
            canonical_unit: string;
            /**
             * Category
             * @enum {string}
             */
            category: "OPERATING" | "CUSTOMER" | "CAPACITY" | "PRODUCT" | "MARKET_SHARE" | "MARKET_EXPOSURE" | "SEGMENT" | "BACKLOG" | "QUALITY" | "OTHER";
            /**
             * Currency Policy
             * @enum {string}
             */
            currency_policy: "REQUIRED" | "OPTIONAL" | "NONE";
            /** Default Basis */
            default_basis?: string | null;
            /**
             * Default Period Type
             * @enum {string}
             */
            default_period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Description */
            description: string;
            /** Display Name */
            display_name: string;
            /**
             * Guidance Allowed
             * @default false
             */
            guidance_allowed: boolean;
            /** Metric Key */
            metric_key: string;
            /**
             * Model Driver Allowed
             * @default false
             */
            model_driver_allowed: boolean;
            /** Scope Dimensions */
            scope_dimensions?: string[];
            /** Source Reference */
            source_reference: string;
            /**
             * Value Kind
             * @enum {string}
             */
            value_kind: "CURRENCY" | "PERCENT" | "COUNT" | "RATIO";
        };
        /** MetricDefinitionItem */
        "MetricDefinitionItem-Output": {
            /**
             * Actuals Allowed
             * @default true
             */
            actuals_allowed: boolean;
            /** Aggregation Semantics */
            aggregation_semantics: string;
            /** Canonical Scale */
            canonical_scale: string;
            /** Canonical Unit */
            canonical_unit: string;
            /**
             * Category
             * @enum {string}
             */
            category: "OPERATING" | "CUSTOMER" | "CAPACITY" | "PRODUCT" | "MARKET_SHARE" | "MARKET_EXPOSURE" | "SEGMENT" | "BACKLOG" | "QUALITY" | "OTHER";
            /**
             * Currency Policy
             * @enum {string}
             */
            currency_policy: "REQUIRED" | "OPTIONAL" | "NONE";
            /** Default Basis */
            default_basis?: string | null;
            /**
             * Default Period Type
             * @enum {string}
             */
            default_period_type: "DATE" | "MONTH" | "QUARTER" | "FY" | "TTM" | "EVENT";
            /** Description */
            description: string;
            /** Display Name */
            display_name: string;
            /**
             * Guidance Allowed
             * @default false
             */
            guidance_allowed: boolean;
            /** Metric Key */
            metric_key: string;
            /**
             * Model Driver Allowed
             * @default false
             */
            model_driver_allowed: boolean;
            /** Scope Dimensions */
            scope_dimensions?: string[];
            /** Source Reference */
            source_reference: string;
            /**
             * Value Kind
             * @enum {string}
             */
            value_kind: "CURRENCY" | "PERCENT" | "COUNT" | "RATIO";
        };
        /**
         * ModelEvidenceRelationship
         * @enum {string}
         */
        ModelEvidenceRelationship: "SUPPORTS" | "CONTRADICTS" | "CONTEXT";
        /**
         * ModelEvidenceType
         * @enum {string}
         */
        ModelEvidenceType: "RESEARCH_REVISION" | "RESEARCH_FORECAST" | "THESIS_REVISION" | "THESIS_CLAIM";
        /** ModelImpact */
        ModelImpact: {
            after: components["schemas"]["ReleaseValues"];
            before: components["schemas"]["ReleaseValues"];
            /** Currency */
            currency: string;
            /** Price Date */
            price_date: string | null;
            /** Price Id */
            price_id: string | null;
            /** Price Status */
            price_status: string;
            /** Return Label */
            return_label: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
        };
        /** ModelInputEvidenceRead */
        ModelInputEvidenceRead: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /** Basis */
            basis: string;
            /** Fiscal Period */
            fiscal_period: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "ANALYST_CONSENSUS" | "ANALYST_ESTIMATE" | "REPORTED_ACTUAL" | "MANAGEMENT_GUIDANCE";
            /** Locator */
            locator: string;
            /** Metric */
            metric: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Publisher */
            publisher: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Source Url */
            source_url: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** ModelNarrativeRead */
        ModelNarrativeRead: {
            /** Assumptions */
            assumptions: components["schemas"]["NarrativeAssumption"][];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Conditions */
            conditions: components["schemas"]["NarrativeCondition"][];
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Revision Id */
            revision_id: string | null;
            /**
             * Security Id
             * Format: uuid
             */
            security_id: string;
        };
        /** ModelOutputCurrentModelRead */
        ModelOutputCurrentModelRead: {
            /** Model Key */
            model_key: string;
            snapshot: components["schemas"]["ModelOutputSnapshotRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "PUBLISHED" | "PARTIAL" | "NOT_MAPPED" | "NO_CONTRACT" | "DATA_CHECK";
        };
        /** ModelOutputSnapshotRead */
        ModelOutputSnapshotRead: {
            /**
             * Actor
             * @constant
             */
            actor: "IMPORT";
            /** Base Fv */
            base_fv: string | null;
            /** Base Probability */
            base_probability: string | null;
            /** Bear Fv */
            bear_fv: string | null;
            /** Bear Probability */
            bear_probability: string | null;
            /** Bull Fv */
            bull_fv: string | null;
            /** Bull Probability */
            bull_probability: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Status
             * @enum {string}
             */
            contract_status: "PASS" | "NOT_MAPPED" | "NO_CONTRACT" | "DATA_CHECK" | "HISTORICAL_ONLY";
            /** Contract Version */
            contract_version: string | null;
            /** Currency Source Ref */
            currency_source_ref: string | null;
            /**
             * Currency Status
             * @enum {string}
             */
            currency_status: "DOCUMENTED" | "UNKNOWN";
            /** Effective At */
            effective_at: string | null;
            /** Evidence */
            evidence: string | null;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Expected Excess */
            expected_excess: string | null;
            /** Field Issues */
            field_issues: {
                [key: string]: string;
            }[];
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: string | null;
            /** Hurdle */
            hurdle: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Model Currency */
            model_currency: string | null;
            /** Model Key */
            model_key: string;
            /** Model Status */
            model_status: string | null;
            /** Notes */
            notes: string | null;
            /**
             * Output Quality
             * @enum {string}
             */
            output_quality: "COMPLETE" | "PARTIAL" | "DATA_CHECK" | "UNAVAILABLE";
            /** Rationale */
            rationale: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            return_methodology: components["schemas"]["ReturnMethodologyRead"] | null;
            /**
             * Return Methodology Status
             * @enum {string}
             */
            return_methodology_status: "CLASSIFIED" | "UNCLASSIFIED";
            /** Revision Source */
            revision_source: string | null;
            /** Revision Type */
            revision_type: string | null;
            /**
             * Share Price Basis Status
             * @default NOT_RETAINED
             * @enum {string}
             */
            share_price_basis_status: "CAPTURED" | "NOT_RETAINED" | "UNAVAILABLE";
            /** Snapshot Key */
            snapshot_key: string;
            /**
             * Snapshot Kind
             * @enum {string}
             */
            snapshot_kind: "CURRENT_CONTRACT" | "LEGACY_REVISION";
            /** Source */
            source: string;
            /** Source Actor */
            source_actor: string | null;
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Weighted Fv */
            weighted_fv: string | null;
            /** Weighted Upside */
            weighted_upside: string | null;
        };
        /** ModelPublicationParityRead */
        ModelPublicationParityRead: {
            /** Absolute Tolerance */
            absolute_tolerance: string;
            /** Comparisons */
            comparisons: components["schemas"]["ModelPublicationValueComparisonRead"][];
            /** Contract Sha256 */
            contract_sha256: string;
            /**
             * Parity Status
             * @enum {string}
             */
            parity_status: "MATCH" | "MISMATCH" | "UNAVAILABLE";
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
        };
        /** ModelPublicationValueComparisonRead */
        ModelPublicationValueComparisonRead: {
            /** Difference */
            difference: string | null;
            /**
             * Field
             * @enum {string}
             */
            field: "bear_fv" | "base_fv" | "bull_fv" | "weighted_fv";
            /** Matches */
            matches: boolean | null;
            /** Native Value */
            native_value: string | null;
            /** Published Value */
            published_value: string;
        };
        /** ModelRevisionProposalDecisionRead */
        ModelRevisionProposalDecisionRead: {
            /** Accepted Revision Id */
            accepted_revision_id?: string | null;
            preview?: components["schemas"]["ModelRevisionProposalPreviewRead"] | null;
            proposal: components["schemas"]["ModelRevisionProposalRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "ACCEPTED" | "REJECTED" | "PREVIEW_CHANGED" | "CONFLICT" | "INVALID";
        };
        /** ModelRevisionProposalDecisionRequest */
        ModelRevisionProposalDecisionRequest: {
            /** Decision Note */
            decision_note: string;
            /** Preview Fingerprint */
            preview_fingerprint: string;
        };
        /** ModelRevisionProposalDetailRead */
        ModelRevisionProposalDetailRead: {
            /** Accepted Revision Id */
            accepted_revision_id: string | null;
            /** Conflicting Proposal Ids */
            conflicting_proposal_ids?: string[];
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Decision Note */
            decision_note: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            mandate?: components["schemas"]["MandateRevision"] | null;
            /** Producer Id */
            producer_id: string;
            proposal: components["schemas"]["FinancialModelRevisionProposalV1-Output"];
            /** Reviewed At */
            reviewed_at: string | null;
            reviewed_preview?: components["schemas"]["ModelRevisionProposalPreviewRead"] | null;
            /** Reviewer Id */
            reviewer_id: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED";
            /**
             * Submitted At
             * Format: date-time
             */
            submitted_at: string;
        };
        /** ModelRevisionProposalDiff */
        ModelRevisionProposalDiff: {
            /** After */
            after: string | null;
            /** Before */
            before: string | null;
            /** Field */
            field: string;
        };
        /** ModelRevisionProposalPreviewRead */
        ModelRevisionProposalPreviewRead: {
            /** Current Inputs */
            current_inputs: {
                [key: string]: unknown;
            } | null;
            /** Current Outputs */
            current_outputs: {
                [key: string]: unknown;
            } | null;
            /** Current Revision Id */
            current_revision_id: string | null;
            /** Current Revision Number */
            current_revision_number: number | null;
            /** Input Changes */
            input_changes?: components["schemas"]["ModelRevisionProposalDiff"][];
            /** Output Changes */
            output_changes?: components["schemas"]["ModelRevisionProposalDiff"][];
            /** Preview Fingerprint */
            preview_fingerprint: string | null;
            /**
             * Previewed At
             * Format: date-time
             */
            previewed_at: string;
            /**
             * Proposal Id
             * Format: uuid
             */
            proposal_id: string;
            /** Proposed Inputs */
            proposed_inputs: {
                [key: string]: unknown;
            };
            /** Proposed Outputs */
            proposed_outputs: {
                [key: string]: unknown;
            } | null;
            /** Proposed Projections */
            proposed_projections?: {
                [key: string]: unknown;
            }[];
            /** Reason */
            reason: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "CONFLICT" | "INVALID";
        };
        /** ModelRevisionProposalRead */
        ModelRevisionProposalRead: {
            /** Accepted Revision Id */
            accepted_revision_id: string | null;
            /** Conflicting Proposal Ids */
            conflicting_proposal_ids?: string[];
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Decision Note */
            decision_note: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            /** Producer Id */
            producer_id: string;
            proposal: components["schemas"]["FinancialModelRevisionProposalV1-Output"];
            /** Reviewed At */
            reviewed_at: string | null;
            /** Reviewer Id */
            reviewer_id: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED";
            /**
             * Submitted At
             * Format: date-time
             */
            submitted_at: string;
        };
        /** ModelRevisionProposalRejectRequest */
        ModelRevisionProposalRejectRequest: {
            /** Decision Note */
            decision_note: string;
        };
        /** ModelRevisionProposalSubmissionRead */
        ModelRevisionProposalSubmissionRead: {
            proposal: components["schemas"]["ModelRevisionProposalRead"];
            /** Replayed */
            replayed: boolean;
        };
        /** NarrativeAssumption */
        NarrativeAssumption: {
            /** Field */
            field: string;
            /** Forecast Year */
            forecast_year: number;
            /** Label */
            label: string;
            /** Metric Id */
            metric_id?: string | null;
            /** Period End */
            period_end?: string | null;
            /** Period Type */
            period_type?: string | null;
            /** Scenario */
            scenario: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** NarrativeCondition */
        NarrativeCondition: {
            /** Bound Value */
            bound_value: string | null;
            /** Claim Key */
            claim_key: string;
            /** Current Value */
            current_value: string | null;
            /** Field */
            field: string;
            /** Forecast Year */
            forecast_year: number;
            /** Label */
            label: string;
            /** Metric Id */
            metric_id?: string | null;
            /**
             * Model Revision Id
             * Format: uuid
             */
            model_revision_id: string;
            /**
             * Numeric Status
             * @enum {string}
             */
            numeric_status: "UNCHANGED" | "CHANGED" | "UNAVAILABLE";
            /** Period End */
            period_end?: string | null;
            /** Period Type */
            period_type?: string | null;
            /** Scenario */
            scenario: string;
            /** Stream Key */
            stream_key: string;
            /**
             * Thesis Revision Id
             * Format: uuid
             */
            thesis_revision_id: string;
            /** Unit */
            unit: string;
        };
        /** NetDividendBooking */
        "NetDividendBooking-Input": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @constant
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Net Cash */
            net_cash: number | string;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
        };
        /** NetDividendBooking */
        "NetDividendBooking-Output": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /**
             * Kind
             * @constant
             */
            kind: "DIVIDEND";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Net Cash */
            net_cash: string;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
        };
        /** ObservationProposalChange */
        ObservationProposalChange: {
            /** Metric Key */
            metric_key: string;
            /**
             * Operation
             * @enum {string}
             */
            operation: "CREATE" | "SUPERSEDE";
            /** Previous Id */
            previous_id: string | null;
            /** Row Index */
            row_index: number;
        };
        /** ObservationProposalDecisionRead */
        ObservationProposalDecisionRead: {
            preview?: components["schemas"]["ObservationProposalPreviewRead"] | null;
            proposal: components["schemas"]["ObservationProposalRead"];
            /**
             * Status
             * @enum {string}
             */
            status: "ACCEPTED" | "REJECTED" | "PREVIEW_CHANGED";
        };
        /** ObservationProposalDecisionRequest */
        ObservationProposalDecisionRequest: {
            /** Decision Note */
            decision_note: string;
            /** Preview Fingerprint */
            preview_fingerprint: string;
        };
        /** ObservationProposalIssue */
        ObservationProposalIssue: {
            /**
             * Code
             * @enum {string}
             */
            code: "CONFLICT" | "INVALID";
            /** Detail */
            detail: string;
            /** Row Index */
            row_index: number;
        };
        /** ObservationProposalPreviewRead */
        ObservationProposalPreviewRead: {
            /** Changes */
            changes: components["schemas"]["ObservationProposalChange"][];
            /** Issues */
            issues: components["schemas"]["ObservationProposalIssue"][];
            /** Preview Fingerprint */
            preview_fingerprint: string | null;
            /**
             * Proposal Id
             * Format: uuid
             */
            proposal_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "CONFLICT" | "INVALID";
        };
        /** ObservationProposalRead */
        ObservationProposalRead: {
            /** Accepted Record Ids */
            accepted_record_ids: string[];
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Decision Note */
            decision_note: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Issue */
            issue: string | null;
            /** Preview Fingerprint */
            preview_fingerprint: string | null;
            /** Producer Id */
            producer_id: string;
            /** Proposal */
            proposal: components["schemas"]["MetricDefinitionBatchV1-Output"] | components["schemas"]["KPIObservationBatchV1-Output"] | components["schemas"]["GuidanceObservationBatchV1-Output"];
            /** Reviewed At */
            reviewed_at: string | null;
            /** Reviewer Id */
            reviewer_id: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED";
            /**
             * Submitted At
             * Format: date-time
             */
            submitted_at: string;
        };
        /** ObservationProposalRejectRequest */
        ObservationProposalRejectRequest: {
            /** Decision Note */
            decision_note: string;
        };
        /** ObservationProposalSubmissionRead */
        ObservationProposalSubmissionRead: {
            proposal: components["schemas"]["ObservationProposalRead"];
            /** Replayed */
            replayed: boolean;
        };
        /** ObservationSheetCheck */
        ObservationSheetCheck: {
            /** Checked Count */
            checked_count: number;
            /** Created Count */
            created_count: number;
            /** Created Proposal Ids */
            created_proposal_ids: string[];
            /** Issues */
            issues: components["schemas"]["ObservationSheetIssue"][];
            /** Replayed Count */
            replayed_count: number;
            /** Source Error Code */
            source_error_code?: string | null;
            /** Spreadsheet Id */
            spreadsheet_id: string;
            /**
             * Status
             * @enum {string}
             */
            status: "SUCCEEDED" | "PARTIAL" | "SOURCE_UNAVAILABLE" | "SYNC_IN_PROGRESS";
            /** Tab */
            tab: string;
        };
        /** ObservationSheetIssue */
        ObservationSheetIssue: {
            /**
             * Code
             * @enum {string}
             */
            code: "INVALID" | "CONFLICT" | "NOT_FOUND";
            /** Publish Id */
            publish_id: string;
            /** Reason */
            reason: string;
            /** Row Number */
            row_number: number;
        };
        /** OperationalJobAttemptRead */
        OperationalJobAttemptRead: {
            /** Affected Domains */
            affected_domains: string[];
            /** Attempt Number */
            attempt_number: number;
            /** Error Code */
            error_code: string | null;
            /** Error Message */
            error_message: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Result */
            result: {
                [key: string]: unknown;
            };
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Status
             * @enum {string}
             */
            status: "RUNNING" | "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED" | "SKIPPED" | "DEFERRED";
            /** Step Name */
            step_name: string;
        };
        /** OperationalJobRequestCreate */
        OperationalJobRequestCreate: {
            /** Company Id */
            company_id?: string | null;
            /**
             * Job Name
             * @enum {string}
             */
            job_name: "MARKET_DATA" | "FX" | "MARKET_AND_FX" | "SEC_FUNDAMENTALS" | "SEC_FILINGS" | "SHEETS_DISCOVERY" | "WORKBOOK_SYNC" | "RESEARCH_REFRESH" | "DECISION_RECOMPUTE" | "AGENT_WORK_FEED" | "COMPANY_REFRESH" | "REFRESH_ALL";
            /**
             * Scope Kind
             * @default ACTIVE_UNIVERSE
             * @enum {string}
             */
            scope_kind: "ACTIVE_UNIVERSE" | "COMPANY";
        };
        /** OperationalJobRequestRead */
        OperationalJobRequestRead: {
            /** Affected Domains */
            affected_domains: string[];
            /** Attempt Count */
            attempt_count: number;
            /** Attempts */
            attempts: components["schemas"]["OperationalJobAttemptRead"][];
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /**
             * Cooldown Until
             * Format: date-time
             */
            cooldown_until: string;
            /**
             * Deduplicated
             * @default false
             */
            deduplicated: boolean;
            /** Error Code */
            error_code: string | null;
            /** Error Message */
            error_message: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Job Name
             * @enum {string}
             */
            job_name: "MARKET_DATA" | "FX" | "MARKET_AND_FX" | "SEC_FUNDAMENTALS" | "SEC_FILINGS" | "SHEETS_DISCOVERY" | "WORKBOOK_SYNC" | "RESEARCH_REFRESH" | "DECISION_RECOMPUTE" | "AGENT_WORK_FEED" | "COMPANY_REFRESH" | "REFRESH_ALL";
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Next Attempt At */
            next_attempt_at: string | null;
            /**
             * Requested At
             * Format: date-time
             */
            requested_at: string;
            /**
             * Requested By
             * @constant
             */
            requested_by: "LOCAL_USER";
            /** Result */
            result: {
                [key: string]: unknown;
            };
            /** Retry Available */
            retry_available: boolean;
            /** Retry Of Id */
            retry_of_id: string | null;
            /** Scope Detail */
            scope_detail: {
                [key: string]: unknown;
            };
            /**
             * Scope Kind
             * @enum {string}
             */
            scope_kind: "ACTIVE_UNIVERSE" | "COMPANY";
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED";
        };
        /** OperationsCoverage */
        OperationsCoverage: {
            /** Export Through */
            export_through: string | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Rows */
            rows: components["schemas"]["ListingCoverage"][];
            /** Snapshot Id */
            snapshot_id: string | null;
        };
        /**
         * OwnerCashFlowBase
         * @description Owner-cash-flow method inputs. Amounts use source-model billions convention.
         */
        "OwnerCashFlowBase-Input": {
            /** Base Revenue */
            base_revenue: number | string;
            /** Diluted Shares */
            diluted_shares: number | string;
            /** Net Cash */
            net_cash: number | string;
        };
        /**
         * OwnerCashFlowBase
         * @description Owner-cash-flow method inputs. Amounts use source-model billions convention.
         */
        "OwnerCashFlowBase-Output": {
            /** Base Revenue */
            base_revenue: string;
            /** Diluted Shares */
            diluted_shares: string;
            /** Net Cash */
            net_cash: string;
        };
        /** OwnerCashFlowCalculationPreviewRead */
        OwnerCashFlowCalculationPreviewRead: {
            /** Base Revision Id */
            base_revision_id: string | null;
            /** Current Revision Id */
            current_revision_id: string | null;
            /** Current Revision Number */
            current_revision_number: number | null;
            /** Model Currency */
            model_currency: string;
            /** Model Id */
            model_id: string | null;
            outputs: components["schemas"]["FinancialModelCalculationOutputsRead"];
            /** Projections */
            projections: components["schemas"]["OwnerCashFlowProjectionRead"][];
        };
        /** OwnerCashFlowInitialPreviewCreate */
        OwnerCashFlowInitialPreviewCreate: {
            base: components["schemas"]["OwnerCashFlowBase-Input"];
            /** Model Currency */
            model_currency: string;
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Input"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** OwnerCashFlowInput */
        "OwnerCashFlowInput-Input": {
            base: components["schemas"]["OwnerCashFlowBase-Input"];
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Input"][];
        };
        /** OwnerCashFlowInput */
        "OwnerCashFlowInput-Output": {
            base: components["schemas"]["OwnerCashFlowBase-Output"];
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Output"][];
        };
        /** OwnerCashFlowModelCreate */
        OwnerCashFlowModelCreate: {
            initial_revision: components["schemas"]["OwnerCashFlowRevisionCreate"];
            /** Model Currency */
            model_currency: string;
            /** Model Name */
            model_name: string;
            /** Source Model Key */
            source_model_key?: string | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** OwnerCashFlowProjectionRead */
        OwnerCashFlowProjectionRead: {
            /** Forecast Year */
            forecast_year: number;
            /** Owner Cash Flow */
            owner_cash_flow: string;
            /** Owner Cash Flow Per Share */
            owner_cash_flow_per_share: string;
            /** Present Value Per Share */
            present_value_per_share: string;
            /** Revenue */
            revenue: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Value Per Share */
            terminal_value_per_share: string | null;
        };
        /** OwnerCashFlowRevisionCreate */
        OwnerCashFlowRevisionCreate: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["OwnerCashFlowBase-Input"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Input"][];
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id?: string | null;
        };
        /** OwnerCashFlowRevisionPreviewCreate */
        OwnerCashFlowRevisionPreviewCreate: {
            base: components["schemas"]["OwnerCashFlowBase-Input"];
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Input"][];
        };
        /** OwnerCashFlowRevisionRead */
        OwnerCashFlowRevisionRead: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["OwnerCashFlowBase-Output"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Methodology Version */
            methodology_version: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Projections */
            projections: components["schemas"]["OwnerCashFlowProjectionRead"][];
            /** Proposal Author Id */
            proposal_author_id?: string | null;
            /** Proposal Authored At */
            proposal_authored_at?: string | null;
            /** Proposal Source Reference */
            proposal_source_reference?: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["OwnerCashFlowScenarioInput-Output"][];
            /** Source */
            source: string | null;
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
        };
        /** OwnerCashFlowScenarioInput */
        "OwnerCashFlowScenarioInput-Input": {
            /** Probability */
            probability: number | string;
            /** Rationale */
            rationale: string;
            /** Required Return */
            required_return: number | string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Growth */
            terminal_growth: number | string;
            /** Years */
            years: components["schemas"]["OwnerCashFlowYearInput-Input"][];
        };
        /** OwnerCashFlowScenarioInput */
        "OwnerCashFlowScenarioInput-Output": {
            /** Probability */
            probability: string;
            /** Rationale */
            rationale: string;
            /** Required Return */
            required_return: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Growth */
            terminal_growth: string;
            /** Years */
            years: components["schemas"]["OwnerCashFlowYearInput-Output"][];
        };
        /** OwnerCashFlowYearInput */
        "OwnerCashFlowYearInput-Input": {
            /** Diluted Shares */
            diluted_shares?: (number | string) | null;
            /** Forecast Year */
            forecast_year: number;
            /** Owner Cash Flow Margin */
            owner_cash_flow_margin: number | string;
            /** Revenue Growth */
            revenue_growth: number | string;
        };
        /** OwnerCashFlowYearInput */
        "OwnerCashFlowYearInput-Output": {
            /** Diluted Shares */
            diluted_shares?: string | null;
            /** Forecast Year */
            forecast_year: number;
            /** Owner Cash Flow Margin */
            owner_cash_flow_margin: string;
            /** Revenue Growth */
            revenue_growth: string;
        };
        /** PaperData */
        PaperData: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Known At
             * Format: date-time
             */
            known_at: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Models */
            models: components["schemas"]["PaperModel"][];
            /** Revision Id */
            revision_id: string | null;
            /** Series */
            series: components["schemas"]["Series"][];
            /** Ticker */
            ticker: string;
        };
        /** PaperModel */
        PaperModel: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Name */
            name: string;
            /** Number */
            number: number;
            /** Rationale */
            rationale: string;
            /**
             * Recorded
             * Format: date-time
             */
            recorded: string;
            /**
             * Revision
             * Format: uuid
             */
            revision: string;
            /** Source */
            source: string | null;
        };
        /** PaperVariant */
        PaperVariant: {
            agent: components["schemas"]["AgentReceipt"] | null;
            /** Edits */
            edits: components["schemas"]["StrategyEdit"][];
            /** Failed */
            failed: boolean;
            /**
             * Profile
             * @enum {string}
             */
            profile: "auto" | "quick" | "standard" | "deep";
            /** Reply */
            reply: string;
        };
        /** PeriodEvidence */
        PeriodEvidence: {
            /** Observations */
            observations: components["schemas"]["CapturedObservation"][];
            /** Omitted Metrics */
            omitted_metrics: number;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
        };
        /** PeriodMetrics */
        PeriodMetrics: {
            /** Annualized Irr */
            annualized_irr: string | null;
            /** Max Drawdown */
            max_drawdown: string | null;
            /** Net Dividends */
            net_dividends: string | null;
            /** Ttwror */
            ttwror: string | null;
        };
        /** PipelineRunRead */
        PipelineRunRead: {
            /** Failure Code */
            failure_code: string | null;
            /** Failure Message */
            failure_message: string | null;
            /** Finished At */
            finished_at: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Pipeline */
            pipeline: ("SEC_FUNDAMENTALS" | "SEC_FILINGS" | "FMP_CONSENSUS" | "SHEETS_DISCOVERY" | "RESEARCH_TRIGGER_SCAN" | "AGENT_WORK_FEED" | "DECISION_RECOMPUTE") | ("MARKET_DATA" | "FX" | "CORPORATE_ACTIONS");
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /** Status */
            status: string;
        };
        /** PlantAnalysis */
        PlantAnalysis: {
            /** Action */
            action: string;
            /**
             * Concern
             * @enum {string}
             */
            concern: "none" | "watch" | "urgent" | "unclear";
            /**
             * Confidence
             * @enum {string}
             */
            confidence: "low" | "medium" | "high";
            /** Feed Days */
            feed_days: number | null;
            /** Observation */
            observation: string;
            /** Reason */
            reason: string;
            /** Species */
            species: string;
            /** Water Days */
            water_days: number | null;
        };
        /** PlantAnalysisRequest */
        PlantAnalysisRequest: {
            /** Feed Days */
            feed_days: number;
            /** Image */
            image: string;
            /** Last Feed */
            last_feed: string | null;
            /** Last Water */
            last_water: string | null;
            /** Previous */
            previous: string | null;
            /** Previous Date */
            previous_date: string | null;
            /** Species */
            species: string;
            /**
             * Today
             * Format: date
             */
            today: string;
            /** Water Days */
            water_days: number;
        };
        /** Point */
        Point: {
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Source */
            source: string;
            /** Value */
            value: string;
        };
        /** PortfolioCreate */
        PortfolioCreate: {
            /** Base Currency */
            base_currency: string;
            /** Name */
            name: string;
        };
        /** PortfolioExposures */
        PortfolioExposures: {
            country: components["schemas"]["ExposureBreakdown"];
            technology: components["schemas"]["ExposureBreakdown"];
        };
        /** PortfolioLedgerAnchorRead */
        PortfolioLedgerAnchorRead: {
            /** Anchor Sha256 */
            anchor_sha256: string;
            /** Listings */
            listings: components["schemas"]["LedgerListingRead"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            snapshot: components["schemas"]["SnapshotRead"];
        };
        /** PortfolioLedgerPreviewCreate */
        "PortfolioLedgerPreviewCreate-Input": {
            /** Accounts */
            accounts: components["schemas"]["LedgerOpeningAccount-Input"][];
            /** Activity */
            activity: (components["schemas"]["LedgerTrade-Input"] | components["schemas"]["LedgerCashActivity-Input"] | components["schemas"]["LedgerDividend-Input"] | components["schemas"]["LedgerCashTransfer-Input"] | components["schemas"]["LedgerSecurityTransfer-Input"])[];
            /** Anchor Sha256 */
            anchor_sha256: string;
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "portfolio-ledger-preview-v1" | "portfolio-ledger-preview-v2";
            ending_statement?: components["schemas"]["LedgerEndingStatement-Input"] | null;
        };
        /** PortfolioLedgerPreviewCreate */
        "PortfolioLedgerPreviewCreate-Output": {
            /** Accounts */
            accounts: components["schemas"]["LedgerOpeningAccount-Output"][];
            /** Activity */
            activity: (components["schemas"]["LedgerTrade-Output"] | components["schemas"]["LedgerCashActivity-Output"] | components["schemas"]["LedgerDividend-Output"] | components["schemas"]["LedgerCashTransfer-Output"] | components["schemas"]["LedgerSecurityTransfer-Output"])[];
            /** Anchor Sha256 */
            anchor_sha256: string;
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "portfolio-ledger-preview-v1" | "portfolio-ledger-preview-v2";
            ending_statement?: components["schemas"]["LedgerEndingStatement-Output"] | null;
        };
        /** PortfolioLedgerPreviewRead */
        PortfolioLedgerPreviewRead: {
            /** Accounts */
            accounts: components["schemas"]["LedgerAccountProjectionRead"][];
            /** Activity Count */
            activity_count: number;
            /**
             * Anchor Recorded At
             * Format: date-time
             */
            anchor_recorded_at: string;
            /** Anchor Sha256 */
            anchor_sha256: string;
            /**
             * Anchor Snapshot Id
             * Format: uuid
             */
            anchor_snapshot_id: string;
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Cash */
            cash: components["schemas"]["LedgerCashRead"][];
            /** Consumed Listings */
            consumed_listings?: components["schemas"]["LedgerListingRead"][];
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "portfolio-ledger-preview-v1" | "portfolio-ledger-preview-v2";
            /** Ending Reconciliation */
            ending_reconciliation?: components["schemas"]["LedgerEndingReconciliationRead"][];
            /** Ending Statement At */
            ending_statement_at?: string | null;
            /**
             * Ending Status
             * @default NOT_PROVIDED
             * @enum {string}
             */
            ending_status: "NOT_PROVIDED" | "MATCH" | "MISMATCH" | "NOT_EVALUATED";
            /** Input Sha256 */
            input_sha256: string;
            /** Issues */
            issues: components["schemas"]["LedgerIssueRead"][];
            /** Opening Reconciliation */
            opening_reconciliation: components["schemas"]["LedgerReconciliationRead"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Positions */
            positions: components["schemas"]["LedgerPositionRead"][];
            /**
             * Preview Only
             * @constant
             */
            preview_only: true;
            /**
             * Projection Version
             * @enum {string}
             */
            projection_version: "settled-booking-v1" | "settled-booking-v2";
            /**
             * Status
             * @enum {string}
             */
            status: "OPENING_RECONCILED" | "ENDING_RECONCILED" | "BLOCKED";
        };
        /** PortfolioMarketRefreshRead */
        PortfolioMarketRefreshRead: {
            /** Available */
            available: boolean;
            /** Can Resume */
            can_resume: boolean;
            latest: components["schemas"]["OperationalJobRequestRead"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
        };
        /** PortfolioOverview */
        PortfolioOverview: {
            /**
             * Applied Transaction Count
             * @default 0
             */
            applied_transaction_count: number;
            /** Base Market Value */
            base_market_value: string | null;
            /** Cash Allocation Gap */
            cash_allocation_gap?: string | null;
            /** Cash Valuations */
            cash_valuations: components["schemas"]["CashValuation"][];
            /** Companies */
            companies: components["schemas"]["CompanyPortfolioContext"][];
            /** Current Cash Weight */
            current_cash_weight?: string | null;
            exposures?: components["schemas"]["PortfolioExposures"] | null;
            /** Fx Data Through */
            fx_data_through?: string | null;
            /** Holdings Age Days */
            holdings_age_days?: number | null;
            holdings_authority?: components["schemas"]["HoldingsAuthorityRead"] | null;
            /**
             * Holdings Freshness
             * @default NO_DATA
             * @enum {string}
             */
            holdings_freshness: "FRESH" | "STALE" | "NO_DATA";
            /** Market Data Through */
            market_data_through?: string | null;
            portfolio: components["schemas"]["PortfolioRead"];
            snapshot: components["schemas"]["SnapshotRead"] | null;
            /** Standalone Positions */
            standalone_positions: components["schemas"]["HoldingContext"][];
            target_revision: components["schemas"]["TargetRead"] | null;
            /** Valuation As Of */
            valuation_as_of?: string | null;
            /** Valuation Currency */
            valuation_currency: string;
            /** Valuation Gaps */
            valuation_gaps: components["schemas"]["ValuationGap"][];
            /**
             * Valuation Mode
             * @default HISTORICAL_AS_OF
             * @enum {string}
             */
            valuation_mode: "CURRENT_MARK_TO_MARKET" | "HISTORICAL_AS_OF";
            /**
             * Valuation Status
             * @default NO_HOLDING_SNAPSHOT
             * @enum {string}
             */
            valuation_status: "VALUED" | "NO_HOLDING_SNAPSHOT" | "INCOMPLETE_HOLDINGS" | "INCOMPLETE_PRICE_COVERAGE" | "INCOMPLETE_FX_COVERAGE";
        };
        /** PortfolioPeriodKpis */
        PortfolioPeriodKpis: {
            actual: components["schemas"]["PeriodMetrics"];
            /** Actual Curve */
            actual_curve?: [
                string | null,
                string | null
            ][] | null;
            /**
             * End
             * Format: date
             */
            end: string;
            /**
             * Period
             * @enum {string}
             */
            period: "Week" | "Month" | "MTD" | "YTD" | "1Y" | "2Y" | "3Y" | "5Y" | "All";
            shadow: components["schemas"]["PeriodMetrics"] | null;
            /** Shadow Curve */
            shadow_curve?: [
                string | null,
                string | null
            ][] | null;
            /**
             * Start
             * Format: date
             */
            start: string;
        };
        /** PortfolioRankInputSnapshot */
        PortfolioRankInputSnapshot: {
            /**
             * Allocation Status
             * @enum {string}
             */
            allocation_status: "VALUED" | "PRICE_COVERAGE_INCOMPLETE" | "FX_UNAVAILABLE" | "PORTFOLIO_TOTAL_UNAVAILABLE";
            /** Bear Fair Value */
            bear_fair_value: string | null;
            /** Bull Fair Value */
            bull_fair_value: string | null;
            compounder_quality: components["schemas"]["PortfolioRankScoreSnapshot"];
            /** Context Note */
            context_note: string;
            /**
             * Context Version
             * @enum {string}
             */
            context_version: "portfolio-rank-inputs-v1" | "portfolio-rank-inputs-v2" | "portfolio-rank-inputs-v3";
            /** Current Weight */
            current_weight: string | null;
            durability_10y: components["schemas"]["PortfolioRankScoreSnapshot"];
            execution: components["schemas"]["PortfolioRankScoreSnapshot"];
            /** Expected Excess */
            expected_excess: string | null;
            /** Expected Irr */
            expected_irr: string | null;
            /** Holding Effective At */
            holding_effective_at: string | null;
            /** Holding Snapshot Id */
            holding_snapshot_id: string | null;
            /** Holdings Age Days */
            holdings_age_days?: number | null;
            /**
             * Holdings Freshness
             * @default NO_DATA
             * @enum {string}
             */
            holdings_freshness: "FRESH" | "STALE" | "NO_DATA";
            /** Hurdle */
            hurdle: string | null;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            model_source: components["schemas"]["PortfolioRankModelSource"] | null;
            /** Portfolio Score */
            portfolio_score: string | null;
            /** Return Comparability Cohort */
            return_comparability_cohort?: string | null;
            risk: components["schemas"]["PortfolioRankScoreSnapshot"];
            score_contributions: components["schemas"]["PortfolioRankScoreContributions"];
            /**
             * Score Formula
             * @constant
             */
            score_formula: "LEGACY_IRR_FIRST_ALLOCATION_V1";
            /** Target Effective At */
            target_effective_at: string | null;
            /** Target Minus Current Gap */
            target_minus_current_gap: string | null;
            /** Target Revision Id */
            target_revision_id: string | null;
            /** Target Weight */
            target_weight: string | null;
            /** Valuation Uncertainty */
            valuation_uncertainty: string | null;
            /** Weighted Fair Value */
            weighted_fair_value: string | null;
        };
        /** PortfolioRankModelSource */
        PortfolioRankModelSource: {
            /** Accepted Output Status */
            accepted_output_status?: string | null;
            /** Accepted Reference Price */
            accepted_reference_price?: string | null;
            /** Accepted Reference Price Effective At */
            accepted_reference_price_effective_at?: string | null;
            /** Accepted Reference Price Observation Id */
            accepted_reference_price_observation_id?: string | null;
            /** Contract Status */
            contract_status: ("PASS" | "NOT_MAPPED" | "NO_CONTRACT" | "DATA_CHECK" | "HISTORICAL_ONLY") | null;
            /**
             * Currency Status
             * @enum {string}
             */
            currency_status: "DOCUMENTED" | "UNKNOWN";
            current_calculation?: components["schemas"]["FinancialModelCalculationOutputsRead"] | null;
            /** Effective At */
            effective_at: string | null;
            /**
             * Effective Time Status
             * @enum {string}
             */
            effective_time_status: "KNOWN" | "UNKNOWN";
            /** Listing Id */
            listing_id: string | null;
            /** Listing Ticker */
            listing_ticker: string | null;
            /** Listing Venue */
            listing_venue: string | null;
            /** Methodology Version */
            methodology_version: string | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Id */
            model_id: string | null;
            /** Model Key */
            model_key: string;
            /** Model Type */
            model_type: string | null;
            /**
             * Output Quality
             * @enum {string}
             */
            output_quality: "COMPLETE" | "PARTIAL" | "DATA_CHECK" | "UNAVAILABLE";
            /** Price Effective At */
            price_effective_at: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /** Price Status */
            price_status: ("FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN") | null;
            /**
             * Record Id
             * Format: uuid
             */
            record_id: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            return_methodology?: components["schemas"]["ReturnMethodologyRead"] | null;
            /**
             * Return Methodology Status
             * @default UNCLASSIFIED
             * @enum {string}
             */
            return_methodology_status: "CLASSIFIED" | "UNCLASSIFIED";
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /**
             * Share Price Basis Status
             * @default UNAVAILABLE
             * @enum {string}
             */
            share_price_basis_status: "CAPTURED" | "NOT_RETAINED" | "UNAVAILABLE";
            /** Source */
            source: string | null;
            /**
             * Source Kind
             * @enum {string}
             */
            source_kind: "NATIVE_MODEL_REVISION" | "IMPORTED_CURRENT_CONTRACT";
        };
        /** PortfolioRankScoreContributions */
        PortfolioRankScoreContributions: {
            /** Compounder Quality */
            compounder_quality: string | null;
            /** Durability 10Y */
            durability_10y: string | null;
            /** Execution */
            execution: string | null;
            /** Expected Irr */
            expected_irr: string | null;
            /** Negative Expected Excess Penalty */
            negative_expected_excess_penalty: string | null;
            /** Risk */
            risk: string | null;
            /** Target Underweight */
            target_underweight: string | null;
            /** Valuation Uncertainty Penalty */
            valuation_uncertainty_penalty: string | null;
        };
        /** PortfolioRankScoreSnapshot */
        PortfolioRankScoreSnapshot: {
            /** Assessment Id */
            assessment_id: string | null;
            /** Effective At */
            effective_at: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Score */
            score: string | null;
            /** Source */
            source: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ASSESSED" | "MISSING" | "UNAVAILABLE" | "INVALID" | "NOT_ASSESSED";
        };
        /** PortfolioRead */
        PortfolioRead: {
            /** Base Currency */
            base_currency: string;
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Demo */
            is_demo: boolean;
            /** Name */
            name: string;
        };
        /** PortfolioRiskAssessmentsRead */
        PortfolioRiskAssessmentsRead: {
            /** Current */
            current: components["schemas"]["RiskAssessmentRevisionRead"][];
            /** History */
            history: components["schemas"]["RiskAssessmentRevisionRead"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
        };
        /** PortfolioRiskRead */
        PortfolioRiskRead: {
            benchmark: components["schemas"]["RiskPoint"];
            concentration: components["schemas"]["RiskConcentration"];
            /** Expected Weeks */
            expected_weeks: number;
            /** Holdings */
            holdings: components["schemas"]["RiskPoint"][];
            /** Issues */
            issues: string[];
            /** Minimum Weeks */
            minimum_weeks: number;
            portfolio: components["schemas"]["RiskPoint"];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Risk Free Source Url */
            risk_free_source_url: string | null;
            /** Risk Free Weeks */
            risk_free_weeks: number;
            /**
             * Through
             * Format: date
             */
            through: string;
            /**
             * Window
             * @enum {string}
             */
            window: "6M" | "1Y" | "3Y";
        };
        /** PositionInput */
        "PositionInput-Input": {
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: (number | string) | null;
        };
        /** PositionInput */
        "PositionInput-Output": {
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string | null;
        };
        /** PreviewItem */
        PreviewItem: {
            /** Accepted Value */
            accepted_value: string;
            /** Comparable Period */
            comparable_period: string;
            /** Conclusion */
            conclusion: string;
            /** Driver */
            driver: string;
            /** Listing */
            listing: string;
            /** Passage */
            passage: string;
            /** Rationale */
            rationale: string;
            /** Revision */
            revision: number;
            /** Source */
            source: string;
        };
        /**
         * PriceHistoryAnalyticsRead
         * @description Price metrics and descriptive coverage over canonical daily observations.
         */
        PriceHistoryAnalyticsRead: {
            /** As Of */
            as_of: string | null;
            /** Correction State */
            correction_state: string | null;
            /** Daily Return */
            daily_return: string | null;
            /** Distinct Market Dates */
            distinct_market_dates?: number | null;
            /** Dma 20 */
            dma_20: string | null;
            /** Dma 200 */
            dma_200: string | null;
            /** Dma 50 */
            dma_50: string | null;
            /** Drawdown 52W */
            drawdown_52w: string | null;
            /** Duplicate Market Dates */
            duplicate_market_dates?: string[];
            /** First Market Date */
            first_market_date?: string | null;
            /** High 52W */
            high_52w: string | null;
            /** Input Issues */
            input_issues?: ("DUPLICATE_MARKET_DATE" | "MULTIPLE_SOURCE_STREAMS" | "LISTING_CURRENCY_MISMATCH" | "LISTING_CURRENCY_UNVERIFIED" | "ADJUSTMENT_BASIS_MISMATCH" | "ADJUSTMENT_BASIS_UNVERIFIED")[];
            /** Max Calendar Gap Days */
            max_calendar_gap_days?: number | null;
            /** Methodology Version */
            methodology_version: string;
            /** Observation Count */
            observation_count: number;
            /** Price Return 1M */
            price_return_1m: string | null;
            /** Price Return 3M */
            price_return_3m: string | null;
            /** Price Return 6M */
            price_return_6m: string | null;
            /** Realized Vol 20D */
            realized_vol_20d: string | null;
            scheduled_session_review?: components["schemas"]["ScheduledSessionReviewRead"] | null;
            /**
             * Session Coverage
             * @default NOT_ASSESSED
             * @constant
             */
            session_coverage: "NOT_ASSESSED";
            /** Source Streams */
            source_streams?: components["schemas"]["PriceHistorySourceStreamRead"][];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
            /** Trend State */
            trend_state: string | null;
        };
        /** PriceHistorySourceStreamRead */
        PriceHistorySourceStreamRead: {
            /** Adjustment Basis */
            adjustment_basis?: string | null;
            /** Currency */
            currency: string;
            /**
             * First Market Date
             * Format: date
             */
            first_market_date: string;
            /**
             * Last Market Date
             * Format: date
             */
            last_market_date: string;
            /** Observation Count */
            observation_count: number;
            /** Provider */
            provider: string;
            /** Provider Symbol */
            provider_symbol: string;
        };
        /** PriceObservationRead */
        PriceObservationRead: {
            /** Adjustment Basis */
            adjustment_basis: string;
            /** Currency */
            currency: string;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "PASS_VERIFIED_FALLBACK" | "UNSPECIFIED" | "INVALID";
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Market Date
             * Format: date-time
             */
            market_date: string;
            /** Native Close */
            native_close?: string | null;
            /** Observed At */
            observed_at: string | null;
            /**
             * Price Kind
             * @enum {string}
             */
            price_kind: "DAILY_CLOSE" | "CURRENT_QUOTE";
            /** Provider */
            provider: string;
            /** Provider Close */
            provider_close: string | null;
            /** Provider Currency */
            provider_currency: string | null;
            /** Provider Symbol */
            provider_symbol: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source Price Multiplier */
            source_price_multiplier: string;
            /** Source Ref */
            source_ref: string;
            /** Split Adjusted Close */
            split_adjusted_close: string | null;
            /** Total Return Close */
            total_return_close: string | null;
            /** Volume */
            volume: string | null;
        };
        /** PriceRegimeRead */
        PriceRegimeRead: {
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Correction State */
            correction_state: string | null;
            /**
             * Data Quality
             * @enum {string}
             */
            data_quality: "PASS" | "DATA_CHECK" | "UNSPECIFIED";
            /** Dma 20 */
            dma_20: string | null;
            /** Dma 200 */
            dma_200: string | null;
            /** Dma 50 */
            dma_50: string | null;
            /** Drawdown 52W */
            drawdown_52w: string | null;
            /** High 52W */
            high_52w: string | null;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Methodology Version */
            methodology_version: string;
            /** Provider Close */
            provider_close: string | null;
            /** Quality Reason */
            quality_reason: string | null;
            /** Realized Vol 20D */
            realized_vol_20d: string | null;
            /** Regime */
            regime: string | null;
            /** Return 1M */
            return_1m: string | null;
            /** Return 3M */
            return_3m: string | null;
            /** Return 6M */
            return_6m: string | null;
            /** Source Ref */
            source_ref: string;
            /** Split Adjusted Close */
            split_adjusted_close: string | null;
            /** Trend State */
            trend_state: string | null;
            /** Vs Dma 20 */
            vs_dma_20: string | null;
            /** Vs Dma 200 */
            vs_dma_200: string | null;
            /** Vs Dma 50 */
            vs_dma_50: string | null;
        };
        /** ProposalAllocationRead */
        ProposalAllocationRead: {
            /**
             * Accepted Revision Id
             * Format: uuid
             */
            accepted_revision_id: string;
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Current Weight */
            current_weight: string | null;
            /** Gap */
            gap: string | null;
            /**
             * Market Session
             * Format: date
             */
            market_session: string;
            pace: components["schemas"]["ExecutionPace"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /**
             * Proposal Id
             * Format: uuid
             */
            proposal_id: string;
            /** Reason */
            reason: string;
            /** Target Weight */
            target_weight: string | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** PublishInput */
        PublishInput: {
            /** Assessments */
            assessments: {
                [key: string]: unknown;
            }[];
            /** Digest */
            digest: string;
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
        };
        /** RankingCurrentRead */
        RankingCurrentRead: {
            definition: components["schemas"]["RankingDefinitionRead"];
            entry: components["schemas"]["RankingEntryRead"] | null;
            run: components["schemas"]["RankingRunRead"] | null;
        };
        /** RankingDefinitionRead */
        RankingDefinitionRead: {
            /**
             * Effective From
             * Format: date-time
             */
            effective_from: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            implementation_status: components["schemas"]["RankingImplementationStatus"];
            /** Methodology */
            methodology: string;
            /** Population Rule */
            population_rule: string;
            ranking_type: components["schemas"]["RankingType"];
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Required Inputs */
            required_inputs: string;
            /** Source Reference */
            source_reference: string;
            status: components["schemas"]["RankingDefinitionStatus"];
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /**
         * RankingDefinitionStatus
         * @enum {string}
         */
        RankingDefinitionStatus: "ACTIVE" | "RETIRED";
        /** RankingEntryRead */
        RankingEntryRead: {
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Input Snapshot */
            input_snapshot?: components["schemas"]["WatchlistRankInputSnapshot"] | components["schemas"]["PortfolioRankInputSnapshot"] | components["schemas"]["ResearchRankInputSnapshot"] | null;
            /** Position */
            position: number | null;
            /** Reason */
            reason: string;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            status: components["schemas"]["RankingEntryStatus"];
        };
        /**
         * RankingEntryStatus
         * @enum {string}
         */
        RankingEntryStatus: "RANKED" | "INPUTS_UNAVAILABLE" | "NOT_ELIGIBLE" | "EXCLUDED" | "NOT_MIGRATED" | "DATA_CHECK";
        /** RankingHistoryEntry */
        RankingHistoryEntry: {
            entry: components["schemas"]["RankingEntryRead"];
            run: components["schemas"]["RankingRunRead"];
        };
        /**
         * RankingImplementationStatus
         * @enum {string}
         */
        RankingImplementationStatus: "NOT_MIGRATED" | "PARTIAL" | "READY";
        /** RankingRunCreate */
        RankingRunCreate: {
            actor: components["schemas"]["Actor"];
            ranking_type: components["schemas"]["RankingType"];
            /** Reason */
            reason: string;
            /** Source */
            source?: string | null;
        };
        /** RankingRunDetailRead */
        RankingRunDetailRead: {
            /** Entries */
            entries: components["schemas"]["RankingRunEntryRead"][];
            run: components["schemas"]["RankingRunRead"];
        };
        /** RankingRunEntryRead */
        RankingRunEntryRead: {
            company: components["schemas"]["CompanyRead"];
            entry: components["schemas"]["RankingEntryRead"];
        };
        /** RankingRunRead */
        RankingRunRead: {
            actor: components["schemas"]["Actor"];
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Company Count */
            company_count: number;
            definition: components["schemas"]["RankingDefinitionRead"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Ranked Count */
            ranked_count: number;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source */
            source: string | null;
            status: components["schemas"]["RankingRunStatus"];
        };
        /**
         * RankingRunStatus
         * @enum {string}
         */
        RankingRunStatus: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
        /**
         * RankingType
         * @enum {string}
         */
        RankingType: "PORTFOLIO" | "WATCHLIST" | "RESEARCH";
        /** RecurringOperationJobRead */
        RecurringOperationJobRead: {
            /** Cadence Seconds */
            cadence_seconds: number;
            /** Failure Code */
            failure_code: string | null;
            /** Failure Message */
            failure_message: string | null;
            /**
             * Job Name
             * @enum {string}
             */
            job_name: "SEC_FUNDAMENTALS" | "SEC_FILINGS" | "FMP_CONSENSUS" | "SHEETS_DISCOVERY" | "RESEARCH_TRIGGER_SCAN" | "AGENT_WORK_FEED" | "DECISION_RECOMPUTE";
            /** Last Attempt At */
            last_attempt_at: string | null;
            /** Last Successful At */
            last_successful_at: string | null;
            /** Next Attempt At */
            next_attempt_at: string | null;
            /** Result */
            result: {
                [key: string]: unknown;
            };
            /**
             * Status
             * @enum {string}
             */
            status: "NOT_RUN" | "RUNNING" | "SUCCEEDED" | "PARTIAL" | "BLOCKED" | "FAILED" | "SKIPPED";
        };
        /** RecurringOperationsStatusRead */
        RecurringOperationsStatusRead: {
            /** Enabled */
            enabled: boolean;
            /** Fmp Consensus Ingestion Enabled */
            fmp_consensus_ingestion_enabled: boolean;
            /** Google Sheets Configured */
            google_sheets_configured: boolean;
            /** Google Sheets Credentials Available */
            google_sheets_credentials_available: boolean;
            /** Google Sheets Poll Seconds */
            google_sheets_poll_seconds: number;
            /** Jobs */
            jobs: components["schemas"]["RecurringOperationJobRead"][];
            /** Manual Operations Enabled */
            manual_operations_enabled: boolean;
            market_data: components["schemas"]["MarketRefreshStatusRead"];
            /** Observed At */
            observed_at?: string | null;
            /** Portfolio Workbook Credentials Available */
            portfolio_workbook_credentials_available: boolean;
            /** Portfolio Workbook Source Configured */
            portfolio_workbook_source_configured: boolean;
            /** Recent Runs */
            recent_runs?: components["schemas"]["PipelineRunRead"][];
            /** Sec User Agent Configured */
            sec_user_agent_configured: boolean;
            /** Workbook Sync Enabled */
            workbook_sync_enabled: boolean;
            /** Worker Last Seen At */
            worker_last_seen_at: string | null;
            /** Worker Started At */
            worker_started_at: string | null;
            /**
             * Worker State
             * @enum {string}
             */
            worker_state: "STARTING" | "RUNNING" | "FAILED" | "STALE" | "STOPPED" | "NOT_STARTED" | "DISABLED";
        };
        /** ReleaseImpact */
        ReleaseImpact: {
            /** Accepted */
            accepted: string;
            after: components["schemas"]["ReleaseValues"];
            before: components["schemas"]["ReleaseValues"];
            /** Currency */
            currency: string;
            /** Price Date */
            price_date: string | null;
            /** Price Id */
            price_id: string | null;
            /** Price Status */
            price_status: string;
            /** Replacement */
            replacement: string;
            /** Return Label */
            return_label: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
        };
        /** ReleaseRead */
        ReleaseRead: {
            /** Event Key */
            event_key: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Published At
             * Format: date
             */
            published_at: string;
            /** Source Url */
            source_url: string;
            /** Title */
            title: string;
        };
        /** ReleaseValues */
        ReleaseValues: {
            /** Base */
            base: string;
            /** Bear */
            bear: string;
            /** Bull */
            bull: string;
            /** Irr */
            irr: string | null;
            /** Weighted */
            weighted: string;
        };
        /** ReportedFundamentalCoverageRead */
        ReportedFundamentalCoverageRead: {
            /** Latest Period End */
            latest_period_end: string | null;
            metric: components["schemas"]["FundamentalMetric"];
            /** Observation Count */
            observation_count: number;
            statement: components["schemas"]["FundamentalStatement"];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "CONFLICT" | "DATA_CHECK" | "NOT_IMPORTED";
        };
        /** ReportedFundamentalDefinitionRead */
        ReportedFundamentalDefinitionRead: {
            /** Canonical Unit */
            canonical_unit: string;
            /** Description */
            description: string;
            /** Display Name */
            display_name: string;
            /**
             * Evidence Type
             * @enum {string}
             */
            evidence_type: "REPORTED_FACT" | "DERIVED_ANALYTIC";
            /** Metric */
            metric: string;
            statement: components["schemas"]["FundamentalStatement"] | null;
        };
        /** ReportedFundamentalObservationRead */
        ReportedFundamentalObservationRead: {
            /** Accession Number */
            accession_number: string | null;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Currency */
            currency: string | null;
            data_quality: components["schemas"]["FundamentalDataQuality"];
            /** Filed At */
            filed_at: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /** Form */
            form: string | null;
            /** Frame */
            frame: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            metric: components["schemas"]["FundamentalMetric"];
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /**
             * Period End
             * Format: date-time
             */
            period_end: string;
            /** Period Start */
            period_start: string | null;
            period_type: components["schemas"]["FundamentalPeriodType"];
            /** Provider Entity Id */
            provider_entity_id: string;
            /** Provider Id */
            provider_id: string;
            /** Quality Reason */
            quality_reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            revision_context: components["schemas"]["FundamentalRevisionContext"];
            /** Security Id */
            security_id: string | null;
            /** Source Concept */
            source_concept: string;
            /** Source Priority */
            source_priority: number;
            /** Source Record Id */
            source_record_id: string;
            /** Source Ref */
            source_ref: string;
            /** Source Taxonomy */
            source_taxonomy: string;
            /** Source Unit */
            source_unit: string;
            /** Source Url */
            source_url: string;
            statement: components["schemas"]["FundamentalStatement"];
            /** Supersedes Observation Id */
            supersedes_observation_id: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** ReportedFundamentalPeriodRead */
        ReportedFundamentalPeriodRead: {
            /** Currency */
            currency: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /** Identity Issue */
            identity_issue?: string | null;
            metric: components["schemas"]["FundamentalMetric"];
            /** Observations */
            observations: components["schemas"]["ReportedFundamentalObservationRead"][];
            /**
             * Period End
             * Format: date-time
             */
            period_end: string;
            /** Period Start */
            period_start: string | null;
            period_type: components["schemas"]["FundamentalPeriodType"];
            selected_observation: components["schemas"]["ReportedFundamentalObservationRead"] | null;
            /**
             * Selection Status
             * @enum {string}
             */
            selection_status: "AVAILABLE" | "CONFLICT" | "DATA_CHECK";
            statement: components["schemas"]["FundamentalStatement"];
            /** Unit */
            unit: string;
            /** Value */
            value: string | null;
        };
        /** ReportedValue */
        ReportedValue: {
            /** Metric */
            metric: string;
            /** Period */
            period: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
        };
        /** ResearchAgentAcknowledgmentContractV1 */
        ResearchAgentAcknowledgmentContractV1: {
            /** Actor Id */
            actor_id: string;
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /** Agent Run Id */
            agent_run_id: string;
            /** Blocker Code */
            blocker_code?: string | null;
            /**
             * Contract Type
             * @default ResearchAgentAcknowledgmentContractV1
             * @constant
             */
            contract_type: "ResearchAgentAcknowledgmentContractV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /**
             * Delivery Channel
             * @default API
             * @enum {string}
             */
            delivery_channel: "API" | "GOOGLE_SHEETS";
            /** External Update Id */
            external_update_id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Proposal Candidate Id */
            proposal_candidate_id?: string | null;
            /** Proposal Domain */
            proposal_domain?: ("MODEL" | "RESEARCH" | "THESIS" | "RISK") | null;
            /** Reason */
            reason?: string | null;
            /** Source Reference */
            source_reference?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ACKNOWLEDGED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "SOURCE_UNAVAILABLE" | "STALE_SOURCE" | "UNRESOLVED_REVIEW";
            /** Work Fingerprint */
            work_fingerprint: string;
            /** Work Key */
            work_key: string;
            /**
             * Work Type
             * @enum {string}
             */
            work_type: "TRIGGER" | "QUEUE_TASK" | "DATA_DOMAIN" | "PORTFOLIO_STATE";
        };
        /** ResearchAgentAcknowledgmentRead */
        ResearchAgentAcknowledgmentRead: {
            /** Actor Id */
            actor_id: string;
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /** Agent Run Id */
            agent_run_id: string;
            /** Blocker Code */
            blocker_code: string | null;
            /**
             * Delivery Channel
             * @enum {string}
             */
            delivery_channel: "API" | "GOOGLE_SHEETS";
            /**
             * Delivery Id
             * Format: uuid
             */
            delivery_id: string;
            /** External Update Id */
            external_update_id: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Proposal Candidate Id */
            proposal_candidate_id: string | null;
            /** Proposal Domain */
            proposal_domain: ("MODEL" | "RESEARCH" | "THESIS" | "RISK") | null;
            /** Proposal Status */
            proposal_status?: string | null;
            /** Reason */
            reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source Reference */
            source_reference: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ACKNOWLEDGED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "SOURCE_UNAVAILABLE" | "STALE_SOURCE" | "UNRESOLVED_REVIEW";
            /** Work Fingerprint */
            work_fingerprint: string;
            /** Work Key */
            work_key: string;
            /**
             * Work Type
             * @enum {string}
             */
            work_type: "TRIGGER" | "QUEUE_TASK" | "DATA_DOMAIN" | "PORTFOLIO_STATE";
        };
        /** ResearchAgentAcknowledgmentResult */
        ResearchAgentAcknowledgmentResult: {
            acknowledgment: components["schemas"]["ResearchAgentAcknowledgmentRead"];
            /**
             * Result
             * @enum {string}
             */
            result: "RECORDED" | "ALREADY_RECORDED";
        };
        /** ResearchAgentAcknowledgmentSyncRead */
        ResearchAgentAcknowledgmentSyncRead: {
            /** Blocked */
            blocked: number;
            /** Captured */
            captured: number;
            /**
             * Checked At
             * Format: date-time
             */
            checked_at: string;
            /** Invalid */
            invalid: number;
            /** Issues */
            issues: {
                [key: string]: unknown;
            }[];
            /** Replayed */
            replayed: number;
            /** Spreadsheet Title */
            spreadsheet_title: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "COMPLETE" | "PARTIAL" | "BLOCKED" | "FAILED";
            /**
             * Tab
             * @constant
             */
            tab: "Application Agent Work Acknowledgment Inbox";
        };
        /** ResearchAgentDeliveryFailure */
        ResearchAgentDeliveryFailure: {
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /** Attempt Id */
            attempt_id: string;
            /**
             * Channel
             * @enum {string}
             */
            channel: "API" | "GOOGLE_SHEETS";
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Reason */
            reason: string;
            /** Work Fingerprint */
            work_fingerprint: string;
            /** Work Key */
            work_key: string;
            /**
             * Work Type
             * @enum {string}
             */
            work_type: "TRIGGER" | "QUEUE_TASK" | "DATA_DOMAIN" | "PORTFOLIO_STATE";
        };
        /** ResearchAgentDeliveryFailureResult */
        ResearchAgentDeliveryFailureResult: {
            event: components["schemas"]["ResearchAgentWorkEventRead"];
            /**
             * Result
             * @enum {string}
             */
            result: "RECORDED" | "ALREADY_RECORDED";
        };
        /** ResearchAgentProposalStatusRead */
        ResearchAgentProposalStatusRead: {
            /** Accepted At */
            accepted_at: string | null;
            /** Accepted Revision Id */
            accepted_revision_id: string | null;
            /** Base Revision Id */
            base_revision_id: string | null;
            /** External Revision Id */
            external_revision_id: string | null;
            /** Issue */
            issue: string | null;
            /**
             * Last Observed At
             * Format: date-time
             */
            last_observed_at: string;
            /**
             * Proposal Candidate Id
             * Format: uuid
             */
            proposal_candidate_id: string;
            /**
             * Proposal Domain
             * @enum {string}
             */
            proposal_domain: "MODEL" | "RESEARCH" | "THESIS" | "RISK";
            /** Rejected At */
            rejected_at: string | null;
            /** Reviewer */
            reviewer: string | null;
            /** Reviewer Note */
            reviewer_note: string | null;
            /** Status */
            status: string;
        };
        /** ResearchAgentWorkContractV1 */
        ResearchAgentWorkContractV1: {
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /**
             * Contract Type
             * @default ResearchAgentWorkContractV1
             * @constant
             */
            contract_type: "ResearchAgentWorkContractV1";
            /**
             * Contract Version
             * @default 1.0.0
             * @constant
             */
            contract_version: "1.0.0";
            /** Items */
            items: components["schemas"]["ResearchAgentWorkItemRead"][];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "NO_WORK" | "BLOCKED" | "SOURCE_UNAVAILABLE";
            /** Status Reason */
            status_reason?: string | null;
        };
        /** ResearchAgentWorkEventRead */
        ResearchAgentWorkEventRead: {
            /**
             * Agent Role
             * @enum {string}
             */
            agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            /** Blocker Code */
            blocker_code: string | null;
            /**
             * Channel
             * @enum {string}
             */
            channel: "API" | "GOOGLE_SHEETS";
            /** Delivery Id */
            delivery_id: string | null;
            /**
             * Event Type
             * @enum {string}
             */
            event_type: "DELIVERY_SUCCEEDED" | "DELIVERY_FAILED" | "ACKNOWLEDGED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "SOURCE_UNAVAILABLE" | "STALE_SOURCE" | "UNRESOLVED_REVIEW";
            /** External Update Id */
            external_update_id: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Proposal Candidate Id */
            proposal_candidate_id: string | null;
            /** Proposal Domain */
            proposal_domain: ("MODEL" | "RESEARCH" | "THESIS" | "RISK") | null;
            /** Reason */
            reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Work Fingerprint */
            work_fingerprint: string;
            /** Work Key */
            work_key: string;
            /**
             * Work Type
             * @enum {string}
             */
            work_type: "TRIGGER" | "QUEUE_TASK" | "DATA_DOMAIN" | "PORTFOLIO_STATE";
        };
        /** ResearchAgentWorkItemRead */
        ResearchAgentWorkItemRead: {
            /** Current Reason */
            current_reason?: string | null;
            /**
             * Current Status
             * @default DELIVERED
             * @enum {string}
             */
            current_status: "DELIVERED" | "ACKNOWLEDGED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "SOURCE_UNAVAILABLE" | "STALE_SOURCE" | "UNRESOLVED_REVIEW";
            /**
             * Delivered At
             * Format: date-time
             */
            delivered_at: string;
            /**
             * Delivery Channel
             * @enum {string}
             */
            delivery_channel: "API" | "GOOGLE_SHEETS";
            /**
             * Delivery Id
             * Format: uuid
             */
            delivery_id: string;
            /** Payload */
            payload: {
                [key: string]: unknown;
            };
            /** Work Fingerprint */
            work_fingerprint: string;
            /** Work Key */
            work_key: string;
            /**
             * Work Type
             * @enum {string}
             */
            work_type: "TRIGGER" | "QUEUE_TASK" | "DATA_DOMAIN" | "PORTFOLIO_STATE";
        };
        /** ResearchAgentWorkRequest */
        ResearchAgentWorkRequest: {
            /** As Of */
            as_of?: string | null;
            /**
             * Limit
             * @default 50
             */
            limit: number;
            /**
             * Offset
             * @default 0
             */
            offset: number;
            /** Portfolio Id */
            portfolio_id?: string | null;
        };
        /** ResearchAssessmentInput */
        ResearchAssessmentInput: {
            assessment_type: components["schemas"]["ResearchAssessmentType"];
            /** @default UNASSESSED */
            confidence: components["schemas"]["ResearchConfidence"];
            /** Narrative */
            narrative?: string | null;
            /** @default AVAILABLE */
            status: components["schemas"]["ResearchAssessmentStatus"];
            /** Status Reason */
            status_reason?: string | null;
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** ResearchAssessmentRead */
        ResearchAssessmentRead: {
            assessment_type: components["schemas"]["ResearchAssessmentType"];
            confidence: components["schemas"]["ResearchConfidence"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Narrative */
            narrative: string | null;
            status: components["schemas"]["ResearchAssessmentStatus"];
            /** Status Reason */
            status_reason: string | null;
            /** Uncertainty */
            uncertainty: string | null;
        };
        /**
         * ResearchAssessmentStatus
         * @enum {string}
         */
        ResearchAssessmentStatus: "AVAILABLE" | "UNAVAILABLE" | "DATA_CHECK";
        /**
         * ResearchAssessmentType
         * @enum {string}
         */
        ResearchAssessmentType: "BUSINESS_OUTLOOK" | "COMPETITIVE_POSITION" | "KEY_RISKS";
        /**
         * ResearchConfidence
         * @enum {string}
         */
        ResearchConfidence: "HIGH" | "MEDIUM" | "LOW" | "UNASSESSED";
        /** ResearchEvidenceInput */
        ResearchEvidenceInput: {
            /** Excerpt */
            excerpt?: string | null;
            /** External Identifier */
            external_identifier?: string | null;
            /** Note */
            note?: string | null;
            /** Published At */
            published_at?: string | null;
            /** Source Document Id */
            source_document_id?: string | null;
            /** Source Name */
            source_name: string;
            /** Source Url */
            source_url?: string | null;
        };
        /** ResearchEvidenceRead */
        ResearchEvidenceRead: {
            /** Excerpt */
            excerpt: string | null;
            /** External Identifier */
            external_identifier: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Note */
            note: string | null;
            /** Published At */
            published_at: string | null;
            /** Source Document Id */
            source_document_id: string | null;
            /** Source Document Title */
            source_document_title: string | null;
            /** Source Name */
            source_name: string;
            /** Source Url */
            source_url: string | null;
        };
        /** ResearchForecastInput */
        ResearchForecastInput: {
            /** Availability Reason */
            availability_reason?: string | null;
            /** @default AVAILABLE */
            availability_status: components["schemas"]["ResearchObservationStatus"];
            /** @default UNASSESSED */
            confidence: components["schemas"]["ResearchConfidence"];
            /** Currency */
            currency?: string | null;
            /**
             * Fiscal Period
             * @enum {string}
             */
            fiscal_period: "FY" | "Q1" | "Q2" | "Q3" | "Q4";
            /** Fiscal Year */
            fiscal_year: number;
            metric: components["schemas"]["ResearchForecastMetric"];
            /** Period End */
            period_end?: string | null;
            period_type: components["schemas"]["ResearchPeriodType"];
            /** Rationale */
            rationale?: string | null;
            /** @default POINT */
            scenario: components["schemas"]["ResearchScenario"];
            /** Uncertainty */
            uncertainty?: string | null;
            /**
             * Unit
             * @enum {string}
             */
            unit: "currency" | "currency/share" | "shares";
            /** Value */
            value: (number | string) | null;
        };
        /**
         * ResearchForecastMetric
         * @enum {string}
         */
        ResearchForecastMetric: "REVENUE" | "EPS" | "EBIT" | "EBITDA" | "FREE_CASH_FLOW" | "DILUTED_SHARES";
        /** ResearchForecastRead */
        ResearchForecastRead: {
            /** Availability Reason */
            availability_reason: string | null;
            availability_status: components["schemas"]["ResearchObservationStatus"];
            confidence: components["schemas"]["ResearchConfidence"];
            /** Currency */
            currency: string | null;
            /** Fiscal Period */
            fiscal_period: string;
            /** Fiscal Year */
            fiscal_year: number;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            metric: components["schemas"]["ResearchForecastMetric"];
            /** Period End */
            period_end: string | null;
            period_type: components["schemas"]["ResearchPeriodType"];
            /** Rationale */
            rationale: string | null;
            scenario: components["schemas"]["ResearchScenario"];
            /** Uncertainty */
            uncertainty: string | null;
            /** Unit */
            unit: string;
            /** Value */
            value: string | null;
        };
        /**
         * ResearchObservationStatus
         * @enum {string}
         */
        ResearchObservationStatus: "AVAILABLE" | "UNAVAILABLE" | "DATA_CHECK";
        /**
         * ResearchPeriodType
         * @enum {string}
         */
        ResearchPeriodType: "ANNUAL" | "QUARTERLY";
        /** ResearchPublicationResult */
        ResearchPublicationResult: {
            /**
             * Result
             * @enum {string}
             */
            result: "PUBLISHED" | "ALREADY_PUBLISHED";
            revision: components["schemas"]["ResearchRevisionRead"];
        };
        /** ResearchQuestion */
        ResearchQuestion: {
            /** Base Id */
            base_id?: string | null;
            /** Base Version */
            base_version: number;
            /** Compare Models */
            compare_models?: boolean | null;
            /** Context */
            context: string;
            /** Conversation */
            conversation?: components["schemas"]["Exchange"][];
            /**
             * Document
             * @enum {string}
             */
            document: "Company thesis" | "Assessment review" | "Decision note" | "Model condition";
            /** Draft Version */
            draft_version: number;
            /** Limit */
            limit: number;
            /** Markdown */
            markdown: string;
            /**
             * Mode
             * @enum {string}
             */
            mode: "ask" | "suggest";
            /** Pending */
            pending?: components["schemas"]["StrategyEdit"][];
            /** Profile */
            profile?: ("auto" | "quick" | "standard" | "deep") | null;
            /** Question */
            question: string;
            /** Section */
            section: string;
            /** Stream Key */
            stream_key?: string | null;
        };
        /** ResearchQueueCompletionCreate */
        ResearchQueueCompletionCreate: {
            /** Completed By */
            completed_by: string;
            /** Completion Note */
            completion_note?: string | null;
            /** Condition Fingerprint */
            condition_fingerprint: string;
            trigger_classification?: components["schemas"]["ThesisWatchClassification"] | null;
        };
        /** ResearchQueueCompletionRead */
        ResearchQueueCompletionRead: {
            /**
             * Completed At
             * Format: date-time
             */
            completed_at: string;
            /** Completed By */
            completed_by: string;
            /** Completion Note */
            completion_note: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            task: components["schemas"]["ResearchQueueTask"];
            trigger_classification?: components["schemas"]["ThesisWatchClassification"] | null;
        };
        /** ResearchQueueCompletionResult */
        ResearchQueueCompletionResult: {
            /**
             * Result
             * @enum {string}
             */
            result: "COMPLETED" | "ALREADY_COMPLETED";
            task: components["schemas"]["ResearchQueueTask"];
        };
        /** ResearchQueueCounts */
        ResearchQueueCounts: {
            /** Candidate */
            candidate: number;
            /** Complete */
            complete: number;
            /** Open */
            open: number;
            /** Portfolio */
            portfolio: number;
            /** Watchlist */
            watchlist: number;
        };
        /** ResearchQueueRead */
        ResearchQueueRead: {
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            counts: components["schemas"]["ResearchQueueCounts"];
            /** Tasks */
            tasks: components["schemas"]["ResearchQueueTask"][];
        };
        /** ResearchQueueSource */
        ResearchQueueSource: {
            /** Effective At */
            effective_at?: string | null;
            /** Published At */
            published_at?: string | null;
            /** Recorded At */
            recorded_at?: string | null;
            /** Source Record Id */
            source_record_id: string;
            /** Source Type */
            source_type: string;
            /** Source Url */
            source_url?: string | null;
            /** Title */
            title: string;
        };
        /** ResearchQueueTask */
        ResearchQueueTask: {
            company: components["schemas"]["CompanyRead"];
            /** Completed At */
            completed_at?: string | null;
            /** Completed By */
            completed_by?: string | null;
            /** Completion Note */
            completion_note?: string | null;
            /** Condition Fingerprint */
            condition_fingerprint: string;
            /** Due At */
            due_at?: string | null;
            /** Judgment Required */
            judgment_required: boolean;
            /** Lifecycle Priority */
            lifecycle_priority: number;
            /**
             * Owner Workflow
             * @enum {string}
             */
            owner_workflow: "LOCAL_ANALYST" | "RESEARCH_AGENT" | "DATA_REVIEW";
            /** Reason */
            reason: string;
            /** Research Rank Position */
            research_rank_position?: number | null;
            /** Source Effective At */
            source_effective_at?: string | null;
            /** Source Published At */
            source_published_at?: string | null;
            /** Source Recorded At */
            source_recorded_at?: string | null;
            /** Sources */
            sources: components["schemas"]["ResearchQueueSource"][];
            /**
             * Status
             * @default OPEN
             * @enum {string}
             */
            status: "OPEN" | "COMPLETE";
            /** Task Id */
            task_id: string;
            task_type: components["schemas"]["ResearchQueueTaskType"];
            /** Title */
            title: string;
            trigger_classification?: components["schemas"]["ThesisWatchClassification"] | null;
            /** Trigger Rule */
            trigger_rule: string;
        };
        /**
         * ResearchQueueTaskType
         * @enum {string}
         */
        ResearchQueueTaskType: "CANDIDATE_STAGE" | "THESIS_REVIEW" | "THESIS_QUESTION" | "MATERIAL_EVIDENCE" | "RESEARCH_TRIGGER" | "MODEL_REUNDERWRITE" | "MODEL_INTEGRITY" | "WATCHLIST_READINESS" | "STRUCTURAL_RISK";
        /** ResearchRankInputSnapshot */
        ResearchRankInputSnapshot: {
            /** Bucket Source Ref */
            bucket_source_ref: string | null;
            /** Candidate Tier */
            candidate_tier: ("HIGH" | "LOW") | null;
            /** Context Note */
            context_note: string;
            /**
             * Context Version
             * @constant
             */
            context_version: "research-rank-inputs-v1";
            /**
             * Input Quality
             * @enum {string}
             */
            input_quality: "AVAILABLE" | "MISSING" | "DATA_CHECK";
            /** Legacy Default Priority Seed */
            legacy_default_priority_seed: string | null;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Priority Seed */
            priority_seed: string | null;
            /** Priority Seed Source Ref */
            priority_seed_source_ref: string | null;
            /** Sort Key */
            sort_key: string | null;
            /** Source Digest */
            source_digest: string | null;
            /** Used Legacy Default */
            used_legacy_default: boolean;
        };
        /** ResearchResponse */
        ResearchResponse: {
            agent?: components["schemas"]["AgentReceipt"] | null;
            /** Base Id */
            base_id: string | null;
            /** Base Version */
            base_version: number;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Comparisons */
            comparisons?: components["schemas"]["PaperVariant"][] | null;
            /** Document */
            document: string;
            /** Draft Version */
            draft_version: number;
            /** Edits */
            edits: components["schemas"]["StrategyEdit"][];
            /** Reply */
            reply: string;
            /** Section */
            section: string;
        };
        /**
         * ResearchRevisionPublishContract
         * @description Portable v1 publication contract for the external company research workflow.
         */
        ResearchRevisionPublishContract: {
            /** Assessments */
            assessments?: components["schemas"]["ResearchAssessmentInput"][];
            /** Author Id */
            author_id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Contract Type
             * @constant
             */
            contract_type: "ResearchRevisionContractV1";
            /**
             * Contract Version
             * @enum {string}
             */
            contract_version: "1.0.0" | "1.1.0" | "1.2.0";
            earnings_review?: components["schemas"]["EarningsAssessment-Input"] | null;
            /** Evidence */
            evidence?: components["schemas"]["ResearchEvidenceInput"][];
            /** External Revision Id */
            external_revision_id: string;
            /** Forecasts */
            forecasts?: components["schemas"]["ResearchForecastInput"][];
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Rationale */
            rationale: string;
            /** Security Id */
            security_id?: string | null;
            /** Source Id */
            source_id: string;
            /** Source Reference */
            source_reference: string;
            /** @default PUBLISHED */
            status: components["schemas"]["ResearchRevisionStatus"];
            /** Stream Key */
            stream_key: string;
            /** Supersedes Revision Id */
            supersedes_revision_id?: string | null;
            /** Trigger References */
            trigger_references?: components["schemas"]["ResearchTriggerReferenceInput"][];
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /** ResearchRevisionRead */
        ResearchRevisionRead: {
            /** Assessments */
            assessments: components["schemas"]["ResearchAssessmentRead"][];
            /** Author Id */
            author_id: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string;
            earnings_review?: components["schemas"]["EarningsAssessment-Output"] | null;
            /** Evidence */
            evidence: components["schemas"]["ResearchEvidenceRead"][];
            /** External Revision Id */
            external_revision_id: string;
            /** Forecasts */
            forecasts: components["schemas"]["ResearchForecastRead"][];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Observed At
             * Format: date-time
             */
            observed_at: string;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Security Id */
            security_id: string | null;
            /** Source Id */
            source_id: string;
            /** Source Reference */
            source_reference: string;
            status: components["schemas"]["ResearchRevisionStatus"];
            /** Stream Key */
            stream_key: string;
            /** Supersedes Revision Id */
            supersedes_revision_id: string | null;
            /** Trigger References */
            trigger_references?: components["schemas"]["ResearchTriggerReferenceRead"][];
            /** Uncertainty */
            uncertainty: string | null;
        };
        /**
         * ResearchRevisionStatus
         * @enum {string}
         */
        ResearchRevisionStatus: "PUBLISHED" | "WITHDRAWN";
        /**
         * ResearchScenario
         * @enum {string}
         */
        ResearchScenario: "POINT" | "BEAR" | "BASE" | "BULL";
        /** ResearchStreamRead */
        ResearchStreamRead: {
            current_revision: components["schemas"]["ResearchRevisionRead"];
            /** History */
            history: components["schemas"]["ResearchRevisionRead"][];
            /** Stream Key */
            stream_key: string;
        };
        /** ResearchTriggerContextRead */
        ResearchTriggerContextRead: {
            /** Accepted Publications */
            accepted_publications: components["schemas"]["ResearchTriggerPublicationRead"][];
            /**
             * Context As Of
             * Format: date-time
             */
            context_as_of: string;
            /** Listings */
            listings: components["schemas"]["ListingRead"][];
            /** Models */
            models: components["schemas"]["ResearchTriggerModelContextRead"][];
            research: components["schemas"]["CompanyResearchRead"];
            /** Securities */
            securities: components["schemas"]["SecurityRead"][];
            thesis: components["schemas"]["CompanyInvestmentThesisRead"];
            trigger: components["schemas"]["ResearchTriggerRead"];
        };
        /** ResearchTriggerModelContextRead */
        ResearchTriggerModelContextRead: {
            actor: components["schemas"]["Actor"];
            /**
             * Current Revision Id
             * Format: uuid
             */
            current_revision_id: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Methodology Version */
            methodology_version: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            model_type: components["schemas"]["FinancialModelType"];
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Source */
            source: string | null;
            /** Supporting Evidence */
            supporting_evidence: components["schemas"]["FinancialModelEvidenceRead"][];
            valuation_listing: components["schemas"]["ListingRead"];
        };
        /** ResearchTriggerPublicationRead */
        ResearchTriggerPublicationRead: {
            classification: components["schemas"]["ThesisWatchClassification"];
            /** Classification Rationale */
            classification_rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /**
             * Revision Type
             * @enum {string}
             */
            revision_type: "RESEARCH" | "THESIS";
        };
        /** ResearchTriggerRead */
        ResearchTriggerRead: {
            company: components["schemas"]["CompanyRead"];
            /**
             * Detected At
             * Format: date-time
             */
            detected_at: string;
            /** Effective At */
            effective_at: string | null;
            /** Event Key */
            event_key: string;
            /** Fingerprint */
            fingerprint: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Processing State
             * @enum {string}
             */
            processing_state: "OPEN" | "REVIEWED" | "SUPERSEDED" | "STALE";
            /** Queue Condition Fingerprint */
            queue_condition_fingerprint: string | null;
            /** Queue Task Id */
            queue_task_id: string | null;
            /** Reason */
            reason: string;
            /** Source Domain */
            source_domain: string;
            /** Source Observed At */
            source_observed_at: string | null;
            /** Source Record Id */
            source_record_id: string;
            /**
             * Source Recorded At
             * Format: date-time
             */
            source_recorded_at: string;
            /** Source Reference */
            source_reference: string | null;
            /** Source Snapshot */
            source_snapshot: {
                [key: string]: unknown;
            };
            /** Title */
            title: string;
            trigger_type: components["schemas"]["ResearchTriggerType"];
            /** Version */
            version: number;
        };
        /** ResearchTriggerReadResult */
        ResearchTriggerReadResult: {
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Triggers */
            triggers: components["schemas"]["ResearchTriggerRead"][];
        };
        /** ResearchTriggerReferenceInput */
        ResearchTriggerReferenceInput: {
            classification: components["schemas"]["ThesisWatchClassification"];
            /** Classification Rationale */
            classification_rationale: string;
            /**
             * Trigger Id
             * Format: uuid
             */
            trigger_id: string;
        };
        /** ResearchTriggerReferenceRead */
        ResearchTriggerReferenceRead: {
            classification: components["schemas"]["ThesisWatchClassification"];
            /** Classification Rationale */
            classification_rationale: string;
            /**
             * Detected At
             * Format: date-time
             */
            detected_at: string;
            /** Effective At */
            effective_at: string | null;
            /** Event Key */
            event_key: string;
            /** Source Observed At */
            source_observed_at: string | null;
            /**
             * Source Recorded At
             * Format: date-time
             */
            source_recorded_at: string;
            /** Source Reference */
            source_reference: string | null;
            /** Title */
            title: string;
            /**
             * Trigger Id
             * Format: uuid
             */
            trigger_id: string;
            trigger_type: components["schemas"]["ResearchTriggerType"];
        };
        /** ResearchTriggerRefreshResult */
        ResearchTriggerRefreshResult: {
            /**
             * As Of
             * Format: date-time
             */
            as_of: string;
            /** Created */
            created: number;
            /** Examined */
            examined: number;
            /** Lookback Days */
            lookback_days: number;
            /** Replayed */
            replayed: number;
            /** Triggers */
            triggers: components["schemas"]["ResearchTriggerRead"][];
        };
        /**
         * ResearchTriggerType
         * @enum {string}
         */
        ResearchTriggerType: "NEW_FILING" | "MODEL_REVISION" | "EXPECTED_IRR_CHANGE" | "CONSENSUS_REVISION" | "REPORTED_FACT_CORRECTION" | "THESIS_EVIDENCE_LINKED" | "RISK_ASSESSMENT";
        /** ResidualIncomeBase */
        "ResidualIncomeBase-Input": {
            /** Current Book Value Per Share */
            current_book_value_per_share: number | string;
            /** Payout Ratio */
            payout_ratio: number | string;
        };
        /** ResidualIncomeBase */
        "ResidualIncomeBase-Output": {
            /** Current Book Value Per Share */
            current_book_value_per_share: string;
            /** Payout Ratio */
            payout_ratio: string;
        };
        /** ResidualIncomeCalculationPreviewRead */
        ResidualIncomeCalculationPreviewRead: {
            /** Base Revision Id */
            base_revision_id: string | null;
            /** Current Revision Id */
            current_revision_id: string | null;
            /** Current Revision Number */
            current_revision_number: number | null;
            /** Model Currency */
            model_currency: string;
            /** Model Id */
            model_id: string | null;
            outputs: components["schemas"]["FinancialModelCalculationOutputsRead"];
            /** Projections */
            projections: components["schemas"]["ResidualIncomeProjectionRead"][];
        };
        /** ResidualIncomeInitialPreviewCreate */
        ResidualIncomeInitialPreviewCreate: {
            base: components["schemas"]["ResidualIncomeBase-Input"];
            /** Model Currency */
            model_currency: string;
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Input"][];
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** ResidualIncomeInput */
        "ResidualIncomeInput-Input": {
            base: components["schemas"]["ResidualIncomeBase-Input"];
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Input"][];
        };
        /** ResidualIncomeInput */
        "ResidualIncomeInput-Output": {
            base: components["schemas"]["ResidualIncomeBase-Output"];
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Output"][];
        };
        /** ResidualIncomeModelCreate */
        ResidualIncomeModelCreate: {
            initial_revision: components["schemas"]["ResidualIncomeRevisionCreate"];
            /** Model Currency */
            model_currency: string;
            /** Model Name */
            model_name: string;
            /** Source Model Key */
            source_model_key?: string | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
        };
        /** ResidualIncomeProjectionRead */
        ResidualIncomeProjectionRead: {
            /** Beginning Book Value Per Share */
            beginning_book_value_per_share: string;
            /** Dividend Per Share */
            dividend_per_share: string;
            /** Ending Book Value Per Share */
            ending_book_value_per_share: string;
            /** Forecast Year */
            forecast_year: number;
            /** Net Income Per Share */
            net_income_per_share: string;
            /** Present Value Residual Income */
            present_value_residual_income: string;
            /** Residual Income Per Share */
            residual_income_per_share: string;
            /** Return On Equity */
            return_on_equity: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Terminal Value Per Share */
            terminal_value_per_share: string | null;
        };
        /** ResidualIncomeRevisionCreate */
        ResidualIncomeRevisionCreate: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["ResidualIncomeBase-Input"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Input"][];
            /** Source */
            source?: string | null;
            /** Source Revision Id */
            source_revision_id?: string | null;
        };
        /** ResidualIncomeRevisionPreviewCreate */
        ResidualIncomeRevisionPreviewCreate: {
            base: components["schemas"]["ResidualIncomeBase-Input"];
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Input"][];
        };
        /** ResidualIncomeRevisionRead */
        ResidualIncomeRevisionRead: {
            actor: components["schemas"]["Actor"];
            base: components["schemas"]["ResidualIncomeBase-Output"];
            /** Base Revision Id */
            base_revision_id: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Methodology Version */
            methodology_version: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            outputs: components["schemas"]["FinancialModelOutputsRead-Output"];
            /** Projections */
            projections: components["schemas"]["ResidualIncomeProjectionRead"][];
            /** Proposal Author Id */
            proposal_author_id?: string | null;
            /** Proposal Authored At */
            proposal_authored_at?: string | null;
            /** Proposal Source Reference */
            proposal_source_reference?: string | null;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["ResidualIncomeScenarioInput-Output"][];
            /** Source */
            source: string | null;
            /** Source Revision Id */
            source_revision_id: string | null;
            /** Supporting Evidence */
            supporting_evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
        };
        /** ResidualIncomeScenarioInput */
        "ResidualIncomeScenarioInput-Input": {
            /** Cost Of Equity */
            cost_of_equity: number | string;
            /** Mature Roe */
            mature_roe: number | string;
            /** Probability */
            probability: number | string;
            /** Rationale */
            rationale: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Starting Roe */
            starting_roe: number | string;
            /** Terminal Growth */
            terminal_growth: number | string;
        };
        /** ResidualIncomeScenarioInput */
        "ResidualIncomeScenarioInput-Output": {
            /** Cost Of Equity */
            cost_of_equity: string;
            /** Mature Roe */
            mature_roe: string;
            /** Probability */
            probability: string;
            /** Rationale */
            rationale: string;
            scenario: components["schemas"]["DcfScenario"];
            /** Starting Roe */
            starting_roe: string;
            /** Terminal Growth */
            terminal_growth: string;
        };
        /** RetainedAssumptions */
        RetainedAssumptions: {
            /** Next Check */
            next_check: string;
            /** Reasoning */
            reasoning: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Version */
            version: number;
        };
        /** ReturnComparabilityRuleRead */
        ReturnComparabilityRuleRead: {
            /** Left Methodology */
            left_methodology: string;
            /** Rationale */
            rationale: string;
            /** Right Methodology */
            right_methodology: string;
            /**
             * Status
             * @enum {string}
             */
            status: "DIRECT" | "CONDITIONAL_EQUITY" | "NOT_COMPARABLE_PERSPECTIVE" | "NOT_COMPARABLE_METHOD" | "NOT_COMPARABLE_VERSION" | "UNKNOWN_METHOD";
        };
        /** ReturnHurdleCashFlowRead */
        ReturnHurdleCashFlowRead: {
            /** Annual Cash Flow Per Share */
            annual_cash_flow_per_share: string;
            /** Forecast Year */
            forecast_year: number;
            /** Terminal Cash Flow Per Share */
            terminal_cash_flow_per_share: string;
        };
        /** ReturnHurdleContributionsRead */
        ReturnHurdleContributionsRead: {
            /** Annual Cash Flow Pv Per Share */
            annual_cash_flow_pv_per_share: string;
            /** Opening Balance Sheet Per Share */
            opening_balance_sheet_per_share: string;
            /** Terminal Pv Per Share */
            terminal_pv_per_share: string;
        };
        /** ReturnHurdleRead */
        ReturnHurdleRead: {
            /** Accepted Hurdle */
            accepted_hurdle: string;
            /**
             * Calculated At
             * Format: date-time
             */
            calculated_at: string;
            /**
             * Calculation Version
             * @constant
             */
            calculation_version: "native-return-hurdle-v1";
            /** Cash Flows */
            cash_flows: components["schemas"]["ReturnHurdleCashFlowRead"][];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            contributions: components["schemas"]["ReturnHurdleContributionsRead"] | null;
            /** Current Expected Irr */
            current_expected_irr: string | null;
            /** Current Price */
            current_price: string | null;
            /** Current Price Gap To Required */
            current_price_gap_to_required: string | null;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Hypothetical Entry Price */
            hypothetical_entry_price: string | null;
            /** Hypothetical Expected Irr */
            hypothetical_expected_irr: string | null;
            /**
             * Hypothetical Status
             * @enum {string}
             */
            hypothetical_status: "NOT_REQUESTED" | "AVAILABLE" | "UNAVAILABLE";
            /** Hypothetical Unavailable Reason */
            hypothetical_unavailable_reason: string | null;
            market_price: components["schemas"]["ExpectedReturnMarketPriceRead"];
            /** Methodology Version */
            methodology_version: string;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            model_type: components["schemas"]["FinancialModelType"];
            /** Reconciled Irr */
            reconciled_irr: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Required Return */
            required_return: string;
            return_methodology: components["schemas"]["ReturnMethodologyRead"];
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["ReturnHurdleScenarioRead"][];
            /** Source */
            source: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "UNAVAILABLE";
            /** Ticker */
            ticker: string;
            /** Unavailable Reason */
            unavailable_reason: string | null;
            /**
             * Valuation Listing Id
             * Format: uuid
             */
            valuation_listing_id: string;
            /** Venue */
            venue: string;
            /** Weighted Entry Price */
            weighted_entry_price: string | null;
        };
        /** ReturnHurdleScenarioRead */
        ReturnHurdleScenarioRead: {
            /** Probability */
            probability: string;
            /** Required Entry Price */
            required_entry_price: string | null;
            scenario: components["schemas"]["DcfScenario"];
            /**
             * Status
             * @enum {string}
             */
            status: "AVAILABLE" | "UNAVAILABLE";
            /** Unavailable Reason */
            unavailable_reason: string | null;
        };
        /** ReturnMethodologiesRead */
        ReturnMethodologiesRead: {
            /** Currency Policy */
            currency_policy: string;
            /** Definitions */
            definitions: components["schemas"]["ReturnMethodologyRead"][];
            /** Rules */
            rules: components["schemas"]["ReturnComparabilityRuleRead"][];
        };
        /** ReturnMethodologyRead */
        ReturnMethodologyRead: {
            /** Cash Flow Basis */
            cash_flow_basis: string;
            /** Code */
            code: string;
            /** Comparability Group */
            comparability_group: string;
            /**
             * Cross Method Policy
             * @enum {string}
             */
            cross_method_policy: "SAME_METHOD_ONLY" | "CONDITIONAL_EQUITY_CROSS_METHOD";
            /**
             * Effective From
             * Format: date-time
             */
            effective_from: string;
            /** Entry Value Basis */
            entry_value_basis: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Limitation */
            limitation: string;
            /**
             * Perspective
             * @enum {string}
             */
            perspective: "ENTERPRISE" | "EQUITY";
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Share Price Basis */
            share_price_basis: string;
            /** Title */
            title: string;
            /** Version */
            version: number;
        };
        /** Review */
        Review: {
            /** Assessment Id */
            assessment_id?: string | null;
            /**
             * Assumption Review Available
             * @default false
             */
            assumption_review_available: boolean;
            /** Company */
            company: string;
            /** Company Id */
            company_id: string | null;
            /** Comparison */
            comparison?: string | null;
            /** Comparison Price Date */
            comparison_price_date?: string | null;
            /**
             * Crosses Hurdle
             * @default false
             */
            crosses_hurdle: boolean;
            /** Current Revision Id */
            current_revision_id?: string | null;
            /** Decision Note */
            decision_note?: string | null;
            /**
             * Historical Booking Review
             * @default false
             */
            historical_booking_review: boolean;
            /** Impact Bps */
            impact_bps?: string | null;
            /** Irr After */
            irr_after?: string | null;
            /** Irr Before */
            irr_before?: string | null;
            /** Listing */
            listing: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Model Id */
            model_id?: string | null;
            /**
             * Outcome
             * @default Awaiting assessment
             */
            outcome: string;
            /** Passage */
            passage?: string | null;
            /** Period */
            period?: string | null;
            /** Price Status */
            price_status?: string | null;
            /** Proposal Id */
            proposal_id?: string | null;
            /** Published At */
            published_at?: string | null;
            /** Rationale */
            rationale?: string | null;
            /**
             * Release Check Available
             * @default false
             */
            release_check_available: boolean;
            /** Reopen On */
            reopen_on?: string | null;
            /** Reopen Trigger */
            reopen_trigger?: string | null;
            retention?: components["schemas"]["RetainedAssumptions"] | null;
            /** Return Label */
            return_label?: string | null;
            /** Reviewed At */
            reviewed_at?: string | null;
            /** Reviewed Revision Id */
            reviewed_revision_id?: string | null;
            /** Revision Number */
            revision_number: number | null;
            /** Title */
            title: string;
            /** Url */
            url?: string | null;
        };
        /** ReviewCommand */
        ReviewCommand: {
            /**
             * Action
             * @enum {string}
             */
            action: "ask" | "suggest" | "edit" | "restore" | "undo" | "redo" | "undo_agent" | "reset" | "propose" | "retain" | "link_year";
            /** Brief Id */
            brief_id?: string | null;
            /** Changes */
            changes?: {
                [key: string]: number | string;
            };
            /** Focus */
            focus?: string[];
            /** Mandate Version */
            mandate_version?: number | null;
            /**
             * Message
             * @default
             */
            message: string;
            note?: components["schemas"]["ReviewNote"] | null;
            /** Price Id */
            price_id?: string | null;
            /** Profile */
            profile?: ("auto" | "quick" | "standard" | "deep") | null;
            /** Restore Version */
            restore_version?: number | null;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Strategy Reason */
            strategy_reason?: string | null;
            /** Version */
            version: number;
            view?: components["schemas"]["ReviewView"] | null;
            year_one?: components["schemas"]["ForecastYearLink"] | null;
            /** Year One Recorded At */
            year_one_recorded_at?: string | null;
        };
        /** ReviewContext */
        ReviewContext: {
            /** Annual */
            annual: components["schemas"]["ReviewYear"][];
            brief?: components["schemas"]["InvestmentThesisRevisionRead"] | null;
            /** Case Inputs */
            case_inputs?: {
                [key: string]: components["schemas"]["CaseInputs"];
            };
            /** Conditions */
            conditions: string[];
            /** Driver */
            driver: string;
            /** Evidence */
            evidence?: components["schemas"]["FinancialModelEvidenceRead"][];
            period_evidence?: components["schemas"]["PeriodEvidence"] | null;
            /** Rationale */
            rationale: string;
            /** Scenarios */
            scenarios: {
                [key: string]: string;
            };
            year_one?: components["schemas"]["YearMapping"] | null;
            year_one_revenue?: components["schemas"]["YearOneRevenue"] | null;
        };
        /** ReviewHistory */
        ReviewHistory: {
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Threads */
            threads: components["schemas"]["ReviewThread"][];
        };
        /** ReviewNote */
        ReviewNote: {
            /** Counterargument */
            counterargument: string;
            /** Falsifier */
            falsifier: string;
            /** Next Check */
            next_check: string;
            /** Reasoning */
            reasoning: string;
        };
        /** @enum {string} */
        ReviewState: "Awaiting assessment" | "In review" | "Accepted" | "Rejected" | "Keep" | "Revisit" | "More evidence needed" | "Reviewed" | "No publication";
        /** @enum {string} */
        ReviewStatus: "QUEUED" | "RUNNING" | "COMPLETE" | "FAILED" | "SUPERSEDED";
        /** ReviewStep */
        ReviewStep: {
            /** Action */
            action: string;
            /** Changes */
            changes: {
                [key: string]: string;
            };
            /** Decided At */
            decided_at: string | null;
            /** Decision */
            decision: string | null;
            /** Decision Note */
            decision_note: string | null;
            /** Mandate Version */
            mandate_version?: number | null;
            /** Message */
            message: string;
            note: components["schemas"]["ReviewNote"] | null;
            /** Previous */
            previous: {
                [key: string]: string;
            };
            /** Proposal Id */
            proposal_id: string | null;
            /** Quote */
            quote: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision */
            revision: number;
            /** Strategy Reason */
            strategy_reason?: string | null;
            /** Version */
            version: number;
            year_one?: components["schemas"]["YearOne"] | null;
        };
        /** ReviewThread */
        ReviewThread: {
            /**
             * Assessment Id
             * Format: uuid
             */
            assessment_id: string;
            /** Company */
            company: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /** Driver */
            driver: string;
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Period */
            period: string;
            /** Source */
            source: string;
            /** Steps */
            steps: components["schemas"]["ReviewStep"][];
        };
        /** @enum {string} */
        ReviewTrigger: "MANUAL" | "INPUT_CHANGE";
        /** ReviewTurn */
        ReviewTurn: {
            /**
             * Action
             * @enum {string}
             */
            action: "ask" | "suggest" | "edit" | "restore" | "undo" | "redo" | "undo_agent" | "reset" | "propose" | "retain" | "link_year";
            agent?: components["schemas"]["AgentReceipt"] | null;
            /** Changes */
            changes: {
                [key: string]: string;
            };
            /**
             * Created At
             * Format: date-time
             */
            created_at: string;
            /** Draft */
            draft: {
                [key: string]: string;
            };
            /** Focus */
            focus: string[];
            impact: components["schemas"]["ModelImpact"];
            /** Mandate Version */
            mandate_version?: number | null;
            /** Message */
            message: string;
            note: components["schemas"]["ReviewNote"] | null;
            /** Previous */
            previous: {
                [key: string]: string;
            };
            /** Proposal Id */
            proposal_id: string | null;
            /** Quote */
            quote: string | null;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
            /** Strategy Reason */
            strategy_reason?: string | null;
            /** Version */
            version: number;
            view?: components["schemas"]["ReviewView"] | null;
            year_one?: components["schemas"]["YearOne"] | null;
        };
        /** @enum {string} */
        ReviewUrgency: "HIGH" | "STANDARD" | "WATCH";
        /** ReviewView */
        ReviewView: {
            /**
             * Driver
             * @enum {string}
             */
            driver: "revenue_growth" | "ebit_margin" | "tax_rate" | "da_to_revenue" | "capex_to_revenue" | "nwc_to_revenue" | "discount_rate";
            /**
             * Scenario
             * @enum {string}
             */
            scenario: "BEAR" | "BASE" | "BULL";
        };
        /** ReviewWorkspace */
        ReviewWorkspace: {
            /** Accepted */
            accepted: {
                [key: string]: string;
            };
            /** Agent Available */
            agent_available: boolean;
            /**
             * Assessment Id
             * Format: uuid
             */
            assessment_id: string;
            /** Blocked */
            blocked: boolean;
            /** Can Redo */
            can_redo: boolean;
            /** Can Undo */
            can_undo: boolean;
            context: components["schemas"]["ReviewContext"];
            /** Draft */
            draft: {
                [key: string]: string;
            };
            /** History */
            history: components["schemas"]["ReviewTurn"][];
            impact: components["schemas"]["ModelImpact"];
            mandate?: components["schemas"]["MandateRevision"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
        };
        /** ReviewYear */
        ReviewYear: {
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /** Ratios */
            ratios: {
                [key: string]: string;
            };
        };
        /** RevisionRead */
        RevisionRead: {
            /** Draft */
            draft: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"] | components["schemas"]["HistoricBooking-Output"] | components["schemas"]["ExportBooking-Output"];
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Revision */
            revision: number;
        };
        /** RiskAssessmentEvidenceRead */
        RiskAssessmentEvidenceRead: {
            /** Excerpt */
            excerpt: string | null;
            /** External Identifier */
            external_identifier: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Note */
            note: string | null;
            /** Published At */
            published_at: string | null;
            /** Reported Fundamental Observation Id */
            reported_fundamental_observation_id: string | null;
            /** Source Document Id */
            source_document_id: string | null;
            /** Source Document Title */
            source_document_title: string | null;
            /** Source Document Url */
            source_document_url: string | null;
            /** Source Name */
            source_name: string;
            /** Source Url */
            source_url: string | null;
            /** Thesis Claim Id */
            thesis_claim_id: string | null;
            /** Thesis Revision Id */
            thesis_revision_id: string | null;
        };
        /** RiskAssessmentFindingRead */
        RiskAssessmentFindingRead: {
            /**
             * Category
             * @enum {string}
             */
            category: "BUSINESS" | "FINANCIAL" | "GEOGRAPHIC" | "CURRENCY" | "BUSINESS_MODEL" | "REGULATORY" | "GOVERNANCE" | "GEOPOLITICAL" | "PORTFOLIO_CONCENTRATION" | "PORTFOLIO_EXPOSURE" | "THESIS_CHANGE" | "OTHER";
            /**
             * Change Direction
             * @enum {string}
             */
            change_direction: "NEW" | "WORSENING" | "UNCHANGED" | "IMPROVING" | "RESOLVED";
            /** Company Id */
            company_id: string | null;
            /** Company Name */
            company_name: string | null;
            /**
             * Confidence
             * @enum {string}
             */
            confidence: "LOW" | "MEDIUM" | "HIGH" | "UNASSESSED";
            /** Description */
            description: string;
            /** Evidence */
            evidence: components["schemas"]["RiskAssessmentEvidenceRead"][];
            /** Finding Key */
            finding_key: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Rationale */
            rationale: string;
            /**
             * Scope
             * @enum {string}
             */
            scope: "COMPANY" | "PORTFOLIO";
            /**
             * Severity
             * @enum {string}
             */
            severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
            /**
             * Status
             * @enum {string}
             */
            status: "ACTIVE" | "UNDER_REVIEW" | "RESOLVED";
            /** Title */
            title: string;
        };
        /** RiskAssessmentRevisionRead */
        RiskAssessmentRevisionRead: {
            /**
             * Accepted At
             * Format: date-time
             */
            accepted_at: string;
            /** Author Id */
            author_id: string;
            /**
             * Authored At
             * Format: date-time
             */
            authored_at: string;
            /** Baseline Stale Acknowledged */
            baseline_stale_acknowledged: boolean;
            /**
             * Baseline Status At Accept
             * @enum {string}
             */
            baseline_status_at_accept: "CURRENT" | "STALE_PORTFOLIO_STATE" | "STALE_HOLDINGS" | "INCOMPLETE_VALUATION";
            /** Content Fingerprint */
            content_fingerprint: string;
            /** Contract Version */
            contract_version: string;
            /** Coverage Note */
            coverage_note: string | null;
            /**
             * Coverage Status
             * @enum {string}
             */
            coverage_status: "COMPLETE" | "PARTIAL";
            /** External Revision Id */
            external_revision_id: string;
            /** Findings */
            findings: components["schemas"]["RiskAssessmentFindingRead"][];
            /**
             * Holdings Snapshot Id
             * Format: uuid
             */
            holdings_snapshot_id: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Portfolio State Contract Version */
            portfolio_state_contract_version: string;
            /** Portfolio State Fingerprint */
            portfolio_state_fingerprint: string;
            /**
             * Published At
             * Format: date-time
             */
            published_at: string;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Reviewer */
            reviewer: string;
            /** Reviewer Note */
            reviewer_note: string;
            /** Revision Number */
            revision_number: number;
            /** Source Id */
            source_id: string;
            /** Source Reference */
            source_reference: string;
            /** Stream Key */
            stream_key: string;
            /** Summary */
            summary: string;
            /** Supersedes Revision Id */
            supersedes_revision_id: string | null;
            /** Target Revision Id */
            target_revision_id: string | null;
            /**
             * Valuation As Of
             * Format: date-time
             */
            valuation_as_of: string;
        };
        /** RiskConcentration */
        RiskConcentration: {
            /** As Of */
            as_of: string | null;
            /** Positions */
            positions: components["schemas"]["ConcentrationPosition"][];
            /** Top Five Weight */
            top_five_weight: string | null;
        };
        /** RiskPoint */
        RiskPoint: {
            /** Annual Alpha */
            annual_alpha?: string | null;
            /** Annual Return */
            annual_return?: string | null;
            /** Annual Volatility */
            annual_volatility?: string | null;
            /** Beta */
            beta?: string | null;
            /** First Week */
            first_week?: string | null;
            /** Label */
            label: string;
            /** Last Week */
            last_week?: string | null;
            /** Listing Id */
            listing_id?: string | null;
            /**
             * Observations
             * @default 0
             */
            observations: number;
            /** Sharpe */
            sharpe?: string | null;
            /** Ticker */
            ticker?: string | null;
            /** Venue */
            venue?: string | null;
        };
        /** ScenarioEvaluationRead */
        ScenarioEvaluationRead: {
            /** Actual Observed At */
            actual_observed_at: string | null;
            /** Actual Published At */
            actual_published_at: string | null;
            /** Actual Recorded At */
            actual_recorded_at: string | null;
            /** Actual Status */
            actual_status: string;
            /** Actual Value */
            actual_value: string | null;
            /** Continuous Ranked Probability Score */
            continuous_ranked_probability_score: string | null;
            /** Currency */
            currency: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /**
             * Forecast Known At
             * Format: date-time
             */
            forecast_known_at: string;
            /** Forecast Year */
            forecast_year: number;
            /** Methodology Version */
            methodology_version: string | null;
            metric: components["schemas"]["ForecastAccuracyMetric"];
            /** Model Name */
            model_name: string;
            /** Model Type */
            model_type: components["schemas"]["FinancialModelType"] | "SOURCE_SCENARIO_V1";
            /** Period End */
            period_end: string | null;
            /** Probability Calibration Status */
            probability_calibration_status: string;
            /** Reason */
            reason: string | null;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
            /** Scenarios */
            scenarios: components["schemas"]["ScenarioForecastPointRead"][];
            /** Score Status */
            score_status: string;
            /** Unit */
            unit: string | null;
        };
        /** ScenarioForecastPointRead */
        ScenarioForecastPointRead: {
            /** Probability */
            probability: string | null;
            /** Scenario */
            scenario: string;
            /** Value */
            value: string | null;
        };
        /** ScheduledSessionReviewRead */
        ScheduledSessionReviewRead: {
            /** Absent Scheduled Dates */
            absent_scheduled_dates: string[];
            /**
             * End Date
             * Format: date
             */
            end_date: string;
            /** Full Selected Span Covered */
            full_selected_span_covered: boolean;
            /** Schedule Fingerprint */
            schedule_fingerprint?: string | null;
            /** Schedule Id */
            schedule_id: string;
            /** Scheduled Count */
            scheduled_count: number;
            /** Selected Unscheduled Dates */
            selected_unscheduled_dates: string[];
            /** Source As Of */
            source_as_of: string | null;
            /**
             * Source Observed At
             * Format: date-time
             */
            source_observed_at: string;
            /** Source Sha256 */
            source_sha256: string;
            /** Source Url */
            source_url: string;
            /**
             * Start Date
             * Format: date
             */
            start_date: string;
            /**
             * Venue
             * @enum {string}
             */
            venue: "NYSE" | "NASDAQ" | "XETRA" | "AMS" | "CPH";
        };
        /** ScoreAssessmentCreate */
        ScoreAssessmentCreate: {
            actor: components["schemas"]["Actor"];
            dimension: components["schemas"]["ScoreDimension"];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Rationale */
            rationale: string;
            /** Score */
            score: (number | string) | null;
            /** Source */
            source?: string | null;
            status: components["schemas"]["ScoreAssessmentStatus"];
            /** Superseded Assessment Id */
            superseded_assessment_id?: string | null;
        };
        /** ScoreAssessmentRead */
        ScoreAssessmentRead: {
            actor: components["schemas"]["Actor"];
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Rationale */
            rationale: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Score */
            score: string | null;
            /**
             * Score Definition Id
             * Format: uuid
             */
            score_definition_id: string;
            /** Source */
            source: string | null;
            status: components["schemas"]["ScoreAssessmentStatus"];
            /** Superseded Assessment Id */
            superseded_assessment_id: string | null;
        };
        /**
         * ScoreAssessmentStatus
         * @enum {string}
         */
        ScoreAssessmentStatus: "ASSESSED" | "MISSING" | "UNAVAILABLE" | "INVALID";
        /** ScoreCurrentRead */
        ScoreCurrentRead: {
            assessment: components["schemas"]["ScoreAssessmentRead"] | null;
            definition: components["schemas"]["ScoreDefinitionRead"];
        };
        /** ScoreDefinitionRead */
        ScoreDefinitionRead: {
            dimension: components["schemas"]["ScoreDimension"];
            directionality: components["schemas"]["ScoreDirectionality"];
            /**
             * Effective From
             * Format: date-time
             */
            effective_from: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Maximum Score */
            maximum_score: string;
            /** Methodology */
            methodology: string;
            /** Minimum Score */
            minimum_score: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            status: components["schemas"]["ScoreDefinitionStatus"];
            /** Units */
            units: string;
            /** Version */
            version: number;
        };
        /**
         * ScoreDefinitionStatus
         * @enum {string}
         */
        ScoreDefinitionStatus: "ACTIVE" | "RETIRED";
        /**
         * ScoreDimension
         * @enum {string}
         */
        ScoreDimension: "DURABILITY_10Y" | "COMPOUNDER_QUALITY" | "EXECUTION" | "RISK";
        /**
         * ScoreDirectionality
         * @enum {string}
         */
        ScoreDirectionality: "HIGHER_IS_BETTER" | "HIGHER_IS_RISK";
        /** ScoreHistoryEntry */
        ScoreHistoryEntry: {
            assessment: components["schemas"]["ScoreAssessmentRead"];
            definition: components["schemas"]["ScoreDefinitionRead"];
        };
        /** SecBootstrapCheckpointRead */
        SecBootstrapCheckpointRead: {
            /**
             * Checkpoint Id
             * Format: uuid
             */
            checkpoint_id: string;
            /** Failure Code */
            failure_code: string | null;
            /** Finished At */
            finished_at: string | null;
            identity?: components["schemas"]["SecIssuerIdentityRead"] | null;
            /** Next Attempt At */
            next_attempt_at: string | null;
            /**
             * Prepared At
             * Format: date-time
             */
            prepared_at: string;
            /** Provider Request Count */
            provider_request_count: number;
            /** Retryable */
            retryable: boolean;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /** Started At */
            started_at: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "PENDING" | "RUNNING" | "COMPLETE" | "UNAVAILABLE" | "FAILED" | "BLOCKED";
        };
        /** SecDomainCoverageRead */
        SecDomainCoverageRead: {
            bootstrap: components["schemas"]["SecBootstrapCheckpointRead"] | null;
            /** Data Check Count */
            data_check_count: number;
            /** Latest Filed At */
            latest_filed_at: string | null;
            /** Latest Period End */
            latest_period_end: string | null;
            /** Latest Recorded At */
            latest_recorded_at: string | null;
            /** Latest Retrieved At */
            latest_retrieved_at: string | null;
            /** Record Count */
            record_count: number;
            refresh?: components["schemas"]["SecRefreshRead"] | null;
        };
        /** SecFundamentalIdentityCountsRead */
        SecFundamentalIdentityCountsRead: {
            /** Matching Cik */
            matching_cik: number;
            /** Other Cik */
            other_cik: number;
            /** Unverified */
            unverified: number;
        };
        /** SecIssuerIdentityRead */
        SecIssuerIdentityRead: {
            /** Frozen Cik */
            frozen_cik: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "MATCHED" | "CHANGED" | "UNMAPPED_IN_SCOPE" | "CURRENT_UNAVAILABLE" | "UNVERIFIED";
        };
        /** SecRefreshRead */
        SecRefreshRead: {
            /** Attempt Count */
            attempt_count: number;
            /** Attempt Id */
            attempt_id: string | null;
            /**
             * Batch Status
             * @enum {string}
             */
            batch_status: "RUNNING" | "COMPLETE" | "PARTIAL" | "FAILED" | "BLOCKED" | "NOT_APPLICABLE";
            /** Failure Code */
            failure_code: string | null;
            /** Finished At */
            finished_at: string | null;
            identity?: components["schemas"]["SecIssuerIdentityRead"] | null;
            /**
             * Issuer Outcome
             * @enum {string}
             */
            issuer_outcome: "REPORTED" | "DATA_CHECK" | "UNAVAILABLE" | "UNMAPPED" | "NOT_REPORTED";
            /** Mapped Company Count */
            mapped_company_count: number | null;
            /** Request Id */
            request_id: string | null;
            /**
             * Requested At
             * Format: date-time
             */
            requested_at: string;
            /** Retryable */
            retryable: boolean;
            /**
             * Run Id
             * Format: uuid
             */
            run_id: string;
            /** Scope Company Count */
            scope_company_count: number;
            /** Source Record Count */
            source_record_count: number | null;
            /**
             * Started At
             * Format: date-time
             */
            started_at: string;
            /**
             * Trigger
             * @enum {string}
             */
            trigger: "MANUAL" | "SCHEDULED" | "LEGACY";
        };
        /** SecurityCreate */
        SecurityCreate: {
            /** Name */
            name: string;
            /**
             * Security Type
             * @enum {string}
             */
            security_type: "COMMON_STOCK" | "ADR" | "PREFERRED";
            /** Share Class */
            share_class?: string | null;
            /** Underlying Security Id */
            underlying_security_id?: string | null;
        };
        /** SecurityRead */
        SecurityRead: {
            /** Company Id */
            company_id: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Demo */
            is_demo: boolean;
            /** Name */
            name: string;
            /**
             * Security Type
             * @enum {string}
             */
            security_type: "COMMON_STOCK" | "ADR" | "PREFERRED" | "ETF";
            /** Share Class */
            share_class: string | null;
            /** Underlying Security Id */
            underlying_security_id: string | null;
        };
        /** SensitivityRequest */
        SensitivityRequest: {
            /** Growth Percent */
            growth_percent: number | string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
        };
        /** Series */
        Series: {
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Points */
            points: components["schemas"]["Point"][];
            /** Unit */
            unit: string;
        };
        /** ShadowBenchmark */
        ShadowBenchmark: {
            /** Issues */
            issues: string[];
            /** Points */
            points: components["schemas"]["ShadowBenchmarkPoint"][];
            /**
             * Ticker
             * @constant
             */
            ticker: "SPYY";
        };
        /** ShadowBenchmarkPoint */
        ShadowBenchmarkPoint: {
            /** Cash Balance */
            cash_balance: string | null;
            /** Cumulative Return */
            cumulative_return: string | null;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Drawdown */
            drawdown?: string | null;
            /** Net Dividends */
            net_dividends?: string | null;
            /** Net Gain */
            net_gain?: string | null;
            /** Portfolio Value */
            portfolio_value: string | null;
            /** Purchase Shortfall */
            purchase_shortfall: string | null;
            /** Withdrawal Funding Sale */
            withdrawal_funding_sale: string | null;
        };
        /** SharedExposuresResult */
        SharedExposuresResult: {
            /** Coverage */
            coverage: components["schemas"]["ExposureCoverage"][];
            /** Holding Count */
            holding_count: number;
            /** Holdings As Of */
            holdings_as_of: string | null;
            /** Holdings Freshness */
            holdings_freshness: string;
            /** Limitations */
            limitations: string[];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Reviewed Count */
            reviewed_count: number;
            /** Snapshot Id */
            snapshot_id: string | null;
            /** Standalone Count */
            standalone_count: number;
            /**
             * Status
             * @enum {string}
             */
            status: "READY" | "PARTIAL" | "UNAVAILABLE";
            /** Themes */
            themes: components["schemas"]["ExposureTheme"][];
            /** Valuation As Of */
            valuation_as_of: string | null;
        };
        /** SnapshotRead */
        SnapshotRead: {
            actor: components["schemas"]["Actor"];
            /** Cash Positions */
            cash_positions: components["schemas"]["CashInput-Output"][];
            /**
             * Completeness
             * @enum {string}
             */
            completeness: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Positions */
            positions: components["schemas"]["PositionInput-Output"][];
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source */
            source?: string | null;
        };
        /**
         * SnapshotRecordRequest
         * @description A confirmation made now uses API time; dated observations keep their original instant.
         */
        SnapshotRecordRequest: {
            actor: components["schemas"]["Actor"];
            /** Cash Positions */
            cash_positions?: components["schemas"]["CashInput-Input"][];
            /**
             * Completeness
             * @enum {string}
             */
            completeness: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
            /** Effective At */
            effective_at: string | "now";
            /** Positions */
            positions: components["schemas"]["PositionInput-Input"][];
            /** Reason */
            reason: string;
            /** Source */
            source?: string | null;
        };
        /** SourceApproval */
        SourceApproval: {
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Changes */
            changes: {
                [key: string]: number | string;
            };
            /** Preview Id */
            preview_id: string;
            /** Rationale */
            rationale: string;
            /** Source Url */
            source_url: string;
        };
        /**
         * SourceDocumentCreate
         * @description Register an issuer-published source reference without uploading its content.
         */
        SourceDocumentCreate: {
            /** @default LOCAL_USER */
            actor: components["schemas"]["Actor"];
            /** Amends Document Id */
            amends_document_id?: string | null;
            /**
             * Canonical Url
             * Format: uri
             */
            canonical_url: string;
            /** @default PASS */
            data_quality: components["schemas"]["SourceDocumentQuality"];
            document_type: components["schemas"]["SourceDocumentType"];
            /** External Identifier */
            external_identifier: string;
            /** Fiscal Period */
            fiscal_period?: string | null;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /**
             * Is Amendment
             * @default false
             */
            is_amendment: boolean;
            /** Period End */
            period_end?: string | null;
            /**
             * Provider Id
             * @default company_source
             * @constant
             */
            provider_id: "company_source";
            /** Published At */
            published_at?: string | null;
            /** Quality Reason */
            quality_reason?: string | null;
            /** Reporting Period */
            reporting_period?: string | null;
            /** Security Id */
            security_id?: string | null;
            /** Source Jurisdiction */
            source_jurisdiction?: string | null;
            /** Source Name */
            source_name: string;
            /** Supersedes Document Id */
            supersedes_document_id?: string | null;
            /** Title */
            title: string;
        };
        /**
         * SourceDocumentQuality
         * @enum {string}
         */
        SourceDocumentQuality: "PASS" | "DATA_CHECK";
        /** SourceDocumentRead */
        SourceDocumentRead: {
            actor: components["schemas"]["Actor"];
            /** Amends Document Id */
            amends_document_id: string | null;
            /** Batch Id */
            batch_id: string | null;
            /**
             * Canonical Url
             * Format: uri
             */
            canonical_url: string;
            /**
             * Company Id
             * Format: uuid
             */
            company_id: string;
            data_quality: components["schemas"]["SourceDocumentQuality"];
            document_type: components["schemas"]["SourceDocumentType"];
            /** External Identifier */
            external_identifier: string;
            /** Filed At */
            filed_at: string | null;
            /** Fiscal Period */
            fiscal_period: string | null;
            /** Fiscal Year */
            fiscal_year: number | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Is Amendment */
            is_amendment: boolean;
            /** Period End */
            period_end: string | null;
            /** Provider Id */
            provider_id: string;
            /** Published At */
            published_at: string | null;
            /** Quality Reason */
            quality_reason: string | null;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Reporting Period */
            reporting_period: string | null;
            /** Retrieved At */
            retrieved_at: string | null;
            /** Sec Issuer Attribution */
            sec_issuer_attribution?: ("UNVERIFIED" | "NOT_SEC") | null;
            /** Security Id */
            security_id: string | null;
            /** Source Form */
            source_form: string | null;
            /** Source Jurisdiction */
            source_jurisdiction: string | null;
            /** Source Name */
            source_name: string;
            /** Supersedes Document Id */
            supersedes_document_id: string | null;
            /** Title */
            title: string;
        };
        /**
         * SourceDocumentType
         * @enum {string}
         */
        SourceDocumentType: "10-K" | "10-Q" | "8-K" | "20-F" | "6-K" | "ANNUAL_REPORT" | "EARNINGS_RELEASE" | "OTHER";
        /** SourceDraft */
        SourceDraft: {
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Changes */
            changes: {
                [key: string]: number | string;
            };
        };
        /** SourceDriver */
        SourceDriver: {
            /** Field */
            field: string;
            /** Percent */
            percent: string;
            /**
             * Scenario
             * @enum {string}
             */
            scenario: "BEAR" | "BASE" | "BULL";
            /** Year */
            year: number;
        };
        /** SourceImpact */
        SourceImpact: {
            /** Base Fv */
            base_fv: string;
            /** Bear Fv */
            bear_fv: string;
            /** Bull Fv */
            bull_fv: string;
            /** Expected Cash Flow Irr */
            expected_cash_flow_irr: string | null;
            /** Weighted Fv */
            weighted_fv: string;
        };
        /** SourcePreview */
        SourcePreview: {
            accepted: components["schemas"]["SourceImpact"];
            /**
             * Base Revision Id
             * Format: uuid
             */
            base_revision_id: string;
            /** Drivers */
            drivers: {
                [key: string]: components["schemas"]["SourceDriver"];
            };
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Preview Id */
            preview_id: string;
            /** Price */
            price: string | null;
            /** Price At */
            price_at: string | null;
            /** Price Status */
            price_status: string;
            proposed: components["schemas"]["SourceImpact"];
            /** Replaces Imported Cagr */
            replaces_imported_cagr: boolean;
            /** Revision Number */
            revision_number: number;
        };
        /** SourceReceipt */
        SourceReceipt: {
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /**
             * Revision Id
             * Format: uuid
             */
            revision_id: string;
            /** Revision Number */
            revision_number: number;
        };
        /** @enum {string} */
        SourceRelationship: "SUPPORTS" | "CONTRADICTS" | "CONTEXT";
        /** SourceScenarioInput */
        SourceScenarioInput: {
            /** Cells */
            cells: {
                [key: string]: string;
            };
            /** Component Cells */
            component_cells: {
                [key: string]: string;
            };
            /** Conversion Date */
            conversion_date?: string | null;
            /** Conversion Source */
            conversion_source?: string | null;
            /** Ordinary Per Receipt */
            ordinary_per_receipt: string;
            /**
             * Profile
             * @enum {string}
             */
            profile: "P-AMD" | "P-SPGI" | "P-MELI" | "W-TSM" | "P-MORN";
            /** Source Currency Per Usd */
            source_currency_per_usd: string;
        };
        /** StrategyEdit */
        StrategyEdit: {
            /** After */
            after: string;
            /** Before */
            before: string;
        };
        /** StrategyQuestion */
        StrategyQuestion: {
            /** Annual Return Pct */
            annual_return_pct?: number | string | null;
            /** Base Version */
            base_version: number;
            /** Conversation */
            conversation?: components["schemas"]["Exchange"][];
            /** Draft Version */
            draft_version: number;
            /** Horizon Years */
            horizon_years?: number | null;
            /** Markdown */
            markdown: string;
            /** Max Position Pct */
            max_position_pct?: number | string | null;
            /**
             * Mode
             * @enum {string}
             */
            mode: "ask" | "suggest";
            /** Pending */
            pending?: components["schemas"]["StrategyEdit"][];
            /** Profile */
            profile?: ("auto" | "quick" | "standard" | "deep") | null;
            /** Question */
            question: string;
        };
        /** StrategyResponse */
        StrategyResponse: {
            agent?: components["schemas"]["AgentReceipt"] | null;
            /** Base Version */
            base_version: number;
            /** Draft Version */
            draft_version: number;
            /** Edits */
            edits: components["schemas"]["StrategyEdit"][];
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Reply */
            reply: string;
        };
        /** TargetCreate */
        TargetCreate: {
            actor: components["schemas"]["Actor"];
            /** Allocations */
            allocations: components["schemas"]["AllocationInput-Input"][];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /** Reason */
            reason: string;
            /** Source */
            source?: string | null;
        };
        /** TargetRead */
        TargetRead: {
            /** Accepted At */
            accepted_at: string | null;
            actor: components["schemas"]["Actor"];
            /** Allocations */
            allocations: components["schemas"]["AllocationInput-Output"][];
            /**
             * Effective At
             * Format: date-time
             */
            effective_at: string;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /** Invested Weight */
            invested_weight: string;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source */
            source?: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "DRAFT" | "ACCEPTED";
            /** Strategic Cash Weight */
            strategic_cash_weight: string;
        };
        /**
         * Task
         * @enum {string}
         */
        Task: "translate" | "proofread" | "format" | "rephrase" | "summary" | "chart" | "section" | "discuss" | "challenge" | "breakers" | "paper" | "reconcile" | "extract" | "report" | "guidance" | "business" | "moat" | "growth" | "returns" | "scenarios" | "model_review" | "new_model" | "screen_news" | "classify" | "kpi" | "earnings_summary" | "earnings" | "check_breaker" | "propose" | "paper_impact" | "follow_up" | "counterargument" | "screen" | "fit" | "strategy" | "compare" | "risk" | "allocation" | "execution" | "execution_challenge" | "plant_photo" | "vsm_draft" | "twin_chat";
        /** TemporalAlignedValueRead */
        TemporalAlignedValueRead: {
            /** Analyst Count */
            analyst_count?: number | null;
            /** Currency */
            currency: string | null;
            /** Data Quality */
            data_quality: string | null;
            /** Effective At */
            effective_at: string | null;
            /** High Value */
            high_value?: string | null;
            /** Low Value */
            low_value?: string | null;
            /** Observed At */
            observed_at: string | null;
            /** Period End */
            period_end: string | null;
            /** Quality Reason */
            quality_reason: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Source Name */
            source_name: string | null;
            /** Source Observation Id */
            source_observation_id: string | null;
            /** Source Reference */
            source_reference: string | null;
            /** Status */
            status: string;
            /** Unit */
            unit: string | null;
            /** Value */
            value: string | null;
        };
        /** TemporalModelForecastRead */
        TemporalModelForecastRead: {
            /** Effective At */
            effective_at: string | null;
            /** Fiscal Year Mapping Basis */
            fiscal_year_mapping_basis: string;
            /** Forecast Year */
            forecast_year: number | null;
            /** Methodology Version */
            methodology_version: string | null;
            /** Model Currency */
            model_currency: string;
            /**
             * Model Id
             * Format: uuid
             */
            model_id: string;
            /** Model Name */
            model_name: string;
            /** Model Type */
            model_type: components["schemas"]["FinancialModelType"] | "SOURCE_SCENARIO_V1";
            price_at_forecast: components["schemas"]["TemporalPriceRead"];
            /** Rationale */
            rationale: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /** Revision Source */
            revision_source: string | null;
            /** Status */
            status: string;
            subsequent_market_return: components["schemas"]["TemporalReturnRead"];
            /** Unit */
            unit: string;
            valuation_listing: components["schemas"]["ListingRead"];
            /** Value */
            value: string | null;
        };
        /** TemporalPriceRead */
        TemporalPriceRead: {
            /** Age Days */
            age_days: number | null;
            /** Close */
            close: string | null;
            /** Currency */
            currency: string | null;
            /** Data Quality */
            data_quality: string | null;
            listing: components["schemas"]["ListingRead"] | null;
            /** Market Date */
            market_date: string | null;
            /** Observed At */
            observed_at: string | null;
            /** Provider */
            provider: string | null;
            /** Reason */
            reason: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Status */
            status: string;
            /** Total Return Close */
            total_return_close: string | null;
        };
        /** TemporalReturnRead */
        TemporalReturnRead: {
            /** Actual Days */
            actual_days: number | null;
            /** Basis */
            basis: string;
            /** End Market Date */
            end_market_date: string | null;
            /** End Total Return Close */
            end_total_return_close: string | null;
            /** Horizon Days */
            horizon_days: number;
            /** Reason */
            reason: string | null;
            /** Return Fraction */
            return_fraction: string | null;
            /** Start Market Date */
            start_market_date: string | null;
            /** Start Total Return Close */
            start_total_return_close: string | null;
            /** Status */
            status: string;
            /**
             * Target Date
             * Format: date
             */
            target_date: string;
        };
        /**
         * ThesisClaimStatus
         * @enum {string}
         */
        ThesisClaimStatus: "ACTIVE" | "UNDER_REVIEW" | "RESOLVED" | "INVALIDATED";
        /**
         * ThesisClaimType
         * @enum {string}
         */
        ThesisClaimType: "COMPETITIVE_ADVANTAGE" | "DURABILITY" | "GROWTH_DRIVER" | "PRINCIPAL_RISK" | "THESIS_BREAKER" | "CATALYST" | "IMPORTANT_DEVELOPMENT" | "UNRESOLVED_QUESTION";
        /** ThesisEdit */
        ThesisEdit: {
            /** Base Id */
            base_id: string | null;
            /** Claims */
            claims: {
                [key: string]: components["schemas"]["ClaimText"];
            };
            /** New Breakers */
            new_breakers?: components["schemas"]["ClaimText"][];
            /** Rationale */
            rationale: string;
            /** Stream Key */
            stream_key: string;
            /** Target Model Revision Id */
            target_model_revision_id?: string | null;
            /** Thesis Statement */
            thesis_statement: string;
            /** Uncertainty */
            uncertainty?: string | null;
        };
        /**
         * ThesisEvidenceRelationship
         * @enum {string}
         */
        ThesisEvidenceRelationship: "SUPPORTS" | "CONTRADICTS" | "CONTEXT";
        /**
         * ThesisRevisionStatus
         * @enum {string}
         */
        ThesisRevisionStatus: "PUBLISHED" | "WITHDRAWN";
        /**
         * ThesisWatchClassification
         * @enum {string}
         */
        ThesisWatchClassification: "NOISE" | "INCREMENTAL" | "MAJOR-STRUCTURAL";
        /** TradeBooking */
        "TradeBooking-Input": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /** Fees */
            fees: number | string;
            /** Gross Cash */
            gross_cash: number | string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: number | string;
            /**
             * Settlement Currency Confirmed
             * @default false
             */
            settlement_currency_confirmed: boolean;
            /** Settlement Date */
            settlement_date?: string | null;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
            /** Taxes */
            taxes: number | string;
            /** Trade Date */
            trade_date?: string | null;
        };
        /** TradeBooking */
        "TradeBooking-Output": {
            /** Account Label */
            account_label: string;
            /** Balance Snapshot Id */
            balance_snapshot_id?: string | null;
            /**
             * Booking Date
             * Format: date
             */
            booking_date: string;
            /** Broker Reference */
            broker_reference?: string | null;
            /** Currency */
            currency: string;
            /** Fees */
            fees: string;
            /** Gross Cash */
            gross_cash: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "BUY" | "SELL";
            /**
             * Listing Id
             * Format: uuid
             */
            listing_id: string;
            /** Quantity */
            quantity: string;
            /**
             * Settlement Currency Confirmed
             * @default false
             */
            settlement_currency_confirmed: boolean;
            /** Settlement Date */
            settlement_date?: string | null;
            /**
             * Source Method
             * @default SCREENSHOT
             * @enum {string}
             */
            source_method: "SCREENSHOT" | "MANUAL";
            /** Source Sha256 */
            source_sha256: string;
            /** Taxes */
            taxes: string;
            /** Trade Date */
            trade_date?: string | null;
        };
        /** TransactionDetail */
        TransactionDetail: {
            capture_history?: components["schemas"]["CaptureAudit"] | null;
            /** Cash Effect */
            cash_effect: string | null;
            /** Draft */
            draft: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"] | components["schemas"]["HistoricBooking-Output"] | {
                [key: string]: unknown;
            };
            /** Effective At */
            effective_at?: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            listing: components["schemas"]["LedgerListingRead"] | null;
            /** Original */
            original: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"] | components["schemas"]["HistoricBooking-Output"] | {
                [key: string]: unknown;
            };
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Quantity Effect */
            quantity_effect: string | null;
            /** Revision */
            revision: number;
            /** Revisions */
            revisions: components["schemas"]["RevisionRead"][];
            /**
             * Source
             * @enum {string}
             */
            source: "CAPTURE" | "IMPORTED" | "LEDGER" | "PARQET_EXPORT";
            /**
             * Source Superseded
             * @default false
             */
            source_superseded: boolean;
            /** Version Sha256 */
            version_sha256: string;
        };
        /** TransactionPage */
        TransactionPage: {
            /** Has More */
            has_more: boolean;
            /** History Sha256 */
            history_sha256: string;
            /** Items */
            items: components["schemas"]["TransactionRead"][];
        };
        /** TransactionRead */
        TransactionRead: {
            /** Cash Effect */
            cash_effect: string | null;
            /** Draft */
            draft: components["schemas"]["CashBooking-Output"] | components["schemas"]["DividendBooking-Output"] | components["schemas"]["NetDividendBooking-Output"] | components["schemas"]["TradeBooking-Output"] | components["schemas"]["HistoricBooking-Output"] | {
                [key: string]: unknown;
            };
            /** Effective At */
            effective_at?: string | null;
            /**
             * Id
             * Format: uuid
             */
            id: string;
            listing: components["schemas"]["LedgerListingRead"] | null;
            /**
             * Portfolio Id
             * Format: uuid
             */
            portfolio_id: string;
            /** Quantity Effect */
            quantity_effect: string | null;
            /** Revision */
            revision: number;
            /**
             * Source
             * @enum {string}
             */
            source: "CAPTURE" | "IMPORTED" | "LEDGER" | "PARQET_EXPORT";
            /**
             * Source Superseded
             * @default false
             */
            source_superseded: boolean;
            /** Version Sha256 */
            version_sha256: string;
        };
        /** TwinBacklogItem */
        TwinBacklogItem: {
            /** Component */
            component: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "component" | "model" | "evidence";
            /**
             * Priority
             * @enum {string}
             */
            priority: "high" | "medium" | "low";
            /** Purpose */
            purpose: string;
            /** Question */
            question: string;
            /** Rationale */
            rationale: string;
            /** Targetid */
            targetId: string;
        };
        /** TwinChatChange */
        TwinChatChange: {
            /** Assumption */
            assumption: boolean;
            /** Id */
            id: string;
            /** Reason */
            reason: string;
            /** Values */
            values: number[];
        };
        /** TwinChatRequest */
        TwinChatRequest: {
            /**
             * Allowlookup
             * @default false
             */
            allowLookup: boolean;
            /** Context */
            context: string;
            /** Focus */
            focus?: string | null;
            /** History */
            history: components["schemas"]["TwinChatTurn"][];
            /** Image */
            image?: string | null;
            /** Message */
            message: string;
            simulation?: components["schemas"]["TwinSimulationRequest"] | null;
            /** Targets */
            targets: components["schemas"]["TwinChatTarget"][];
        };
        /** TwinChatResponse */
        TwinChatResponse: {
            /** Backlog */
            backlog?: components["schemas"]["TwinBacklogItem"][];
            /** Changes */
            changes: (components["schemas"]["TwinChatChange"] | components["schemas"]["TwinObjectChange"] | components["schemas"]["TwinProcessChange"])[];
            lookup?: components["schemas"]["TwinLookupFilter"] | null;
            /** Questions */
            questions: string[];
            /** Reply */
            reply: string;
            simulation?: components["schemas"]["TwinSimulationRequest"] | null;
        };
        /** TwinChatTarget */
        TwinChatTarget: {
            /** Current */
            current: string;
            /** Id */
            id: string;
            /** Impact */
            impact: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "number" | "triangular" | "object" | "process";
            /** Label */
            label: string;
            /** Pending */
            pending?: string | null;
            /** Unit */
            unit: string;
        };
        /** TwinChatTurn */
        TwinChatTurn: {
            /**
             * Role
             * @enum {string}
             */
            role: "user" | "assistant";
            /** Text */
            text: string;
        };
        /**
         * TwinLookupFilter
         * @description The model may choose these filters, never the project or revision.
         */
        TwinLookupFilter: {
            /** Exact */
            exact: boolean;
            /** Hazard */
            hazard: ("any" | "Toxic" | "Highly flammable" | "Water hazardous" | "Corrosive" | "Environmental hazard") | null;
            /** Kind */
            kind: ("mixer" | "film" | "tape" | "slitter" | "rewinder" | "hall" | "room" | "rack" | "buffer" | "cold" | "freezer" | "wall" | "road" | "lab" | "inbound" | "outbound" | "kanban" | "available" | "maintenance" | "unavailable" | "tested" | "untested") | null;
            /** Role */
            role: ("production" | "warehouse" | "lab") | null;
            /** Search */
            search: string | null;
            /** Shift */
            shift: ("early" | "late" | "night") | null;
            /** Skills */
            skills: string[];
            /**
             * Topic
             * @enum {string}
             */
            topic: "map" | "equipment" | "people" | "materials" | "vehicles" | "devices" | "shiftModels" | "recipes";
        };
        /** TwinLookupRequest */
        TwinLookupRequest: {
            /**
             * Exact
             * @default false
             */
            exact: boolean;
            /** Hazard */
            hazard?: ("any" | "Toxic" | "Highly flammable" | "Water hazardous" | "Corrosive" | "Environmental hazard") | null;
            /** Kind */
            kind?: ("mixer" | "film" | "tape" | "slitter" | "rewinder" | "hall" | "room" | "rack" | "buffer" | "cold" | "freezer" | "wall" | "road" | "lab" | "inbound" | "outbound" | "kanban" | "available" | "maintenance" | "unavailable" | "tested" | "untested") | null;
            /**
             * Limit
             * @default 12
             */
            limit: number;
            /**
             * Project Id
             * Format: uuid
             */
            project_id: string;
            /** Revision */
            revision: number;
            /** Role */
            role?: ("production" | "warehouse" | "lab") | null;
            /** Search */
            search?: string | null;
            /** Shift */
            shift?: ("early" | "late" | "night") | null;
            /** Skills */
            skills?: string[];
            /**
             * Topic
             * @enum {string}
             */
            topic: "map" | "equipment" | "people" | "materials" | "vehicles" | "devices" | "shiftModels" | "recipes";
        };
        /** TwinLookupResult */
        TwinLookupResult: {
            /** Revision */
            revision: number;
            /** Rows */
            rows: string[];
            /**
             * Topic
             * @enum {string}
             */
            topic: "map" | "equipment" | "people" | "materials" | "vehicles" | "devices" | "shiftModels" | "recipes";
            /** Total */
            total: number;
        };
        /** TwinObjectChange */
        TwinObjectChange: {
            /** Assumption */
            assumption: boolean;
            /** Fields */
            fields: components["schemas"]["TwinObjectField"][];
            /** Id */
            id: string;
            /** Reason */
            reason: string;
        };
        /** TwinObjectField */
        TwinObjectField: {
            /** Key */
            key: string;
            /** Value */
            value: string;
        };
        /** TwinProcessChange */
        TwinProcessChange: {
            /** Assumption */
            assumption: boolean;
            /** Id */
            id: string;
            /** Operations */
            operations: components["schemas"]["TwinProcessOperation"][];
            /** Reason */
            reason: string;
        };
        /** TwinProcessField */
        TwinProcessField: {
            /** Key */
            key: string;
            /** Value */
            value: string;
        };
        /** TwinProcessOperation */
        TwinProcessOperation: {
            /** Fields */
            fields: components["schemas"]["TwinProcessField"][];
            /**
             * Op
             * @enum {string}
             */
            op: "group" | "block" | "edge" | "insert" | "module";
            /** Ref */
            ref: string;
        };
        /** TwinProject */
        TwinProject: {
            document: components["schemas"]["LeanDocument"];
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "work" | "draft" | "variant";
            /** Name */
            name: string;
            /** Parent Id */
            parent_id: string | null;
            /** Published Revision */
            published_revision: number | null;
            /** Revision */
            revision: number;
            /** Shared */
            shared: boolean;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Work Id
             * Format: uuid
             */
            work_id: string;
        };
        /** TwinPublication */
        TwinPublication: {
            /** Revision */
            revision: number;
        };
        /** TwinSave */
        TwinSave: {
            document: components["schemas"]["LeanDocument"];
            /** Label */
            label?: string | null;
            /**
             * Name
             * @default The Plant
             */
            name: string;
            /** Revision */
            revision: number;
        };
        /**
         * TwinSimulationRequest
         * @description A proposal for the local editor. It grants no access to the plan or simulator.
         */
        TwinSimulationRequest: {
            /** Includecost */
            includeCost: boolean;
            /**
             * Lever
             * @enum {string}
             */
            lever: "current" | "labStaff" | "vehicles" | "campaign" | "labSlots" | "crewBonus" | "freezerSlots" | "film" | "tape" | "slit" | "cadence";
            /**
             * Metric
             * @enum {string}
             */
            metric: "otif" | "dueRate" | "area" | "staffWaitMinutes" | "labWaitMinutes" | "freezerPeak" | "releaseHours" | "blocked";
            /**
             * Mode
             * @enum {string}
             */
            mode: "check" | "experiment";
            /** Question */
            question: string;
            /** Rationale */
            rationale: string;
            /**
             * Scope
             * @enum {string}
             */
            scope: "lab" | "receipt" | "planning" | "production";
            /** Targetid */
            targetId: string;
            /** Trials */
            trials: number;
            /** Values */
            values: number[];
            /** Weeks */
            weeks: number;
        };
        /** TwinSummary */
        TwinSummary: {
            /**
             * Id
             * Format: uuid
             */
            id: string;
            /**
             * Kind
             * @enum {string}
             */
            kind: "work" | "draft" | "variant";
            /** Name */
            name: string;
            /** Parent Id */
            parent_id: string | null;
            /** Published Revision */
            published_revision: number | null;
            /** Revision */
            revision: number;
            /** Shared */
            shared: boolean;
            /**
             * Updated At
             * Format: date-time
             */
            updated_at: string;
            /**
             * Work Id
             * Format: uuid
             */
            work_id: string;
        };
        /** UniverseEstimateMomentumRead */
        UniverseEstimateMomentumRead: {
            company: components["schemas"]["CompanyRead"];
            estimate_momentum: components["schemas"]["EstimateMomentumSummaryRead"];
        };
        /** UniverseExecutionPaceSummary */
        UniverseExecutionPaceSummary: {
            company: components["schemas"]["CompanyRead"];
            decision: components["schemas"]["ExecutionPaceHistoryEntry"] | null;
        };
        /** UniverseMarketSummary */
        UniverseMarketSummary: {
            company: components["schemas"]["CompanyRead"];
            /** Market Data */
            market_data: components["schemas"]["ListingMarketData"][];
        };
        /** UniverseModelOutputSummary */
        UniverseModelOutputSummary: {
            company: components["schemas"]["CompanyRead"];
            outputs: components["schemas"]["CompanyModelOutputsCurrentRead"];
        };
        /** UniverseRankingSummary */
        UniverseRankingSummary: {
            company: components["schemas"]["CompanyRead"];
            /** Rankings */
            rankings: components["schemas"]["RankingCurrentRead"][];
        };
        /** UniverseScoreSummary */
        UniverseScoreSummary: {
            company: components["schemas"]["CompanyRead"];
            /** Scores */
            scores: components["schemas"]["ScoreCurrentRead"][];
        };
        /** ValidationError */
        ValidationError: {
            /** Context */
            ctx?: Record<string, never>;
            /** Input */
            input?: unknown;
            /** Location */
            loc: (string | number)[];
            /** Message */
            msg: string;
            /** Error Type */
            type: string;
        };
        /** ValuationGap */
        ValuationGap: {
            /** Identity */
            identity: string;
            /** Reason */
            reason: string;
        };
        /** ValuationScenarioContextRead */
        ValuationScenarioContextRead: {
            /** Base Fair Value */
            base_fair_value: string | null;
            /** Base Probability */
            base_probability: string | null;
            /** Bear Fair Value */
            bear_fair_value: string | null;
            /** Bear Probability */
            bear_probability: string | null;
            /** Bull Fair Value */
            bull_fair_value: string | null;
            /** Bull Probability */
            bull_probability: string | null;
            /** Currency */
            currency: string | null;
            /** Effective At */
            effective_at: string | null;
            /** Evaluation Status */
            evaluation_status: string;
            /** Methodology */
            methodology: string | null;
            /** Methodology Version */
            methodology_version: number | null;
            /** Model Key */
            model_key: string;
            /** Reason */
            reason: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /**
             * Snapshot Id
             * Format: uuid
             */
            snapshot_id: string;
            /** Snapshot Kind */
            snapshot_kind: string;
            /** Snapshot Status */
            snapshot_status: string;
            /** Source */
            source: string;
        };
        /** VisitorActivity */
        VisitorActivity: {
            kind: components["schemas"]["ActivityKind"];
            /** Month */
            month: string;
            /** Share */
            share: string | null;
        };
        /** VisitorAllocation */
        VisitorAllocation: {
            /** Gap */
            gap: string | null;
            /** Name */
            name: string;
            /** Target */
            target: string | null;
            /** Weight */
            weight: string | null;
        };
        /** VisitorCalendar */
        VisitorCalendar: {
            /** Events */
            events: components["schemas"]["VisitorEvent"][];
            /** Month */
            month: string;
        };
        /** VisitorClose */
        VisitorClose: {
            /** Close */
            close: string;
            /** Currency */
            currency: string;
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Listing */
            listing: string;
            /** Return 3M */
            return_3m: string | null;
        };
        /** VisitorCompany */
        VisitorCompany: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /** Filings */
            filings: components["schemas"]["VisitorFiling"][];
            /** Issuer */
            issuer: string;
            /** Listing */
            listing: string;
            /** Models */
            models: components["schemas"]["VisitorModel"][];
            /** Papers */
            papers: components["schemas"]["VisitorPaper"][];
            /** Scores */
            scores: components["schemas"]["VisitorScore"][];
            /** Series */
            series: components["schemas"]["VisitorSeries"][];
        };
        /** VisitorComparison */
        VisitorComparison: {
            /** Quotes */
            quotes: components["schemas"]["VisitorClose"][];
            /** Ratings */
            ratings: components["schemas"]["VisitorRating"][];
        };
        /** VisitorCondition */
        VisitorCondition: {
            /** Current */
            current: string | null;
            /** Label */
            label: string;
            /** Original */
            original: string | null;
            /** Scenario */
            scenario: string;
            /**
             * Status
             * @enum {string}
             */
            status: "UNCHANGED" | "CHANGED" | "UNAVAILABLE";
            /** Unit */
            unit: string;
            /** Year */
            year: number;
        };
        /** VisitorDirectory */
        VisitorDirectory: {
            /** Issuers */
            issuers: components["schemas"]["VisitorIssuer"][];
        };
        /** VisitorEvent */
        VisitorEvent: {
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Expected */
            expected: boolean;
            /**
             * Form
             * @enum {string}
             */
            form: "10-K" | "10-Q" | "8-K" | "6-K" | "20-F" | "40-F" | "Results" | "Filing";
            /** Name */
            name: string;
            /** Period End */
            period_end: string | null;
            /** Ticker */
            ticker: string | null;
        };
        /** VisitorExposure */
        VisitorExposure: {
            /** Label */
            label: string;
            /** Tickers */
            tickers: string[];
            /** Weight */
            weight: string | null;
        };
        /** VisitorFiling */
        VisitorFiling: {
            kind: components["schemas"]["SourceDocumentType"];
            /** Period */
            period: string | null;
            /**
             * Published
             * Format: date
             */
            published: string;
            /** Url */
            url: string | null;
        };
        /** VisitorHolding */
        VisitorHolding: {
            /** Name */
            name: string;
            /** Ticker */
            ticker: string;
            /** Weight Percent */
            weight_percent: string | null;
        };
        /** VisitorInput */
        VisitorInput: {
            /** Label */
            label: string;
            /** Scenario */
            scenario: string;
            /** Unit */
            unit: string;
            /** Value */
            value: string;
            /** Year */
            year: number;
        };
        /** VisitorIssuer */
        VisitorIssuer: {
            /** Currency */
            currency: string | null;
            /** Filing Date */
            filing_date: string | null;
            /** Key */
            key: string;
            lifecycle: components["schemas"]["Lifecycle"] | null;
            /** Listings */
            listings: components["schemas"]["VisitorListing"][];
            /** Name */
            name: string;
            /** Paper Date */
            paper_date: string | null;
        };
        /** VisitorListing */
        VisitorListing: {
            /** Currency */
            currency: string | null;
            /** Key */
            key: string;
            /** Model Date */
            model_date: string | null;
            /** Paper Date */
            paper_date: string | null;
            /** Security */
            security: string;
            /** Ticker */
            ticker: string;
            /** Venue */
            venue: string;
        };
        /** VisitorModel */
        VisitorModel: {
            /**
             * As Of
             * Format: date
             */
            as_of: string;
            /** Assumptions */
            assumptions: components["schemas"]["VisitorInput"][];
            /** Conditions */
            conditions: components["schemas"]["VisitorCondition"][];
            /** Currency */
            currency: string;
            /**
             * Effective
             * Format: date
             */
            effective: string;
            /** Fair Value */
            fair_value: string | null;
            /** Irr */
            irr: string | null;
            /** Method */
            method: string;
            /** Reasoning */
            reasoning: string;
            /** Reference Date */
            reference_date: string | null;
            /** Reference Status */
            reference_status: string | null;
            /** Return Basis */
            return_basis: string | null;
            /** Scenarios */
            scenarios: components["schemas"]["VisitorScenario"][];
            /** Status */
            status: string;
        };
        /** VisitorObservation */
        VisitorObservation: {
            /**
             * Day
             * Format: date
             */
            day: string;
            /** Source */
            source: string;
            /** Value */
            value: string;
        };
        /** VisitorPaper */
        VisitorPaper: {
            /**
             * Kind
             * @enum {string}
             */
            kind: "Company paper" | "Model paper" | "Model reasoning";
            /** Markdown */
            markdown: string;
            /** Method */
            method: string | null;
            /**
             * Published
             * Format: date
             */
            published: string;
        };
        /** VisitorPerformance */
        VisitorPerformance: {
            /** Periods */
            periods: components["schemas"]["VisitorPeriod"][];
        };
        /** VisitorPeriod */
        VisitorPeriod: {
            /** Annualized Irr */
            annualized_irr: string | null;
            /** Benchmark */
            benchmark: string | null;
            /** Drawdown */
            drawdown: string | null;
            /**
             * End
             * Format: date
             */
            end: string;
            /**
             * Period
             * @enum {string}
             */
            period: "Week" | "Month" | "MTD" | "YTD" | "1Y" | "2Y" | "3Y" | "5Y" | "All";
            /** Points */
            points: [
                string,
                string | null,
                string | null
            ][];
            /**
             * Start
             * Format: date
             */
            start: string;
            /** Total Return */
            total_return: string | null;
        };
        /** VisitorPortfolio */
        VisitorPortfolio: {
            /** Holdings */
            holdings: components["schemas"]["VisitorHolding"][];
            /** Market Date */
            market_date: string | null;
        };
        /** VisitorRating */
        VisitorRating: {
            /** Issuer */
            issuer: string;
            /** Scores */
            scores: components["schemas"]["VisitorScore"][];
        };
        /** VisitorReview */
        VisitorReview: {
            /** Items */
            items: components["schemas"]["VisitorReviewItem"][];
        };
        /** VisitorReviewItem */
        VisitorReviewItem: {
            /** Name */
            name: string;
            /** Published */
            published: string | null;
            status: components["schemas"]["ReviewState"];
        };
        /** VisitorRisk */
        VisitorRisk: {
            benchmark: components["schemas"]["VisitorRiskPoint"];
            /** Holdings */
            holdings: components["schemas"]["VisitorRiskPoint"][];
            portfolio: components["schemas"]["VisitorRiskPoint"];
            /**
             * Through
             * Format: date
             */
            through: string;
            /**
             * Window
             * @enum {string}
             */
            window: "6M" | "1Y" | "3Y";
        };
        /** VisitorRiskPoint */
        VisitorRiskPoint: {
            /** Annual Return */
            annual_return: string | null;
            /** Name */
            name: string;
            /** Ticker */
            ticker: string | null;
            /** Volatility */
            volatility: string | null;
        };
        /** VisitorScenario */
        VisitorScenario: {
            /** Fair Value */
            fair_value: string;
            name: components["schemas"]["DcfScenario"];
            /** Probability */
            probability: string;
            /** Reasoning */
            reasoning: string;
        };
        /** VisitorScore */
        VisitorScore: {
            direction: components["schemas"]["ScoreDirectionality"];
            /**
             * Effective
             * Format: date
             */
            effective: string;
            /** Maximum */
            maximum: string;
            name: components["schemas"]["ScoreDimension"];
            /** Score */
            score: string;
        };
        /** VisitorSeries */
        VisitorSeries: {
            /** Key */
            key: string;
            /** Label */
            label: string;
            /** Points */
            points: components["schemas"]["VisitorObservation"][];
            /** Unit */
            unit: string;
        };
        /** VisitorStrategy */
        VisitorStrategy: {
            /**
             * Effective
             * Format: date
             */
            effective: string;
            /** Max Position */
            max_position: string | null;
            /** Required Return */
            required_return: string | null;
        };
        /** VisitorSummary */
        VisitorSummary: {
            /** Allocations */
            allocations: components["schemas"]["VisitorAllocation"][];
            cash: components["schemas"]["VisitorAllocation"];
            /** Country */
            country: components["schemas"]["VisitorExposure"][];
            /** Holdings */
            holdings: components["schemas"]["VisitorHolding"][];
            /** Market Date */
            market_date: string | null;
            strategy: components["schemas"]["VisitorStrategy"] | null;
            /** Technology */
            technology: components["schemas"]["VisitorExposure"][];
            /** Top Five */
            top_five: string | null;
        };
        /** VisitorTransactions */
        VisitorTransactions: {
            /** Items */
            items: components["schemas"]["VisitorActivity"][];
        };
        /** VsmCatalog */
        VsmCatalog: {
            /** Equipment */
            equipment: string[];
            /** Labs */
            labs: string[];
            /** Locations */
            locations: string[];
            /** Materials */
            materials: string[];
            /** Processes */
            processes: string[];
            /** Product */
            product?: string | null;
        };
        /** VsmRequest */
        VsmRequest: {
            context: components["schemas"]["VsmCatalog"];
            /** Image */
            image?: string | null;
            /** Notes */
            notes: string;
            /** Previous */
            previous?: string | null;
        };
        /** VsmResponse */
        VsmResponse: {
            /** Draft */
            draft: {
                [key: string]: unknown;
            };
        };
        /** WatchlistRankInputSnapshot */
        WatchlistRankInputSnapshot: {
            compounder_quality: components["schemas"]["WatchlistRankScoreSnapshot"];
            /** Context Note */
            context_note: string;
            /**
             * Context Version
             * @enum {string}
             */
            context_version: "watchlist-rank-inputs-v1" | "watchlist-rank-inputs-v2";
            /**
             * Decision Context
             * @constant
             */
            decision_context: "QUALITY_GATE_THRESHOLDS_NOT_DOCUMENTED";
            durability_10y: components["schemas"]["WatchlistRankScoreSnapshot"];
            /** Expected Excess */
            expected_excess: string | null;
            /** Expected Irr */
            expected_irr: string | null;
            /** Forward Fundamental Cagr */
            forward_fundamental_cagr: string | null;
            /** Hurdle */
            hurdle: string | null;
            /** Return Comparability Cohort */
            return_comparability_cohort?: string | null;
            /**
             * Return Semantics
             * @enum {string}
             */
            return_semantics: "NATIVE_METHOD_OUTPUT" | "LEGACY_NORMALIZED_FIELD";
            return_source: components["schemas"]["WatchlistRankReturnSource"];
            /** Weighted Fair Value */
            weighted_fair_value: string | null;
        };
        /** WatchlistRankReturnSource */
        WatchlistRankReturnSource: {
            /** Accepted Output Status */
            accepted_output_status?: string | null;
            /** Accepted Reference Price */
            accepted_reference_price?: string | null;
            /** Accepted Reference Price Effective At */
            accepted_reference_price_effective_at?: string | null;
            /** Accepted Reference Price Observation Id */
            accepted_reference_price_observation_id?: string | null;
            /** Contract Status */
            contract_status: ("PASS" | "NOT_MAPPED" | "NO_CONTRACT" | "DATA_CHECK" | "HISTORICAL_ONLY") | null;
            /** Contract Version */
            contract_version: string | null;
            /**
             * Currency Status
             * @enum {string}
             */
            currency_status: "DOCUMENTED" | "UNKNOWN";
            current_calculation?: components["schemas"]["FinancialModelCalculationOutputsRead"] | null;
            /** Effective At */
            effective_at: string | null;
            /**
             * Effective Time Status
             * @enum {string}
             */
            effective_time_status: "KNOWN" | "UNKNOWN";
            /** Listing Id */
            listing_id: string | null;
            /** Listing Ticker */
            listing_ticker: string | null;
            /** Listing Venue */
            listing_venue: string | null;
            /** Methodology Version */
            methodology_version: string | null;
            /** Migration Status */
            migration_status: ("PARITY_PASS" | "PARTIAL_MAPPING" | "DATA_CHECK" | "BLOCKED") | null;
            /** Model Currency */
            model_currency: string | null;
            /** Model Id */
            model_id: string | null;
            /** Model Key */
            model_key: string | null;
            /** Model Type */
            model_type: string | null;
            /**
             * Output Quality
             * @enum {string}
             */
            output_quality: "COMPLETE" | "PARTIAL" | "DATA_CHECK" | "UNAVAILABLE";
            /** Price Effective At */
            price_effective_at: string | null;
            /** Price Observation Id */
            price_observation_id: string | null;
            /** Price Status */
            price_status: ("FRESH" | "STALE" | "QUALITY_CHECK" | "NO_DATA" | "CURRENCY_MISMATCH" | "CURRENCY_UNKNOWN") | null;
            /**
             * Record Id
             * Format: uuid
             */
            record_id: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            return_methodology?: components["schemas"]["ReturnMethodologyRead"] | null;
            /**
             * Return Methodology Status
             * @default UNCLASSIFIED
             * @enum {string}
             */
            return_methodology_status: "CLASSIFIED" | "UNCLASSIFIED";
            /** Revision Id */
            revision_id: string | null;
            /** Revision Number */
            revision_number: number | null;
            /**
             * Share Price Basis Status
             * @default UNAVAILABLE
             * @enum {string}
             */
            share_price_basis_status: "CAPTURED" | "NOT_RETAINED" | "UNAVAILABLE";
            /** Source */
            source: string | null;
            /**
             * Source Kind
             * @enum {string}
             */
            source_kind: "NATIVE_MODEL_REVISION" | "IMPORTED_CURRENT_CONTRACT";
            /** Source Revision Id */
            source_revision_id: string | null;
        };
        /** WatchlistRankScoreSnapshot */
        WatchlistRankScoreSnapshot: {
            /** Assessment Id */
            assessment_id: string | null;
            /** Effective At */
            effective_at: string | null;
            /** Rationale */
            rationale: string | null;
            /** Recorded At */
            recorded_at: string | null;
            /** Score */
            score: string | null;
            /** Source */
            source: string | null;
            /**
             * Status
             * @enum {string}
             */
            status: "ASSESSED" | "MISSING" | "UNAVAILABLE" | "INVALID" | "NOT_ASSESSED";
        };
        /** YearMapping */
        YearMapping: {
            confirmed?: components["schemas"]["YearOne"] | null;
            /**
             * Conflict
             * @default false
             */
            conflict: boolean;
            matched?: components["schemas"]["ForecastYearLink"] | null;
            suggestion?: components["schemas"]["ForecastYearLink"] | null;
        };
        /** YearOne */
        YearOne: {
            /**
             * Comparable Revenue
             * @default false
             */
            comparable_revenue: boolean;
            /** Fiscal Year */
            fiscal_year?: number | null;
            /** Locator */
            locator: string;
            /**
             * Period End
             * Format: date
             */
            period_end: string;
            /**
             * Recorded At
             * Format: date-time
             */
            recorded_at: string;
            /** Source Url */
            source_url: string;
        };
        /** YearOneRevenue */
        YearOneRevenue: {
            /** Actual */
            actual?: string | null;
            /** Actual Minus Expected */
            actual_minus_expected?: string | null;
            /** Currency */
            currency: string;
            /** Expected */
            expected: string;
            /** Published At */
            published_at?: string | null;
            /** Reason */
            reason?: string | null;
            /** Source */
            source?: string | null;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    liveness_health_live_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LivenessResponse"];
                };
            };
        };
    };
    readiness_health_ready_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
            /** @description Database or schema not ready */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
        };
    };
    get_attention_feed_v1_attention_get: {
        parameters: {
            query?: {
                company_id?: string | null;
                event_type?: string | null;
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                severity?: string | null;
                status?: string | null;
                lookback_days?: number;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AttentionFeedRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_candidate_pipeline_v1_candidate_pipeline_get: {
        parameters: {
            query?: {
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CandidatePipelineQueueEntry"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_extended_financial_model_v1_canonical_financial_models__model_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtendedFinancialModelRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_additional_model_contract_v1_canonical_financial_models__model_id__contract_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdditionalModelPortableContractV2-Output"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_additional_model_contract_import_v1_canonical_financial_models__model_id__contract_import_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdditionalModelPortableContractV2-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdditionalModelContractImportRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_additional_model_contract_preview_v1_canonical_financial_models__model_id__contract_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdditionalModelPortableContractV2-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdditionalModelContractPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_owner_cash_flow_revision_v1_canonical_financial_models__model_id__owner_cash_flow_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerCashFlowRevisionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerCashFlowRevisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_owner_cash_flow_revision_preview_v1_canonical_financial_models__model_id__owner_cash_flow_revisions_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerCashFlowRevisionPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerCashFlowCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_residual_income_revision_v1_canonical_financial_models__model_id__residual_income_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResidualIncomeRevisionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResidualIncomeRevisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_residual_income_revision_preview_v1_canonical_financial_models__model_id__residual_income_revisions_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResidualIncomeRevisionPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResidualIncomeCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_extended_financial_model_revision_v1_canonical_financial_models__model_id__revisions__revision_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                revision_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerCashFlowRevisionRead"] | components["schemas"]["ResidualIncomeRevisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_source_revision_v1_canonical_financial_models__model_id__source_scenarios_revisions_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SourceApproval"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SourceReceipt"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_source_preview_v1_canonical_financial_models__model_id__source_scenarios_revisions_preview_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SourceDraft"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SourcePreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_v1_companies_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CompanyCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_v1_companies__company_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_agent_context_v1_companies__company_id__agent_context_get: {
        parameters: {
            query?: {
                portfolio_id?: string | null;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyAgentContextV1"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_candidate_pipeline_v1_companies__company_id__candidate_pipeline_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyCandidatePipelineRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_candidate_pipeline_revision_v1_companies__company_id__candidate_pipeline_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CandidatePipelineRevisionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CandidatePipelinePublicationResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_extended_financial_models_v1_companies__company_id__canonical_financial_models_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtendedFinancialModelRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_owner_cash_flow_model_v1_companies__company_id__canonical_financial_models_owner_cash_flow_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerCashFlowModelCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtendedFinancialModelRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_owner_cash_flow_initial_preview_v1_companies__company_id__canonical_financial_models_owner_cash_flow_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OwnerCashFlowInitialPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OwnerCashFlowCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_residual_income_model_v1_companies__company_id__canonical_financial_models_residual_income_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResidualIncomeModelCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExtendedFinancialModelRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_residual_income_initial_preview_v1_companies__company_id__canonical_financial_models_residual_income_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResidualIncomeInitialPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResidualIncomeCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_consensus_estimates_v1_companies__company_id__consensus_estimates_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyConsensusEstimatesRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_decision_evaluation_v1_companies__company_id__decision_evaluation_get: {
        parameters: {
            query?: {
                outcome_known_at?: string | null;
                horizons_days?: number[] | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyDecisionEvaluationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    discuss_research_document_v1_companies__company_id__documents_discuss_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchQuestion"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_earnings_expectations_v1_companies__company_id__earnings_expectations_get: {
        parameters: {
            query: {
                model_id: string;
                listing_id: string;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpectationCaptureRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    freeze_earnings_expectations_v1_companies__company_id__earnings_expectations_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExpectationCaptureCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExpectationCaptureRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_expectation_decisions_v1_companies__company_id__earnings_expectations__capture_id__decisions_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                company_id: string;
                capture_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecisionReceipt"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_expectation_decision_v1_companies__company_id__earnings_expectations__capture_id__decisions_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                company_id: string;
                capture_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DecisionInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DecisionReceipt"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_estimate_momentum_v1_companies__company_id__estimate_momentum_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyEstimateMomentumRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_execution_pace_v1_companies__company_id__execution_pace_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyExecutionPaceRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_expected_return_attribution_v1_companies__company_id__expected_return_attribution_get: {
        parameters: {
            query: {
                prior_point_id: string;
                current_point_id: string;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyExpectedReturnAttributionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_expected_return_history_v1_companies__company_id__expected_return_history_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyExpectedReturnHistoryRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_filing_documents_v1_companies__company_id__filing_documents_get: {
        parameters: {
            query?: {
                cursor?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyFilingPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_filing_history_v1_companies__company_id__filing_history_get: {
        parameters: {
            query?: {
                accession?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FilingInspectionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_financial_models_v1_companies__company_id__financial_models_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_financial_model_v1_companies__company_id__financial_models_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_financial_model_initial_calculation_preview_v1_companies__company_id__financial_models_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelInitialCalculationPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_financial_statements_v1_companies__company_id__financial_statements_get: {
        parameters: {
            query?: {
                period_type?: "ANNUAL" | "HALF_YEAR" | "QUARTERLY";
                period_limit?: number;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyFinancialStatementsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_forecast_accuracy_v1_companies__company_id__forecast_accuracy_get: {
        parameters: {
            query?: {
                metric?: components["schemas"]["ForecastAccuracyMetric"] | null;
                source?: components["schemas"]["ForecastAccuracySourceType"] | null;
                period_type?: components["schemas"]["ResearchPeriodType"] | null;
                fiscal_year?: number | null;
                fiscal_period?: string | null;
                outcome_known_at?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyForecastAccuracyRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_guidance_observations_v1_companies__company_id__guidance_observations_get: {
        parameters: {
            query?: {
                metric_id?: string | null;
                as_of?: string | null;
                known_at?: string | null;
                current_only?: boolean;
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyGuidanceObservationRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_job_requests_v1_companies__company_id__job_requests_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_transition_v1_companies__company_id__lifecycle_transitions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LifecycleChange"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LifecycleEventRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_market_data_v1_companies__company_id__market_data_get: {
        parameters: {
            query?: {
                history_limit?: number;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingMarketData"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_metric_observations_v1_companies__company_id__metric_observations_get: {
        parameters: {
            query?: {
                metric_id?: string | null;
                as_of?: string | null;
                known_at?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyMetricObservationRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_model_input_evidence_v1_companies__company_id__model_input_evidence_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelInputEvidenceRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_model_migration_status_v1_companies__company_id__model_migration_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyFinancialModelMigrationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_current_model_outputs_v1_companies__company_id__model_outputs_current_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyModelOutputsCurrentRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_model_output_history_v1_companies__company_id__model_outputs_history_get: {
        parameters: {
            query?: {
                model_key?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelOutputSnapshotRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_paper_data_v1_companies__company_id__paper_data__listing_id__get: {
        parameters: {
            query?: {
                revision_id?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
                listing_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaperData"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_rankings_v1_companies__company_id__rankings_get: {
        parameters: {
            query?: {
                ranking_type?: components["schemas"]["RankingType"] | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyRankingsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_refresh_options_v1_companies__company_id__refresh_options_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyRefreshOptionsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_reported_fundamentals_v1_companies__company_id__reported_fundamentals_get: {
        parameters: {
            query?: {
                period_type?: components["schemas"]["FundamentalPeriodType"] | null;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyReportedFundamentalsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_research_v1_companies__company_id__research_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyResearchRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_risk_assessments_v1_companies__company_id__risk_assessments_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyRiskAssessmentsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_score_assessment_v1_companies__company_id__score_assessments_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ScoreAssessmentCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScoreHistoryEntry"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_current_scores_v1_companies__company_id__scores_current_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScoreCurrentRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_score_history_v1_companies__company_id__scores_history_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScoreHistoryEntry"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_sec_coverage_v1_companies__company_id__sec_coverage_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanySecCoverageRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_security_v1_companies__company_id__securities_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SecurityCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SecurityRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_source_documents_v1_companies__company_id__source_documents_get: {
        parameters: {
            query?: {
                document_type?: components["schemas"]["SourceDocumentType"] | null;
                as_of?: string | null;
                known_at?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanySourceDocumentsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_source_document_v1_companies__company_id__source_documents_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SourceDocumentCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SourceDocumentRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_temporal_alignment_v1_companies__company_id__temporal_alignment_get: {
        parameters: {
            query: {
                fiscal_year: number;
                as_of: string;
                known_at?: string | null;
                outcome_known_at?: string | null;
                horizon_days?: number;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyTemporalAlignmentRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_investment_thesis_v1_companies__company_id__thesis_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyInvestmentThesisRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    revise_thesis_document_v1_companies__company_id__thesis_edit_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                company_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ThesisEdit"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestmentThesisPublicationResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_metric_definitions_v1_company_metric_definitions_get: {
        parameters: {
            query?: {
                company_id?: string | null;
                include_deprecated?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyMetricDefinitionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_observation_proposals_v1_company_observation_proposals_get: {
        parameters: {
            query?: {
                company_id?: string | null;
                status?: ("PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED") | null;
                limit?: number;
            };
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_observation_proposal_v1_company_observation_proposals_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MetricDefinitionBatchV1-Input"] | components["schemas"]["KPIObservationBatchV1-Input"] | components["schemas"]["GuidanceObservationBatchV1-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalSubmissionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_company_observation_proposal_v1_company_observation_proposals__proposal_id__get: {
        parameters: {
            query?: never;
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_observation_proposal_accept_v1_company_observation_proposals__proposal_id__accept_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ObservationProposalDecisionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalDecisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_observation_proposal_preview_v1_company_observation_proposals__proposal_id__preview_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_company_observation_proposal_reject_v1_company_observation_proposals__proposal_id__reject_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Observation-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ObservationProposalRejectRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationProposalDecisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_execution_pace_runs_v1_execution_pace_runs_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionPaceRunRead"][];
                };
            };
        };
    };
    post_execution_pace_run_v1_execution_pace_runs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExecutionPaceRunCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionPaceRunRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_execution_pace_run_v1_execution_pace_runs__run_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionPaceRunDetailRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_financial_model_v1_financial_models__model_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_market_expectations_history_v1_financial_models__model_id__agents_market_expectations_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestorAgentHistory_MarketExpectationsResult_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    run_market_expectations_analyst_v1_financial_models__model_id__agents_market_expectations_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvestorAgentStart"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestorAgentHistory_MarketExpectationsResult_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_financial_model_contract_v1_financial_models__model_id__contract_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelContractV1-Output"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_financial_model_contract_import_v1_financial_models__model_id__contract_import_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelContractV1-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelContractImportRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_financial_model_contract_preview_v1_financial_models__model_id__contract_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelContractV1-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelContractPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    comparisons_v1_financial_models__model_id__expectations__capture_id__comparisons_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                capture_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ComparisonRow"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    cross_checks_v1_financial_models__model_id__expectations__capture_id__cross_checks_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                capture_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CrossCheck"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    releases_v1_financial_models__model_id__expectations__capture_id__releases_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                capture_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReleaseRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_model_narrative_v1_financial_models__model_id__narrative_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelNarrativeRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_model_narrative_v1_financial_models__model_id__narrative_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvestmentThesisRevisionPublishContract"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestmentThesisPublicationResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_return_hurdle_v1_financial_models__model_id__return_hurdle_get: {
        parameters: {
            query: {
                base_revision_id: string;
                required_return: number | string;
                entry_price?: (number | string) | null;
            };
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnHurdleRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_financial_model_history_v1_financial_models__model_id__revisions_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRevisionSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_financial_model_revision_v1_financial_models__model_id__revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelRevisionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRevisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_financial_model_revision_calculation_preview_v1_financial_models__model_id__revisions_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelRevisionCalculationPreviewCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelCalculationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_financial_model_revision_v1_financial_models__model_id__revisions__revision_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                revision_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelRevisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_financial_model_driver_projections_v1_financial_models__model_id__revisions__revision_id__driver_projections_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                model_id: string;
                revision_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FinancialModelDriverProjectionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_dcf_sensitivity_v1_financial_models__model_id__sensitivity_get: {
        parameters: {
            query: {
                base_revision_id: string;
            };
            header?: never;
            path: {
                model_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DcfSensitivityRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_fx_observations_v1_fx_observations_get: {
        parameters: {
            query?: {
                base_currency?: string | null;
                quote_currency?: string | null;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FxObservationRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_fx_observation_v1_fx_observations_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FxObservationCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["FxObservationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_agent_acknowledgment_check_v1_google_sheets_agent_operations_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentAcknowledgmentSyncRead"];
                };
            };
        };
    };
    post_google_sheets_agent_work_publish_v1_google_sheets_agent_operations__agent_role__work_publish_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsAgentWorkPublishRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsAgentWorkPublishRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_observation_sync_check_v1_google_sheets_observation_sync_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ObservationSheetCheck"];
                };
            };
        };
    };
    get_google_sheets_research_sync_candidates_v1_google_sheets_research_sync_candidates_get: {
        parameters: {
            query?: {
                status?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchCandidateRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_research_candidate_accept_v1_google_sheets_research_sync_candidates__candidate_id__accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsResearchSyncReviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_research_candidate_preview_v1_google_sheets_research_sync_candidates__candidate_id__preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_research_candidate_reject_v1_google_sheets_research_sync_candidates__candidate_id__reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsResearchSyncRejectRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_research_sync_check_v1_google_sheets_research_sync_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchSyncCheckRead"];
                };
            };
        };
    };
    post_google_sheets_research_connection_test_v1_google_sheets_research_sync_connection_test_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchConnectionTestRead"];
                };
            };
        };
    };
    get_google_sheets_research_sync_runs_v1_google_sheets_research_sync_runs_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchSyncRunRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_google_sheets_research_sync_status_v1_google_sheets_research_sync_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsResearchSyncStatusRead"];
                };
            };
        };
    };
    get_google_sheets_risk_sync_candidates_v1_google_sheets_risk_sync_candidates_get: {
        parameters: {
            query?: {
                status?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskCandidateRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_risk_candidate_accept_v1_google_sheets_risk_sync_candidates__candidate_id__accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsRiskSyncReviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_risk_candidate_preview_v1_google_sheets_risk_sync_candidates__candidate_id__preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_risk_candidate_reject_v1_google_sheets_risk_sync_candidates__candidate_id__reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsRiskSyncRejectRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_risk_sync_check_v1_google_sheets_risk_sync_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskSyncCheckRead"];
                };
            };
        };
    };
    post_google_sheets_risk_connection_test_v1_google_sheets_risk_sync_connection_test_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsConnectionTestRead"];
                };
            };
        };
    };
    get_google_sheets_risk_sync_runs_v1_google_sheets_risk_sync_runs_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskSyncRunRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_google_sheets_risk_sync_status_v1_google_sheets_risk_sync_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsRiskSyncStatusRead"];
                };
            };
        };
    };
    get_google_sheets_sync_candidates_v1_google_sheets_sync_candidates_get: {
        parameters: {
            query?: {
                status?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncCandidateRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_candidate_accept_v1_google_sheets_sync_candidates__candidate_id__accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsSyncReviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_candidate_preview_v1_google_sheets_sync_candidates__candidate_id__preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_candidate_reject_v1_google_sheets_sync_candidates__candidate_id__reject_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsSyncRejectRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_google_sheets_sync_check_v1_google_sheets_sync_check_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncCheckRead"];
                };
            };
        };
    };
    post_google_sheets_connection_test_v1_google_sheets_sync_connection_test_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsConnectionTestRead"];
                };
            };
        };
    };
    post_google_sheets_portfolio_state_publish_v1_google_sheets_sync_portfolio_state_publish_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsPortfolioStatePublishRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsPortfolioStatePublishRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_google_sheets_sync_runs_v1_google_sheets_sync_runs_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncRunRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_google_sheets_sync_status_v1_google_sheets_sync_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsSyncStatusRead"];
                };
            };
        };
    };
    post_google_sheets_thesis_watch_publish_v1_google_sheets_sync_thesis_watch_publish_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["GoogleSheetsThesisWatchPublishRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GoogleSheetsThesisWatchPublishRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_investment_thesis_revision_v1_investment_thesis_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvestmentThesisRevisionPublishContract"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestmentThesisPublicationResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    discuss_twin_v1_lean_or_leave_assistant_chat_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwinChatRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwinChatResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    lookup_saved_plant_v1_lean_or_leave_assistant_lookup_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwinLookupRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwinLookupResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_lean_demo_v1_lean_or_leave_demo_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LeanToken"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanDemo"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_twin_v1_lean_or_leave_factory_twin_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwinProject"];
                };
            };
        };
    };
    save_twin_v1_lean_or_leave_factory_twin_put: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwinSave"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwinSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_public_twin_v1_lean_or_leave_factory_twin_public_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanDocument"];
                };
            };
        };
    };
    publish_twin_v1_lean_or_leave_factory_twin_publish_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TwinPublication"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TwinPublication"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_lean_projects_v1_lean_or_leave_projects_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanSummary"][];
                };
            };
        };
    };
    create_lean_project_v1_lean_or_leave_projects_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LeanCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanProject"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_lean_project_v1_lean_or_leave_projects__project_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanProject"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    save_lean_project_v1_lean_or_leave_projects__project_id__put: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LeanSave"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanSummary"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    publish_lean_demo_v1_lean_or_leave_projects__project_id__share_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LeanPublish"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanToken"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    revoke_lean_demo_v1_lean_or_leave_projects__project_id__share_delete: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            204: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    list_lean_versions_v1_lean_or_leave_projects__project_id__versions_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanVersion"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_lean_version_v1_lean_or_leave_projects__project_id__versions__revision__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                project_id: string;
                revision: number;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LeanProject"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    propose_process_v1_lean_or_leave_vsm_draft_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["VsmRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VsmResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_listing_corporate_actions_v1_listings__listing_id__corporate_actions_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                known_at?: string | null;
                limit?: number;
            };
            header?: never;
            path: {
                listing_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CorporateActionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_listing_market_data_v1_listings__listing_id__market_data_get: {
        parameters: {
            query?: {
                history_limit?: number;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path: {
                listing_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingMarketData"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_market_bootstrap_scope_v1_market_data_bootstrap_scope_get: {
        parameters: {
            query: {
                start_date: string;
                end_date: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketBootstrapScopePreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_historical_bootstrap_review_v1_market_data_historical_bootstrap_get: {
        parameters: {
            query?: {
                run_id?: string | null;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoricalBootstrapReviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_historical_checkpoint_reconciliation_v1_market_data_historical_bootstrap__run_id__checkpoints__checkpoint_id__reconciliation_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
                checkpoint_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HistoricalBootstrapReconciliationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_market_refresh_status_v1_market_data_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketRefreshStatusRead"];
                };
            };
        };
    };
    get_model_revision_proposals_v1_model_revision_proposals_get: {
        parameters: {
            query?: {
                company_id?: string | null;
                status?: ("PENDING" | "READY" | "CONFLICT" | "INVALID" | "ACCEPTED" | "REJECTED") | null;
                limit?: number;
            };
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_model_revision_proposal_v1_model_revision_proposals_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["FinancialModelRevisionProposalV1-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalSubmissionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_model_revision_proposal_v1_model_revision_proposals__proposal_id__get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalDetailRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_model_revision_proposal_accept_v1_model_revision_proposals__proposal_id__accept_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ModelRevisionProposalDecisionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalDecisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_proposal_allocation_v1_model_revision_proposals__proposal_id__allocation_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProposalAllocationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_model_revision_proposal_preview_v1_model_revision_proposals__proposal_id__preview_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_model_revision_proposal_reject_v1_model_revision_proposals__proposal_id__reject_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                proposal_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ModelRevisionProposalRejectRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelRevisionProposalDecisionRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_operational_job_requests_v1_operations_job_requests_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_operational_job_request_v1_operations_job_requests_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["OperationalJobRequestCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_operational_job_request_v1_operations_job_requests__request_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_operational_job_request_retry_v1_operations_job_requests__request_id__retry_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                request_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    analyze_plant_v1_plants_analyze_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PlantAnalysisRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PlantAnalysis"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_portfolios_v1_portfolios_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioRead"][];
                };
            };
        };
    };
    post_portfolio_v1_portfolios_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PortfolioCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_activity_captures_v1_portfolios__portfolio_id__activity_captures_get: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureHistory"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    approve_activity_capture_v1_portfolios__portfolio_id__activity_captures_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CaptureApproval"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureReceipt"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_activity_capture_v1_portfolios__portfolio_id__activity_captures_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CashBooking-Input"] | components["schemas"]["DividendBooking-Input"] | components["schemas"]["NetDividendBooking-Input"] | components["schemas"]["TradeBooking-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CapturePreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_activity_capture_v1_portfolios__portfolio_id__activity_captures__receipt_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                receipt_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CaptureReceipt"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_execution_review_v1_portfolios__portfolio_id__agents_execution_review_get: {
        parameters: {
            query?: {
                run_id?: string | null;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionReviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_execution_review_v1_portfolios__portfolio_id__agents_execution_review_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvestorAgentStart"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionReviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_shared_exposures_history_v1_portfolios__portfolio_id__agents_shared_exposures_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestorAgentHistory_SharedExposuresResult_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    run_shared_exposure_analyst_v1_portfolios__portfolio_id__agents_shared_exposures_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["InvestorAgentStart"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvestorAgentHistory_SharedExposuresResult_"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    assumption_history_read_v1_portfolios__portfolio_id__assumption_history_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewHistory"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    assumption_reviews_read_v1_portfolios__portfolio_id__assumption_reviews_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AssumptionQueue"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_portfolio_decisions_v1_portfolios__portfolio_id__decisions_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HoldingDecision"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    portfolio_calendar_v1_portfolios__portfolio_id__earnings_calendar__month__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                month: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EarningsCalendar"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_earnings_inbox_v1_portfolios__portfolio_id__earnings_inbox_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Inbox"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    check_issuer_release_v1_portfolios__portfolio_id__earnings_inbox_check__listing_id__post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                listing_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CheckResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_release_drafts_v1_portfolios__portfolio_id__earnings_inbox_drafts_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Draft"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_release_draft_v1_portfolios__portfolio_id__earnings_inbox_drafts__draft_id__preview_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                draft_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DraftPreviewRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DraftPreview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    publish_release_draft_v1_portfolios__portfolio_id__earnings_inbox_drafts__draft_id__publish_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                draft_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DraftDecision"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": string;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_earnings_batch_v1_portfolios__portfolio_id__earnings_inbox_preview_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["BatchInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    publish_earnings_batch_v1_portfolios__portfolio_id__earnings_inbox_publish_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PublishInput"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BatchResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_earnings_sensitivity_v1_portfolios__portfolio_id__earnings_inbox_sensitivity__listing_id__post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                listing_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SensitivityRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReleaseImpact"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_review_workspace_v1_portfolios__portfolio_id__earnings_inbox_workspaces__assessment_id__get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                assessment_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewWorkspace"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    update_review_workspace_v1_portfolios__portfolio_id__earnings_inbox_workspaces__assessment_id__post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                assessment_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReviewCommand"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReviewWorkspace"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_execution_challenges_v1_portfolios__portfolio_id__execution_challenges_get: {
        parameters: {
            query?: {
                run_id?: string | null;
                company_id?: string | null;
                challenge_id?: string | null;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionChallengesRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    request_execution_challenge_v1_portfolios__portfolio_id__execution_challenges_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ExecutionChallengeRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionChallengeRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    decide_execution_challenge_v1_portfolios__portfolio_id__execution_challenges__challenge_id__decision_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                challenge_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChallengeDecisionRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExecutionChallengeRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_gain_history_v1_portfolios__portfolio_id__gain_history_get: {
        parameters: {
            query?: {
                securities_basis?: "transactions" | "published";
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GainHistory"] | null;
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    confirm_holdings_v1_portfolios__portfolio_id__holding_confirmations_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["HoldingsConfirmation"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SnapshotRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_snapshots_v1_portfolios__portfolio_id__holding_snapshots_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SnapshotRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_snapshot_v1_portfolios__portfolio_id__holding_snapshots_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SnapshotRecordRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SnapshotRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_anchor_v1_portfolios__portfolio_id__ledger_anchor_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioLedgerAnchorRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_candidates_v1_portfolios__portfolio_id__ledger_candidates_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerCandidatesRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_ledger_candidate_v1_portfolios__portfolio_id__ledger_candidates_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LedgerCandidateCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_candidate_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_publication_preview_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__publication_preview_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerPublicationPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_ledger_publication_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__publish_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LedgerPublicationCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerPublicationRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_ledger_review_v1_portfolios__portfolio_id__ledger_candidates__candidate_id__review_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LedgerAcceptCreate"] | components["schemas"]["LedgerRejectCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerCandidateRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_listings_v1_portfolios__portfolio_id__ledger_listings_get: {
        parameters: {
            query: {
                ticker: string;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerListingSearchRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ledger_ownership_v1_portfolios__portfolio_id__ledger_ownership_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LedgerOwnershipRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_ledger_preview_v1_portfolios__portfolio_id__ledger_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PortfolioLedgerPreviewCreate-Input"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioLedgerPreviewRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_portfolio_market_refresh_v1_portfolios__portfolio_id__market_refresh_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioMarketRefreshRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_portfolio_market_refresh_v1_portfolios__portfolio_id__market_refresh_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationalJobRequestRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_operations_coverage_v1_portfolios__portfolio_id__operations_coverage_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OperationsCoverage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_overview_v1_portfolios__portfolio_id__overview_get: {
        parameters: {
            query?: {
                /** @description Historical valuation and knowledge cutoff */
                as_of?: string | null;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioOverview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_portfolio_risk_v1_portfolios__portfolio_id__risk_get: {
        parameters: {
            query?: {
                window?: "6M" | "1Y" | "3Y";
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioRiskRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_portfolio_risk_assessments_v1_portfolios__portfolio_id__risk_assessments_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PortfolioRiskAssessmentsRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    read_strategy_v1_portfolios__portfolio_id__strategy_get: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MandateHistory"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    publish_strategy_v1_portfolios__portfolio_id__strategy_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MandateCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MandateHistory"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    discuss_strategy_v1_portfolios__portfolio_id__strategy_discuss_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["StrategyQuestion"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StrategyResponse"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_targets_v1_portfolios__portfolio_id__target_revisions_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TargetRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_targets_v1_portfolios__portfolio_id__target_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TargetCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TargetRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_accept_v1_portfolios__portfolio_id__target_revisions__revision_id__accept_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                revision_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TargetRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_transactions_v1_portfolios__portfolio_id__transactions_get: {
        parameters: {
            query?: {
                limit?: number;
                offset?: number;
                kind?: string | null;
            };
            header?: never;
            path: {
                portfolio_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TransactionPage"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_transaction_v1_portfolios__portfolio_id__transactions__transaction_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                transaction_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TransactionDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    correct_transaction_v1_portfolios__portfolio_id__transactions__transaction_id__corrections_post: {
        parameters: {
            query?: never;
            header?: {
                "X-Model-Proposal-Token"?: string;
            };
            path: {
                portfolio_id: string;
                transaction_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorrectionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TransactionDetail"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    preview_transaction_correction_v1_portfolios__portfolio_id__transactions__transaction_id__corrections_preview_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                portfolio_id: string;
                transaction_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CorrectionPreview"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CapturePreview"] | components["schemas"]["ExportCorrectionReview"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ranking_definitions_v1_ranking_definitions_get: {
        parameters: {
            query?: {
                ranking_type?: components["schemas"]["RankingType"] | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankingDefinitionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ranking_runs_v1_ranking_runs_get: {
        parameters: {
            query?: {
                ranking_type?: components["schemas"]["RankingType"] | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankingRunRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_ranking_run_v1_ranking_runs_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RankingRunCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankingRunRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_ranking_run_v1_ranking_runs__run_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                run_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RankingRunDetailRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_recurring_operations_status_v1_recurring_operations_status_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecurringOperationsStatusRead"];
                };
            };
        };
    };
    get_reported_fundamental_definitions_v1_reported_fundamental_definitions_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReportedFundamentalDefinitionRead"][];
                };
            };
        };
    };
    post_research_agent_acknowledgment_v1_research_agent_operations_acknowledgments_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchAgentAcknowledgmentContractV1"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentAcknowledgmentResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_research_agent_delivery_failure_v1_research_agent_operations_delivery_failures_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchAgentDeliveryFailure"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentDeliveryFailureResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_agent_events_v1_research_agent_operations_events_get: {
        parameters: {
            query?: {
                agent_role?: string | null;
                work_key?: string | null;
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentWorkEventRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_agent_proposal_status_v1_research_agent_operations_proposals__proposal_domain___candidate_id__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                proposal_domain: "MODEL" | "RESEARCH" | "THESIS" | "RISK";
                candidate_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentProposalStatusRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_research_agent_work_v1_research_agent_operations__agent_role__work_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                agent_role: "DATA_UNIVERSE_STEWARD" | "PORTFOLIO_THESIS_SENTINEL" | "MODEL_ALLOCATION_STEWARD";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchAgentWorkRequest"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchAgentWorkContractV1"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_review_queue_v1_research_queue_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
                include_complete?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchQueueRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_review_history_v1_research_queue_history_get: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchQueueCompletionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_research_queue_completion_v1_research_queue__task_id__complete_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                task_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchQueueCompletionCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchQueueCompletionResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_research_revision_v1_research_revisions_post: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ResearchRevisionPublishContract"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchPublicationResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_triggers_v1_research_triggers_get: {
        parameters: {
            query?: {
                as_of?: string | null;
                company_id?: string | null;
                trigger_type?: components["schemas"]["ResearchTriggerType"] | null;
                processing_state?: string | null;
                limit?: number;
                offset?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchTriggerReadResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_research_triggers_refresh_v1_research_triggers_refresh_post: {
        parameters: {
            query?: {
                as_of?: string | null;
                company_id?: string | null;
                lookback_days?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchTriggerRefreshResult"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_research_trigger_context_v1_research_triggers__trigger_id__context_get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                trigger_id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResearchTriggerContextRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_return_methodologies_v1_return_methodologies_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReturnMethodologiesRead"];
                };
            };
        };
    };
    get_score_definitions_v1_score_definitions_get: {
        parameters: {
            query?: {
                dimension?: components["schemas"]["ScoreDimension"] | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScoreDefinitionRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    post_listing_v1_securities__security_id__listings_post: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                security_id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ListingCreate"];
            };
        };
        responses: {
            /** @description Successful Response */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ListingRead"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_v1_universe_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CompanyRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    universe_calendar_v1_universe_earnings_calendar__month__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                month: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["EarningsCalendar"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_estimate_momentum_summary_v1_universe_estimate_momentum_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseEstimateMomentumRead"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_execution_pace_summary_v1_universe_execution_pace_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseExecutionPaceSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_market_summary_v1_universe_market_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
                as_of?: string | null;
                known_at?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseMarketSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_model_output_summary_v1_universe_model_output_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseModelOutputSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_ranking_summary_v1_universe_ranking_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseRankingSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    get_universe_score_summary_v1_universe_score_summary_get: {
        parameters: {
            query?: {
                lifecycle?: components["schemas"]["Lifecycle"] | null;
                search?: string | null;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UniverseScoreSummary"][];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    visitor_portfolio_v1_visitor_portfolio_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorPortfolio"];
                };
            };
        };
    };
    visitor_calendar_v1_visitor_portfolio_calendar__month__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                month: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorCalendar"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    visitor_company_v1_visitor_portfolio_companies__issuer___listing__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                issuer: string;
                listing: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorCompany"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    visitor_comparison_v1_visitor_portfolio_comparison_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorComparison"];
                };
            };
        };
    };
    visitor_directory_v1_visitor_portfolio_directory_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorDirectory"];
                };
            };
        };
    };
    visitor_performance_v1_visitor_portfolio_performance_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorPerformance"];
                };
            };
        };
    };
    visitor_review_v1_visitor_portfolio_review_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorReview"];
                };
            };
        };
    };
    visitor_risk_v1_visitor_portfolio_risk__window__get: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                window: "6M" | "1Y" | "3Y";
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorRisk"];
                };
            };
            /** @description Validation Error */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HTTPValidationError"];
                };
            };
        };
    };
    visitor_summary_v1_visitor_portfolio_summary_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorSummary"];
                };
            };
        };
    };
    visitor_transactions_v1_visitor_portfolio_transactions_get: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Successful Response */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VisitorTransactions"];
                };
            };
        };
    };
}
