"""Read-only opening reconciliation and exact settled-booking projections."""

import hashlib
import json
import re
from collections.abc import Mapping
from datetime import UTC, datetime
from decimal import Decimal, localcontext
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api.domain import queries, services
from portfolio_api.domain.models import (
    Company,
    HoldingSnapshot,
    Listing,
    PortfolioLedgerPublication,
    Security,
)


def _digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    ).hexdigest()


def _listing_identities(session: Session, ids: set[UUID]) -> dict[UUID, c.LedgerListingRead]:
    rows = session.execute(
        select(Listing, Security)
        .join(Security, Security.id == Listing.security_id)
        .where(Listing.id.in_(ids))
        .order_by(Listing.id)
    ).all()
    if len(rows) != len(ids):
        raise services.DomainError(
            "Every ledger position needs an existing exact listing", status=422
        )
    result = {}
    for listing, security in rows:
        if listing.currency is None or security.security_type not in {
            "COMMON_STOCK",
            "ADR",
            "PREFERRED",
            "ETF",
        }:
            raise services.DomainError(
                "Ledger listings require a supported security and currency", status=422
            )
        result[listing.id] = c.LedgerListingRead(
            listing_id=listing.id,
            security_id=security.id,
            company_id=security.company_id,
            ticker=listing.ticker,
            venue=listing.venue,
            currency=listing.currency,
            security_type=security.security_type,
            identity_source_ref=listing.identity_source_ref,
        )
    return result


def search_ledger_listings(
    session: Session, portfolio_id: UUID, ticker: str
) -> c.LedgerListingSearchRead:
    """Return exact canonical ticker matches; selection never modifies the anchor."""
    services.portfolio(session, portfolio_id)
    ticker = ticker.strip()
    if not ticker or len(ticker) > 40 or "\x00" in ticker:
        raise services.DomainError("Enter an exact listing ticker", status=422)
    rows = session.execute(
        select(Listing, Security, Company.name, Company.is_demo)
        .join(Security, Security.id == Listing.security_id)
        .outerjoin(Company, Company.id == Security.company_id)
        .where(
            func.upper(Listing.ticker) == ticker.upper(),
            Security.security_type.in_(["COMMON_STOCK", "ADR", "PREFERRED", "ETF"]),
        )
        .order_by(Listing.venue, Listing.id)
        .limit(51)
    ).all()
    supported = [
        (listing, security, company_name, company_is_demo)
        for listing, security, company_name, company_is_demo in rows[:50]
        if listing.currency is not None and re.fullmatch(r"[A-Z]{3}", listing.currency)
    ]
    identities = _listing_identities(session, {listing.id for listing, _, _, _ in supported})
    return c.LedgerListingSearchRead(
        results=[
            c.LedgerListingSearchItem(
                **identities[listing.id].model_dump(),
                security_name=security.name,
                share_class=security.share_class,
                company_name=company_name,
                is_demo=listing.is_demo or security.is_demo or bool(company_is_demo),
            )
            for listing, security, company_name, company_is_demo in supported
        ],
        truncated=len(rows) > 50,
        unsupported_results=any(
            listing.currency is None or not re.fullmatch(r"[A-Z]{3}", listing.currency)
            for listing, _, _, _ in rows
        ),
    )


