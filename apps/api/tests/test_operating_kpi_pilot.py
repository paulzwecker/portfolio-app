from datetime import UTC, date, datetime
from pathlib import Path

import pytest
from portfolio_api.data_universe_public_evidence import verify_source_html
from portfolio_api.operating_kpi_pilot import PLAN, build_pack, quarterly_value

FIXTURES = Path(__file__).parent / "fixtures"
AUTHORED = datetime(2026, 11, 19, tzinfo=UTC)


def test_uber_period_average_and_source_verified_replay() -> None:
    url = PLAN["UBER"]["sources"][2]["url"]
    html = (FIXTURES / "data_universe_uber_q3_2026_excerpt.html").read_bytes()
    html = html.replace(b"<th></th><th>2025", b"<th>(In millions)</th><th>2025")
    header = b"<tr><td>Trips</td>"
    html = html.replace(
        header,
        b"<tr><td>Monthly Active Platform Consumers (&#8220;MAPCs&#8221;)</td>"
        b"<td>189</td><td>215</td><td>14</td><td>%</td></tr>" + header,
        1,
    )
    pack = build_pack("UBER", url, html, AUTHORED)
    assert pack.kpi_observations[-1].value == 215
    assert pack.metric_definitions[-1].aggregation_semantics == "MONTHLY_AVERAGE"
    assert verify_source_html(pack, html)["status"] == "SOURCE_MATCHED"
    assert pack == build_pack("UBER", url, html, AUTHORED)
    with pytest.raises(ValueError):
        verify_source_html(pack, html.replace(b">215<", b">216<"))


def test_booking_uses_quarter_not_half_year_and_rejects_reversed_columns() -> None:
    source = PLAN["BKNG"]["sources"][1]
    end = date.fromisoformat(source["period_end"])
    table = [
        ["Three Months EndedJune 30,", "Six Months EndedJune 30,"],
        ["In millions", "2026", "2025", "2026", "2025"],
        ["Room nights", "325", "309", "5.3", "%", "662", "627"],
    ]
    assert quarterly_value([table], "Room nights", end, "BKNG") == "325"
    table[1][1:3] = ["2025", "2026"]
    with pytest.raises(ValueError, match="fiscal columns"):
        quarterly_value([table], "Room nights", end, "BKNG")
    table[1][1:3] = ["2026", "2025"]
    table[0].reverse()
    with pytest.raises(ValueError, match="first duration"):
        quarterly_value([table], "Room nights", end, "BKNG")
