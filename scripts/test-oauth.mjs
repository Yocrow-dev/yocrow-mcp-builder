#!/usr/bin/env node
// Tests the templates' OAuth 2.1 support and delete confirmation against a real Keycloak server in Docker.
// Usage: node scripts/test-oauth.mjs [typescript] [python] [go] [--keep]
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const KEYCLOAK_IMAGE = "quay.io/keycloak/keycloak:26.8.2";
const CONTAINER = "yocrow-mcp-keycloak";
const KC = "http://127.0.0.1:8180";
const REALM = "yocrow-test";
const ISSUER = `${KC}/realms/${REALM}`;
const MCP = "http://127.0.0.1:4900/mcp";
const API_PORT = 4902;

const args = process.argv.slice(2);
const keep = args.includes("--keep");
const languages = args.filter((arg) => !arg.startsWith("--"));
const selected = languages.length ? languages : ["typescript", "python", "go"];

const results = [];
const record = (language, name, ok, detail = "") => results.push({ language, name, ok, detail });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const claims = (jwt) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());

async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {}
    await sleep(1000);
  }
  throw new Error(`${url} did not start within ${seconds} seconds.`);
}

async function startKeycloak() {
  try {
    await fetch(`${KC}/realms/master`);
    console.log("Using the Keycloak already running on port 8180.");
    return false;
  } catch {}
  execFileSync("docker", ["run", "-d", "--rm", "--name", CONTAINER, "-p", "127.0.0.1:8180:8080",
    "-e", "KC_BOOTSTRAP_ADMIN_USERNAME=admin", "-e", "KC_BOOTSTRAP_ADMIN_PASSWORD=admin", KEYCLOAK_IMAGE, "start-dev"], { stdio: "ignore" });
  console.log(`Starting ${KEYCLOAK_IMAGE}...`);
  await waitFor(`${KC}/realms/master`, 120);
  return true;
}

// Realm: a public "agent" client for the user, the confidential "mcp-server" client that verifies and exchanges
// tokens, and the "saas-api" audience the exchanged token is issued for.
async function configureRealm() {
  const admin = await form(`${KC}/realms/master/protocol/openid-connect/token`, { grant_type: "password", client_id: "admin-cli", username: "admin", password: "admin" });
  const headers = { authorization: `Bearer ${admin.access_token}`, "content-type": "application/json" };
  const call = async (method, path, body) => {
    const response = await fetch(`${KC}/admin/realms${path}`, { method, headers, body: body && JSON.stringify(body) });
    if (!response.ok && response.status !== 404) throw new Error(`Keycloak ${method} ${path}: ${response.status} ${await response.text()}`);
  };
  const customAudience = (value) => ({ name: `audience ${value}`, protocol: "openid-connect", protocolMapper: "oidc-audience-mapper", config: { "included.custom.audience": value, "access.token.claim": "true" } });
  const clientAudience = (value) => ({ name: `audience ${value}`, protocol: "openid-connect", protocolMapper: "oidc-audience-mapper", config: { "included.client.audience": value, "access.token.claim": "true" } });

  await call("DELETE", `/${REALM}`);
  await call("POST", "", { realm: REALM, enabled: true, accessTokenLifespan: 600 });
  for (const name of ["saas:read", "saas:write", "saas:admin"]) {
    await call("POST", `/${REALM}/client-scopes`, { name, protocol: "openid-connect", attributes: { "include.in.token.scope": "true", "display.on.consent.screen": "true" } });
  }
  await call("POST", `/${REALM}/clients`, { clientId: "saas-api", publicClient: false, secret: "api-secret", standardFlowEnabled: false });
  await call("POST", `/${REALM}/clients`, {
    clientId: "mcp-server", publicClient: false, secret: "mcp-secret", standardFlowEnabled: false,
    attributes: { "standard.token.exchange.enabled": "true" }, protocolMappers: [clientAudience("saas-api")],
  });
  // Direct access grants let the test obtain user tokens without a browser. Real clients use the authorization code flow.
  const user = { publicClient: true, directAccessGrantsEnabled: true, standardFlowEnabled: true, redirectUris: ["http://127.0.0.1/*"], defaultClientScopes: ["basic"], optionalClientScopes: ["saas:read", "saas:write", "saas:admin"] };
  await call("POST", `/${REALM}/clients`, { ...user, clientId: "agent", protocolMappers: [customAudience(MCP), clientAudience("mcp-server")] });
  await call("POST", `/${REALM}/clients`, { ...user, clientId: "other-app" });
  await call("POST", `/${REALM}/users`, { username: "alice", email: "alice@example.com", firstName: "Alice", lastName: "Test", emailVerified: true, enabled: true, credentials: [{ type: "password", value: "alice", temporary: false }] });
}

