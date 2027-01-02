"""Published process orders preserve shared receiving and expose no draft results."""

import json
from typing import Any

import pytest

from portfolio_api.lean_public_twin import public_twin


def project_orders(*orders: dict[str, Any]) -> dict[str, Any]:
    graph = {
        "groups": [{"id": "checks"}],
        "blocks": [
            {"id": "approved", "groupId": "checks"},
            {"id": "receipt", "groupId": "checks"},
            {"id": "stock"},
        ],
        "edges": [{"from": "receipt", "to": "stock"}],
    }
    site = {"workflows": [{"id": "receipt", "graph": graph}]}
    return public_twin({"site": site, "study": {"plan": {"orders": list(orders)}}})


def project(*bindings: dict[str, Any]) -> dict[str, Any]:
    return project_orders(*({"process": binding} for binding in bindings))


@pytest.mark.parametrize(
    "fields",
    [
        {"hold": True},
        {"kind": "message", "signal": "lot-quarantined"},
        {"kind": "message", "signal": "  Lot on hold  "},
    ],
)
def test_weekly_hold_cannot_be_published_as_a_release(fields: dict[str, Any]) -> None:
    model = {
        "id": "m",
        "graph": {
            "groups": [{"id": "qc"}],
            "blocks": [{"id": "check", "groupId": "qc"}, {"id": "blocked", **fields}],
            "edges": [{"from": "check", "to": "blocked"}],
        },
    }
    site = {"workflows": [model]}
    assert public_twin({"site": site}) == {"site": site}
    for release in ["blocked", 'out:["check","blocked",null]']:
        check = {"stage": "resin", "modelId": "m", "releaseId": release}
        if release.startswith("out:"):
            check["groupId"] = "qc"
        with pytest.raises(ValueError, match="Invalid weekly process"):
            public_twin({"site": site, "study": {"plan": {"orders": [{"process": check}]}}})


def test_reject_invalid_public_hold_marker() -> None:
    graph = {"blocks": [{"id": "held", "hold": "private"}]}
    with pytest.raises(ValueError, match="Invalid process hold"):
        public_twin({"site": {"workflows": [{"id": "m", "graph": graph}]}})


def test_weekly_process_projection() -> None:
    check = {
        "stage": "receiving",
        "modelId": "receipt",
        "groupId": "checks",
        "releaseId": "approved",
        "seed": 12,
    }
    delivery = {**check, "deliveryId": "secret-reference", "result": {"notes": "secret"}}
    separate = {**check, "stage": "delivery", "releaseId": 'out:["receipt","stock",null]'}
    snapshot = project(delivery, delivery, {**check, "deliveryId": "other"}, separate)
    assert "secret" not in str(snapshot)
    assert [row["process"] for row in snapshot["study"]["plan"]["orders"]] == [
        {**check, "deliveryId": "D001"},
        {**check, "deliveryId": "D001"},
        {**check, "deliveryId": "D002"},
        separate,
    ]
    assert public_twin(snapshot) == snapshot
    assert delivery["deliveryId"] == "secret-reference"


