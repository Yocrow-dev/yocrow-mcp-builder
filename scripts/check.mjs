#!/usr/bin/env node
// Usage: node check.mjs [--json] -- <server command> [args...]
// Starts the server over stdio, lists its tools and checks them against the Yocrow Magic rules.
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const LIMITS = {
  tools: 15,
  toolsWarn: 10,
  description: 300,
  propertyDescription: 120,
  listBytes: 12_000,
};

const args = process.argv.slice(2);
const json = args.includes("--json");
const split = args.indexOf("--");
const [command, ...commandArgs] = split === -1 ? [] : args.slice(split + 1);
if (!command) {
  console.error("Usage: node check.mjs [--json] -- <server command> [args...]");
  process.exit(2);
}

const client = new Client({ name: "yocrow-mcp-check", version: "0.1.0" });
await client.connect(new StdioClientTransport({ command, args: commandArgs, stderr: "inherit" }));
const { tools } = await client.listTools();
await client.close();

const errors = [];
const warnings = [];
const listBytes = Buffer.byteLength(JSON.stringify(tools));

if (tools.length === 0) errors.push("The server exposes no tools.");
if (tools.length > LIMITS.tools) errors.push(`${tools.length} tools. Merge them into task-shaped tools, at most ${LIMITS.tools}.`);
else if (tools.length > LIMITS.toolsWarn) warnings.push(`${tools.length} tools. Ten or fewer is easier for agents to choose from.`);
if (listBytes > LIMITS.listBytes) errors.push(`The tool list is ${listBytes} bytes. Keep it under ${LIMITS.listBytes}.`);

const names = new Set();
for (const tool of tools) {
  const at = (message) => `${tool.name}: ${message}`;
  if (!/^[a-z][a-z0-9_]{0,63}$/.test(tool.name)) errors.push(at("use snake_case, starting with a letter, at most 64 characters."));
  if (names.has(tool.name)) errors.push(at("duplicate name."));
  names.add(tool.name);

  const description = tool.description?.trim() ?? "";
  if (!description) errors.push(at("missing description."));
  else if (description.length > LIMITS.description) errors.push(at(`description is ${description.length} characters, the limit is ${LIMITS.description}.`));

  const notes = tool.annotations ?? {};
  if (typeof notes.readOnlyHint !== "boolean") errors.push(at("set annotations.readOnlyHint."));
  if (notes.readOnlyHint === false && typeof notes.destructiveHint !== "boolean") errors.push(at("write tool: set annotations.destructiveHint."));
  if (notes.readOnlyHint === true && notes.destructiveHint === true) errors.push(at("readOnlyHint and destructiveHint are both true."));

  const schema = tool.inputSchema ?? {};
  if (schema.type !== "object") errors.push(at("inputSchema must be an object schema."));
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const text = property?.description ?? "";
    if (text.length > LIMITS.propertyDescription) errors.push(at(`${key} description is ${text.length} characters, the limit is ${LIMITS.propertyDescription}.`));
    if (text && text.toLowerCase().replace(/[^a-z]/g, "") === key.toLowerCase().replace(/[^a-z]/g, "")) {
      warnings.push(at(`${key} description only repeats its name. Remove it or say something new.`));
    }
  }
}

const report = {
  tools: tools.length,
  readTools: tools.filter((tool) => tool.annotations?.readOnlyHint === true).length,
  writeTools: tools.filter((tool) => tool.annotations?.readOnlyHint === false).length,
  listBytes,
  errors,
  warnings,
  passed: errors.length === 0,
};

if (json) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`Tools ${report.tools} (${report.readTools} read, ${report.writeTools} write), tool list ${listBytes} bytes`);
  for (const error of errors) console.log(`FAIL  ${error}`);
  for (const warning of warnings) console.log(`WARN  ${warning}`);
  console.log(report.passed ? "PASS" : "FAILED");
}
process.exit(report.passed ? 0 : 1);
