import hashlib
import os
import time

import httpx2
from mcp.server.auth.provider import AccessToken

from .errors import ApiError

API_KEY = os.environ.get("SAAS_API_KEY", "")
TOKEN_URL = os.environ.get("OAUTH_TOKEN_URL", "")
CLIENT_ID = os.environ.get("OAUTH_CLIENT_ID", "")
CLIENT_SECRET = os.environ.get("OAUTH_CLIENT_SECRET", "")
AUDIENCE = os.environ.get("SAAS_API_AUDIENCE", "")
EXCHANGE_CONFIGURED = all((TOKEN_URL, CLIENT_ID, CLIENT_SECRET, AUDIENCE))

_cache: dict[str, tuple[str, float]] = {}


async def credential(caller: AccessToken | None) -> str:
    """The MCP token was issued for this server, so it must never reach the API (MCP spec: no token passthrough).

    It is exchanged for a token issued for the API (RFC 8693). With API keys, the server's own key is used.
    """
    if caller is None:
        if not API_KEY:
            raise ApiError("Set SAAS_API_KEY.")
        return API_KEY
    key = hashlib.sha256(caller.token.encode()).hexdigest()
    hit = _cache.get(key)
    if hit and hit[1] > time.time() + 30:
        return hit[0]
    async with httpx2.AsyncClient(timeout=10) as client:
        response = await client.post(
            TOKEN_URL,
            auth=(CLIENT_ID, CLIENT_SECRET),
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:token-exchange",
                "subject_token": caller.token,
                "subject_token_type": "urn:ietf:params:oauth:token-type:access_token",
                "audience": AUDIENCE,
            },
        )
    token = response.json().get("access_token") if response.is_success else None
    if not token:
        raise ApiError("The token exchange for the API failed.")
    if len(_cache) > 10_000:
        _cache.clear()
    _cache[key] = (token, time.time() + int(response.json().get("expires_in", 300)))
    return token
