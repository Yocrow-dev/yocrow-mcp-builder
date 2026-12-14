import asyncio
import logging
import os
import random
import time
from email.utils import parsedate_to_datetime
from typing import Any

import httpx2
from mcp.server.auth.middleware.auth_context import get_access_token

from .errors import ApiError, redact
from .limits import rate_limit
from .upstream import credential

BASE_URL = os.environ.get("SAAS_API_URL", "")
RETRIES = 2
MAX_WAIT = 10.0

# httpx2 logs every request URL, which would put tool arguments in the logs.
logging.getLogger("httpx2").setLevel(logging.WARNING)


async def api(method: str, path: str, *, params: dict[str, Any] | None = None, body: Any = None) -> Any:
    if not BASE_URL:
        raise ApiError("Set SAAS_API_URL.")
    caller = get_access_token()
    rate_limit(caller.subject or caller.client_id if caller else "local")
    token = await credential(caller)
    read = method == "GET"
    async with httpx2.AsyncClient(base_url=BASE_URL, timeout=15) as client:
        for attempt in range(RETRIES + 1):
            try:
                response = await client.request(
                    method, path, params=params, json=body, headers={"Authorization": f"Bearer {token}"}
                )
            except httpx2.TimeoutException:
                raise ApiError("The API did not respond." if read else "The API did not respond. The change may or may not have been applied.")
            except httpx2.TransportError:
                if read and attempt < RETRIES:
                    await asyncio.sleep(_backoff(attempt))
                    continue
                raise ApiError("The API could not be reached.")
            if response.is_success:
                # Some APIs answer a delete with 200 and no body.
                return response.json() if response.content else None
            # A 429 means nothing ran, so even writes may retry. Other failures retry only for reads.
            retryable = response.status_code == 429 or (read and response.status_code in (502, 503, 504))
            wait = _retry_after(response)
            wait = _backoff(attempt) if wait is None else wait
            if retryable and attempt < RETRIES and wait <= MAX_WAIT:
                await asyncio.sleep(wait)
                continue
            # The upstream message is what lets the agent correct its next call.
            raise ApiError(f"{response.status_code} {response.reason_phrase}: {redact(response.text[:500])}")


def _retry_after(response: httpx2.Response) -> float | None:
    value = response.headers.get("retry-after")
    if not value:
        return None
    try:
        return float(value)
    except ValueError:
        return max(0.0, parsedate_to_datetime(value).timestamp() - time.time())


def _backoff(attempt: int) -> float:
    return 0.5 * 2**attempt + random.random() * 0.25