def portfolio_ledger_anchor(session: Session, portfolio_id: UUID) -> c.PortfolioLedgerAnchorRead:
    services.portfolio(session, portfolio_id)
    known_at = datetime.now(UTC)
    snapshot = session.scalar(
        select(HoldingSnapshot)
        .where(
            HoldingSnapshot.portfolio_id == portfolio_id,
            HoldingSnapshot.effective_at <= known_at,
            HoldingSnapshot.recorded_at <= known_at,
        )
        .order_by(HoldingSnapshot.effective_at.desc(), HoldingSnapshot.recorded_at.desc())
        .limit(1)
    )
    ownership = session.scalar(
        select(PortfolioLedgerPublication)
        .where(PortfolioLedgerPublication.portfolio_id == portfolio_id)
        .order_by(PortfolioLedgerPublication.sequence)
        .limit(1)
    )
    if ownership is not None:
        snapshot = session.get(HoldingSnapshot, ownership.anchor_snapshot_id)
        if snapshot is not None and (
            snapshot.portfolio_id != portfolio_id
            or snapshot.effective_at > known_at
            or snapshot.recorded_at > known_at
        ):
            raise services.DomainError("Ledger opening anchor is unavailable", status=409)
    if snapshot is None or snapshot.completeness != "COMPLETE":
        raise services.DomainError(
            "Ledger preview requires the current complete observed snapshot", status=409
        )
    try:
        view = queries.snapshot_read(session, snapshot)
    except ValueError:
        raise services.DomainError(
            "Ledger anchor contains unavailable or invalid balances", status=409
        ) from None
    view = view.model_copy(
        update={
            "positions": sorted(view.positions, key=lambda item: str(item.listing_id)),
            "cash_positions": sorted(view.cash_positions, key=lambda item: item.currency),
        }
    )
    listings = list(_listing_identities(session, {p.listing_id for p in view.positions}).values())
    payload = {
        "contract_version": "portfolio-ledger-preview-v1",
        "snapshot": view.model_dump(mode="json"),
        "listings": [item.model_dump(mode="json") for item in listings],
    }
    return c.PortfolioLedgerAnchorRead(
        portfolio_id=portfolio_id, snapshot=view, listings=listings, anchor_sha256=_digest(payload)
    )


def _totals[Key: (UUID, str)](states: Mapping[UUID, Mapping[Key, Decimal]]) -> dict[Key, Decimal]:
    totals: dict[Key, Decimal] = {}
    for balances in states.values():
        for key, amount in balances.items():
            totals[key] = totals.get(key, Decimal(0)) + amount
    return totals


def _reconciliation[Key: (UUID, str)](
    domain: Literal["POSITION", "CASH"],
    observed: Mapping[Key, Decimal],
    opening: Mapping[Key, Decimal],
) -> list[c.LedgerReconciliationRead]:
    result = []
    for key in sorted(observed.keys() | opening.keys(), key=str):
        expected, proposed = observed.get(key), opening.get(key)
        status: Literal["MATCH", "MISSING_OPENING", "EXTRA_OPENING", "DIFFERENCE"] = "MATCH"
        if proposed is None:
            status = "MISSING_OPENING"
        elif expected is None:
            status = "EXTRA_OPENING"
        elif expected != proposed:
            status = "DIFFERENCE"
        result.append(
            c.LedgerReconciliationRead(
                domain=domain,
                key=str(key),
                observed=expected,
                opening=proposed,
                status=status,
                difference=proposed - expected
                if proposed is not None and expected is not None
                else None,
            )
        )
    return result


def _ending_reconciliation[Key: (UUID, str)](
    account_id: UUID | None,
    domain: Literal["POSITION", "CASH"],
    projected: Mapping[Key, Decimal],
    observed: Mapping[Key, Decimal],
) -> list[c.LedgerEndingReconciliationRead]:
    statuses: dict[
        str, Literal["MATCH", "MISSING_OBSERVATION", "EXTRA_OBSERVATION", "DIFFERENCE"]
    ] = {
        "MATCH": "MATCH",
        "MISSING_OPENING": "MISSING_OBSERVATION",
        "EXTRA_OPENING": "EXTRA_OBSERVATION",
        "DIFFERENCE": "DIFFERENCE",
    }
    return [
        c.LedgerEndingReconciliationRead(
            account_id=account_id,
            domain=row.domain,
            key=row.key,
            projected=row.observed,
            observed=row.opening,
            difference=-row.difference if row.difference is not None else None,
            status=statuses[row.status],
        )
        for row in _reconciliation(domain, projected, observed)
    ]


def canonical_ledger_packet(value: c.PortfolioLedgerPreviewCreate) -> dict[str, Any]:
    """Stable typed packet ordering shared by projection, durable storage and replay."""
    payload = value.model_dump(mode="json")
    ending = value.ending_statement
    if ending is None:
        # Additive ending support retains historical opening-only input hashes.
        payload.pop("ending_statement")
    else:
        payload["ending_statement"] = ending.model_copy(
            update={
                "accounts": [
                    a.model_copy(
                        update={
                            "positions": sorted(a.positions, key=lambda p: str(p.listing_id)),
                            "cash": sorted(a.cash, key=lambda p: p.currency),
                        }
                    )
                    for a in sorted(ending.accounts, key=lambda a: str(a.account_id))
                ]
            }
        ).model_dump(mode="json")
    payload["accounts"] = [
        a.model_copy(
            update={
                "positions": sorted(a.positions, key=lambda p: str(p.listing_id)),
                "cash": sorted(a.cash, key=lambda p: p.currency),
            }
        ).model_dump(mode="json")
        for a in sorted(value.accounts, key=lambda a: str(a.account_id))
    ]
    payload["activity"] = [
        a.model_dump(mode="json")
        for a in sorted(value.activity, key=lambda a: (a.effective_at, a.sequence))
    ]
    return payload


