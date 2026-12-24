"""Published process orders preserve shared receiving and expose no draft results."""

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
