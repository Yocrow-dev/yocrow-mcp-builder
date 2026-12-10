import { createServer } from "node:http";
import { localhostHostValidation, localhostOriginValidation, NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { registerTools } from "./tools.ts";

const info = { name: "saas-mcp-server", version: "0.1.0" };

function build(): McpServer {
  const server = new McpServer(info);
  registerTools(server);
  return server;
}

if (process.env.MCP_TRANSPORT === "http") {
  const port = Number(process.env.PORT ?? 3000);
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();
  // Stateless: a fresh server per request, as the 2026-07-28 spec allows.
  createServer(async (req, res) => {
    if (!validateHost(req, res) || !validateOrigin(req, res)) return;
    if (req.url !== "/mcp") {
      res.writeHead(404).end();
      return;
    }
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await build().connect(transport);
    await transport.handleRequest(req, res);
  }).listen(port, "127.0.0.1");
} else {
  await build().connect(new StdioServerTransport());
}
