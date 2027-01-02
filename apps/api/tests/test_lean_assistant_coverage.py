"""Shared positive editor examples must exercise every allowed API field."""

import json
from pathlib import Path

import pytest

from portfolio_api.lean_chat import _FIELDS, TwinObjectChange
from portfolio_api.lean_lookup import _recipe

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
        ({"recipe": "Blend", "removeFilling": "yes"}, True),
        ({"recipe": "Blend", "removeFilling": "no"}, False),
        ({"recipe": "Blend", "fillPack": "Drum"}, False),
        ({"recipe": "Blend", "minutesPerContainer": "2"}, False),
        ({"recipe": "Blend", "minutesPerContainer": "0", "minutesPerSlot": "1"}, False),
        ({"recipe": "Blend", "minutesPerContainer": "1", "minutesPerSlot": "1,5"}, False),
        ({"recipe": "Blend", "minutesPerContainer": "3", "minutesPerSlot": "10081"}, False),
        (
            {"recipe": "Blend", "minutesPerContainer": "3", "minutesPerSlot": "1", "crew": "2"},
            False,
        ),
        ({"recipe": "Blend", "phase": "Charge", "removePhase": "yes"}, True),
        ({"recipe": "Blend", "ingredient": "material:base", "removeInput": "yes"}, True),
        ({"recipe": "Blend", "phaseMinutes": "25"}, False),
        ({"recipe": "Blend", "phase": "Pour", "phaseCharge": "equipment:M2"}, False),
        (
            {
                "recipe": "Blend",
                "phase": "Pour",
                "phaseCharge": "material:base",
                "phaseMode": "automatic",
            },
            False,
        ),
        (
            {
                "recipe": "Blend",
                "phase": "Pour",
                "phaseCharge": "material:base",
                "phasePeople": "0",
            },
            False,
        ),
        ({"recipe": "Blend", "phase": "Pour", "phaseCharge": "none"}, True),
        ({"recipe": "Blend", "phase": "Pour", "phaseCheck": "none"}, True),
        ({"recipe": "Blend", "phase": "Pour", "phasePosition": "0"}, False),
        ({"recipe": "Blend", "phase": "Pour", "phaseCheck": "material:base"}, False),
        (
            {
                "recipe": "Blend",
                "phase": "Pour",
                "phaseCheck": "material:base",
                "shortfall": "1",
                "topUpMinutes": "1.5",
            },
            False,
        ),
        (
            {
                "recipe": "Blend",
                "phase": "Pour",
                "phaseCheck": "material:base",
                "shortfall": "1",
                "topUpMinutes": "0",
            },
            False,
        ),
        (
            {
                "recipe": "Blend",
                "phase": "Pour",
                "phaseCheck": "material:base",
                "shortfall": "-1",
                "topUpMinutes": "4",
            },
            False,
        ),
        ({"recipe": "Blend", "phase": "Pour", "shortfall": "1", "topUpMinutes": "4"}, False),
        ({"recipe": "Blend", "amount": "50", "ingredient": "equipment:M2"}, False),
        ({"recipe": "new", "recipeName": "Blend"}, False),
        ({"recipe": "Blend", "webSpeed": "-12"}, False),
        ({"recipe": "Film", "startupScrapM": "-1"}, False),
        ({"recipe": "Film", "changeoverScrapM": "1000001"}, False),
        ({"recipe": "Film", "changeoverScrapM": "0.001"}, False),
        ({"startupScrapM": "25"}, False),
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


def test_recipe_lookup_describes_check_and_conditional_top_up_without_raw_references() -> None:
    rows = _recipe(
        {
            "name": "M1",
            "recipe_name": "Blend",
            "recipe_inputs": [
                {"name": "Base", "materialId": "local-1", "amount": 10, "unit": "kg"}
            ],
            "recipe_phases": [
                {"name": "Add", "minutes": 2, "charge": "local-1"},
                {
                    "name": "Confirm",
                    "minutes": 4,
                    "check": {
                        "materialId": "local-1",
                        "shortfall": 1.5,
                        "topUpMinutes": 2,
                        "notes": "private",
                    },
                },
            ],
        }
    )
    assert "Charge Base" in rows
    assert rows[-4:] == ["Check Base", "1.5 kg shortfall", "2 min top-up if short", "4 min recheck"]
    assert "local-1" not in str(rows) and "private" not in str(rows)


def test_recipe_lookup_reports_both_web_losses_even_when_one_is_zero() -> None:
    rows = _recipe(
        {
            "name": "F1",
            "recipe_name": "Film",
            "recipe_inputs": [],
            "recipe_phases": [],
            "recipe_startupScrapM": 12.5,
            "recipe_changeoverScrapM": 0,
        }
    )
    assert "Startup scrap 12.5 m per run" in rows
    assert "Changeover scrap 0 m per run" in rows


def test_recipe_lookup_uses_filling_times_and_excludes_the_replaced_duration() -> None:
    rows = _recipe(
        {
            "name": "M1",
            "recipe_name": "Blend",
            "recipe_inputs": [],
            "recipe_phases": [{"name": "Fill containers", "minutes": 45}],
            "recipe_filling": {
                "container": "Drum",
                "minutesPerContainer": 7,
                "minutesPerSlot": 0,
                "private": "do not share",
            },
        }
    )
    assert "Filling · Drum" in rows and "7 min per container" in rows
    assert "0 min per slot" in rows and "timed by pack" in rows
    assert "45 min" not in str(rows) and "do not share" not in str(rows)
