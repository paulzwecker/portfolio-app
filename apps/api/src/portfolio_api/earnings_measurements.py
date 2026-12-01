"""Normalize explicit fiscal period labels and measurement units for earnings evidence."""

import hashlib
import json
import re
from datetime import date
from decimal import Decimal
from uuid import UUID


def label_key(value: str) -> str:
    return " ".join(value.casefold().split())


def fiscal_period(value: str) -> tuple[str, int] | None:
    # Normalize labels only where the source explicitly identifies both fiscal year and period.
    label = re.sub(r"[\s-]", "", value.upper())
    match = re.fullmatch(r"(Q[1-4]|FY|9M)(?:FY)?(\d{4})", label)
    if match:
        return match[1], int(match[2])
    match = re.fullmatch(r"FY(\d{4})(Q[1-4]|9M)", label)
    return (match[2], int(match[1])) if match else None


def decision_key(
    model_id: UUID, event_key: str, metric: str, fiscal_label: str, period_end: date
) -> str:
    """One decision stream for the same model, event and reported metric/period across sources."""
    scope = [
        str(model_id),
        event_key,
        label_key(metric),
        fiscal_period(fiscal_label) or label_key(fiscal_label),
        period_end.isoformat(),
    ]
    return hashlib.sha256(json.dumps(scope, separators=(",", ":")).encode()).hexdigest()


def measurement_unit(unit: str) -> tuple[str, Decimal]:
    label = label_key(unit)
    if label in {"%", "percent", "percentage"}:
        return "ratio", Decimal("0.01")
    if label in {"ratio", "fraction", "decimal ratio"}:
        return "ratio", Decimal(1)
    # Currency or share counts can be safely rescaled; per-share prices,
    # constant-currency measures, and unrecognized labels retain their original unit.
    match = re.fullmatch(r"([a-z]{3}|shares)(?: (thousand|million|billion))?", label)
    if not match:
        match = re.fullmatch(r"(thousand|million|billion) (shares)", label)
        if not match:
            return label, Decimal(1)
        base, scale = match[2], match[1]
    else:
        base, scale = match[1], match[2]
    return base, Decimal({None: 1, "thousand": 1000, "million": 10**6, "billion": 10**9}[scale])


# A verified metric name alone does not establish equivalence to a model assumption.
# Use explicit accounting/share basis. New bases require a reviewed mapping.
_FIELDS = {
    ("revenue_growth", "consolidated reported nominal revenue growth year over year"): (
        "UFCF_DCF_10Y_FADE",
        "OWNER_CASH_FLOW_10Y",
    ),
    ("ebit_margin", "consolidated reported ebit divided by reported revenue"): (
        "UFCF_DCF_10Y_FADE",
    ),
    ("capex_to_revenue", "cash additions to property and equipment divided by reported revenue"): (
        "UFCF_DCF_10Y_FADE",
    ),
    ("diluted_shares", "annual diluted common share count used for owner cash flow per share"): (
        "OWNER_CASH_FLOW_10Y",
    ),
}


def matches_model_field(metric: str, basis: str, model_type: str) -> bool:
    field = label_key(metric).replace(" ", "_")
    return model_type in _FIELDS.get((field, label_key(basis)), ())
