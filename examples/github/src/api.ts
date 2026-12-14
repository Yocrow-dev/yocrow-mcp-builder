import type { AuthInfo } from "@modelcontextprotocol/server";
import { ApiError, redact } from "./errors.ts";
import { rateLimit } from "./limits.ts";
import { credential } from "./upstream.ts";

export { ApiError } from "./errors.ts";

const baseUrl = process.env.SAAS_API_URL ?? "https://api.github.com/";
const RETRIES = 2;
const MAX_WAIT_MS = 10_000;

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export async function api<T>(method: Method, path: string, auth?: AuthInfo, body?: unknown): Promise<T> {
  if (!baseUrl) throw new ApiError(0, "Set SAAS_API_URL.");
  rateLimit(String(auth?.extra?.subject ?? auth?.clientId ?? "local"));
  const token = await credential(auth);
  const url = new URL(path, baseUrl);
  const read = method === "GET";

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          "user-agent": "yocrow-mcp-example",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      if (read && !timedOut && attempt < RETRIES) {
        await sleep(backoff(attempt));
        continue;
      }
      throw new ApiError(0, read ? "The API did not respond." : "The API did not respond. The change may or may not have been applied.");
    }
    if (response.ok) {
      // Some APIs answer a delete with 200 and no body.
      const text = await response.text();
      return (text ? JSON.parse(text) : undefined) as T;
    }

    // A 429 means nothing ran, so even writes may retry. Other failures retry only for reads.
    const retryable = response.status === 429 || (read && [502, 503, 504].includes(response.status));
    const wait = retryAfter(response) ?? backoff(attempt);
    if (retryable && attempt < RETRIES && wait <= MAX_WAIT_MS) {
      await response.body?.cancel();
      await sleep(wait);
      continue;
    }
    // The upstream message is what lets the agent correct its next call.
    const detail = redact((await response.text()).slice(0, 500));
    throw new ApiError(response.status, `${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`);
  }
}

function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds * 1000 : Math.max(0, Date.parse(value) - Date.now());
}

const backoff = (attempt: number) => 500 * 2 ** attempt + Math.random() * 250;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
