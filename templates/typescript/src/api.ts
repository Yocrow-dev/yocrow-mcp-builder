const baseUrl = process.env.SAAS_API_URL ?? "";
const apiKey = process.env.SAAS_API_KEY ?? "";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// token is the caller's OAuth access token. Without it the server's API key is used.
export async function api<T>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown, token?: string): Promise<T> {
  const credential = token ?? apiKey;
  if (!baseUrl || !credential) throw new ApiError(0, "Set SAAS_API_URL, and SAAS_API_KEY or OAuth.");
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new ApiError(response.status, await errorMessage(response));
  return (response.status === 204 ? undefined : await response.json()) as T;
}

// The upstream message is what lets the agent correct its next call.
async function errorMessage(response: Response): Promise<string> {
  const text = (await response.text()).slice(0, 500);
  return `${response.status} ${response.statusText}${text ? `: ${text}` : ""}`;
}