async function form(url, fields, basic) {
  const response = await fetch(url, { method: "POST", headers: basic ? { authorization: `Basic ${Buffer.from(basic).toString("base64")}` } : {}, body: new URLSearchParams(fields) });
  const body = await response.json();
  if (!response.ok) throw new Error(`${url}: ${body.error} ${body.error_description ?? ""}`);
  return body;
}

const userToken = async (client, scope) =>
  (await form(`${ISSUER}/protocol/openid-connect/token`, { grant_type: "password", client_id: client, username: "alice", password: "alice", scope })).access_token;

// Stands in for the SaaS API, records the token each request carried and counts deletes.
let lastUpstream;
let deletes = 0;
function startApi() {
  const item = { id: "1", name: "Item", status: "open", url: "https://example.com/1", updated_at: "2026-01-01T00:00:00Z" };
  const server = createServer((req, res) => {
    lastUpstream = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    req.resume();
    if (req.method === "DELETE") {
      deletes++;
      res.writeHead(204).end();
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(req.method === "POST" ? item : { data: [item], next_cursor: null }));
  });
  return new Promise((resolve) => server.listen(API_PORT, "127.0.0.1", () => resolve(server)));
}

// One 2026-07-28 tools/call. `retry` carries inputResponses and requestState when answering an input request.
let nextId = 1;
async function rpc(token, name, args, { capabilities = {}, ...retry } = {}) {
  const response = await fetch(MCP, {
    method: "POST",
    headers: {
      "content-type": "application/json", accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": name,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0", id: nextId++, method: "tools/call",
      params: {
        name, arguments: args, ...retry,
        _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": capabilities, "io.modelcontextprotocol/clientInfo": { name: "test-oauth", version: "1" } },
      },
    }),
  });
  const text = await response.text();
  const json = text.startsWith("{") ? text : text.split("\n").find((line) => line.startsWith("data:"))?.slice(5) ?? "{}";
  return { status: response.status, challenge: response.headers.get("www-authenticate") ?? "", body: JSON.parse(json) };
}

function serverCommand(language) {
  const dir = join(ROOT, "templates", language);
  if (language === "typescript") {
    execFileSync("npm", ["ci", "--silent"], { cwd: dir, stdio: "ignore" });
    return { command: "node", args: ["src/server.ts"], cwd: dir };
  }
  if (language === "python") {
    execFileSync("python3", ["-m", "venv", ".venv"], { cwd: dir, stdio: "ignore" });
    execFileSync(join(dir, ".venv/bin/pip"), ["install", "-q", "-e", "."], { cwd: dir, stdio: "ignore" });
    return { command: join(dir, ".venv/bin/saas-mcp-server"), args: [], cwd: dir };
  }
  const binary = join(mkdtempSync(join(tmpdir(), "yocrow-mcp-")), "server");
  execFileSync("go", ["build", "-o", binary, "."], { cwd: dir, stdio: "ignore" });
  return { command: binary, args: [], cwd: dir };
}

