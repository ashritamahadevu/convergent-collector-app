import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const dataDir = process.env.DRAWBRIDGE_DATA_DIR || path.join(os.homedir(), ".drawbridge");
const port = process.env.DRAWBRIDGE_PORT || "43821";
const origin = "http://127.0.0.1:" + port;

function token() {
  try { return fs.readFileSync(path.join(dataDir, "pairing-token"), "utf8").trim(); }
  catch { return ""; }
}

async function api(route) {
  const bearer = token();
  if (!bearer) return { error: "Start the dashboard backend so a pairing token exists." };
  const response = await fetch(origin + route, { headers: { Authorization: "Bearer " + bearer } });
  const body = await response.json().catch(() => ({ error: "The dashboard backend did not return JSON." }));
  if (!response.ok) return { error: body.error || "Dashboard request failed." };
  return body;
}

const tools = [
  { name: "prep_brief", description: "Company, role, and focus saved from the latest DrawBridge interview.", inputSchema: { type: "object", properties: {} } },
  { name: "projects", description: "Projects that have saved checks.", inputSchema: { type: "object", properties: {} } },
  { name: "weak_concepts", description: "Concept mastery scores. Lower scores need more practice.", inputSchema: { type: "object", properties: {} } },
  { name: "due_topics", description: "Topics whose recall cards are due, each named under its concept.", inputSchema: { type: "object", properties: {} } },
  { name: "file_map", description: "File understanding and links for the saved project map.", inputSchema: { type: "object", properties: {} } },
  { name: "recent_checks", description: "Recent learning checks. Does not include source code.", inputSchema: { type: "object", properties: {} } },
  { name: "search_code", description: "Search the on-device code index and return short excerpts.", inputSchema: { type: "object", properties: { projectId: { type: "string" }, query: { type: "string" } }, required: ["projectId", "query"] } },
];

async function callTool(name, args) {
  if (name === "prep_brief") return api("/v1/interview/brief");
  if (name === "projects") return api("/v1/projects");
  if (name === "weak_concepts") return api("/v1/mastery");
  if (name === "due_topics") return api("/v1/recall?due=now");
  if (name === "file_map") return api("/v1/map");
  if (name === "recent_checks") return api("/v1/history?limit=20&offset=0");
  if (name === "search_code") {
    const projectId = typeof args.projectId === "string" ? args.projectId : "";
    const query = typeof args.query === "string" ? args.query : "";
    return api("/v1/code/search?projectId=" + encodeURIComponent(projectId) + "&q=" + encodeURIComponent(query));
  }
  return { error: "Unknown tool" };
}

function send(message) {
  const json = JSON.stringify(message);
  process.stdout.write("Content-Length: " + Buffer.byteLength(json) + "\r\n\r\n" + json);
}

async function handle(message) {
  if (!message || message.jsonrpc !== "2.0" || !message.method) return;
  if (message.method === "notifications/initialized" || message.method === "initialized") return;
  if (message.id === undefined) return;
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "drawbridge", version: "0.1.0" } } });
    return;
  }
  if (message.method === "tools/list") {
    send({ jsonrpc: "2.0", id: message.id, result: { tools } });
    return;
  }
  if (message.method === "tools/call") {
    const params = message.params || {};
    const result = await callTool(params.name, params.arguments || {});
    send({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
    return;
  }
  send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } });
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) return;
    const header = buffer.slice(0, headerEnd).toString("utf8");
    const match = /Content-Length:\s*(\d+)/i.exec(header);
    if (!match) { buffer = buffer.slice(headerEnd + 4); continue; }
    const length = Number(match[1]);
    const start = headerEnd + 4;
    if (buffer.length < start + length) return;
    const body = buffer.slice(start, start + length).toString("utf8");
    buffer = buffer.slice(start + length);
    try { void handle(JSON.parse(body)); } catch { /* Ignore a malformed frame. */ }
  }
});