@pytest.mark.parametrize(
    "change",
    [
        {"modelId": {"notes": "secret"}},
        {"modelId": "removed"},
        {"groupId": "removed"},
        {"groupId": False},
        {"seed": True},
        {"seed": "secret"},
        {"stage": "unknown"},
        {"deliveryId": "shared"},
        {"releaseId": ""},
        {"groupId": "checks", "releaseId": 'out:["approved","secret",null]'},
    ],
)
def test_invalid_weekly_process_projection(change: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        project({"stage": "resin", "modelId": "receipt", "releaseId": "approved", **change})


def test_additional_checks_use_the_same_public_ids_and_receipt_codes() -> None:
    check = {"modelId": "receipt", "groupId": "checks", "releaseId": "approved"}
    receipt = {**check, "stage": "receiving", "deliveryId": "private"}
    before = {**check, "stage": "preparation"}
    after = [
        {**check, "stage": stage, "seed": 2_147_483_647}
        for stage in ("tempering", "mixing", "resin", "film", "tape", "slit", "shipping")
    ]
    snapshot = project_orders(
        {
            "process": before,
            "additionalProcesses": [receipt] + [{**b, "result": "private"} for b in after],
        },
        {"process": receipt},
    )
    anonymous = {**receipt, "deliveryId": "D001"}
    assert snapshot["study"]["plan"]["orders"] == [
        {"process": before, "additionalProcesses": [anonymous, *after]},
        {"process": anonymous},
    ]
    assert public_twin(snapshot) == snapshot


@pytest.mark.parametrize(
    "change",
    [
        {"stage": "resin"},
        {"stage": "delivery"},
        {"stage": "future"},
        {"deliveryId": "private"},
        {"modelId": "private"},
        {"groupId": "private"},
        {"releaseId": "private"},
        {"seed": 2_147_483_648},
    ],
)
def test_reject_invalid_additional_check(change: dict[str, Any]) -> None:
    first = {"stage": "resin", "modelId": "receipt", "releaseId": "approved"}
    extra = {**first, "stage": "shipping", **change}
    with pytest.raises(ValueError):
        project_orders({"process": first, "additionalProcesses": [extra]})


def test_delivery_is_exclusive_and_additional_checks_need_a_first_check() -> None:
    first = {"stage": "delivery", "modelId": "receipt", "releaseId": "approved"}
    extra = {"additionalProcesses": [{**first, "stage": "mixing"}]}
    with pytest.raises(ValueError):
        project_orders(extra)
    with pytest.raises(ValueError):
        project_orders({"process": first, **extra})


def booked_site(*, sale: bool = False) -> dict[str, Any]:
    # Keep these keys consistent with batch-routes.ts and week-routes.ts.
    path: list[str | None] = ["A", "mix", None, "pickup", "freeze", "dispatch"]
    route = ["sale", json.dumps(path)]
    if not sale:
        path[2] = "upper"
        path.append("feed")
        upper = json.dumps(path)
        path[2] = "lower"
        route = [upper, json.dumps(path), "impregnate", "T1", "cut", "S1", "roll"]
    order = {
        "id": "A01",
        "routeId": json.dumps(route),
        "batches": 2,
        "bookings": [
            {"batch": 1, "step": "mix", "assetId": "M2", "at": 0},
            {"batch": 2, "step": "mix", "assetId": "M2", "at": 520},
        ],
    }
    return {
        "site": {
            "assets": [
                {"id": "M2", "kind": "mixer"},
                {"id": "F1", "kind": "film"},
                {"id": "F2", "kind": "film"},
                {"id": "T1", "kind": "tape"},
                {"id": "S1", "kind": "slitter"},
                {"id": "Z", "kind": "freezer", "capacity": 24},
            ],
            "products": [
                {
                    "id": "A",
                    "flows": [
                        {"id": "pickup", "from": {"assetId": "M2"}},
                        {"id": "feed", "to": {"assetId": "F2"}},
                    ],
                }
            ],
        },
        "study": {
            "plan": {"orders": [order], "frozen": True},
            "options": {"freezerSlots": 300, "freezerOpening": 294},
        },
    }


def test_publish_film_trials_with_one_thaw_slot_and_no_private_results() -> None:
    doc = booked_site()
    doc["study"]["options"]["thawSlots"] = 1
    order = doc["study"]["plan"]["orders"][0]
    trial = {"advanceMinutes": 10080, "delayMinutes": 0}
    film = {"stagingMinutes": 0, "changeMinutes": 10080}
    order["resinSupply"] = {**trial, "readyAt": 77, "operator": "private"}
    order["filmTrial"] = {**film, "usedKg": 33, "operator": "private"}
    rolls = {"dailyM": 24000, "packMinutes": 0, "labelMinutes": 3, "directMinutes": 10080}
    order["filmRolls"] = {**rolls, "release": 700, "results": ["private"]}
    campaign = {
        "mode": "adaptive",
        "setSize": 3,
        "minLeadMinutes": 60,
        "crossBatch": True,
        "rollChangeMinutes": 5,
    }
    order["filmCampaign"] = {**campaign, "parents": ["private"], "draws": ["private"]}
    reuse = {"mode": "economic", "changeMinutes": 8, "beforeMix": True}
    order["filmReuse"] = {
        **reuse,
        "sourceLot": "private",
        "returns": ["private"],
        "reserved": ["private"],
    }
    order["mixCheck"] = {"skipped": True, "reason": "private", "released": ["private"]}
    material = {"id": "upper", "unit": "m", "minRest": 120.5, "minRestUnit": "m"}
    doc["site"]["materials"] = [{**material, "reserved": ["private"]}]
    snapshot = public_twin(doc)
    assert snapshot["study"]["plan"]["orders"][0]["resinSupply"] == trial
    assert snapshot["study"]["plan"]["orders"][0]["filmTrial"] == film
    assert snapshot["study"]["plan"]["orders"][0]["filmRolls"] == rolls
    assert snapshot["study"]["plan"]["orders"][0]["filmCampaign"] == campaign
    assert snapshot["study"]["plan"]["orders"][0]["filmReuse"] == reuse
    assert snapshot["site"]["materials"] == [material]
    assert "private" not in str(snapshot)
    assert snapshot["study"]["options"]["thawSlots"] == 1
    assert public_twin(snapshot) == snapshot
    assert "private" in str(doc)


@pytest.mark.parametrize(
    "trial",
    [
        {"advanceMinutes": 0},
        {"delayMinutes": 0},
        {"advanceMinutes": -1, "delayMinutes": 0},
        {"advanceMinutes": 0, "delayMinutes": 10081},
        {"advanceMinutes": 0.5, "delayMinutes": 0},
        {"advanceMinutes": 0, "delayMinutes": True},
    ],
)
def test_publish_rejects_invalid_resin_supply(trial: dict[str, Any]) -> None:
    doc = booked_site()
    doc["study"]["plan"]["orders"][0]["resinSupply"] = trial
    with pytest.raises(ValueError, match="Invalid resin supply"):
        public_twin(doc)


@pytest.mark.parametrize(
    "trial",
    [
        {"stagingMinutes": 0},
        {"changeMinutes": 0},
        {"stagingMinutes": -1, "changeMinutes": 0},
        {"stagingMinutes": 0, "changeMinutes": 10081},
        {"stagingMinutes": 0.5, "changeMinutes": 0},
        {"stagingMinutes": 0, "changeMinutes": False},
    ],
)
def test_publish_rejects_invalid_film_trial(trial: dict[str, Any]) -> None:
    doc = booked_site()
    doc["study"]["plan"]["orders"][0]["filmTrial"] = trial
    with pytest.raises(ValueError, match="Invalid film trial"):
        public_twin(doc)


@pytest.mark.parametrize(
    ("field", "limit"),
    [
        ("dailyM", 1_000_000),
        ("packMinutes", 10080),
        ("labelMinutes", 10080),
        ("directMinutes", 10080),
    ],
)
def test_individual_film_rolls_require_all_bounded_whole_inputs(field: str, limit: int) -> None:
    doc = booked_site()
    order = doc["study"]["plan"]["orders"][0]
    policy = {"dailyM": 0, "packMinutes": 5, "labelMinutes": 1, "directMinutes": 60}
    for value in (0, limit):
        order["filmRolls"] = {**policy, field: value}
        assert public_twin(doc)["study"]["plan"]["orders"][0]["filmRolls"] == order["filmRolls"]
    for bad in (-1, 0.1, True, "2", limit + 1):
        order["filmRolls"] = {**policy, field: bad}
        with pytest.raises(ValueError, match="Invalid film rolls"):
            public_twin(doc)
    del order["filmRolls"][field]
    with pytest.raises(ValueError, match="Invalid film rolls"):
        public_twin(doc)


@pytest.mark.parametrize(
    ("field", "valid", "invalid"),
    [
        ("mode", ("alternate", "fixed", "adaptive"), ("", "bypass", 1, False)),
        ("setSize", (1, 160), (0, 161, 1.5, True, "2")),
        ("minLeadMinutes", (0, 10080), (-1, 10081, 1.5, True, "2")),
        ("crossBatch", (True, False), ("yes", "false", 1, 0)),
        ("rollChangeMinutes", (0, 10080), (-1, 10081, 1.5, True, "2")),
    ],
)
def test_film_campaign_requires_valid_settings_and_individual_films(
    field: str, valid: tuple[Any, ...], invalid: tuple[Any, ...]
) -> None:
    doc = booked_site()
    order = doc["study"]["plan"]["orders"][0]
    campaign = {
        "mode": "fixed",
        "setSize": 3,
        "minLeadMinutes": 0,
        "crossBatch": False,
        "rollChangeMinutes": 5,
    }
    order["filmCampaign"] = campaign
    with pytest.raises(ValueError, match="requires individual film rolls"):
        public_twin(doc)
    order["filmRolls"] = {"dailyM": 0, "packMinutes": 5, "labelMinutes": 1, "directMinutes": 60}
    for value in valid:
        order["filmCampaign"] = {**campaign, field: value}
        assert (
            public_twin(doc)["study"]["plan"]["orders"][0]["filmCampaign"] == order["filmCampaign"]
        )
    for bad in invalid:
        order["filmCampaign"] = {**campaign, field: bad}
        with pytest.raises(ValueError, match="Invalid film campaign"):
            public_twin(doc)
    del order["filmCampaign"][field]
    with pytest.raises(ValueError, match="Invalid film campaign"):
        public_twin(doc)


def test_publish_film_reuse_requires_a_campaign_and_bounded_whole_change_minutes() -> None:
    doc = booked_site()
    order = doc["study"]["plan"]["orders"][0]
    order["filmRolls"] = {"dailyM": 0, "packMinutes": 5, "labelMinutes": 1, "directMinutes": 60}
    order["filmReuse"] = {"mode": "prefer", "changeMinutes": 0}
    with pytest.raises(ValueError, match="requires a film campaign"):
        public_twin(doc)
    order["filmCampaign"] = {
        "mode": "alternate",
        "setSize": 1,
        "minLeadMinutes": 0,
        "crossBatch": False,
        "rollChangeMinutes": 0,
    }
    for mode, minutes in (("prefer", 0), ("economic", 10080)):
        order["filmReuse"] = {"mode": mode, "changeMinutes": minutes}
        assert public_twin(doc)["study"]["plan"]["orders"][0]["filmReuse"] == order["filmReuse"]
    for before_mix in (True, False):
        order["filmReuse"] = {"mode": "prefer", "changeMinutes": 0, "beforeMix": before_mix}
        assert public_twin(doc)["study"]["plan"]["orders"][0]["filmReuse"] == order["filmReuse"]
    for bad in (
        {"mode": "prefer"},
        {"changeMinutes": 0},
        {"mode": "other", "changeMinutes": 0},
        {"mode": True, "changeMinutes": 0},
        *({"mode": "economic", "changeMinutes": v} for v in (-1, 10081, 1.5, True, "2")),
        *({"mode": "prefer", "changeMinutes": 0, "beforeMix": v} for v in (0, 1, "true", "false")),
    ):
        order["filmReuse"] = bad
        with pytest.raises(ValueError, match="Invalid film reuse"):
            public_twin(doc)


@pytest.mark.parametrize("threshold", [-1, 1000001, False, "100"])
def test_publish_rejects_invalid_remainder_threshold(threshold: Any) -> None:
    doc = booked_site()
    doc["site"]["materials"] = [{"id": "upper", "unit": "m", "minRest": threshold}]
    with pytest.raises(ValueError, match="Invalid minimum remainder"):
        public_twin(doc)


@pytest.mark.parametrize(
    ("field", "trial"),
    [
        ("resinSupply", {"advanceMinutes": 0, "delayMinutes": 10080}),
        ("filmTrial", {"stagingMinutes": 15, "changeMinutes": 2}),
        ("filmRolls", {"dailyM": 12000, "packMinutes": 3, "labelMinutes": 1, "directMinutes": 60}),
    ],
)
def test_trial_requires_a_film_route_when_publishing(field: str, trial: dict[str, int]) -> None:
    sale = booked_site(sale=True)
    sale["study"]["plan"]["orders"][0][field] = trial
    with pytest.raises(ValueError, match="requires a film route"):
        public_twin(sale)
    delivery = {"stage": "delivery", "modelId": "receipt", "releaseId": "approved"}
    with pytest.raises(ValueError, match="requires a film route"):
        project_orders({"process": delivery, field: trial})
    stale = booked_site()
    stale["site"]["products"][0]["flows"][1]["to"]["assetId"] = "M2"
    stale["study"]["plan"]["orders"][0][field] = trial
    with pytest.raises(ValueError, match="requires a film route"):
        public_twin(stale)


def test_project_planned_starts_and_freezer_opening_without_private_fields() -> None:
    doc = booked_site()
    bookings = doc["study"]["plan"]["orders"][0]["bookings"]
    bookings.extend(
        [
            {"batch": 2, "step": "O1", "assetId": "F2", "at": 2880},
            {"batch": 2, "step": "U1", "assetId": "F2", "at": 3120},
            {"batch": 2, "step": "T1", "assetId": "T1", "at": 2 * 10080},
            {"batch": 2, "step": "T1.2-S", "assetId": "S1", "at": 52 * 10080 - 1},
        ]
    )
    bookings[-1]["assignee"] = "private"
    bookings[0]["trace"] = {"notes": "private"}
    snapshot = public_twin(doc)
    assert "private" not in str(snapshot)
    assert snapshot["study"]["options"] == {"freezerSlots": 300, "freezerOpening": 294}
    assert snapshot["study"]["plan"]["orders"][0]["bookings"] == [
        {k: b[k] for k in ("batch", "step", "assetId", "at")} for b in bookings
    ]
    assert public_twin(snapshot) == snapshot
    assert "private" in str(doc)


@pytest.mark.parametrize(
    "change",
    [
        {"batch": True},
        {"batch": 3},
        {"batch": 0},
        {"at": False},
        {"at": -1},
        {"at": 52 * 10080},
        {"at": 0.1},
        {"at": "private"},
        {"derived": True, "duration": 120},
        {"derived": False},
        {"step": "O1", "assetId": "F2", "filmWindow": 0},
        {"assetId": "gone"},
        {"step": "O1", "assetId": "F1"},
        {"step": "O161", "assetId": "F2"},
        {"step": "T1.1-S", "assetId": "T1"},
        {"step": "private"},
        {"step": "T01"},
        {"step": "T1.1", "assetId": "T1"},
        {"step": "mix\n"},
        {"step": "mix", "batch": 2},
    ],
)
def test_reject_stale_duplicate_or_malformed_bookings(change: dict[str, Any]) -> None:
    doc = booked_site()
    doc["study"]["plan"]["orders"][0]["bookings"][0].update(change)
    with pytest.raises(ValueError):
        public_twin(doc)


def test_only_mixer_starts_on_direct_resin_sale() -> None:
    doc = booked_site(sale=True)
    assert public_twin(doc) == doc
    order = doc["study"]["plan"]["orders"][0]
    order["bookings"].append({"batch": 1, "step": "O1", "assetId": "F2", "at": 3000})
    with pytest.raises(ValueError):
        public_twin(doc)
    order["bookings"].pop()
    order["routeId"] = "private"
    with pytest.raises(ValueError):
        public_twin(doc)


def test_public_samples_keep_lab_work_separate_from_private_assignments() -> None:
    automatic = {"people": 1, "preparation": 5, "attended": False, "review": 15}
    manual = {"people": 2, "preparation": 0, "attended": True, "review": 0}
    samples = [{"labWork": automatic}, {"labWork": manual}, {}]
    doc = booked_site()
    doc["site"]["products"][0]["steps"] = [
        {"sample": {**s, "recipients": "Private recipient", "notes": "Private data"}}
        for s in samples
    ]
    snapshot = public_twin(doc)
    assert snapshot["site"]["products"][0]["steps"] == [
        {"sample": {**s, "recipients": "Role 1"}} for s in samples
    ]
    assert public_twin(snapshot) == snapshot

    invalid: list[Any] = [
        None,
        {},
        {**automatic, "people": True},
        {**automatic, "people": 0},
        {**automatic, "people": 31},
        {**automatic, "preparation": -1},
        {**automatic, "review": 1_000_001},
        {**automatic, "review": "Private data"},
        {**automatic, "attended": 1},
        {**automatic, "assignee": "Private name"},
        {**manual, "attended": False},
    ]
    for bad in invalid:
        doc["site"]["products"][0]["steps"][0]["sample"]["labWork"] = bad
        with pytest.raises(ValueError, match="Invalid Lab work"):
            public_twin(doc)


def test_plan_policy_is_restored_without_runtime_state() -> None:
    planner = {"sequence": "priority", "minutes": 1, "recovery": "fixed", "reviewMinutes": 1440}
    doc = booked_site()
    doc["site"]["planner"] = planner
    doc["study"]["plan"]["revisions"] = ["Secret supplier was late"]
    snapshot = public_twin(doc)
    assert snapshot["site"]["planner"] == planner
    assert "revisions" not in snapshot["study"]["plan"]
    assert public_twin(snapshot) == snapshot
    invalid: list[Any] = [
        None,
        [],
        {},
        {**planner, "minutes": True},
        {**planner, "minutes": 1441},
        {**planner, "reviewMinutes": 0},
        {**planner, "reviewMinutes": 2.5},
        {**planner, "sequence": "private"},
        {**planner, "recovery": "private"},
        {**planner, "lastDecision": "private"},
    ]
    for bad in invalid:
        doc["site"]["planner"] = bad
        with pytest.raises(ValueError, match="production planner"):
            public_twin(doc)


@pytest.mark.parametrize("opening", ["private", True, 1.5, -1, 301, 1_000_001])
def test_reject_invalid_freezer_opening(opening: Any) -> None:
    doc = booked_site()
    doc["study"]["options"]["freezerOpening"] = opening
    with pytest.raises(ValueError):
        public_twin(doc)


def test_public_flow_settings_and_long_order_do_not_disclose_driver_or_notes() -> None:
    doc = booked_site()
    options = doc["study"]["options"]
    options.update(
        dynamicLogistics=True,
        dynamicMaterials=True,
        combineRolls=True,
        prioritizeOuttime=False,
        maxQueueHours=24,
        protectColdPickup=True,
        reschedulePickup=True,
        dispatchLeadMinutes=150,
        followMachine=True,
        stagingBufferMinutes=10080,
        isolateExpiredRolls=True,
        drivers=2,
        rollBuffers=True,
        slitterStops=3,
        defectMinutes=12,
        pickupHours=24,
        pickupEarlyHours=0,
        pickupHour=17,
        receiptDelayHours=8760,
        outageAsset="S1",
        outageStart=52 * 10080 - 1,
        outageMinutes=120,
    )
    doc["study"]["plan"]["orders"][0].update(release=10, due=52 * 10080)
    snapshot = public_twin(doc)
    assert snapshot == doc
    options.update(driverId="private", outageReason="private")
    assert public_twin(doc) == snapshot


@pytest.mark.parametrize(
    "change",
    [
        {"dynamicLogistics": 1},
        {"dynamicMaterials": 1},
        {"dynamicMaterials": "false"},
        {"dynamicMaterials": None},
        {"combineRolls": 0},
        {"prioritizeOuttime": "private"},
        {"maxQueueHours": 0},
        {"maxQueueHours": 169},
        {"maxQueueHours": True},
        {"protectColdPickup": 1},
        {"reschedulePickup": 1},
        {"dispatchLeadMinutes": -1},
        {"dispatchLeadMinutes": 10081},
        {"dispatchLeadMinutes": False},
        {"stagingBufferMinutes": False},
        {"stagingBufferMinutes": 10081},
        {"stagingBufferMinutes": -1},
        {"followMachine": "true"},
        {"isolateExpiredRolls": 0},
        {"rollBuffers": "private"},
        {"drivers": False},
        {"drivers": 0},
        {"drivers": 201},
        {"slitterStops": 1.5},
        {"slitterStops": 31},
        {"pickupHours": -1},
        {"pickupHours": 169},
        {"defectMinutes": 0},
        {"defectMinutes": 1441},
        {"defectMinutes": 4.5},
        {"pickupEarlyHours": -1},
        {"pickupEarlyHours": 52 * 168 + 1},
        {"pickupHour": 24},
        {"pickupHour": True},
        {"receiptDelayHours": -1},
        {"receiptDelayHours": 8761},
        {"receiptDelayHours": 4.5},
        {"outageAsset": "F1"},
        {"outageMinutes": 20},
        {"outageStart": 0, "outageMinutes": 22},
        {"outageAsset": "Z", "outageStart": 0, "outageMinutes": 30},
        {"outageAsset": "private", "outageStart": 0, "outageMinutes": 30},
        {"outageAsset": "T1", "outageStart": 52 * 10080, "outageMinutes": 30},
        {"outageAsset": "M2", "outageStart": 10, "outageMinutes": 0},
    ],
)
def test_reject_stale_or_malformed_flow_settings(change: dict[str, Any]) -> None:
    doc = booked_site()
    doc["study"]["options"].update(change)
    with pytest.raises(ValueError):
        public_twin(doc)


@pytest.mark.parametrize("due", [52 * 10080 + 1, 20, True, 30.5, "private"])
def test_reject_invalid_order_deadlines(due: Any) -> None:
    with pytest.raises(ValueError):
        project_orders({"release": 20, "due": due})


def transport_site() -> dict[str, Any]:
    doc = booked_site()
    doc["site"]["assets"].extend([{"id": "RT", "kind": "room"}, {"id": "D", "kind": "outbound"}])
    doc["site"]["products"][0]["flows"].extend(
        {"kind": "material", "from": {"assetId": a}, "to": {"assetId": b}}
        for a, b in [("Z", "RT"), ("F2", "T1"), ("T1", "S1"), ("S1", "D")]
    )
    return doc


def test_transport_uses_public_material_legs_and_cold_detours_only() -> None:
    doc = transport_site()
    legs = [
        {"from": a, "to": b, "minutes": i}
        for i, (a, b) in enumerate(
            [
                ("F2", "T1"),
                ("F2", "Z"),
                ("Z", "RT"),
                ("RT", "T1"),
                ("RT", "S1"),
                ("S1", "Z"),
                ("Z", "D"),
            ]
        )
    ]
    doc["study"]["options"]["travelTimes"] = legs
    expected = public_twin(doc)
    assert expected == doc
    legs[0]["notes"] = "private"
    assert public_twin(doc) == expected


@pytest.mark.parametrize(
    "times",
    [
        None,
        "private",
        [{}],
        [{"from": "F2", "to": "T1", "minutes": True}],
        [{"from": "F2", "to": "T1", "minutes": 10081}],
        [{"from": "F2", "to": "T1", "minutes": -1}],
        [{"from": "F2", "to": "T1", "minutes": 3.5}],
        [{"from": "F2", "to": "T1", "minutes": 15}] * 2,
        [{"from": "F2", "to": "private", "minutes": 15}],
        [{"from": "F2", "to": "F2", "minutes": 15}],
        [{"from": "T1", "to": "F2", "minutes": 15}],
        [{"from": "F1", "to": "Z", "minutes": 15}],
    ],
)
def test_reject_invalid_public_travel_times(times: Any) -> None:
    doc = transport_site()
    doc["study"]["options"]["travelTimes"] = times
    with pytest.raises(ValueError):
        public_twin(doc)
