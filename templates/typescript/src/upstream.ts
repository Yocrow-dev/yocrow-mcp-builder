import { createHash } from "node:crypto";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { ApiError } from "./errors.ts";

const apiKey = process.env.SAAS_API_KEY ?? "";
const tokenUrl = process.env.OAUTH_TOKEN_URL ?? "";
const clientId = process.env.OAUTH_CLIENT_ID ?? "";
const clientSecret = process.env.OAUTH_CLIENT_SECRET ?? "";
const audience = process.env.SAAS_API_AUDIENCE ?? "";

export const exchangeConfigured = tokenUrl !== "" && clientId !== "" && clientSecret !== "" && audience !== "";

const cache = new Map<string, { token: string; expiresAt: number }>();

// The MCP token was issued for this server, so it must never reach the API (MCP spec: no token passthrough).
// It is exchanged for a token issued for the API (RFC 8693). With API keys, the server's own key is used.
export async function credential(auth?: AuthInfo): Promise<string> {
  if (!auth) {
    if (!apiKey) throw new ApiError(0, "Set SAAS_API_KEY.");
    return apiKey;
  }
  const key = createHash("sha256").update(auth.token).digest("hex");
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now() + 30_000) return hit.token;

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: auth.token,
      subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
      audience,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new ApiError(response.status, "The token exchange for the API failed.");
  if (cache.size > 10_000) cache.clear();
  cache.set(key, { token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 300) * 1000 });
  return body.access_token;
}
