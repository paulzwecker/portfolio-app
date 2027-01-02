"""Public Factory Twin fields. Private draft extensions stay private by default.

The web engine owns Site and WeekStudy validation. Publishing is a separate
boundary: never copy a draft object wholesale, even inside a recipe or a state.
"""

import json
import math
import re
import sys
from collections import Counter
from collections.abc import Callable
from datetime import date
from typing import Any

from portfolio_api.lean_cargo import CARRIER_LIMITS, MAX_CONTAINERS_PER_SLOT, validated_cargo

type Fields = dict[str, Any]
type Project = Callable[[Any], Any]


def _object(names: str, **children: Project) -> Callable[[Any], Fields]:
    """Select scalar fields and explicitly project each allowed child."""
    keys = names.split()

    def select(source: Any) -> Fields:
        if not isinstance(source, dict):
            raise ValueError("Expected a record")
        result = {key: source[key] for key in keys if key in source}
        if not all(type(v) in (str, int, float, bool) for v in result.values()):
            raise ValueError("Expected scalar fields")
        for key, project in children.items():
            if key in source:
                result[key] = project(source[key])
        return result

    return select


def _list(project: Project) -> Callable[[Any], list[Any]]:
    def select(source: Any) -> list[Any]:
        if not isinstance(source, list):
            raise ValueError("Expected a list")
        return [project(item) for item in source]

    return select


