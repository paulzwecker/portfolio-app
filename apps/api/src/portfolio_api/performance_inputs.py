"""Source inputs for cash-inclusive dated performance calculations."""

from datetime import date
from decimal import Decimal
from typing import Annotated

from pydantic import BeforeValidator, Field

from portfolio_api.domain import schemas as s

Money = Annotated[Decimal, BeforeValidator(s.exact), Field(max_digits=30, decimal_places=12)]


class DailyAccountMark(s.Contract):
    day: date
    closing_nav: Money | None = Field(ge=0)
    net_external_flow: Money | None
