import { createServer } from "node:http";
import { localhostHostValidation, localhostOriginValidation, toWebRequest } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { authenticate, isMetadataRequest, oauthEnabled, send, sendMetadata } from "./auth.ts";
import { registerTools } from "./tools.ts";

function build(): McpServer {
  const server = new McpServer({ name: "github-mcp-example", version: "0.1.0" });
  registerTools(server);
  return server;
}

if (process.env.MCP_TRANSPORT === "http") {
  const port = Number(process.env.PORT ?? 3000);
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();
  // Serves the 2026-07-28 stateless protocol and falls back for 2025-era clients.
  const handler = createMcpHandler(build);
  createServer(async (req, res) => {
    if (!validateHost(req, res) || !validateOrigin(req, res)) return;
    if (isMetadataRequest(req)) return sendMetadata(res);
    if (req.url !== "/mcp") {
      res.writeHead(404).end();
      return;
    }
    const authInfo = oauthEnabled ? await authenticate(req, res) : undefined;
    if (oauthEnabled && !authInfo) return;
    await send(res, await handler.fetch(await toWebRequest(req), { authInfo }));
  }).listen(port, "127.0.0.1");
} else {
  await build().connect(new StdioServerTransport());
}
