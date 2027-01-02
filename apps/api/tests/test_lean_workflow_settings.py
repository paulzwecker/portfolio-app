"""Standard workflow controls are scalar, local proposals only."""

import pytest
from pydantic import ValidationError

from portfolio_api.lean_chat import TwinChatRequest, TwinChatResponse, TwinChatTarget
from portfolio_api.lean_public_twin import public_twin


def target(key: str) -> dict[str, str]:
    return {
        "id": f"workflow:{key}",
        "kind": "number",
        "label": "Standard workflow",
        "unit": "",
        "impact": "Plant-wide",
        "current": "1",
    }


@pytest.mark.parametrize(
    ("key", "good", "bad"),
    [
        ("enabled", 0, 2),
        ("intake:labSlots", 100, 0),
        ("oven:lead", 0, -1),
        ("creel:minutes", 1, 0),
        ("creel:delay", 10080, -1),
        ("creel:delayedStation", 0, 101),
        ("supply:returnMinutes", 10080, 10081),
        ("rework:source", 1, 1.5),
        ("rework:firstShift", 2, 3),
        ("rework:processing", 480, 481),
    ],
)
def test_standard_workflow_controls(key: str, good: int, bad: float) -> None:
    setting = target(key)
    request = TwinChatRequest.model_validate(
        {
            "message": "Adjust plant workflow",
            "context": "Processes",
            "history": [],
            "targets": [setting],
        }
    )

    def verify(value: float) -> None:
        change = {
            "id": setting["id"],
            "values": [value],
            "reason": "Requested",
            "assumption": False,
        }
        TwinChatResponse.model_validate(
            {"reply": "For review", "questions": [], "changes": [change]}
        ).verify(request)

    verify(good)
    with pytest.raises(ValueError, match="Invalid plant workflow value"):
        verify(bad)


def test_no_arbitrary_workflow_fields_or_distribution_changes() -> None:
    with pytest.raises(ValidationError):
        TwinChatTarget.model_validate(target("supply:enabled"))
    with pytest.raises(ValidationError):
        TwinChatTarget.model_validate({**target("oven:slots"), "kind": "triangular"})


def test_published_creel_delays_are_bounded_by_available_stations() -> None:
    settings = {"slots": 2, "delay": 90, "delayedStation": 2}
    published = public_twin({"site": {"support": {"creel": {**settings, "notes": "private"}}}})
    assert published["site"]["support"]["creel"] == settings
    for bad in ({"delay": -1}, {"delay": "private"}, {"delayedStation": 3}):
        with pytest.raises(ValueError, match="creeler delay"):
            public_twin({"site": {"support": {"creel": {**settings, **bad}}}})
