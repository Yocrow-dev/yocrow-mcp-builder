import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import {
  type AuthInfo,
  bearerAuthChallengeResponse,
  buildOAuthProtectedResourceMetadata,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  verifyBearerToken,
} from "@modelcontextprotocol/server";
import { createRemoteJWKSet, jwtVerify } from "jose";

const issuer = process.env.OAUTH_ISSUER ?? "";

// OAuth is on when OAUTH_ISSUER is set. MCP_RESOURCE_URL is this server's public /mcp URL.
export const oauthEnabled = issuer !== "";

function settings() {
  const jwksUrl = process.env.OAUTH_JWKS_URL;
  const resourceUrl = process.env.MCP_RESOURCE_URL;
  if (!jwksUrl || !resourceUrl) throw new Error("OAuth needs OAUTH_JWKS_URL and MCP_RESOURCE_URL.");
  const resource = new URL(resourceUrl);
  const scopes = (process.env.OAUTH_SCOPES ?? "").split(" ").filter(Boolean);
  return { resource, scopes, jwks: createRemoteJWKSet(new URL(jwksUrl)), metadataUrl: getOAuthProtectedResourceMetadataUrl(resource) };
}

const config = oauthEnabled ? settings() : undefined;

const verifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    try {
      const { payload } = await jwtVerify(token, config!.jwks, { issuer, audience: config!.resource.href });
      return {
        token,
        clientId: String(payload.client_id ?? payload.azp ?? payload.sub ?? ""),
        scopes: String(payload.scope ?? "").split(" ").filter(Boolean),
        expiresAt: payload.exp,
        resource: config!.resource,
      };
    } catch {
      // Any verification failure must surface as invalid_token, which the SDK turns into a 401.
      throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token is invalid or expired.");
    }
  },
};

export function isMetadataRequest(req: IncomingMessage): boolean {
  return config !== undefined && req.url === new URL(config.metadataUrl).pathname;
}

export function sendMetadata(res: ServerResponse): void {
  const metadata = buildOAuthProtectedResourceMetadata({
    resourceServerUrl: config!.resource,
    scopesSupported: config!.scopes,
    oauthMetadata: { issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, response_types_supported: ["code"] },
  });
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(metadata));
}

// Returns the verified token, or answers the request with a 401 or 403 and returns undefined.
export async function authenticate(req: IncomingMessage, res: ServerResponse): Promise<AuthInfo | undefined> {
  try {
    return await verifyBearerToken(req.headers.authorization, {
      verifier,
      expectedResource: config!.resource,
      requiredScopes: config!.scopes,
      resourceMetadataUrl: config!.metadataUrl,
    });
  } catch (error) {
    await send(res, bearerAuthChallengeResponse(error, { requiredScopes: config!.scopes, resourceMetadataUrl: config!.metadataUrl }));
    return undefined;
  }
}

export async function send(res: ServerResponse, response: Response): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body as import("node:stream/web").ReadableStream).pipe(res);
  else res.end();
}
