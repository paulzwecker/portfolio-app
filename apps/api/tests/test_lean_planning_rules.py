"""Public Factory Twin plans keep validated, editable rules only."""

from typing import Any, cast

import pytest

from portfolio_api.lean_public_twin import public_twin


def publish(**changes: Any) -> dict[str, Any]:
    rules = {
        "film": {"unit": "weeks", "value": 1},
        "tape": {"unit": "days", "value": 2},
        "slit": {"unit": "hours", "value": 0},
        "cadence": {"unit": "hours", "value": 4},
        "overrides": {"P1": {"tape": {"unit": "hours", "value": 11}}},
        **changes,
    }
    source = {"site": {"products": [{"id": "P1"}]}, "study": {"plan": {"rules": rules}}}
    return cast(dict[str, Any], public_twin(source)["study"]["plan"]["rules"])


def test_publish_rules_and_named_product_exceptions() -> None:
    assert publish()["overrides"] == {"P1": {"tape": {"unit": "hours", "value": 11}}}


@pytest.mark.parametrize(
    "change",
    [
        {"overrides": {"other": {"tape": {"unit": "hours", "value": 1}}}},
        {"tape": {"unit": "days", "value": False}},
        {"film": {"unit": "hours", "value": -1}},
        {"cadence": {"unit": "weeks", "value": 1}},
        {"slit": {"unit": "hours", "value": 8736}},
        {"slit": {"unit": "hours", "value": 1, "private": "draft"}},
    ],
)
def test_invalid_or_private_fields_are_not_published(change: dict[str, Any]) -> None:
    with pytest.raises(ValueError, match="planning"):
        publish(**change)
