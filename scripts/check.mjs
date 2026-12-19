#!/usr/bin/env node
// Usage: node check.mjs [--json] -- <server command> [args...]
// Starts the server over stdio, lists its tools and checks them against the Yocrow Magic rules.
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const LIMITS = {
  tools: 100,
  toolsWarn: 50,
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
else if (tools.length > LIMITS.toolsWarn) warnings.push(`${tools.length} tools. Agents pick the wrong tool more often in long lists. Merge tools that serve one task.`);
if (listBytes > LIMITS.listBytes) warnings.push(`The tool list is ${listBytes} bytes and is sent on every turn. Shorten descriptions or merge tools to stay under ${LIMITS.listBytes}.`);

const WRITE_VERB = /^(create|add|update|edit|set|send|post|move|assign|merge|close|open|archive|invite|upload|comment|publish|start|stop|run)_/;
const DESTRUCTIVE_VERB = /^(delete|remove|destroy|purge|drop|erase|revoke|overwrite|replace|reset|wipe)_/;
const level = (tool) => (tool.annotations?.readOnlyHint === true ? "read" : tool.annotations?.destructiveHint === true ? "full" : "write");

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
  if (notes.readOnlyHint === true && (WRITE_VERB.test(tool.name) || DESTRUCTIVE_VERB.test(tool.name))) errors.push(at("the name says it changes data, but it is marked read-only."));
  if (DESTRUCTIVE_VERB.test(tool.name) && notes.destructiveHint !== true) errors.push(at("the name says it deletes or overwrites data. Mark it full access with destructiveHint: true."));

  const schema = tool.inputSchema ?? {};
  if (schema.type !== "object") errors.push(at("inputSchema must be an object schema."));
  if (level(tool) === "full" && schema.properties?.confirm?.type !== "boolean") {
    warnings.push(at("full access tool without a boolean confirm input. Ask the user through elicitation, and require confirm: true when the client cannot ask."));
  }
  for (const [key, property] of Object.entries(schema.properties ?? {})) {
    const text = property?.description ?? "";
    if (text.length > LIMITS.propertyDescription) errors.push(at(`${key} description is ${text.length} characters, the limit is ${LIMITS.propertyDescription}.`));
    if (property?.format === "uri" || /(^|_)(url|uri|endpoint|webhook|callback)s?$/i.test(key)) {
      warnings.push(at(`${key} takes a URL. Allow only the product's own hosts and block private addresses, see reference/security.md.`));
    }
    if (property?.type === "string" && property.maxLength === undefined && property.enum === undefined && property.pattern === undefined && property.format === undefined) {
      warnings.push(at(`${key} is an unbounded string. Set maxLength, pattern or enum.`));
    }
    if (text && text.toLowerCase().replace(/[^a-z]/g, "") === key.toLowerCase().replace(/[^a-z]/g, "")) {
      warnings.push(at(`${key} description only repeats its name. Remove it or say something new.`));
    }
  }
}

const report = {
  tools: tools.length,
  levels: {
    read: tools.filter((tool) => level(tool) === "read").map((tool) => tool.name),
    write: tools.filter((tool) => level(tool) === "write").map((tool) => tool.name),
    full: tools.filter((tool) => level(tool) === "full").map((tool) => tool.name),
  },
  listBytes,
  errors,
  warnings,
  passed: errors.length === 0,
};

if (json) console.log(JSON.stringify(report, null, 2));
else {
  const { read, write, full } = report.levels;
  console.log(`Tools ${report.tools}: ${read.length} read, ${write.length} write, ${full.length} full access. Tool list ${listBytes} bytes.`);
  for (const error of errors) console.log(`FAIL  ${error}`);
  for (const warning of warnings) console.log(`WARN  ${warning}`);
  console.log(report.passed ? "PASS" : "FAILED");
}
process.exit(report.passed ? 0 : 1);