async function testLanguage(language, tokens) {
  const server = serverCommand(language);
  await runServer(server, {}, (check) => coreChecks(check, tokens), language);
  // Strict mode: a client that cannot ask the user cannot delete, even with confirm: true.
  await runServer(server, { REQUIRE_ELICITATION: "true" }, async (check) => {
    deletes = 0;
    const strict = await rpc(tokens.admin, "delete_item", { id: "1", confirm: true });
    check("Strict mode refuses a delete when the client cannot ask", JSON.stringify(strict.body).includes("cannot ask the user") && deletes === 0, JSON.stringify(strict.body).slice(0, 200));
  }, language);
  // CONFIRM_TICKED=false: the box starts unticked.
  await runServer(server, { CONFIRM_TICKED: "false" }, async (check) => {
    const asked = await rpc(tokens.admin, "delete_item", { id: "1" }, { capabilities: { elicitation: { form: {} } } });
    const [question] = Object.values(asked.body.result?.inputRequests ?? {});
    check("CONFIRM_TICKED=false starts the box unticked", question?.params?.requestedSchema?.properties?.confirm?.default === false, JSON.stringify(asked.body).slice(0, 200));
  }, language);
  // Approval mode: the server skips the question and relies on the app's approval prompt.
  await runServer(server, { CONFIRM_DELETES: "approval" }, async (check) => {
    deletes = 0;
    const direct = await rpc(tokens.admin, "delete_item", { id: "1", confirm: true }, { capabilities: { elicitation: { form: {} } } });
    check("Approval mode deletes with confirm: true without asking", direct.body.result?.structuredContent?.deleted === true && deletes === 1, JSON.stringify(direct.body).slice(0, 200));
  }, language);
}

async function runServer({ command, args: commandArgs, cwd }, extraEnv, run, language) {
  const env = {
    ...process.env, MCP_TRANSPORT: "http", PORT: "4900", MCP_RESOURCE_URL: MCP, SAAS_API_URL: `http://127.0.0.1:${API_PORT}/`,
    OAUTH_ISSUER: ISSUER, OAUTH_JWKS_URL: `${ISSUER}/protocol/openid-connect/certs`, OAUTH_TOKEN_URL: `${ISSUER}/protocol/openid-connect/token`,
    OAUTH_CLIENT_ID: "mcp-server", OAUTH_CLIENT_SECRET: "mcp-secret", SAAS_API_AUDIENCE: "saas-api", RATE_LIMIT_PER_MINUTE: "1000",
    ...extraEnv,
  };
  const child = spawn(command, commandArgs, { cwd, env, stdio: "ignore" });
  try {
    await waitFor("http://127.0.0.1:4900/.well-known/oauth-protected-resource/mcp", 30);
    await run((name, ok, detail) => record(language, name, ok, detail));
  } catch (error) {
    record(language, "Server started", false, error.message);
  } finally {
    child.kill();
    await sleep(500);
  }
}