def booked_cash_delta(
    item: c.LedgerTrade | c.LedgerDividend | c.LedgerCashActivity | c.LedgerCashTransfer,
) -> Decimal:
    """Net settled change in the source account, denominated in its booking currency."""
    if isinstance(item, c.LedgerTrade):
        gross = -item.gross_cash if item.kind == "BUY" else item.gross_cash
        return gross - item.fees - item.taxes
    if isinstance(item, c.LedgerDividend):
        return item.gross_cash - item.fees - item.taxes
    return item.amount if item.kind == "DEPOSIT" else -item.amount


def project_ledger(
    anchor: c.PortfolioLedgerAnchorRead,
    value: c.PortfolioLedgerPreviewCreate,
    listings: Mapping[UUID, c.LedgerListingRead],
) -> c.PortfolioLedgerPreviewRead:
    """Pure replay. A reconciled preview grants no acceptance or persistence authority."""
    if (
        anchor.snapshot.completeness != "COMPLETE"
        or any(p.quantity is None for p in anchor.snapshot.positions)
        or any(p.balance is None for p in anchor.snapshot.cash_positions)
    ):
        raise services.DomainError(
            "Ledger preview requires verified complete opening balances", status=409
        )
    if (
        value.anchor_snapshot_id != anchor.snapshot.id
        or value.anchor_sha256 != anchor.anchor_sha256
    ):
        raise services.DomainError(
            "The ledger anchor changed; review the current snapshot again", status=409
        )
    if value.as_of < anchor.snapshot.effective_at:
        raise services.DomainError(
            "The projection cutoff precedes the opening snapshot", status=422
        )
    accounts = {a.account_id: a for a in value.accounts}
    ending = value.ending_statement
    if ending is not None:
        if ending.effective_at != value.as_of:
            raise services.DomainError(
                "The ending statement timestamp must equal the cutoff", status=422
            )
        if not {a.account_id for a in ending.accounts} <= accounts.keys():
            raise services.DomainError(
                "Ending observations must use declared opening accounts", status=422
            )
    listing_ids = {p.listing_id for a in value.accounts for p in a.positions} | {
        a.listing_id
        for a in value.activity
        if isinstance(a, (c.LedgerTrade, c.LedgerDividend, c.LedgerSecurityTransfer))
    }
    if ending is not None:
        listing_ids.update(p.listing_id for a in ending.accounts for p in a.positions)
    if not listing_ids <= listings.keys():
        raise services.DomainError(
            "Every ledger position needs an existing exact listing", status=422
        )
    for item in value.activity:
        if item.account_id not in accounts or accounts[item.account_id].kind != "BROKERAGE":
            raise services.DomainError(
                "Activity needs an explicitly evidenced brokerage account", status=422
            )
        if not anchor.snapshot.effective_at < item.effective_at <= value.as_of:
            raise services.DomainError(
                "All activity must be after the opening and within the cutoff", status=422
            )
        if isinstance(item, c.LedgerTrade):
            if item.currency != listings[item.listing_id].currency:
                raise services.DomainError(
                    "Trade cash currency must match the exact listing currency", status=422
                )
            if (
                item.trade_date > item.settlement_date
                or item.settlement_date > item.effective_at.date()
            ):
                raise services.DomainError(
                    "Only settled trades within the source booking date are supported", status=422
                )
        if isinstance(item, (c.LedgerCashTransfer, c.LedgerSecurityTransfer)) and (
            item.destination.account_id not in accounts
            or accounts[item.destination.account_id].kind != "BROKERAGE"
        ):
            raise services.DomainError(
                "Internal transfers need a declared evidenced destination brokerage account",
                status=422,
            )

    ordered_accounts = sorted(value.accounts, key=lambda a: str(a.account_id))
    activity = sorted(value.activity, key=lambda a: (a.effective_at, a.sequence))
    payload = canonical_ledger_packet(value)
    payload["listing_identities"] = [
        listings[key].model_dump(mode="json") for key in sorted(listing_ids, key=str)
    ]
    positions = {
        a.account_id: {p.listing_id: p.quantity for p in a.positions} for a in value.accounts
    }
    cash = {a.account_id: {p.currency: p.balance for p in a.cash} for a in value.accounts}
    consumed_listings = {item.listing_id: item for item in anchor.listings}
    consumed_listings.update({key: listings[key] for key in listing_ids})
    with localcontext() as context:
        context.prec = 80
        reconciliation = _reconciliation(
            "POSITION",
            {p.listing_id: p.quantity for p in anchor.snapshot.positions if p.quantity is not None},
            _totals(positions),
        ) + _reconciliation(
            "CASH",
            {
                p.currency: p.balance
                for p in anchor.snapshot.cash_positions
                if p.balance is not None
            },
            _totals(cash),
        )
        issues = [
            c.LedgerIssueRead(
                code="OPENING_MISMATCH", activity_id=None, account_id=None, asset_key=r.key
            )
            for r in reconciliation
            if r.status != "MATCH"
        ]
        if not issues:
            for item in activity:
                if isinstance(item, c.LedgerSecurityTransfer):
                    sender = positions[item.account_id]
                    recipient = positions[item.destination.account_id]
                    sender[item.listing_id] = (
                        sender.get(item.listing_id, Decimal(0)) - item.quantity
                    )
                    recipient[item.listing_id] = (
                        recipient.get(item.listing_id, Decimal(0)) + item.destination.quantity
                    )
                    if sender[item.listing_id] < 0:
                        issues.append(
                            c.LedgerIssueRead(
                                code="NEGATIVE_POSITION",
                                activity_id=item.id,
                                account_id=item.account_id,
                                asset_key=str(item.listing_id),
                            )
                        )
                    continue
                account_cash = cash[item.account_id]
                if isinstance(item, c.LedgerTrade):
                    account_positions = positions[item.account_id]
                    quantity = item.quantity if item.kind == "BUY" else -item.quantity
                    account_positions[item.listing_id] = (
                        account_positions.get(item.listing_id, Decimal(0)) + quantity
                    )
                    if account_positions[item.listing_id] < 0:
                        issues.append(
                            c.LedgerIssueRead(
                                code="NEGATIVE_POSITION",
                                activity_id=item.id,
                                account_id=item.account_id,
                                asset_key=str(item.listing_id),
                            )
                        )
                elif isinstance(item, c.LedgerCashTransfer):
                    destination = cash[item.destination.account_id]
                    destination[item.currency] = (
                        destination.get(item.currency, Decimal(0)) + item.destination.amount
                    )
                account_cash[item.currency] = account_cash.get(
                    item.currency, Decimal(0)
                ) + booked_cash_delta(item)
                if account_cash[item.currency] < 0:
                    issues.append(
                        c.LedgerIssueRead(
                            code="NEGATIVE_CASH",
                            activity_id=item.id,
                            account_id=item.account_id,
                            asset_key=item.currency,
                        )
                    )
            for account_id in positions:
                for key, amount in [*positions[account_id].items(), *cash[account_id].items()]:
                    if abs(amount) >= Decimal("1e18"):
                        issues.append(
                            c.LedgerIssueRead(
                                code="BALANCE_OUT_OF_RANGE",
                                activity_id=None,
                                account_id=account_id,
                                asset_key=str(key),
                            )
                        )
        opening_matches = all(r.status == "MATCH" for r in reconciliation)
        projected_positions = _totals(positions) if opening_matches else {}
        projected_cash = _totals(cash) if opening_matches else {}
        for key, amount in [*projected_positions.items(), *projected_cash.items()]:
            if abs(amount) >= Decimal("1e18"):
                issues.append(
                    c.LedgerIssueRead(
                        code="BALANCE_OUT_OF_RANGE",
                        activity_id=None,
                        account_id=None,
                        asset_key=str(key),
                    )
                )
        ending_status: Literal["NOT_PROVIDED", "MATCH", "MISMATCH", "NOT_EVALUATED"] = (
            "NOT_PROVIDED"
        )
        ending_reconciliation: list[c.LedgerEndingReconciliationRead] = []
        if ending is not None:
            ending_status = "NOT_EVALUATED"
            if opening_matches:
                ending_accounts = {a.account_id: a for a in ending.accounts}
                ending_positions = {
                    a.account_id: {p.listing_id: p.quantity for p in a.positions}
                    for a in ending.accounts
                }
                ending_cash = {
                    a.account_id: {p.currency: p.balance for p in a.cash} for a in ending.accounts
                }
                for account in ordered_accounts:
                    account_id = account.account_id
                    if account_id not in ending_accounts:
                        issues.append(
                            c.LedgerIssueRead(
                                code="ENDING_ACCOUNT_MISSING",
                                activity_id=None,
                                account_id=account_id,
                                asset_key=None,
                            )
                        )
                    ending_reconciliation.extend(
                        _ending_reconciliation(
                            account_id,
                            "POSITION",
                            positions[account_id],
                            ending_positions.get(account_id, {}),
                        )
                    )
                    ending_reconciliation.extend(
                        _ending_reconciliation(
                            account_id, "CASH", cash[account_id], ending_cash.get(account_id, {})
                        )
                    )
                ending_reconciliation.extend(
                    _ending_reconciliation(
                        None, "POSITION", projected_positions, _totals(ending_positions)
                    )
                )
                ending_reconciliation.extend(
                    _ending_reconciliation(None, "CASH", projected_cash, _totals(ending_cash))
                )
                for row in ending_reconciliation:
                    if row.status != "MATCH":
                        issues.append(
                            c.LedgerIssueRead(
                                code="ENDING_MISMATCH",
                                activity_id=None,
                                account_id=row.account_id,
                                asset_key=row.key,
                            )
                        )
                ending_status = (
                    "MATCH"
                    if all(row.status == "MATCH" for row in ending_reconciliation)
                    and len(ending_accounts) == len(accounts)
                    else "MISMATCH"
                )
        return c.PortfolioLedgerPreviewRead(
            contract_version=value.contract_version,
            projection_version="settled-booking-v2"
            if value.contract_version == "portfolio-ledger-preview-v2"
            else "settled-booking-v1",
            preview_only=True,
            status="BLOCKED"
            if issues
            else "ENDING_RECONCILED"
            if ending is not None
            else "OPENING_RECONCILED",
            portfolio_id=anchor.portfolio_id,
            anchor_snapshot_id=anchor.snapshot.id,
            anchor_recorded_at=anchor.snapshot.recorded_at,
            anchor_sha256=anchor.anchor_sha256,
            input_sha256=_digest(payload),
            as_of=value.as_of,
            opening_reconciliation=reconciliation,
            activity_count=len(activity),
            issues=issues,
            ending_status=ending_status,
            ending_statement_at=ending.effective_at if ending is not None else None,
            ending_reconciliation=ending_reconciliation,
            consumed_listings=[
                consumed_listings[key] for key in sorted(consumed_listings, key=str)
            ],
            accounts=[
                c.LedgerAccountProjectionRead(
                    account_id=a.account_id,
                    positions=[
                        c.LedgerPositionRead(listing_id=k, quantity=v)
                        for k, v in sorted(positions[a.account_id].items(), key=lambda p: str(p[0]))
                    ],
                    cash=[
                        c.LedgerCashRead(currency=k, balance=v)
                        for k, v in sorted(cash[a.account_id].items())
                    ],
                )
                for a in ordered_accounts
            ]
            if opening_matches
            else [],
            positions=[
                c.LedgerPositionRead(listing_id=k, quantity=v)
                for k, v in sorted(projected_positions.items(), key=lambda p: str(p[0]))
            ],
            cash=[
                c.LedgerCashRead(currency=k, balance=v) for k, v in sorted(projected_cash.items())
            ],
        )


def preview_portfolio_ledger(
    session: Session, portfolio_id: UUID, value: c.PortfolioLedgerPreviewCreate
) -> c.PortfolioLedgerPreviewRead:
    from portfolio_api.activity_captures import validate_ledger_sources

    validate_ledger_sources(session, portfolio_id, value)
    anchor = portfolio_ledger_anchor(session, portfolio_id)
    ids = {p.listing_id for a in value.accounts for p in a.positions} | {
        a.listing_id
        for a in value.activity
        if isinstance(a, (c.LedgerTrade, c.LedgerDividend, c.LedgerSecurityTransfer))
    }
    if value.ending_statement is not None:
        ids.update(p.listing_id for a in value.ending_statement.accounts for p in a.positions)
    return project_ledger(anchor, value, _listing_identities(session, ids))
