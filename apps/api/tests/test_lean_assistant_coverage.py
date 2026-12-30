"""Shared positive editor examples must exercise every allowed API field."""

import json
from pathlib import Path

import pytest

from portfolio_api.lean_chat import _FIELDS, TwinObjectChange

FIXTURES = Path(__file__).parents[3] / "packages/contracts/fixtures/twin-assistant.json"


def test_editors_accept_the_web_examples_and_cover_every_field() -> None:
    examples: dict[str, list[dict[str, str]]] = json.loads(FIXTURES.read_text())
    refs = {
        ref: ref.split(":")[0]
        for ref in (
            "equipment:M1",
            "equipment:M2",
            "equipment:F1",
            "location:h",
            "location:lab",
            "location:room",
            "material:base",
            "material:product",
            "material:paper",
            "vehicle:v1",
            "vehicle:v2",
            "device:d1",
            "device:d2",
        )
    }
    covered: dict[str, set[str]] = {}
    for target, cases in examples.items():
        editor = target.removeprefix("create:").split(":")[0]
        for fields in cases:
            proposal = TwinObjectChange.model_validate(
                {
                    "id": target,
                    "reason": "Editor coverage",
                    "assumption": False,
                    "fields": [{"key": k, "value": v} for k, v in fields.items()],
                }
            )
            proposal.verify_fields({**refs, target: editor})
            covered.setdefault(editor, set()).update(fields)
    assert covered == _FIELDS


@pytest.mark.parametrize(
    ("fields", "assumption"),
    [
        ({"recipe": "Blend", "removeRecipe": "yes"}, True),
        ({"recipe": "Blend", "phase": "Charge", "removePhase": "yes"}, True),
        ({"recipe": "Blend", "ingredient": "material:base", "removeInput": "yes"}, True),
        ({"recipe": "Blend", "phaseMinutes": "25"}, False),
        ({"recipe": "Blend", "amount": "50", "ingredient": "equipment:M2"}, False),
        ({"recipe": "new", "recipeName": "Blend"}, False),
        ({"recipe": "Blend", "webSpeed": "-12"}, False),
        (
            {
                "activity": "cleaning",
                "changeFrom": "H1",
                "changePeople": "3",
                "changeMinutes": "90",
            },
            False,
        ),
        (
            {
                "activity": "cleaning",
                "changeFrom": "H1",
                "changeTo": "H2",
                "changePeople": "3",
                "changeMinutes": "none",
            },
            True,
        ),
        ({"activity": "setup", "timing": "immediately"}, False),
    ],
)
def test_incomplete_or_destructive_nested_edits(fields: dict[str, str], assumption: bool) -> None:
    change = TwinObjectChange.model_validate(
        {
            "id": "equipment:M1",
            "reason": "Review",
            "assumption": assumption,
            "fields": [{"key": k, "value": v} for k, v in fields.items()],
        }
    )
    with pytest.raises(ValueError):
        change.verify_fields(
            {"equipment:M1": "equipment", "equipment:M2": "equipment", "material:base": "material"}
        )


@pytest.mark.parametrize(
    ("inputs", "amounts"),
    [
        ("material:base,material:additive", "25"),
        ("material:base,material:additive", "25;-1"),
        ("material:base,material:base", "20;5"),
        ("material:base,material:product", "25;1"),
    ],
)
def test_bad_bom_cannot_be_proposed(inputs: str, amounts: str) -> None:
    fields = {
        "recipe": "new",
        "recipeName": "Mix",
        "recipeOutput": "material:product",
        "phaseMinutes": "90",
        "ingredient": inputs,
        "amount": amounts,
    }
    change = TwinObjectChange.model_validate(
        {
            "id": "equipment:M1",
            "reason": "Review recipe",
            "assumption": False,
            "fields": [{"key": k, "value": v} for k, v in fields.items()],
        }
    )
    with pytest.raises(ValueError):
        change.verify_fields(
            {
                "equipment:M1": "equipment",
                "material:base": "material",
                "material:additive": "material",
                "material:product": "material",
            }
        )
