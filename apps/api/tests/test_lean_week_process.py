"""Published process orders preserve shared receiving and expose no draft results."""

from typing import Any

import pytest

from portfolio_api.lean_public_twin import public_twin


def project(*bindings: dict[str, Any]) -> dict[str, Any]:
    orders = [{"process": binding} for binding in bindings]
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
    return public_twin({"site": site, "study": {"plan": {"orders": orders}}})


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
