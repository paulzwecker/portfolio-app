"""Opt-in progress for read-only discussions. Only complete, verified replies carry data."""

import asyncio
import json
from collections.abc import AsyncIterator, Callable
from typing import Literal

from fastapi import HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

MEDIA = "application/x-ndjson"
Stage = Literal["generating", "finished_one", "checking"]
Notify = Callable[[Stage], None]


def discussion[T: BaseModel](
    request: Request, work: Callable[[Notify], T]
) -> T | StreamingResponse:
    if request.headers.get("accept") != MEDIA:
        return work(lambda _: None)

    async def events() -> AsyncIterator[str]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[Stage | None] = asyncio.Queue()

        def report(stage: Stage) -> None:
            loop.call_soon_threadsafe(queue.put_nowait, stage)

        async def run() -> T:
            try:
                return await run_in_threadpool(work, report)
            finally:
                queue.put_nowait(None)

        task = asyncio.create_task(run())
        try:
            while True:
                try:
                    stage = await asyncio.wait_for(queue.get(), timeout=10)
                except TimeoutError:
                    yield '{"event":"waiting"}\n'
                    continue
                if stage is None:
                    break
                yield json.dumps({"event": stage}) + "\n"
            result = await task
            status, data = 200, result.model_dump(mode="json")
        except HTTPException as error:
            status = error.status_code
            # The web proxy only needs this one known provider failure.
            invalid = "Could not verify an agent reply. Draft unchanged."
            data = {"detail": invalid if error.detail == invalid else "Agent unavailable."}
        except Exception:
            status, data = 503, {"detail": "Agent unavailable."}
        finally:
            if not task.done():
                task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        yield json.dumps({"event": "result", "status": status, "data": data}) + "\n"

    return StreamingResponse(
        events(), media_type=MEDIA, headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"}
    )
