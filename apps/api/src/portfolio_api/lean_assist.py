"""Private, stateless Factory Twin requests. Never log the input or the provider's text."""

import base64
import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from http.client import HTTPException as HTTPClientError
from threading import BoundedSemaphore
from urllib.error import HTTPError

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from portfolio_api.settings import Settings

# The same owner uses both chat and VSM. Bound concurrent paid work per API worker.
_slot = BoundedSemaphore(1)


class TwinPayload(BaseModel):
    model_config = ConfigDict(
        extra="forbid", strict=True, hide_input_in_errors=True, allow_inf_nan=False
    )


class TwinRequest(TwinPayload):
    image: str | None = Field(default=None, max_length=2_800_000, repr=False)

    @field_validator("image")
    @classmethod
    def inline_image(cls, value: str | None) -> str | None:
        if value is not None:
            prefix, _, content = value.partition(",")
            if prefix not in ("data:image/jpeg;base64", "data:image/png;base64"):
                raise ValueError("Expected inline JPEG or PNG")
            data = base64.b64decode(content, validate=True)
            if prefix == "data:image/jpeg;base64":
                if not data.startswith(b"\xff\xd8\xff") or not data.endswith(b"\xff\xd9"):
                    raise ValueError("Invalid JPEG markers")
            elif not data.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR") or not data.endswith(
                b"\x00\x00\x00\x00IEND\xaeB`\x82"
            ):
                raise ValueError("Invalid PNG markers")
        return value


def _fault_code(error: HTTPError) -> str:
    """Only log known provider codes, never a response message or parameter value."""
    try:
        fault = json.loads(error.read(8192)).get("error") or {}
        message = str(fault.get("message", "")).casefold()
        for phrase, reason in (
            ("missing scopes", "missing_scope"),
            ("insufficient permissions", "missing_permission"),
            ("key has expired", "expired_api_key"),
            ("expired api key", "expired_api_key"),
            ("incorrect api key", "invalid_api_key"),
            ("invalid api key", "invalid_api_key"),
            ("organization has been deactivated", "organization_inactive"),
        ):
            if phrase in message:
                return reason
        for key in ("code", "param", "type"):
            code = fault.get(key)
            if isinstance(code, str) and code in {
                "invalid_json_schema",
                "unsupported_parameter",
                "unsupported_value",
                "context_length_exceeded",
                "expired_api_key",
                "invalid_api_key",
                "invalid_request_error",
                "model_not_found",
                "insufficient_quota",
                "rate_limit_exceeded",
                "response_format",
                "reasoning_effort",
                "model",
            }:
                return code
    except (OSError, HTTPClientError, ValueError, AttributeError, RecursionError, TypeError):
        pass
    return "unknown"


@contextmanager
def paid_review(settings: Settings, operation: str) -> Iterator[None]:
    if not settings.research_configured:
        raise HTTPException(503, f"{operation} is unavailable")
    if not _slot.acquire(blocking=False):
        raise HTTPException(429, "A Factory Twin request is already running")
    try:
        yield
    except (
        OSError,
        HTTPClientError,
        ValueError,
        KeyError,
        TypeError,
        IndexError,
        AttributeError,
        RecursionError,
        OverflowError,
    ) as exc:
        # Keep upstream bodies, request payloads and private values out of logs.
        status = exc.code if isinstance(exc, HTTPError) else None
        category = (
            "provider-access"
            if status in (401, 403)
            else "timeout"
            if isinstance(exc, TimeoutError)
            else "provider"
            if isinstance(exc, (OSError, HTTPClientError))
            else "invalid-reply"
        )
        logging.getLogger("uvicorn.error").warning(
            "twin_review_failed operation=%s category=%s upstream_status=%s fault=%s",
            operation,
            category,
            status,
            _fault_code(exc) if isinstance(exc, HTTPError) else None,
        )
        raise HTTPException(
            502, f"{operation} failed", headers={"X-Twin-Error": category}
        ) from None
    finally:
        _slot.release()