def _text(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Expected a string")
    return value


_DEPARTMENTS = ("Planning", "Purchasing", "Warehouse", "Lab", "Quality", "Maintenance")


def _planner(value: Any) -> Fields:
    # Only inputs to the planning process travel with a plant. Do not copy
    # simulation decisions, observed disruptions or operator notes.
    if (
        not isinstance(value, dict)
        or set(value) != {"sequence", "minutes", "recovery", "reviewMinutes"}
        or value["sequence"] not in ("due", "priority")
        or value["recovery"] not in ("fixed", "review")
        or any(
            type(value[k]) is not int or not 1 <= value[k] <= 1440
            for k in ("minutes", "reviewMinutes")
        )
    ):
        raise ValueError("Invalid production planner")
    return {k: value[k] for k in ("sequence", "minutes", "recovery", "reviewMinutes")}


def _department_staff(value: Any) -> Fields:
    shifts = ("Früh", "Spät", "Nacht")
    if not isinstance(value, dict) or set(value) != set(_DEPARTMENTS):
        raise ValueError("Invalid department staff")
    result: Fields = {}
    for department in _DEPARTMENTS:
        row = value[department]
        if (
            not isinstance(row, dict)
            or set(row) != set(shifts)
            or any(type(n) is not int or not 0 <= n <= 99 for n in row.values())
        ):
            raise ValueError("Invalid shift staffing")
        result[department] = {shift: row[shift] for shift in shifts}
    return result


def _lab_work(value: Any) -> Fields:
    # Production samples may book the shared Lab team. Never publish named
    # assignees, notes or observations alongside these four protocol settings.
    keys = ("people", "preparation", "attended", "review")
    if (
        not isinstance(value, dict)
        or set(value) != set(keys)
        or type(value["people"]) is not int
        or not 1 <= value["people"] <= 30
        or type(value["attended"]) is not bool
        or any(
            type(value[k]) is not int or not 0 <= value[k] <= 1_000_000
            for k in ("preparation", "review")
        )
        or not (value["attended"] or value["preparation"] or value["review"])
    ):
        raise ValueError("Invalid Lab work settings")
    return {key: value[key] for key in keys}


def _owner(value: Any) -> str:
    name = _text(value)
    if name not in (*_DEPARTMENTS, "Production"):
        raise ValueError("Invalid process owner")
    return name


def _attendance(value: Any) -> str:
    if value not in ("manual", "automatic", "continuous"):
        raise ValueError("Invalid phase attendance")
    return _text(value)


def _break_mode(value: Any) -> str:
    if value not in ("fixed", "staggered", "random", "adaptive"):
        raise ValueError("Invalid break strategy")
    return _text(value)


def _shift_policy(value: Any) -> Fields:
    window = _object("earliest latest duration")
    flags = ("enabled", "relief", "interruptSetup", "autonomousMixing")
    result = _object(
        "enabled relief interruptSetup autonomousMixing walkMinutes handoverMinutes seed",
        mode=_break_mode,
        regular=window,
        flexible=window,
    )(value)
    if len(result) != 10 or any(type(result[k]) is not bool for k in flags):
        raise ValueError("Invalid shift policy")
    for key in ("walkMinutes", "handoverMinutes", "seed"):
        low, high = (1, 2_147_483_647) if key == "seed" else (0, 480)
        if type(result[key]) is not int or not low <= result[key] <= high:
            raise ValueError("Invalid shift parameter")
    after = 0
    for kind in ("regular", "flexible"):
        slot = result[kind]
        if len(slot) != 3 or any(type(v) is not int for v in slot.values()):
            raise ValueError("Invalid break window")
        if not after <= slot["earliest"] <= slot["latest"] or slot["duration"] < 1:
            raise ValueError("Invalid break window")
        after = slot["latest"] + slot["duration"]
        if after > 480:
            raise ValueError("Break exceeds shift")
    return result


_strings = _list(_text)


def validate_absence(source: Any) -> Fields:
    # Private simulation input. The public roster deliberately excludes it.
    if not isinstance(source, dict) or set(source) - {"kind", "origin", "params", "note"}:
        raise ValueError("Invalid absence settings")
    values = source.get("params")
    if (
        source.get("kind") not in ("binomial", "empirical")
        or source.get("origin") not in ("assumption", "expert", "measured", "fitted")
        or not isinstance(source.get("note", ""), str)
        or len(source.get("note", "")) > 200
        or not isinstance(values, list)
        or not 1 <= len(values) <= (1 if source["kind"] == "binomial" else 2048)
        or any(type(n) not in (int, float) or not 0 <= n <= 100 for n in values)
    ):
        raise ValueError("Invalid absence settings")
    return source


def _duty_windows(duties: list[Any]) -> None:
    windows: list[tuple[int, int]] = []
    for row in duties:
        if not isinstance(row, dict) or set(row) != {"start", "end", "days"}:
            raise ValueError("Invalid shift")
        start, end, days = row["start"], row["end"], row["days"]
        if (
            any(type(t) is not int or not 0 <= t < 1440 for t in (start, end))
            or start == end
            or not isinstance(days, str)
            or not re.fullmatch("[-ROX]{7}", days)
            or days == "-------"
        ):
            raise ValueError("Invalid weekly pattern")
        for day in range(-1, 8):
            if days[day % 7] != "-":
                at = day * 1440 + start
                windows.append((at, at + (end - start) % 1440))
    windows.sort()
    if any(windows[i - 1][1] > windows[i][0] for i in range(1, len(windows))):
        raise ValueError("Shifts may not overlap")


def validate_shift_models(site: Fields) -> None:
    models = site.get("shiftModels", [])
    if not isinstance(models, list) or len(models) > 24:
        raise ValueError("Invalid shift models")
    sizes: dict[str, int] = {}
    names: set[str] = set()
    for model in models:
        if not isinstance(model, dict) or model.keys() - {
            "id",
            "name",
            "teams",
            "cadence",
            "reverse",
            "offset",
            "sundayNight",
            "duties",
            "absence",
        }:
            raise ValueError("Invalid shift model")
        key, name, size = model.get("id"), model.get("name"), model.get("teams")
        offset, cadence, duties = model.get("offset"), model.get("cadence"), model.get("duties")
        if (
            not isinstance(key, str)
            or not re.fullmatch(r"[a-zA-Z0-9_-]{1,60}", key)
            or key in sizes
            or not isinstance(name, str)
            or not name.strip()
            or len(name) > 60
            or re.search(r"[\x00-\x1f\x7f-\x9f]", name)
            or name.strip().lower() in names
            or type(size) is not int
            or not 1 <= size <= 4
            or type(offset) is not int
            or not 0 <= offset < size
            or cadence not in ("weekly", "fixed", "blocks")
            or type(model.get("reverse")) is not bool
            or type(model.get("sundayNight")) is not bool
            or not isinstance(duties, list)
            or not 1 <= len(duties) <= min(3, size)
            or (cadence == "fixed" and len(duties) != size)
        ):
            raise ValueError("Invalid shift model")
        _duty_windows(duties)
        rates = model.get("absence", {})
        if not isinstance(rates, dict) or rates.keys() - {"Production", "Lab", "Warehouse"}:
            raise ValueError("Invalid team")
        for rate in rates.values():
            validate_absence(rate)
        sizes[key] = size
        names.add(name.strip().lower())
    for roster in [site.get("people", []), *site.get("teams", {}).values()]:
        for person in roster:
            if "rotation" not in person:
                continue
            link = person["rotation"]
            if (
                not isinstance(link, dict)
                or set(link) != {"modelId", "team"}
                or not isinstance(link["modelId"], str)
                or type(link["team"]) is not int
                or not 0 <= link["team"] < sizes.get(link["modelId"], 0)
                or person.get("shift") != ("Früh", "Spät", "Nacht")[link["team"] % 3]
            ):
                raise ValueError("Invalid team assignment")


_worker = _object(
    "id name shift assignment", skills=_strings, training=_strings, rotation=_object("modelId team")
)
_roster = _list(_worker)


def _private_member(source: Any) -> Fields:
    member = _worker(source)
    if "absence" in source:
        member["absence"] = validate_absence(source["absence"])
    return member


_position = _object("x y")
_inputs = _list(_object("materialId name amount unit basis"))


def _phase(source: Any) -> Fields:
    phase = _object(
        "name minutes people",
        attendance=_attendance,
        charge=_text,
        check=_object("shortfall topUpMinutes", materialId=_text),
    )(source)
    if "people" in phase:
        count = phase["people"]
        if (
            type(count) is not int
            or not 0 <= count <= 30
            or ("attendance" in phase and (phase["attendance"] == "automatic") != (count == 0))
        ):
            raise ValueError("Invalid phase staffing")
    return phase


_phases = _list(_phase)


def _containers_per_slot(pack: Fields, material: Fields) -> int:
    # Match fillingPack and material-policy.ts. An alternative never inherits
    # the default pack's occupancy, even for an older plant without a carrier.
    if "containersPerSlot" in pack:
        return int(pack["containersPerSlot"])
    if pack is material and "carrier" not in pack and pack["unit"].lower() == "kg":
        name, kg = pack["container"].lower(), pack["quantity"]
        if name == "drum" and (kg == 200 or (material.get("id") == "h4" and kg == 80)):
            return 2
        if name == "pail" and kg == 10:
            return 25
    return 1


def _recipe_scrap(recipe: Fields, kind: Any) -> None:
    mass = {"startupScrapKg", "changeoverScrapKg"}
    length = {"startupScrapM", "changeoverScrapM"}
    keys = recipe.keys() & (mass | length)
    if not keys:
        return
    for key in keys:
        value = recipe[key]
        if (
            type(value) not in (int, float)
            or not 0 <= value <= 1_000_000
            or round(value, 2) != value
        ):
            raise ValueError("Invalid scrap quantity")
    if kind in ("film", "tape") and recipe.get("web") and keys <= length:
        return
    rows = recipe.get("inputs", [])
    unit = "kg" if kind == "mixer" else "m"
    amounts = [row.get("amount") for row in rows if _text(row.get("unit")).strip().lower() == unit]
    if (
        not (
            (kind == "mixer" and keys <= mass and len(amounts) == len(rows))
            or (kind == "slitter" and keys <= length and len(amounts) == 1)
        )
        or not amounts
        or any(type(n) not in (int, float) or not 0 < n <= sys.float_info.max for n in amounts)
        or sum(amounts) - sum(recipe[k] for k in keys) <= 1e-8
    ):
        raise ValueError("Check recipe scrap and usable quantity")


def _filling(
    recipe: Fields, asset: Fields, products: dict[str, Fields], materials: dict[str, Fields]
) -> None:
    config = recipe["filling"]
    if (
        asset.get("kind") != "mixer"
        or "packaging" in recipe
        or type(config.get("minutesPerContainer")) is not int
        or not 1 <= config["minutesPerContainer"] <= 10080
        or type(config.get("minutesPerSlot")) is not int
        or not 0 <= config["minutesPerSlot"] <= 10080
    ):
        raise ValueError("Invalid filling times")
    if not recipe.get("inputs") or any(
        _text(row.get("unit")).strip().lower() != "kg"
        or type(row.get("amount")) not in (int, float)
        or not 0 < row["amount"] <= sys.float_info.max
        for row in recipe["inputs"]
    ):
        raise ValueError("Invalid filling quantities")
    product = products.get(recipe.get("productId", ""), {})
    step: Fields = next(
        (s for s in product.get("steps", []) if s.get("id") == recipe.get("stepId")),
        {},
    )
    output = step.get("outputMaterialId")
    if step and not output:
        # Older recipes link the output through the mixer's pickup flow.
        ids = {
            f["materialId"]
            for f in product.get("flows", [])
            if f.get("kind") == "material"
            and f.get("from", {}).get("assetId") == asset.get("id")
            and f.get("materialId")
        }
        if len(ids) == 1:
            output = ids.pop()
    material = materials.get(output or "", {})
    if step.get("kind") != "mixer" or _text(material.get("unit")).strip().lower() != "kg":
        raise ValueError("Invalid filling material")
    pack = material
    if "container" in config:
        matches = [
            p
            for p in (material, *material.get("packVariants", []))
            if _text(p.get("container")).strip() == config["container"]
        ]
        if len(matches) != 1:
            raise ValueError("Select a unique output pack")
        pack = matches[0]
    if (
        not _text(pack.get("container")).strip()
        or type(pack.get("quantity")) not in (int, float)
        or not 0 < pack["quantity"] <= sys.float_info.max
    ):
        raise ValueError("Invalid filling pack")
    # Mirror batchContainers for decimal pack sizes at the 200-load boundary.
    kg = 0.0
    for row in recipe["inputs"]:
        kg += row["amount"]
    kg -= recipe.get("startupScrapKg", 0) + recipe.get("changeoverScrapKg", 0)
    count = kg / pack["quantity"]
    if not math.isfinite(count) or (
        math.ceil(count - sys.float_info.epsilon * count)
        > 200 * _containers_per_slot(pack, material)
    ):
        raise ValueError("A batch requires at most 200 load units")

    mixing = False
    filled = False
    cleaning = False
    for phase in recipe.get("phases", []):
        name = _text(phase.get("name")).strip().lower()
        if name in ("cleaning", "reinigen", "reinigung"):
            cleaning = True
        elif filled or cleaning:
            raise ValueError("Fill after mixing and before cleaning")
        elif name in ("fill", "fill containers", "abfüllen"):
            if (
                "charge" in phase
                or "check" in phase
                or phase.get("attendance") == "automatic"
                or phase.get("people") == 0
            ):
                raise ValueError("Invalid filling phase")
            filled = True
        else:
            mixing = True
    if not mixing:
        raise ValueError("Missing mixing phase")


def _mixing_steps(recipe: Fields, kind: Any, materials: dict[str, Fields]) -> None:
    charged: set[str] = set()
    checked: set[str] = set()
    for phase in recipe.get("phases", []):
        if "charge" not in phase and "check" not in phase:
            continue
        check = phase.get("check", {})
        ref = phase.get("charge", check.get("materialId"))
        inputs = [row for row in recipe.get("inputs", []) if row.get("materialId") == ref]
        if (
            kind != "mixer"
            or ("charge" in phase and "check" in phase)
            or phase.get("attendance") not in ("manual", "continuous")
            or _text(phase.get("name")).strip().lower() in ("cleaning", "reinigen", "reinigung")
            or type(phase.get("minutes")) not in (int, float)
            or not 0 < phase["minutes"] < math.inf
            or not ref
            or not ref.strip()
            or ref not in materials
            or len(inputs) != 1
            or not _text(inputs[0].get("unit")).strip()
            or type(inputs[0].get("amount")) not in (int, float)
            or not 0 < inputs[0]["amount"] < math.inf
        ):
            raise ValueError("Invalid mixing phase")
        if "charge" in phase:
            if ref in charged:
                raise ValueError("Duplicate mixer charge")
            charged.add(ref)
            continue
        if (
            ref not in charged
            or ref in checked
            or type(check.get("shortfall")) not in (int, float)
            or not 0 <= check["shortfall"] < inputs[0]["amount"]
            or type(check.get("topUpMinutes")) is not int
            or not 1 <= check["topUpMinutes"] <= 10080
        ):
            raise ValueError("Invalid mixer quantity check")
        checked.add(ref)


def resource_records(site: Fields, *, private: bool = False) -> Fields:
    """Validate shared references and expose only operational fields and anonymous codes."""
    roster = _list(_private_member) if private else _roster
    data = _object(
        "",
        teams=_object("", Lab=roster, Warehouse=roster),
        vehicles=_list(_object("id name status type slots payloadKg speedKmh refrigerated")),
        labDevices=_list(_object("id name status labId")),
    )(site)
    if not data:
        return data
    labs = {
        a["id"]
        for a in site.get("assets", [])
        if isinstance(a, dict) and a.get("kind") == "lab" and isinstance(a.get("id"), str)
    }
    for team, key, prefix in (("Lab", "labDevices", "L"), ("Warehouse", "vehicles", "W")):
        ids: set[str] = set()
        names: set[str] = set()
        for item in data.get(key, []):
            identifier = _text(item.get("id"))
            name = _text(item.get("name"))
            if (
                not identifier
                or identifier != identifier.strip()
                or identifier in ids
                or not 1 <= len(name) <= 60
                or name != name.strip()
                or name.lower() in names
                or len(ids) >= 200
                or item.get("status") not in ("available", "maintenance", "unavailable")
            ):
                raise ValueError("Invalid resource")
            ids.add(identifier)
            names.add(name.lower())
            if team == "Lab":
                if "labId" in item and item["labId"] not in labs:
                    raise ValueError("Unknown laboratory")
                continue
            if (
                item.get("type")
                not in (
                    "walkieStacker",
                    "van",
                    "forklift",
                    "palletTruck",
                    "tugger",
                    "truck",
                    "agv",
                    "other",
                )
                or type(item.get("slots")) is not int
                or not 1 <= item["slots"] <= 200
                or type(item.get("refrigerated", False)) is not bool
            ):
                raise ValueError("Invalid transport vehicle")
            for field, limit in (("payloadKg", 1_000_000), ("speedKmh", 200)):
                if field in item and (
                    type(item[field]) not in (int, float) or not 0.01 <= item[field] <= limit
                ):
                    raise ValueError("Invalid vehicle setting")

        codes: set[str] = set()
        headcount = {"Früh": 0, "Spät": 0, "Nacht": 0}
        for person in data.get("teams", {}).get(team, []):
            code = _text(person.get("id"))
            shift = _text(person.get("shift"))
            skills = person.get("skills")
            training = person.get("training", [])
            if (
                not re.fullmatch(prefix + r"[0-9]{3,8}", code)
                or person.get("name") != code
                or code in codes
                or shift not in headcount
                or len(codes) >= 297
                or ("rotation" not in person and headcount[shift] >= 99)
                or skills is None
                or len(set(skills + training)) != len(skills + training)
                or not ids.issuperset(skills + training)
                or ("assignment" in person and person["assignment"] not in skills + training)
            ):
                raise ValueError("Invalid anonymous team member or qualification")
            codes.add(code)
            if "rotation" not in person:
                headcount[shift] += 1
    return data


def _service_part(source: Any) -> Fields:
    part = _object(
        "name hours",
        maintenance=_object(
            "duration elapsed requiresStop requiresCleaning lastService staff scheduled"
        ),
    )(source)
    if "maintenance" in part:
        service = part["maintenance"]
        last = service.get("lastService")
        staff = service.get("staff", 1)
        if last is not None and (
            not isinstance(last, str) or date.fromisoformat(last).isoformat() != last
        ):
            raise ValueError("Invalid service date")
        hours, duration, elapsed = (
            part.get("hours"),
            service.get("duration"),
            service.get("elapsed"),
        )
        if (
            not isinstance(hours, int | float)
            or isinstance(hours, bool)
            or not 1 <= hours <= 1_000_000
            or type(duration) is not int
            or not 1 <= duration <= 10_080
            or type(elapsed) is not int
            or not 0 <= elapsed <= hours
            or type(staff) is not int
            or not 1 <= staff <= 99
            or any(
                type(service.get(k, False)) is not bool
                for k in ("requiresStop", "requiresCleaning", "scheduled")
            )
        ):
            raise ValueError("Invalid maintenance settings")
    return part


def _replenishment(source: Any) -> Fields:
    rule = _object("unitsPerSlot leadMinutes")(source)
    units, minutes = rule.get("unitsPerSlot"), rule.get("leadMinutes")
    if (
        not isinstance(units, int | float)
        or isinstance(units, bool)
        or not 0 < units <= 1_000_000_000
        or type(minutes) is not int
        or not 1 <= minutes <= 10_080
    ):
        raise ValueError("Invalid replenishment settings")
    return rule


_ROOM_KINDS = ("room", "cold", "freezer")
_STORAGE_ROLES = ("random", "inbound", "outbound", "kanban")
_STORAGE_HAZARDS = {
    "Toxic",
    "Highly flammable",
    "Water hazardous",
    "Corrosive",
    "Environmental hazard",
}


def _place(source: Any) -> Fields:
    # Top-level handoffs and scoped rack assignments share the same fields.
    place = _object(
        "occupied incoming reorderAt",
        materialId=_text,
        machineId=_text,
        material=_text,
        materialIds=_strings,
        replenishment=_replenishment,
    )(source)
    for field in ("occupied", "incoming", "reorderAt"):
        count = place.get(field, 0)
        if type(count) is not int or not 0 <= count <= 1_000_000:
            raise ValueError("Invalid storage count")
    return place


def _storage_use(source: Any) -> Fields:
    use = _object("bay level slot role", place=_place)(source)
    place = use.get("place", {})
    if (
        use.get("role") not in _STORAGE_ROLES
        or not {"material", "occupied", "incoming"} <= place.keys()
    ):
        raise ValueError("Invalid rack usage")
    if (use["role"] == "kanban") != ("reorderAt" in place) or (
        use["role"] == "kanban" and "materialIds" in place
    ):
        raise ValueError("Invalid Kanban assignment")
    return use


def _storage(source: Any) -> Fields:
    # Keep sparse overrides sparse. An omitted condition inherits from its parent,
    # while an explicit empty list disallows every listed hazard.
    settings = _object(
        "heightM temperatureC mode floorSlots",
        parentId=_text,
        allowed=_strings,
        layout=_object("bays levels slots"),
        overrides=_list(_object("bay level slot temperatureC", allowed=_strings)),
        uses=_list(_storage_use),
    )(source)
    if settings.get("mode", "random") not in _STORAGE_ROLES:
        raise ValueError("Invalid storage mode")
    height = settings.get("heightM", 6)
    if type(height) not in (int, float) or not 0.1 <= height <= 1000:
        raise ValueError("Invalid storage height")
    floor = settings.get("floorSlots", 1)
    if type(floor) is not int or not 1 <= floor <= 1_000_000:
        raise ValueError("Invalid room capacity")
    layout = settings.get("layout", {})
    if "layout" in settings and (
        len(layout) != 3
        or any(type(n) is not int or not 1 <= n <= 1_000_000 for n in layout.values())
    ):
        raise ValueError("Invalid rack layout")
    for row in [settings, *settings.get("overrides", [])]:
        temperature = row.get("temperatureC", 20)
        if type(temperature) not in (int, float) or not -273.15 <= temperature <= 1000:
            raise ValueError("Invalid storage temperature")
        allowed = row.get("allowed", [])
        if not set(allowed) <= _STORAGE_HAZARDS or len(set(allowed)) != len(allowed):
            raise ValueError("Invalid storage hazards")
    # Conditions and usage can independently target the same address.
    # A level without a bay spans the rack. Slots need all three coordinates.
    for field in ("overrides", "uses"):
        if field in settings and not layout:
            raise ValueError("Missing rack layout")
        seen = set()
        for item in settings.get(field, []):
            if not ("bay" in item or "level" in item) or (
                "slot" in item and not {"bay", "level"} <= item.keys()
            ):
                raise ValueError("Incomplete rack address")
            address = tuple(item.get(key, 0) for key in ("bay", "level", "slot"))
            for key in ("bay", "level", "slot"):
                if key in item:
                    n = item[key]
                    if type(n) is not int or not 1 <= n <= layout[key + "s"]:
                        raise ValueError("Invalid rack address")
            if address in seen:
                raise ValueError("Duplicate rack address")
            seen.add(address)
    return settings


def _validate_gates(asset: Fields) -> None:
    gates = asset["gates"]
    if asset.get("kind") not in _ROOM_KINDS or len(gates) > 100:
        raise ValueError("Invalid room gates")
    seen_ids: set[str] = set()
    seen_names: set[str] = set()
    openings: list[tuple[str, float, float]] = []
    for gate in gates:
        key, name, side = gate.get("id", ""), gate.get("name", ""), gate.get("side")
        width, offset = gate.get("widthM"), gate.get("offset")
        length = asset.get("width" if side in ("N", "S") else "height", 0)
        if (
            not key.strip()
            or len(key) > 128
            or key in seen_ids
            or not name.strip()
            or len(name) > 60
            or name.strip() in seen_names
            or side not in ("N", "E", "S", "W")
            or type(length) not in (int, float)
            or not 0.1 <= length <= 1_000_000
            or type(width) not in (int, float)
            or not 0.1 <= width <= length + 1e-8
            or type(offset) not in (int, float)
            or not 0 <= offset <= 100
        ):
            raise ValueError("Invalid room gate")
        seen_ids.add(key)
        seen_names.add(name.strip())
        centre = length * offset / 100
        start, end = centre - width / 2, centre + width / 2
        if start < -1e-8 or end > length + 1e-8:
            raise ValueError("Gate outside room wall")
        openings.append((side, start, end))
    ends: dict[str, float] = {}
    for wall, start, end in sorted(openings):
        if start < ends.get(wall, 0) - 1e-8:
            raise ValueError("Overlapping room gates")
        ends[wall] = end


_assets = _list(
    _object(
        "id name kind x y width height crew capacity groupId",
        storage=_storage,
        parts=_list(_service_part),
        ports=_list(_object("name type side offset")),
        gates=_list(_object("offset widthM", id=_text, name=_text, side=_text)),
        place=_place,
        changeovers=_list(_object("from to people setup cleaning")),
        changeEvents=_object(
            "afterIdleMinutes resinCleaningCrew",
            times=_list(_object("from to people activity minutes")),
            mode=_object("film paper fibre"),
        ),
        recipes=_list(
            _object(
                "bottomPaperId speedMPerMinute productId stepId name "
                "startupScrapM changeoverScrapM startupScrapKg changeoverScrapKg",
                alsoFor=_list(_object("productId stepId")),
                web=_object("lengthM widthM minM maxM rolls"),
                packaging=_object("kind kgPerDrum drumsPerPallet kgPerBox"),
                filling=_object("minutesPerContainer minutesPerSlot", container=_text),
                inputs=_inputs,
                phases=_phases,
            )
        ),
    )
)
_carrier = _object("widthMm depthMm heightMm grossKg tareKg", kind=_text)
_pack = _object(
    "container quantity containersPerSlot spoolLengthM massKg twoSigmaPct", carrier=_carrier
)


def _inspection(source: Any) -> Fields:
    plan = _object(
        "method quantity unit trigger frequency interval intervalUnit people sampling measurement "
        "shelfLifeDays agePercent",
        triggers=_strings,
    )(source)
    events = plan.get("triggers", [])
    if "triggers" in plan and (
        "trigger" in plan
        or not events
        or len(set(events)) != len(events)
        or set(events) - {"receipt", "production", "dispatch", "age"}
    ):
        raise ValueError("Invalid test triggers")
    for key, bound in (("shelfLifeDays", 1_000_000), ("agePercent", 100)):
        if "age" in events:
            if type(plan.get(key)) not in (float, int) or not 0 < plan[key] <= bound:
                raise ValueError("Invalid shelf life")
        elif key in plan:
            raise ValueError("Missing shelf life trigger")
    return plan


_material_fields = _object(
    "id name container quantity unit storage thaw warm outtime minRest resinSystem "
    "spoolLengthM materialType containersPerSlot deliveryLeadDays minTemperatureC maxTemperatureC "
    "minRestUnit massKg twoSigmaPct supplierLeadHours purchaseReviewHours",
    hazards=_strings,
    carrier=_carrier,
    packVariants=_list(_pack),
    inspection=_inspection,
)


def validate_purchase_timing(site: Fields) -> None:
    # Private drafts and public copies use the same material type fallback as the editor.
    rows = site.get("materials")
    if not isinstance(rows, list):
        return
    outputs = {
        step["outputMaterialId"]
        for product in site.get("products", [])
        if isinstance(product, dict) and isinstance(product.get("steps"), list)
        for step in product["steps"]
        if isinstance(step, dict) and isinstance(step.get("outputMaterialId"), str)
    }
    for material in rows:
        if not isinstance(material, dict):
            continue
        keys = material.keys() & {"supplierLeadHours", "purchaseReviewHours"}
        if not keys:
            continue
        if any(type(material[k]) is not int or not 0 <= material[k] <= 8760 for k in keys):
            raise ValueError("Invalid purchasing times")
        output = isinstance(material.get("id"), str) and material["id"] in outputs
        if material.get("materialType", "wip" if output else "raw") not in ("raw", "consumable"):
            raise ValueError("Only purchased materials support purchasing times")


def _material(source: Any) -> Fields:
    material = _material_fields(source)
    minimum = material.get("minTemperatureC", -273.15)
    maximum = material.get("maxTemperatureC", 1000)
    if (
        type(minimum) not in (int, float)
        or type(maximum) not in (int, float)
        or not -273.15 <= minimum <= maximum <= 1000
    ):
        raise ValueError("Invalid material temperature limits")
    variants = material.get("packVariants", [])
    if len(variants) > 100:
        raise ValueError("Too many packaging variants")
    for variant in variants:
        if (
            not _text(variant.get("container")).strip()
            or type(variant.get("quantity")) not in (float, int)
            or not 0 < variant["quantity"] <= 1_000_000
        ):
            raise ValueError("Invalid additional pack")
        _check_load({**variant, "unit": material.get("unit")})
    _check_load(material)
    if "minRest" in material and (
        type(material["minRest"]) not in (int, float) or not 0 <= material["minRest"] <= 1_000_000
    ):
        raise ValueError("Invalid minimum remainder")
    if "minRestUnit" in material:
        unit = _text(material["unit"]).strip().lower() if "unit" in material else ""
        remainder = _text(material["minRestUnit"]).strip().lower()
        field = {"kg": "massKg", "m": "spoolLengthM"}.get(remainder)
        if not unit or (
            unit != remainder
            and (not field or any(field not in pack for pack in [material, *variants]))
        ):
            raise ValueError("Incompatible minimum remainder unit")
    return material


def _check_load(material: Fields) -> None:
    if "twoSigmaPct" in material and (
        type(material["twoSigmaPct"]) not in (int, float) or not 0 < material["twoSigmaPct"] < 100
    ):
        raise ValueError("Invalid pack distribution")
    if "massKg" in material and _text(material.get("unit")).strip().lower() == "kg":
        raise ValueError("Duplicate net mass")
    for key in ("massKg", "spoolLengthM"):
        if key in material and (
            type(material[key]) not in (int, float) or not 0 < material[key] <= 1_000_000
        ):
            raise ValueError("Invalid pack size")
    count = material.get("containersPerSlot", 1)
    if type(count) is not int or not 1 <= count <= MAX_CONTAINERS_PER_SLOT:
        raise ValueError("Invalid container count")
    if "carrier" not in material:
        return
    carrier = material["carrier"]
    limit = CARRIER_LIMITS.get(carrier.get("kind"), 0)
    if count > limit:
        raise ValueError("Invalid carrier type or container count")
    for key in ("widthMm", "depthMm", "heightMm", "grossKg"):
        value = carrier.get(key)
        bound = 1_000_000_000 if key == "grossKg" else 1_000_000
        if type(value) not in (int, float) or not 0 < value <= bound:
            raise ValueError("Invalid loaded carrier")
    quantity = material.get("quantity", 0)
    unit = _text(material.get("unit")).strip().lower()
    if not unit or type(quantity) not in (int, float) or not 0 < quantity <= 1_000_000:
        raise ValueError("Invalid container contents")
    if unit == "kg" and carrier["grossKg"] * (1 + sys.float_info.epsilon) < quantity * count:
        raise ValueError("Gross weight below net contents")
    if "tareKg" in carrier:
        tare = carrier["tareKg"]
        net = quantity if unit == "kg" else material.get("massKg")
        if (
            type(tare) not in (float, int)
            or not 0 <= tare <= 1_000_000_000
            or net is None
            or not math.isclose(carrier["grossKg"], tare + count * net, rel_tol=1e-10)
        ):
            raise ValueError("Invalid carrier tare or gross weight")


_materials = _list(_material)


def _hold(value: Any) -> bool:
    if value is not True:
        raise ValueError("Invalid process hold")
    return True


def _material_role(value: Any) -> str:
    role = _text(value)
    if role not in (
        "order",
        "demand",
        "inventory",
        "available",
        "open",
        "purchase",
        "await",
        "receipt",
        "quarantine",
        "release",
        "putaway",
        "reserve",
        "pick",
        "issue",
        "ready",
        "reorder",
        "arrived",
        "released",
    ):
        raise ValueError("Invalid material role")
    return role


def _amount(value: Any) -> int | float:
    if type(value) not in (int, float) or not 0 < value <= 1_000_000_000:
        raise ValueError("Invalid material amount")
    return float(value)


def _read(value: Any) -> str:
    name = _text(value)
    if name not in (
        "inventory",
        "demand",
        "reserved",
        "lotQuantity",
        "deliveryNumber",
        "supplierQualified",
        "orderRelease",
        "orderDue",
        "elapsed",
        "crew",
        "inspectionDue",
    ):
        raise ValueError("Invalid process data read")
    return name


def _predicate(value: Any) -> Fields:
    rule = _object("operator value")(value)
    if rule.get("operator") not in ("lt", "lte", "eq", "gte", "gt"):
        raise ValueError("Invalid process predicate")
    threshold = rule.get("value", 0)
    if type(threshold) not in (int, float) or not -1e308 <= threshold <= 1e308:
        raise ValueError("Invalid process threshold")
    return rule


def _alternatives(value: Any) -> list[str]:
    ids = _list(_text)(value)
    if (
        len(ids) > 128
        or len(set(ids)) != len(ids)
        or any(not item.strip() or len(item) > 160 for item in ids)
    ):
        raise ValueError("Invalid resource alternatives")
    return ids


def _cargo(value: Any) -> list[Fields]:
    rows = _list(_object("id lot carrierId materialId container unit expected actual damaged"))(
        value
    )
    return validated_cargo(rows)


_PREPARATION_INPUTS = {"preheat": ("supply",), "weigh": ("supply", "preheat"), "return": ("weigh",)}


def _preparation(
    block: Fields,
    steps: dict[str, Fields],
    incoming: dict[str, list[Fields]],
    locations: set[str],
    kinds: dict[str, str],
    materials: dict[str, Fields],
) -> None:
    action = block["cargoAction"]
    if (
        block.get("kind") != "activity"
        or type(block.get("minutes")) is not int
        or not 1 <= block["minutes"] <= 1_000_000
        or block.keys()
        & {
            "cargoSource",
            "from",
            "amount",
            "cargo",
            "demandQuantity",
            "carriersPerTrip",
            "repeatCount",
            "outcomes",
            "flowRole",
            "read",
            "measurement",
            "condition",
            "compare",
            "predicate",
        }
        or block.get("states")
        or block.get("times")
        or (action == "preheat" and "assetId" not in block)
        or ("assetId" in block and block["assetId"] not in locations)
        or ("to" in block) != (action == "return")
        or (
            action == "return"
            and (
                block["to"] not in locations
                or (
                    block["to"] in kinds
                    and kinds[block["to"]] not in ("room", "rack", "buffer", "cold", "freezer")
                )
                or block["to"] == block.get("assetId")
                or block["to"] in block.get("alternatives", [])
            )
        )
    ):
        raise ValueError("Invalid material preparation activity")
    # These three links have distinct, acyclic predecessor types. An
    # information edge cannot authorize taking or returning physical material.
    source = block
    while source.get("cargoAction") in _PREPARATION_INPUTS:
        edges = incoming.get(source.get("id", ""), [])
        if len(edges) != 1 or edges[0].get("minutes") or edges[0].get("retryLimit"):
            raise ValueError("Expected one direct material input")
        upstream = steps.get(edges[0].get("from", ""), {})
        if upstream.get("cargoAction") not in _PREPARATION_INPUTS[source["cargoAction"]]:
            raise ValueError("Invalid material preparation input")
        if upstream.get("cargoAction") == "supply":
            destination = upstream.get("to")
            if destination and (
                destination == source.get("assetId")
                or destination in source.get("alternatives", [])
            ):
                raise ValueError("Use a separate preparation resource at the delivery point")
            if source.get("cargoAction") == "weigh":
                warm = materials.get(upstream.get("materialId", ""), {}).get("warm", 0)
                if type(warm) not in (int, float) or warm > 0:
                    raise ValueError("Preheat the material before weighing")
        source = upstream
    if "materialId" in block and block["materialId"] != source.get("materialId"):
        raise ValueError("Mismatched preparation material")


def _stock_action(
    block: Fields,
    manifests: dict[str, set[str]],
    locations: set[str],
    parents: dict[str, list[str]],
) -> None:
    action = block.get("cargoAction")
    if action == "supply":
        # A call-off can precede arrival. Match the material within this
        # graph, not a particular upstream visit or an external stock ledger.
        # _repeat_settings validates the timed activity and trip size.
        if (
            "demandQuantity" not in block
            or "carriersPerTrip" not in block
            or any(k in block for k in ("cargoSource", "from", "amount", "outcomes"))
            or (
                "to" in block
                and (
                    block["to"] not in locations
                    or block["to"] == block.get("assetId")
                    or block["to"] in block.get("alternatives", [])
                )
            )
            or not any(block.get("materialId") in ids for ids in manifests.values())
        ):
            raise ValueError("Invalid production demand")
        return
    if "demandQuantity" in block:
        raise ValueError("Unexpected production demand")
    if "cargoSource" not in block and "cargoAction" not in block:
        return
    seen: set[str] = set()
    pending = list(parents.get(block.get("id", ""), []))
    while pending:
        source = pending.pop()
        if source not in seen:
            seen.add(source)
            pending.extend(parents.get(source, []))
    materials = manifests.get(block.get("cargoSource", ""))
    if (
        action not in ("store", "inspect", "issue", "remove")
        or not materials
        or block.get("cargoSource") not in seen
        or type(block.get("minutes")) is not int
        or not 1 <= block["minutes"] <= 1_000_000
        or block.get("kind") != "activity"
        or "cargo" in block
        or "from" in block
        or ("to" in block and action != "store")
        or (
            "materialId" in block
            and (action not in ("issue", "remove") or block["materialId"] not in materials)
        )
        or (
            action == "store"
            and (
                block.get("to") not in locations
                or block.get("to") == block.get("assetId")
                or block.get("to") in block.get("alternatives", [])
            )
        )
    ):
        raise ValueError("Invalid cargo stock action")
    if action == "inspect":
        options = block.get("outcomes", [])
        if len(options) != 2 or {o.get("id") for o in options} != {"released", "rejected"}:
            raise ValueError("Invalid cargo inspection")
    elif "outcomes" in block:
        raise ValueError("Unexpected cargo test")


def _repeat_settings(fields: Fields, *, binding: bool = False) -> None:
    # Binding-only sentinels (1 cycle, 0 carriers) can turn off a shared
    # repetition. Executable blocks carry only positive, effective settings.
    for field, minimum in (("repeatCount", 2), ("carriersPerTrip", 1)):
        if field not in fields:
            continue
        value = fields[field]
        if (
            type(value) is not int
            or not minimum - int(binding) <= value <= 64
            or ("repeatCount" in fields and "carriersPerTrip" in fields)
        ):
            raise ValueError("Invalid process repetition")
        if binding:
            continue
        if (
            fields.get("kind") != "activity"
            or type(fields.get("minutes")) is not int
            or not 1 <= fields["minutes"] <= 1_000_000
            or any(
                fields.get(k)
                for k in (
                    "states",
                    "times",
                    "read",
                    "holdUntil",
                    "flowRole",
                    "cargo",
                    "outcomes",
                    "measurement",
                    "condition",
                    "compare",
                )
            )
            or (field == "repeatCount" and "cargoAction" in fields)
            or (
                field == "carriersPerTrip"
                and fields.get("cargoAction") not in ("store", "issue", "remove", "supply")
            )
        ):
            raise ValueError("Invalid repeated activity")


def _graph(group: Project) -> Project:
    return _object(
        "",
        groups=_list(group),
        blocks=_list(
            _object(
                "id name groupId kind minutes people assetId skillId from to materialId "
                "signal condition value priority inputRequired maxMinutes "
                "repeatCount carriersPerTrip",
                owner=_owner,
                hold=_hold,
                holdUntil=_text,
                alternatives=_alternatives,
                cargo=_cargo,
                cargoAction=_text,
                cargoSource=_text,
                demandQuantity=_amount,
                flowRole=_material_role,
                amount=_amount,
                outcomes=_list(_object("id name probability")),
                measurement=_object("name value unit"),
                compare=_object("operator value"),
                read=_read,
                predicate=_predicate,
                position=_position,
                times=_list(_object("people minutes")),
                states=_list(_object("id name minutes signal next condition value otherwise")),
            )
        ),
        edges=_list(_object("from to when kind name people minutes retryLimit", owner=_owner)),
        resources=_list(_object("id name capacity")),
    )


def _binding(source: Any) -> Fields:
    fields = _object(
        "minutes repeatCount carriersPerTrip",
        key=_text,
        materialId=_text,
        to=_text,
        assetId=_text,
        alternatives=_alternatives,
        cargo=_cargo,
        demandQuantity=_amount,
        **{"from": _text},
    )(source)
    _repeat_settings(fields, binding=True)
    duration = fields.get("minutes", 0)
    if type(duration) is not int or not 0 <= duration <= 1_000_000:
        raise ValueError("Invalid linked duration")
    return fields


def _interface(source: Any) -> Fields:
    # A port label is public. Do not copy arbitrary step metadata or visit history.
    definition = _object(
        "",
        id=_text,
        name=_text,
        visit=_text,
        graph=_graph(_object("id name parentId", position=_position)),
        parameters=_list(_object("", key=_text, field=_text)),
        ports=_list(_object("", key=_text, direction=_text, kind=_text, name=_text, when=_text)),
    )(source)
    if "visit" in definition and definition["visit"] not in ("truck", "van", "visitor"):
        raise ValueError("Invalid visit type")
    keys = {b["id"]: b for b in definition.get("graph", {}).get("blocks", []) if "id" in b}
    for parameter in definition.get("parameters", []):
        if parameter.get("key") not in keys or parameter.get("field") not in (
            "from",
            "to",
            "materialId",
            "assetId",
            "minutes",
            "alternatives",
            "cargo",
            "repeatCount",
            "carriersPerTrip",
            "demandQuantity",
        ):
            raise ValueError("Invalid module parameter")
        if (
            parameter["field"] == "demandQuantity"
            and keys[parameter["key"]].get("cargoAction") != "supply"
        ):
            raise ValueError("Invalid demand parameter")
    for port in definition.get("ports", []):
        if (
            port.get("direction") not in ("in", "out")
            or port.get("key") not in keys
            or port.get("kind") not in ("material", "control", "information")
            or not port.get("name", "").strip()
            or len(port["name"]) > 160
            or ("when" in port and port["direction"] != "out")
        ):
            raise ValueError("Invalid module port")
    return definition


_shared = _object(
    "",
    componentId=_text,
    members=_list(_object("", key=_text, id=_text)),
    bindings=_list(_binding),
)
_workflows = _list(
    _object(
        "id name routeId productId",
        graph=_graph(_object("id name parentId", position=_position, shared=_shared)),
    )
)
# A definition can contain subgroups, but only workflow instances carry links.
_components = _list(_interface)


def _creel(value: Any) -> Fields:
    record = _object("enabled slots operators minutes lead delay delayedStation")(value)
    if "delay" in record or "delayedStation" in record:
        station = record.get("delayedStation", 0)
        delay = record.get("delay", 0)
        slots = record.get("slots")
        if (
            type(slots) is not int
            or not 1 <= slots <= 100
            or type(station) is not int
            or not 0 <= station <= slots
            or type(delay) is not int
            or not 0 <= delay <= 10080
        ):
            raise ValueError("Invalid creeler delay")
    return record


_support = _object(
    "enabled",
    intake=_object("enabled batchesPerLot labSlots samplers transport notice scheduling feedback"),
    oven=_object("enabled slots operators load unload lead"),
    creel=_creel,
    supply=_object("vehicles travel returnMinutes"),
    rework=_object("enabled daily source frozen order processing firstShift inbound outbound"),
)
_week_minutes = 7 * 24 * 60
_horizon = 52 * _week_minutes
_options = _object(
    "sampleStaff bypass production24 logistics24 lab24 vehicles vehicleSlots returnMinutes "
    "plantFleet plantStations labSlots labMinutes coldMinutes freezerSlots freezerOpening "
    "thawSlots crewBonus fasterAsset "
    "packaging width dynamicLogistics drivers rollBuffers slitterStops pickupHours "
    "combineRolls prioritizeOuttime protectColdPickup maxQueueHours "
    "reschedulePickup dispatchLeadMinutes followMachine stagingBufferMinutes isolateExpiredRolls "
    "defectMinutes pickupEarlyHours pickupHour receiptDelayHours dynamicMaterials "
    "outageAsset outageStart outageMinutes",
    travelTimes=_list(_object("from to minutes")),
    breakMode=_break_mode,
)
_bookings = _list(_object("batch at derived duration filmWindow", step=_text, assetId=_text))
_operation = re.compile(r"mix|[OU][1-9][0-9]{0,2}|T[1-9][0-9]{0,2}(?:\.[1-9][0-9]{0,2}-S)?")
_production_stages = {
    "receiving",
    "preparation",
    "tempering",
    "mixing",
    "resin",
    "film",
    "tape",
    "slit",
    "shipping",
}


def _resin_review(value: Any) -> Fields:
    # Only scenario inputs are shareable. A hold can be added, never waived.
    review = _object("hold delayMinutes mixerScrapMinutes coldScrapMinutes")(value)
    if (
        type(review.get("hold")) is not bool
        or type(review.get("delayMinutes")) is not int
        or not 0 <= review["delayMinutes"] <= _week_minutes
        or any(
            type(review[key]) is not int or not 1 <= review[key] <= _week_minutes
            for key in ("mixerScrapMinutes", "coldScrapMinutes")
            if key in review
        )
    ):
        raise ValueError("Invalid resin review")
    return review


def _trial_limits(label: str, **limits: int) -> Project:
    project = _object(" ".join(limits))

    def select(value: Any) -> Fields:
        trial = project(value)
        if any(
            type(trial.get(key)) is not int or not 0 <= trial[key] <= limit
            for key, limit in limits.items()
        ):
            raise ValueError(f"Invalid {label}")
        return trial

    return select


def _film_campaign(value: Any) -> Fields:
    # Preserve the policy, never its simulated sequence or material ancestry.
    campaign = _object("mode setSize minLeadMinutes crossBatch rollChangeMinutes")(value)
    if (
        campaign.get("mode") not in ("alternate", "fixed", "adaptive")
        or type(campaign.get("crossBatch")) is not bool
        or type(campaign.get("setSize")) is not int
        or not 1 <= campaign["setSize"] <= 160
        or any(
            type(campaign.get(key)) is not int or not 0 <= campaign[key] <= _week_minutes
            for key in ("minLeadMinutes", "rollChangeMinutes")
        )
    ):
        raise ValueError("Invalid film campaign")
    return campaign


def _film_reuse(value: Any) -> Fields:
    reuse = _object("mode changeMinutes beforeMix")(value)
    if (
        reuse.get("mode") not in ("prefer", "economic")
        or type(reuse.get("beforeMix", False)) is not bool
        or type(reuse.get("changeMinutes")) is not int
        or not 0 <= reuse["changeMinutes"] <= _week_minutes
    ):
        raise ValueError("Invalid film reuse")
    return reuse


def _week_release(graph: Fields, release: str, group: str | None) -> bool:
    # A release is either a real block or the stable ID of a group output.
    # Check against projected data before disclosing a draft's references.
    if group is not None and not any(g.get("id") == group for g in graph.get("groups", [])):
        return False
    # Older templates have only the signal, before the explicit hold flag.
    signals = ("Lot on hold", "Batch on hold", "lot-quarantined", "On hold")
    blocks = {b["id"]: b for b in graph.get("blocks", []) if "id" in b}

    def can_release(block_id: str | None) -> bool:
        block = blocks.get(block_id or "")
        return bool(
            block
            and not block.get("hold")
            and not (
                block.get("kind") == "message" and _text(block.get("signal", "")).strip() in signals
            )
        )

    if release in blocks:
        return can_release(release)
    if group is not None and release.startswith("out:"):
        for edge in graph.get("edges", []):
            port = [edge.get("from"), edge.get("to"), edge.get("when")]
            if release == "out:" + json.dumps(port, ensure_ascii=False, separators=(",", ":")):
                return can_release(edge.get("from")) and can_release(edge.get("to"))
    return False


def _route_assets(site: Fields, route_id: str) -> Fields:
    # Week route IDs encode the two batch routes, tape and slitter. A batch
    # route names its product, recipe steps and the material flows in order.
    # Resolve public endpoints only. The web engine owns recipe/yield checks.
    def decode(text: str) -> list[Any]:
        try:
            parts = json.loads(text)
        except RecursionError as exc:
            raise ValueError("Invalid booking route") from exc
        if not isinstance(parts, list):
            raise ValueError("Invalid booking route")
        return parts

    route = decode(route_id)
    sale = len(route) == 2 and route[0] == "sale"
    if not sale and len(route) != 7:
        raise ValueError("Invalid booking route")
    upper = decode(_text(route[1 if sale else 0]))
    if len(upper) != (6 if sale else 7):
        raise ValueError("Invalid mixer route")
    product = next((p for p in site.get("products", []) if p.get("id") == upper[0]), None)
    if not product:
        raise ValueError("Unknown booking product")
    flows = {f["id"]: f for f in product.get("flows", []) if "id" in f}
    mixer = flows.get(_text(upper[3]), {}).get("from", {}).get("assetId")
    if sale:
        return {"mixer": mixer}
    film = flows.get(_text(upper[-1]), {}).get("to", {}).get("assetId")
    return {"mixer": mixer, "film": film, "tape": route[3], "slitter": route[5]}


def _validate_bookings(site: Fields, order: Fields) -> None:
    batches, starts = order.get("batches"), order["bookings"]
    if (
        type(batches) is not int
        or not 1 <= batches <= 8
        or not starts
        or len(starts) > batches * (1 + 4 * 160)
        or order.get("process", {}).get("stage") == "delivery"
    ):
        raise ValueError("Invalid weekly bookings")
    route = _route_assets(site, _text(order.get("routeId")))
    assets = {a["id"]: a.get("kind") for a in site.get("assets", []) if "id" in a}
    seen: set[tuple[int, str]] = set()
    for row in starts:
        # Stripping these fields would turn a calculated slot into a manual pin.
        if "derived" in row or "duration" in row or "filmWindow" in row:
            raise ValueError("Cannot publish a calculated operation booking")
        batch, step, asset, at = (
            row.get("batch"),
            row.get("step", ""),
            row.get("assetId", ""),
            row.get("at"),
        )
        if (
            type(batch) is not int
            or not 1 <= batch <= batches
            or type(at) is not int
            or not 0 <= at < _horizon
            or not _operation.fullmatch(step)
            or any(int(i) > 160 for i in re.findall(r"[0-9]+", step))
            or (batch, step) in seen
            or not asset.strip()
            or len(asset) > 160
        ):
            raise ValueError("Invalid operation booking")
        seen.add((batch, step))
        kind = {"m": "mixer", "O": "film", "U": "film", "T": "tape"}[step[0]]
        if step.endswith("-S"):
            kind = "slitter"
        if assets.get(asset) != kind or route.get(kind) != asset:
            raise ValueError("Invalid booking equipment")


def _validate_travel_times(site: Fields, legs: list[Fields]) -> None:
    # Only public material endpoints can be named. The web engine additionally
    # checks equipment qualifications and the exact operational routes.
    kinds = {a["id"]: a.get("kind") for a in site.get("assets", []) if "id" in a}
    pending: set[tuple[str, str]] = set()
    for leg in legs:
        start, end = _text(leg.get("from")), _text(leg.get("to"))
        minutes = leg.get("minutes")
        if (
            start == end
            or (start, end) in pending
            or any(not k.strip() or len(k) > 160 or k not in kinds for k in (start, end))
            or type(minutes) is not int
            or not 0 <= minutes <= _week_minutes
        ):
            raise ValueError("Invalid transport leg")
        pending.add((start, end))
    for product in site.get("products", []):
        if not pending:
            break
        moves = {
            (f.get("from", {}).get("assetId"), f.get("to", {}).get("assetId"))
            for f in product.get("flows", [])
            if f.get("kind") == "material"
        }
        pending.difference_update(moves)
        # Cold detours are derived from the product's physical route and may
        # not have a dedicated flow in the editor.
        cold = {a for a, b in moves if kinds.get(a) == "freezer" and kinds.get(b) == "room"}
        thaw = {b for a, b in moves if a in cold and kinds.get(b) == "room"}
        outputs = {a for a, b in moves if kinds.get(a) in ("film", "tape", "slitter")}
        inputs = {b for a, b in moves if kinds.get(b) in ("tape", "slitter")}
        docks = {b for a, b in moves if kinds.get(a) == "slitter" and kinds.get(b) != "freezer"}
        pending = {
            (a, b)
            for a, b in pending
            if not (
                (a in outputs and b in cold)
                or (a in thaw and b in inputs)
                or (a in cold and b in docks)
            )
        }
    if pending:
        raise ValueError("Unknown transport leg")


def _validate_flow_settings(site: Fields, options: Fields) -> None:
    if options.get("travelTimes"):
        _validate_travel_times(site, options["travelTimes"])
    for key in (
        "plantFleet",
        "plantStations",
        "dynamicLogistics",
        "dynamicMaterials",
        "rollBuffers",
        "combineRolls",
        "prioritizeOuttime",
        "protectColdPickup",
        "reschedulePickup",
        "followMachine",
        "isolateExpiredRolls",
    ):
        if key in options and type(options[key]) is not bool:
            raise ValueError("Invalid flow setting")
    for key, low, high in [
        ("drivers", 1, 200),
        ("maxQueueHours", 1, 168),
        ("dispatchLeadMinutes", 0, 10080),
        ("stagingBufferMinutes", 0, _week_minutes),
        ("slitterStops", 0, 30),
        ("defectMinutes", 1, 1440),
        ("pickupHours", 0, 168),
        ("pickupEarlyHours", 0, _horizon // 60),
        ("pickupHour", 0, 23),
        ("receiptDelayHours", 0, 8760),
        ("outageStart", 0, _horizon - 1),
        ("outageMinutes", 1, _horizon),
    ]:
        if key in options and (type(options[key]) is not int or not low <= options[key] <= high):
            raise ValueError("Invalid flow setting")
    # Never publish a free-form entry as a machine ID, even from a stale draft.
    if {"outageAsset", "outageStart", "outageMinutes"}.intersection(options):
        machine = _text(options.get("outageAsset"))
        if (
            "outageStart" not in options
            or "outageMinutes" not in options
            or not machine.strip()
            or len(machine) > 160
            or not any(
                a.get("id") == machine and a.get("kind") in ("mixer", "film", "tape", "slitter")
                for a in site.get("assets", [])
            )
        ):
            raise ValueError("Invalid technical stop")


def _public_inventory(value: Any, site: Fields) -> list[Fields]:
    """Project operational values only. Supplier references stay private."""
    rows = _list(
        _object(
            "materialId locationId modelId groupId releaseId inventoryId "
            "opening shelfLifeHours delayHours seed inspectEvery",
            suppliers=_list(_object("id qualified previous")),
            confirmed=_list(_object("quantity arrival supplierId")),
        )
    )(value)
    graphs = {w["id"]: w.get("graph", {}) for w in site.get("workflows", []) if "id" in w}
    materials = {m["id"] for m in site.get("materials", []) if "id" in m}
    locations = {a["id"] for a in site.get("assets", []) if "id" in a}
    seen: set[str] = set()
    for row in rows:
        material = _text(row.get("materialId"))
        graph = graphs.get(row.get("modelId"), {})
        if (
            material not in materials
            or material in seen
            or row.get("locationId") not in locations
            or not _week_release(graph, _text(row.get("releaseId")), _text(row.get("groupId")))
            or (
                "inventoryId" in row
                and not any(
                    block.get("id") == row["inventoryId"]
                    and block.get("flowRole") == "inventory"
                    and block.get("materialId") == material
                    and block.get("to") == row["locationId"]
                    for block in graph.get("blocks", [])
                )
            )
        ):
            raise ValueError("Invalid inventory reference")
        seen.add(material)
        for key, low, high in (
            ("seed", 1, 2147483647),
            ("delayHours", 0, 8760),
            ("shelfLifeHours", 1, 87600),
            ("inspectEvery", 1, 100000),
        ):
            if key in row and (type(row[key]) is not int or not low <= row[key] <= high):
                raise ValueError("Invalid inventory setting")
        opening = row.get("opening", 0)
        if type(opening) not in (int, float) or not 0 <= opening <= 1e12:
            raise ValueError("Invalid inventory quantity")
        # Aliases are local to the material, including the default supplier.
        suppliers: dict[str, str] = {}
        for index, supplier in enumerate(row.get("suppliers", []), 1):
            code = _text(supplier.get("id"))
            if (
                not code
                or code != code.strip()
                or len(code) > 160
                or code in suppliers
                or index > 64
                or type(supplier.get("qualified")) is not bool
                or type(supplier.get("previous")) is not int
                or not 0 <= supplier["previous"] <= 1000000000
            ):
                raise ValueError("Invalid inventory supplier")
            supplier["id"] = suppliers[code] = f"Supplier {index}"
        for index, order in enumerate(row.get("confirmed", []), 1):
            if "supplierId" in order:
                if order["supplierId"] not in suppliers:
                    raise ValueError("Invalid inventory supplier reference")
                order["supplierId"] = suppliers[order["supplierId"]]
            order["id"] = f"Order-{index}"
            if (
                type(order.get("quantity")) not in (int, float)
                or not 0 < order["quantity"] <= 1e12
                or type(order.get("arrival")) is not int
                or abs(order["arrival"]) > 525600
                or index > 100
            ):
                raise ValueError("Invalid inventory purchase")
    if len(rows) > 128:
        raise ValueError("Too many inventory links")
    return rows


def public_twin(document: Fields) -> Fields:
    # Preserve equality of information-flow endpoints without sharing the
    # free-text notification recipients, which can contain personal details.
    roles: dict[str, str] = {}

    def role(raw: Any) -> str:
        return roles.setdefault(_text(raw).strip().lower(), f"Role {len(roles) + 1}")

    endpoint = _object("assetId", role=role)
    products = _list(
        _object(
            "id name shippingId",
            flows=_list(
                _object(
                    "id name minutes people kind materialId method channel",
                    owner=_owner,
                    **{"from": endpoint, "to": endpoint},
                )
            ),
            steps=_list(
                _object(
                    "bottom outputMaterialId id name kind",
                    machines=_strings,
                    inputs=_inputs,
                    phases=_phases,
                    rework=_strings,
                    position=_position,
                    sample=_object(
                        "labId people sampling transport notification feedbackChannel channel "
                        "scheduling measurement feedback",
                        recipients=role,
                        labWork=_lab_work,
                    ),
                )
            ),
            links=_list(_object("from to", pairs=_list(_strings))),
        )
    )
    site = _object(
        "name width height weekProfile recipeVersion",
        assets=_assets,
        materials=_materials,
        products=products,
        people=_roster,
        workflows=_workflows,
        processComponents=_components,
        support=_support,
        shiftPolicy=_shift_policy,
        shiftModels=_list(
            _object(
                "id name teams offset cadence reverse sundayNight",
                duties=_list(_object("start end days")),
            )
        ),
        planner=_planner,
    )(document["site"])
    site.update(resource_records(document["site"]))
    validate_shift_models(site)
    kinds = {a["id"]: a.get("kind") for a in site.get("assets", []) if "id" in a}
    for asset in site.get("assets", []):
        if "gates" in asset:
            _validate_gates(asset)
        if "storage" in asset:
            settings = asset["storage"]
            kind = asset.get("kind")
            rack = kind == "rack"
            if kind not in ("rack", "buffer", *_ROOM_KINDS):
                raise ValueError("Invalid storage location")
            parents = _ROOM_KINDS if rack else ("hall",)
            if "parentId" in settings and kinds.get(settings["parentId"]) not in parents:
                raise ValueError("Invalid storage parent")
            if (
                (kind not in _ROOM_KINDS and "floorSlots" in settings)
                or (not rack and {"layout", "overrides", "uses"}.intersection(settings))
                or (kind in _ROOM_KINDS and "mode" in settings)
                or (kind == "buffer" and settings.get("mode") == "kanban")
            ):
                raise ValueError("Invalid storage settings")
        events = asset.get("changeEvents", {})
        if "resinCleaningCrew" in events:
            crew = events["resinCleaningCrew"]
            if asset.get("kind") != "mixer" or type(crew) is not int or not 1 <= crew <= 30:
                raise ValueError("Invalid resin cleaning crew")
    # Message blocks may be copied from product flows. Keep machine references
    # and replace free-form recipients with the same role codes as their flows.
    asset_ids = set(kinds)
    delivery_ids = {
        a["id"]
        for a in site.get("assets", [])
        if "id" in a
        and (a.get("kind") == "inbound" or a.get("storage", {}).get("mode") == "inbound")
    }
    validate_purchase_timing(site)
    material_ids = {m["id"] for m in site.get("materials", []) if "id" in m}
    # Private shipment references never leave the draft. Project only the
    # configured scenario, consistently across templates, uses and bindings.
    labels: dict[str, dict[str, str]] = {"id": {}, "carrierId": {}, "lot": {}}
    materials = {m["id"]: m for m in site.get("materials", []) if "id" in m}
    by_product = {p["id"]: p for p in site.get("products", []) if "id" in p}

    for asset in site.get("assets", []):
        for recipe in asset.get("recipes", []):
            _mixing_steps(recipe, asset.get("kind"), materials)
            _recipe_scrap(recipe, asset.get("kind"))
            if "filling" in recipe:
                _filling(recipe, asset, by_product, materials)
    for product in site.get("products", []):
        for step in product.get("steps", []):
            _mixing_steps(step, step.get("kind"), materials)

    def public_cargo(rows: list[Fields]) -> None:
        for row in rows:
            material = materials.get(row["materialId"])
            if (
                not material
                or material.get("unit") != row["unit"]
                or not any(
                    p.get("container") == row["container"] and p.get("quantity") == row["expected"]
                    for p in (material, *material.get("packVariants", []))
                )
            ):
                raise ValueError("Invalid cargo pack")
            for key, prefix in (("id", "Unit"), ("carrierId", "Carrier"), ("lot", "Lot")):
                codes = labels[key]
                reference = row[key].strip() if key == "carrierId" else row[key]
                row[key] = codes.setdefault(reference, f"{prefix}-{len(codes) + 1}")

    demand_parameters = {
        (component["id"], parameter["key"])
        for component in site.get("processComponents", [])
        if "id" in component
        for parameter in component.get("parameters", [])
        if parameter["field"] == "demandQuantity"
    }
    for model in [*site.get("workflows", []), *site.get("processComponents", [])]:
        graph = model.get("graph", {})
        steps = {step["id"]: step for step in graph.get("blocks", []) if "id" in step}
        locations = asset_ids | {r["id"] for r in graph.get("resources", []) if "id" in r}
        # A binding must reference a public ID. Reject a stale override instead
        # of leaking a recipient or silently switching to the definition's default.
        for group in graph.get("groups", []):
            shared = group.get("shared", {})
            members = {
                m["key"]: m["id"] for m in shared.get("members", []) if "key" in m and "id" in m
            }
            for binding in shared.get("bindings", []):
                key = binding.get("key")
                member = steps.get(members.get(key, ""), {})
                if "demandQuantity" in binding and (
                    (shared.get("componentId"), key) not in demand_parameters
                    or member.get("cargoAction") != "supply"
                ):
                    raise ValueError("Invalid linked production demand")
                if member.get("cargoAction") == "supply" and any(
                    member.get(field) != value for field, value in binding.items() if field != "key"
                ):
                    raise ValueError("Invalid linked supply settings")
                if any(
                    binding[k] not in locations for k in ("to", "from", "assetId") if k in binding
                ):
                    raise ValueError("Invalid linked destination")
                if any(
                    alt not in locations or alt == binding.get("assetId")
                    for alt in binding.get("alternatives", [])
                ):
                    raise ValueError("Invalid linked alternative")
                public_cargo(binding.get("cargo", []))
                if "materialId" in binding and binding["materialId"] not in material_ids:
                    raise ValueError("Invalid linked material")
        manifests = {
            step["id"]: {unit["materialId"] for unit in step["cargo"]}
            for step in graph.get("blocks", [])
            if "id" in step and "cargo" in step
        }
        stock_parents: dict[str, list[str]] = {}
        material_inputs: dict[str, list[Fields]] = {}
        material_outputs: Counter[str] = Counter()
        preparation_sources: set[str] = set()
        for edge in graph.get("edges", []):
            if edge.get("kind") == "material" and "to" in edge:
                material_inputs.setdefault(edge["to"], []).append(edge)
                source = edge.get("from", "")
                material_outputs[source] += 1
                # The weighed portion may continue to production while its
                # remainder returns to storage. Never claim that remainder twice.
                if steps.get(edge["to"], {}).get("cargoAction") in _PREPARATION_INPUTS:
                    if source in preparation_sources:
                        raise ValueError("Duplicate preparation source")
                    preparation_sources.add(source)
            if manifests and not edge.get("retryLimit") and "from" in edge and "to" in edge:
                stock_parents.setdefault(edge["to"], []).append(edge["from"])
        if any(
            material_outputs[source] != 1 and steps.get(source, {}).get("cargoAction") != "weigh"
            for source in preparation_sources
        ):
            raise ValueError("Use one material path before weighing")
        for block in graph.get("blocks", []):
            _repeat_settings(block)
            if block.get("cargoAction") == "supply" and "to" in block:
                target = block["to"]
                if target in kinds and target not in delivery_ids:
                    raise ValueError("Invalid production delivery point")
            if block.get("cargoAction") in _PREPARATION_INPUTS:
                _preparation(block, steps, material_inputs, locations, kinds, materials)
            else:
                _stock_action(block, manifests, locations, stock_parents)
            public_cargo(block.get("cargo", []))
            preferred = block.get("assetId")
            if ("holdUntil" in block or block.get("alternatives")) and (
                block.get("kind") != "activity"
                or block.get("read")
                or preferred not in locations
                or any(
                    alt not in locations or alt == preferred
                    for alt in block.get("alternatives", [])
                )
                or (
                    "holdUntil" in block
                    and (block["holdUntil"] == block.get("id") or block["holdUntil"] not in steps)
                )
            ):
                raise ValueError("Invalid process reservation")
            if block.get("kind") == "message":
                for field in ("from", "to"):
                    if field in block and block[field] not in locations:
                        block[field] = role(block[field])
    if "departmentStaff" in document["site"]:
        site["departmentStaff"] = _department_staff(document["site"]["departmentStaff"])
    if "inventory" in document["site"]:
        site["inventory"] = _public_inventory(document["site"]["inventory"], site)
    if document.get("study") is None:
        return {"site": site}

    def planning_rules(value: Any) -> Fields:
        transitions = {"film", "tape", "slit"}
        stages = transitions | {"cadence"}
        if not isinstance(value, dict) or set(value) - {"overrides"} != stages:
            raise ValueError("Invalid planning rules")

        def gap(name: str, raw: Any) -> Fields:
            if not isinstance(raw, dict) or set(raw) != {"unit", "value"}:
                raise ValueError("Invalid planning interval")
            unit, amount = raw["unit"], raw["value"]
            limits = {"hours": 8735, "days": 363, "weeks": 51}
            if (
                not isinstance(unit, str)
                or unit not in limits
                or (name == "cadence" and unit == "weeks")
                or type(amount) is not int
                or not 0 <= amount <= limits[unit]
            ):
                raise ValueError("Invalid planning interval")
            return {"unit": unit, "value": amount}

        result: Fields = {key: gap(key, value[key]) for key in sorted(stages)}
        if "overrides" in value:
            products = {p["id"] for p in site.get("products", []) if "id" in p}
            overrides = value["overrides"]
            if not isinstance(overrides, dict):
                raise ValueError("Invalid planning overrides")
            selected = {}
            for product, rules in overrides.items():
                if (
                    product not in products
                    or not isinstance(rules, dict)
                    or not rules
                    or set(rules) - transitions
                ):
                    raise ValueError("Invalid planning overrides")
                selected[product] = {key: gap(key, item) for key, item in rules.items()}
            result["overrides"] = selected
        return result

    def campaigns(values: Any) -> Fields:
        if not isinstance(values, dict):
            raise ValueError("Expected campaigns")
        asset_ids = {a["id"] for a in site["assets"] if "id" in a}
        return {
            key: value
            for key, value in values.items()
            if key in asset_ids and type(value) is int and 1 <= value <= 8
        }

    # Keep one shared receipt across orders without publishing a supplier's lot code.
    deliveries: dict[str, str] = {}
    graphs = {w["id"]: w.get("graph", {}) for w in site.get("workflows", []) if "id" in w}

    def process(value: Any) -> Fields:
        binding = _object(
            "seed",
            stage=_text,
            modelId=_text,
            groupId=_text,
            releaseId=_text,
            deliveryId=_text,
        )(value)
        stage = binding.get("stage")
        seed = binding.get("seed", 1)
        if (
            (stage != "delivery" and stage not in _production_stages)
            or type(seed) is not int
            or not 1 <= seed <= 2_147_483_647
            or not _week_release(
                graphs.get(binding.get("modelId"), {}),
                binding.get("releaseId", ""),
                binding.get("groupId"),
            )
        ):
            raise ValueError("Invalid weekly process")
        if "deliveryId" in binding:
            code = binding["deliveryId"]
            if stage != "receiving" or not code.strip():
                raise ValueError("Invalid shared delivery")
            binding["deliveryId"] = deliveries.setdefault(code, f"D{len(deliveries) + 1:03}")
        return binding

    project_order = _object(
        "id routeId batches release due priority target tolerance filmM tapeM commitmentId",
        process=process,
        additionalProcesses=_list(process),
        bookings=_bookings,
        resinReview=_resin_review,
        resinSupply=_trial_limits(
            "resin supply", advanceMinutes=_week_minutes, delayMinutes=_week_minutes
        ),
        filmTrial=_trial_limits(
            "film trial", stagingMinutes=_week_minutes, changeMinutes=_week_minutes
        ),
        filmCampaign=_film_campaign,
        filmReuse=_film_reuse,
        filmRolls=_trial_limits(
            "film rolls",
            dailyM=1_000_000,
            packMinutes=_week_minutes,
            labelMinutes=_week_minutes,
            directMinutes=_week_minutes,
        ),
    )

    def order(value: Any) -> Fields:
        item = project_order(value)
        if "due" in item:
            release, due = item.get("release", 0), item["due"]
            if (
                type(release) is not int
                or type(due) is not int
                or not 0 <= release < _week_minutes
                or not release < due <= _horizon
            ):
                raise ValueError("Invalid order due date")
        if "bookings" in item:
            _validate_bookings(site, item)
        if "resinReview" in item and item.get("process", {}).get("stage") == "delivery":
            raise ValueError("Resin review requires a production order")
        if "filmReuse" in item and "filmCampaign" not in item:
            raise ValueError("Film reuse requires a film campaign")
        if "filmCampaign" in item and "filmRolls" not in item:
            raise ValueError("A film campaign requires individual film rolls")
        if "resinSupply" in item or "filmTrial" in item or "filmRolls" in item:
            if item.get("process", {}).get("stage") == "delivery":
                raise ValueError("This trial requires a film route")
            film = _route_assets(site, _text(item.get("routeId"))).get("film")
            if not isinstance(film, str) or kinds.get(film) != "film":
                raise ValueError("This trial requires a film route")
        if "additionalProcesses" in item:
            if "process" not in item:
                raise ValueError("Missing first process")
            stages = {item["process"]["stage"]}
            for binding in item["additionalProcesses"]:
                stage = binding["stage"]
                if "delivery" in stages or stage == "delivery" or stage in stages:
                    raise ValueError("Conflicting weekly processes")
                stages.add(stage)
        return item

    study = _object(
        "",
        plan=_object(
            "campaign frozen seed",
            campaigns=campaigns,
            rules=planning_rules,
            orders=_list(order),
            commitments=_list(_object("id productId week target tolerance priority due")),
        ),
        options=_options,
    )(document["study"])
    options = study.get("options", {})
    _validate_flow_settings(site, options)
    if "freezerOpening" in options:
        opening = options["freezerOpening"]
        if type(opening) is not int or not 0 <= opening <= 1_000_000:
            raise ValueError("Invalid freezer opening stock")
        for asset in site.get("assets", []):
            if asset.get("kind") == "freezer":
                capacity = options.get("freezerSlots", asset.get("capacity"))
                occupied = asset.get("place", {}).get("occupied", 0)
                if (
                    type(capacity) is not int
                    or type(occupied) is not int
                    or opening + occupied > capacity
                ):
                    raise ValueError("Invalid freezer capacity")
    return {"site": site, "study": study}
