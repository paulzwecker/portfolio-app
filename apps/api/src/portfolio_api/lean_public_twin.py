"""Public Factory Twin fields. Private draft extensions stay private by default.

The web engine owns Site and WeekStudy validation. Publishing is a separate
boundary: never copy a draft object wholesale, even inside a recipe or a state.
"""

import json
from collections.abc import Callable
from typing import Any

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


def _owner(value: Any) -> str:
    name = _text(value)
    if name not in ("Planning", "Warehouse", "Lab", "Quality", "Production", "Maintenance"):
        raise ValueError("Invalid process owner")
    return name


_strings = _list(_text)
_position = _object("x y")
_inputs = _list(_object("materialId name amount unit basis"))
_phases = _list(_object("name minutes"))

_assets = _list(
    _object(
        "id name kind x y width height crew capacity groupId",
        parts=_list(_object("name hours")),
        ports=_list(_object("name type side offset")),
        place=_object(
            "materialId machineId material occupied incoming reorderAt", materialIds=_strings
        ),
        changeovers=_list(_object("from to people setup cleaning")),
        changeEvents=_object(
            "afterIdleMinutes",
            times=_list(_object("from to people activity minutes")),
            mode=_object("film paper fibre"),
        ),
        recipes=_list(
            _object(
                "bottomPaperId speedMPerMinute productId stepId name",
                alsoFor=_list(_object("productId stepId")),
                web=_object("lengthM widthM minM maxM rolls"),
                packaging=_object("kind kgPerDrum drumsPerPallet kgPerBox"),
                inputs=_inputs,
                phases=_phases,
            )
        ),
    )
)
_materials = _list(
    _object(
        "id name container quantity unit storage thaw warm outtime minRest resinSystem "
        "spoolLengthM materialType containersPerSlot deliveryLeadDays",
        hazards=_strings,
        inspection=_object(
            "method quantity unit trigger frequency interval intervalUnit "
            "people sampling measurement"
        ),
    )
)


def _graph(group: Project) -> Project:
    return _object(
        "",
        groups=_list(group),
        blocks=_list(
            _object(
                "id name groupId kind minutes people assetId skillId from to materialId "
                "signal condition value priority inputRequired maxMinutes",
                owner=_owner,
                outcomes=_list(_object("id name probability")),
                measurement=_object("name value unit"),
                compare=_object("operator value"),
                position=_position,
                times=_list(_object("people minutes")),
                states=_list(_object("id name minutes signal next condition value otherwise")),
            )
        ),
        edges=_list(_object("from to when kind name people minutes retryLimit", owner=_owner)),
        resources=_list(_object("id name capacity")),
    )


_shared = _object(
    "",
    componentId=_text,
    members=_list(_object("", key=_text, id=_text)),
    bindings=_list(_object("", key=_text, materialId=_text, to=_text)),
)
_workflows = _list(
    _object(
        "id name routeId productId",
        graph=_graph(_object("id name parentId", position=_position, shared=_shared)),
    )
)
# A definition can contain subgroups, but only workflow instances carry links.
_components = _list(
    _object(
        "",
        id=_text,
        name=_text,
        graph=_graph(_object("id name parentId", position=_position)),
    )
)
_support = _object(
    "enabled",
    intake=_object("enabled batchesPerLot labSlots samplers transport notice scheduling feedback"),
    oven=_object("enabled slots operators load unload lead"),
    creel=_object("enabled slots operators minutes lead"),
    supply=_object("vehicles travel returnMinutes"),
    rework=_object("enabled daily source frozen order processing firstShift inbound outbound"),
)
_options = _object(
    "sampleStaff bypass production24 logistics24 lab24 vehicles vehicleSlots returnMinutes "
    "labSlots labMinutes coldMinutes freezerSlots thawSlots crewBonus fasterAsset packaging width"
)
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


def _week_release(graph: Fields, release: str, group: str | None) -> bool:
    # A release is either a real block or the stable ID of a group output.
    # Check against projected data before disclosing a draft's references.
    if group is not None and not any(g.get("id") == group for g in graph.get("groups", [])):
        return False
    if any(b.get("id") == release for b in graph.get("blocks", [])):
        return True
    if group is not None and release.startswith("out:"):
        for edge in graph.get("edges", []):
            port = [edge.get("from"), edge.get("to"), edge.get("when")]
            if release == "out:" + json.dumps(port, ensure_ascii=False, separators=(",", ":")):
                return True
    return False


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
        people=_list(_object("id name shift assignment", skills=_strings)),
        workflows=_workflows,
        processComponents=_components,
        support=_support,
    )(document["site"])
    # Message blocks may be copied from product flows. Keep machine references
    # and replace free-form recipients with the same role codes as their flows.
    asset_ids = {a["id"] for a in site.get("assets", []) if "id" in a}
    material_ids = {m["id"] for m in site.get("materials", []) if "id" in m}
    for model in [*site.get("workflows", []), *site.get("processComponents", [])]:
        graph = model.get("graph", {})
        locations = asset_ids | {r["id"] for r in graph.get("resources", []) if "id" in r}
        # A binding must reference a public ID. Reject a stale override instead
        # of leaking a recipient or silently switching to the definition's default.
        for group in graph.get("groups", []):
            for binding in group.get("shared", {}).get("bindings", []):
                if "to" in binding and binding["to"] not in locations:
                    raise ValueError("Invalid linked destination")
                if "materialId" in binding and binding["materialId"] not in material_ids:
                    raise ValueError("Invalid linked material")
        for block in graph.get("blocks", []):
            if block.get("kind") == "message":
                for field in ("from", "to"):
                    if field in block and block[field] not in locations:
                        block[field] = role(block[field])
    if document.get("study") is None:
        return {"site": site}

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
    )

    def order(value: Any) -> Fields:
        item = project_order(value)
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
            orders=_list(order),
            commitments=_list(_object("id productId week target tolerance priority due")),
        ),
        options=_options,
    )(document["study"])
    return {"site": site, "study": study}
