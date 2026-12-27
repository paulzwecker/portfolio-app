"""A demo keeps material behaviour without exposing purchasing references."""

from typing import Any

import pytest

from portfolio_api.lean_public_twin import public_twin


def inventory(**changes: Any) -> dict[str, Any]:
    graph = {
        "groups": [{"id": "receipt"}],
        "blocks": [
            {
                "id": "stock",
                "flowRole": "inventory",
                "to": "warehouse",
                "materialId": "resin",
                "amount": 42,
            },
            {"id": "put", "groupId": "receipt", "flowRole": "putaway"},
        ],
    }
    policy = {
        "materialId": "resin",
        "locationId": "warehouse",
        "modelId": "m",
        "groupId": "receipt",
        "releaseId": "put",
        "inventoryId": "stock",
        "opening": 5,
        "shelfLifeHours": 120,
        "confirmed": [
            {"id": "secret-supplier", "quantity": 20, "arrival": -600, "notes": "secret"}
        ],
        "private": "secret",
        **changes,
    }
    return {
        "site": {
            "assets": [{"id": "warehouse"}],
            "materials": [{"id": "resin"}],
            "workflows": [{"id": "m", "graph": graph}],
            "inventory": [policy],
        }
    }


def test_public_inventory_names_are_local() -> None:
    result = public_twin(inventory())
    assert result == public_twin(result)
    assert "secret" not in str(result)
    assert result["site"]["inventory"][0]["confirmed"] == [
        {"id": "Order-1", "quantity": 20, "arrival": -600}
    ]
    assert result["site"]["workflows"][0]["graph"]["blocks"][0]["flowRole"] == "inventory"


@pytest.mark.parametrize(
    "changes",
    [
        {"releaseId": "hidden"},
        {"inventoryId": "secret"},
        {"modelId": "removed"},
        {"locationId": "unknown"},
        {"opening": "secret"},
        {"shelfLifeHours": 0},
        {"delayHours": True},
        {"confirmed": [{"quantity": "private", "arrival": 1}]},
    ],
)
def test_reject_stale_or_private_inventory_values(changes: dict[str, Any]) -> None:
    with pytest.raises(ValueError, match="inventory"):
        public_twin(inventory(**changes))


def test_public_department_staff_and_purchasing_owner() -> None:
    template = inventory()
    site = template["site"]
    site["workflows"][0]["graph"]["blocks"][0]["owner"] = "Purchasing"
    roles = ("Planning", "Purchasing", "Warehouse", "Lab", "Quality", "Maintenance")
    site["departmentStaff"] = {name: {"Früh": 3, "Spät": 2, "Nacht": 0} for name in roles}
    result = public_twin(template)
    assert result["site"]["departmentStaff"] == site["departmentStaff"]
    assert result["site"]["workflows"][0]["graph"]["blocks"][0]["owner"] == "Purchasing"
    assert result == public_twin(result)
    for invalid in [True, -1, 0.1, 100, "employee"]:
        site["departmentStaff"]["Warehouse"]["Nacht"] = invalid
        with pytest.raises(ValueError, match="shift staffing"):
            public_twin(template)
    site["departmentStaff"]["Production"] = {}
    with pytest.raises(ValueError, match="department staff"):
        public_twin(template)
