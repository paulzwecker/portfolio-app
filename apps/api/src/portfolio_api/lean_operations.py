"""Reject incomplete or mixed nested operations before returning a proposal."""

import re

_PHASE = {
    "phaseName",
    "phaseMinutes",
    "phaseMode",
    "phasePeople",
    "phasePosition",
    "phaseCharge",
    "phaseCheck",
    "shortfall",
    "topUpMinutes",
    "removePhase",
}
_FILL_TIMES = {"minutesPerContainer", "minutesPerSlot"}
RECIPE_FIELDS = {
    *_PHASE,
    *_FILL_TIMES,
    "fillPack",
    "removeFilling",
    "recipe",
    "recipeName",
    "recipeOutput",
    "recipeSource",
    "removeRecipe",
    "ingredient",
    "amount",
    "basis",
    "removeInput",
    "bottomPaper",
    "phase",
    "webSpeed",
    "startupScrapM",
    "changeoverScrapM",
    "startupScrapKg",
    "changeoverScrapKg",
    "runLength",
    "rollWidth",
    "rolls",
    "minLength",
    "maxLength",
}
MATRIX_FIELDS = {
    "changeFrom",
    "changeTo",
    "changePeople",
    "activity",
    "changeMinutes",
    "timing",
    "afterIdleMinutes",
}
_NEW = {"recipe", "recipeOutput", "recipeName", "ingredient", "amount", "phaseMinutes"}
_RANGES = {
    "amount": (1e-9, 1e9),
    "phaseMinutes": (0.01, 1e6),
    "phasePeople": (0, 30),
    "phasePosition": (1, 1e6),
    "shortfall": (0, 1e9),
    "topUpMinutes": (1, 10080),
    "minutesPerContainer": (1, 10080),
    "minutesPerSlot": (0, 10080),
    "webSpeed": (0.01, 10000),
    "startupScrapM": (0, 1e6),
    "changeoverScrapM": (0, 1e6),
    "startupScrapKg": (0, 1e6),
    "changeoverScrapKg": (0, 1e6),
    "rolls": (1, 1000),
    "runLength": (0.01, 1e6),
    "rollWidth": (0.01, 1e6),
    "minLength": (0.01, 1e6),
    "maxLength": (0.01, 1e6),
    "changePeople": (1, 30),
    "changeMinutes": (0, 999999),
    "afterIdleMinutes": (1, 10080),
}
_OPTIONS = {
    "phaseMode": {"manual", "continuous", "automatic"},
    "basis": {"roll", "m", "m2"},
    "activity": {"setup", "cleaning", "film", "paper", "fibre"},
    "timing": {"included", "extra", "parallel"},
}


def check_operation(f: dict[str, str], creating: bool) -> None:
    keys = set(f)
    if not keys & (MATRIX_FIELDS | RECIPE_FIELDS):
        return
    if creating:
        raise ValueError("Select existing equipment")
    if keys & RECIPE_FIELDS:
        fresh = f.get("recipe") == "new"
        if (
            "recipe" not in f
            or len(f) < 2
            or not keys <= RECIPE_FIELDS
            or (fresh and (keys != _NEW or f["recipeOutput"] == "none"))
            or (not fresh and "recipeOutput" in f)
            or (
                "recipeSource" in f
                and (keys != {"recipe", "recipeSource"} or f["recipeSource"] == "none")
            )
            or (
                "ingredient" in f
                and (f["ingredient"] == "none" or not keys & {"amount", "removeInput"})
            )
            or ("ingredient" not in f and keys & {"amount", "basis", "removeInput"})
            or (not fresh and (("phase" in f) != bool(keys & _PHASE)))
            or (f.get("phase") == "new" and not {"phaseName", "phaseMinutes"} <= keys)
        ):
            raise ValueError("Incomplete recipe operation")
        if (keys & _FILL_TIMES or "fillPack" in f) and (
            not _FILL_TIMES <= keys <= _FILL_TIMES | {"recipe", "fillPack"}
            or ("fillPack" in f and not f["fillPack"].strip())
        ):
            raise ValueError("Specify both filling times for one recipe")
        link = f.get("phaseCharge", f.get("phaseCheck"))
        if (
            {"phaseCharge", "phaseCheck"} <= keys
            or (link == "none" and f.get("phase") == "new")
            or (link and link != "none" and f.get("phaseMode") == "automatic")
            or ("phaseCheck" in f and link != "none" and not {"shortfall", "topUpMinutes"} <= keys)
            or (("phaseCheck" not in f or link == "none") and keys & {"shortfall", "topUpMinutes"})
        ):
            raise ValueError("Invalid mixing phase")
        if "ingredient" in f:
            inputs = [ref.strip() for ref in f["ingredient"].split(",")]
            if (not fresh and len(inputs) != 1) or (
                fresh
                and (f["recipeOutput"] in inputs or len(inputs) != len(f["amount"].split(";")))
            ):
                raise ValueError("Check input and output materials and their amounts")
        for key, allowed in {
            "removePhase": {"recipe", "phase", "removePhase"},
            "removeInput": {"recipe", "ingredient", "removeInput"},
            "removeRecipe": {"recipe", "removeRecipe"},
            "removeFilling": {"recipe", "removeFilling"},
        }.items():
            if key in f and (f[key] != "yes" or keys != allowed):
                raise ValueError("Invalid nested removal")
    elif not keys <= MATRIX_FIELDS or (
        keys != {"afterIdleMinutes"}
        and keys != {"activity", "timing"}
        and ("timing" in f or not MATRIX_FIELDS - {"timing", "afterIdleMinutes"} <= keys)
    ):
        raise ValueError("Incomplete matrix operation")
    for key in keys & _OPTIONS.keys():
        if f[key] not in _OPTIONS[key]:
            raise ValueError("Unknown operation option")
    for key in keys & _RANGES.keys():
        raw = f[key]
        if raw == "none" and key in {"changeMinutes", "afterIdleMinutes", "webSpeed"}:
            continue
        low, high = _RANGES[key]
        for part in raw.split(";") if key == "amount" and f.get("recipe") == "new" else [raw]:
            value_text = part.strip()
            if not re.fullmatch(r"[0-9]+(?:[.,][0-9]+)?", value_text):
                raise ValueError("Invalid operation number")
            value = float(value_text.replace(",", "."))
            if "Scrap" in key and round(value, 2) != value:
                raise ValueError("Use up to two decimals for scrap")
            if not low <= value <= high or (
                key
                in {
                    "rolls",
                    "phasePeople",
                    "changePeople",
                    "afterIdleMinutes",
                    "phasePosition",
                    "topUpMinutes",
                    *_FILL_TIMES,
                }
                and not value.is_integer()
            ):
                raise ValueError("Invalid operation range")
            if (
                key == "phasePeople"
                and value == 0
                and f.get("phaseCharge", f.get("phaseCheck", "none")) != "none"
            ):
                raise ValueError("Manual mixer work requires staff")
