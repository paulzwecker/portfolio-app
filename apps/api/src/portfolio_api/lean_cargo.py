"""Structural limits for configured loads in process drafts and public copies."""

from typing import Any

MAX_CONTAINERS_PER_SLOT = 1_000_000
CARRIER_LIMITS = {"ibc": 1, "euro-pallet": 4, "custom": MAX_CONTAINERS_PER_SLOT}


def validated_cargo(
    rows: list[dict[str, Any]], *, material_limit: int = 160
) -> list[dict[str, Any]]:
    if not 1 <= len(rows) <= 64:
        raise ValueError("Invalid cargo count")
    ids: set[str] = set()
    for row in rows:
        for key in ("id", "lot", "carrierId", "materialId", "container", "unit"):
            label = row.get(key)
            if (
                not isinstance(label, str)
                or not label.strip()
                or len(label)
                > (
                    80
                    if key in ("id", "lot", "carrierId")
                    else material_limit
                    if key == "materialId"
                    else 160
                )
                or any(ord(c) < 32 or 127 <= ord(c) <= 159 for c in label)
            ):
                raise ValueError("Invalid cargo reference")
        if row["id"].strip() in ids:
            raise ValueError("Duplicate cargo unit")
        ids.add(row["id"].strip())
        for key in ("expected", "actual"):
            amount = row.get(key, 0)
            if type(amount) not in (int, float) or not 0 <= amount <= 1e12:
                raise ValueError("Invalid cargo quantity")
        if not row.get("expected") or row.get("damaged", True) is not True:
            raise ValueError("Invalid cargo check")
    return rows
