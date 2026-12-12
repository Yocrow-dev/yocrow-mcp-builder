import asyncio
import os

import jwt
from mcp.server.auth.provider import AccessToken
from mcp.server.auth.settings import AuthSettings

from .upstream import EXCHANGE_CONFIGURED

ISSUER = os.environ.get("OAUTH_ISSUER", "")
# OAuth is on when OAUTH_ISSUER is set. MCP_RESOURCE_URL is this server's public /mcp URL.
OAUTH_ENABLED = ISSUER != ""


class JwtVerifier:
    """Verifies JWT access tokens against the authorization server's JWKS."""

    def __init__(self) -> None:
        self.resource = os.environ["MCP_RESOURCE_URL"]
        self.keys = jwt.PyJWKClient(os.environ["OAUTH_JWKS_URL"])

    async def verify_token(self, token: str) -> AccessToken | None:
        try:
            key = await asyncio.to_thread(self.keys.get_signing_key_from_jwt, token)
            claims = jwt.decode(
                token, key.key, algorithms=["RS256", "ES256"], issuer=ISSUER, audience=self.resource,
                options={"require": ["exp", "iss", "aud"]},
            )
        except jwt.PyJWTError:
            return None
        return AccessToken(
            token=token,
            client_id=str(claims.get("client_id") or claims.get("azp") or claims.get("sub", "")),
            scopes=str(claims.get("scope", "")).split(),
            expires_at=claims["exp"],
            resource=self.resource,
            subject=claims.get("sub"),
        )


def auth_options() -> dict:
    if not OAUTH_ENABLED:
        return {}
    if not EXCHANGE_CONFIGURED:
        raise SystemExit("OAuth needs OAUTH_TOKEN_URL, OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET and SAAS_API_AUDIENCE for the token exchange.")
    settings = AuthSettings(
        issuer_url=ISSUER,
        resource_server_url=os.environ["MCP_RESOURCE_URL"],
        validate_token_resource=True,
    )
    return {"auth": settings, "token_verifier": JwtVerifier()}