async function coreChecks(check, tokens) {
  const isError = (r) => r.status !== 200 || r.body.result?.isError === true || r.body.error !== undefined;

  const metadata = await (await fetch("http://127.0.0.1:4900/.well-known/oauth-protected-resource/mcp")).json();
  check("Serves Protected Resource Metadata", metadata.resource === MCP && metadata.authorization_servers?.includes(ISSUER));

  const anonymous = await rpc(undefined, "search_items", { query: "x" });
  check("Rejects a request without a token", anonymous.status === 401 && anonymous.challenge.includes("resource_metadata"), `HTTP ${anonymous.status}`);

  const foreign = await rpc(tokens.otherApp, "search_items", { query: "x" });
  check("Rejects a token issued for another audience", foreign.status === 401, `HTTP ${foreign.status}`);

  const forged = await rpc(`${tokens.read.slice(0, -4)}AAAA`, "search_items", { query: "x" });
  check("Rejects a token with a bad signature", forged.status === 401, `HTTP ${forged.status}`);

  lastUpstream = undefined;
  const read = await rpc(tokens.read, "search_items", { query: "x" });
  const upstream = lastUpstream ? claims(lastUpstream) : {};
  check("Runs a read tool with a read token", !isError(read), `HTTP ${read.status}`);
  check("Sends an exchanged token upstream, not the MCP token", lastUpstream !== tokens.read && upstream.aud === "saas-api" && upstream.azp === "mcp-server", `aud ${upstream.aud}, azp ${upstream.azp}`);

  const denied = await rpc(tokens.read, "create_item", { name: "x" });
  check("Refuses a write tool with a read token", isError(denied) && (denied.status === 403 || JSON.stringify(denied.body).includes("saas:write")), `HTTP ${denied.status}`);

  const write = await rpc(tokens.write, "create_item", { name: "x" });
  check("Runs a write tool with a write token", !isError(write), `HTTP ${write.status}`);

  const target = { id: "1", confirm: true };
  const refused = await rpc(tokens.write, "delete_item", target);
  check("Refuses a full access tool with a write token", isError(refused) && (refused.status === 403 || JSON.stringify(refused.body).includes("saas:admin")), `HTTP ${refused.status}`);

  deletes = 0;
  const confirmed = await rpc(tokens.admin, "delete_item", target);
  check("Deletes with an admin token and confirm: true when the client cannot ask", confirmed.body.result?.structuredContent?.deleted === true && deletes === 1, JSON.stringify(confirmed.body).slice(0, 200));

  // With form elicitation, the user answers. The agent's confirm: true must not be enough.
  const form = { elicitation: { form: {} } };
  deletes = 0;
  const asked = await rpc(tokens.admin, "delete_item", target, { capabilities: form });
  // The server assigns the key of each input request.
  const [[key, question] = []] = Object.entries(asked.body.result?.inputRequests ?? {});
  check("Asks the user before deleting, with the box ticked, even with confirm: true", asked.body.result?.resultType === "input_required" && question?.method === "elicitation/create" && question.params?.requestedSchema?.properties?.confirm?.default === true && deletes === 0, JSON.stringify(asked.body).slice(0, 200));

  const answer = (response) => rpc(tokens.admin, "delete_item", target, {
    capabilities: form, inputResponses: { [key]: response },
    ...(asked.body.result?.requestState && { requestState: asked.body.result.requestState }),
  });
  const declined = await answer({ action: "decline" });
  check("Deletes nothing when the user declines, and says so", declined.body.result?.structuredContent?.deleted === false && declined.body.result.structuredContent.reason === "declined" && deletes === 0, JSON.stringify(declined.body).slice(0, 200));

  const cancelled = await answer({ action: "cancel" });
  check("Deletes nothing when the user dismisses the question, and says so", cancelled.body.result?.structuredContent?.reason === "cancelled" && deletes === 0, JSON.stringify(cancelled.body).slice(0, 200));

  const accepted = await answer({ action: "accept", content: { confirm: true } });
  check("Deletes when the user accepts", accepted.body.result?.structuredContent?.deleted === true && deletes === 1, JSON.stringify(accepted.body).slice(0, 200));
}

const startedKeycloak = await startKeycloak();
const api = await startApi();
try {
  await configureRealm();
  const tokens = {
    read: await userToken("agent", "saas:read"),
    write: await userToken("agent", "saas:read saas:write"),
    admin: await userToken("agent", "saas:read saas:write saas:admin"),
    otherApp: await userToken("other-app", "saas:read"),
  };
  for (const language of selected) {
    console.log(`Testing ${language}...`);
    await testLanguage(language, tokens);
  }
} finally {
  api.close();
  if (startedKeycloak && !keep) execFileSync("docker", ["stop", CONTAINER], { stdio: "ignore" });
}

for (const result of results) {
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.language.padEnd(10)} ${result.name}${result.ok || !result.detail ? "" : ` (${result.detail})`}`);
}
const failed = results.filter((result) => !result.ok).length;
console.log(failed ? `${failed} failed` : `All ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
