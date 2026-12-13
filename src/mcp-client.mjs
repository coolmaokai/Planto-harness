// Streamable HTTP MCP client over PLE protocol's `http` request, plus hybrid tool exposure:
// - Small catalogs (<= 120 tools & <= 40 KB schema JSON): expose directly as `<server>__<tool>` functions.
// - Large catalogs (world environments with hundreds of CAD/email/spreadsheet tools): expose `mcp_find` + `mcp_call`
//   with a compact tool index so prompt size stays lean and never hits provider tool-count caps.

const MCP_PROTOCOL_VERSION = "2025-06-18";
const DIRECT_MAX_TOOLS = 120;
const DIRECT_MAX_CHARS = 40_000;
const MAX_LIST_PAGES = 100;

export class McpError extends Error {
  constructor(message) {
    super(String(message || "MCP error"));
    this.name = "McpError";
  }
}

/** Extract JSON-RPC objects from either raw JSON or SSE (`data: ...`) HTTP response body. */
export function parseMcpMessages(bodyText) {
  const trimmed = String(bodyText || "").trim();
  if (!trimmed) return [];

  let chunks;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    chunks = [trimmed];
  } else {
    chunks = trimmed
      .split(/\r?\n\r?\n/)
      .map((block) =>
        block
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n"),
      )
      .filter(Boolean);
  }

  const out = [];
  for (const chunk of chunks) {
    let parsed;
    try {
      parsed = JSON.parse(chunk);
    } catch {
      continue;
    }
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (item && typeof item === "object" && !Array.isArray(item)) out.push(item);
    }
  }
  return out;
}

/** Heuristic classifier: true if an MCP tool name appears strictly read-only (safe for Architect/PMD discovery). */
export function isReadOnlyMcpTool(toolName = "") {
  const n = String(toolName || "").toLowerCase();
  if (!n) return false;
  const mutating = /(^|_)(send|create|write|update|delete|remove|edit|post|reply|forward|move|copy|save|set|put|add|insert|append|schedule|cancel|mark|archive|trash|close|approve|reject|submit|modify|patch|rename|upload|draft|compose|book|invite|clear|reset|drop|exec|run)(_|$)/i;
  if (mutating.test(n)) return false;
  const readonly = /(^|_)(list|get|read|search|find|query|inspect|status|info|view|fetch|check|count|show|describe|inbox|folder|folders|messages|threads|events|calendars|sheets|cells|pages|summary|outline|metadata|properties|export_text|extract)(_|$)/i;
  return readonly.test(n);
}

/** True if an MCP tool name clearly performs a write/mutation action (blocked during read-only stages). */
export function isMutatingMcpTool(toolName = "") {
  const n = String(toolName || "").toLowerCase();
  if (!n) return false;
  return /(^|_)(send|create|write|update|delete|remove|edit|post|reply|forward|move|copy|save|set|put|add|insert|append|schedule|cancel|mark|archive|trash|close|approve|reject|submit|modify|patch|rename|upload|draft|compose|book|invite|clear|reset|drop)(_|$)/i.test(n);
}

/** Sanitize one segment of a function name to safe `[a-zA-Z0-9_-]` chars. */
function sanitizeSegment(raw) {
  return String(raw || "tool").replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || "tool";
}

/** Build an OpenAI/Anthropic/Gemini safe `<server>__<tool>` function name (<= 60 chars). */
function buildDirectFnName(serverName, toolName) {
  const combined = `${sanitizeSegment(serverName)}__${sanitizeSegment(toolName)}`;
  const prefixed = /^[a-zA-Z_]/.test(combined) ? combined : `t_${combined}`;
  return prefixed.slice(0, 60);
}

/** Format MCP `tools/call` result into readable text for the LLM. */
function formatCallResult(result) {
  if (!result || typeof result !== "object") return String(result ?? "");
  const parts = [];
  if (result.isError) parts.push("[MCP tool reported error]");
  if (Array.isArray(result.content)) {
    for (const item of result.content) {
      if (!item || typeof item !== "object") continue;
      if (item.type === "text" && typeof item.text === "string") {
        parts.push(item.text);
      } else if (item.type === "image") {
        parts.push(`[image: ${item.mimeType || "unknown"}, ${String(item.data || "").length} base64 chars]`);
      } else if (item.type === "resource" && item.resource) {
        const r = item.resource;
        parts.push(r.text ? `[resource ${r.uri || ""}]\n${r.text}` : `[binary resource ${r.uri || ""} (${r.mimeType || ""})]`);
      } else {
        parts.push(JSON.stringify(item));
      }
    }
  }
  if (result.structuredContent !== undefined) {
    parts.push(JSON.stringify(result.structuredContent, null, 2));
  }
  return parts.length > 0 ? parts.join("\n") : JSON.stringify(result);
}

export class McpServerClient {
  constructor(session, spec, timeoutSec = 120) {
    this.session = session;
    this.name = String(spec.name || "mcp");
    this.url = String(spec.url || "");
    this.timeoutSec = timeoutSec;
    this.nextId = 1;
    this.headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    this.tools = [];
  }

  async rpc(method, params = {}, notify = false) {
    const payload = notify
      ? { jsonrpc: "2.0", method, ...(params && Object.keys(params).length ? { params } : {}) }
      : { jsonrpc: "2.0", id: this.nextId++, method, params };

    const bodyStr = JSON.stringify(payload);
    let targetUrl = this.url;
    let reply = null;
    // PLE relay intentionally does not auto-follow HTTP 3xx redirects; follow up to 3 safe same-origin redirects
    // (e.g., FastMCP 307 Temporary Redirect between `/mcp/` and `/mcp`) while preserving POST body & headers.
    for (let hops = 0; hops < 4; hops += 1) {
      reply = await this.session.http({
        url: targetUrl,
        method: "POST",
        headers: { ...this.headers },
        body: bodyStr,
        timeoutSec: this.timeoutSec,
      });
      if (![301, 302, 307, 308].includes(reply.status)) break;
      const locHeader = Object.entries(reply.headers || {}).find(([k]) => k.toLowerCase() === "location")?.[1];
      if (!locHeader) break;
      try {
        const nextUrl = new URL(String(locHeader), targetUrl).toString();
        if (nextUrl === targetUrl) break;
        targetUrl = nextUrl;
        if (reply.status === 301 || reply.status === 308 || reply.status === 307) {
          this.url = nextUrl;
        }
      } catch {
        break;
      }
    }

    if (reply.truncated) {
      throw new McpError(`${this.name}.${method}: response exceeded 10 MB protocol limit`);
    }
    for (const [k, v] of Object.entries(reply.headers || {})) {
      if (k.toLowerCase() === "mcp-session-id" && v) {
        this.headers["Mcp-Session-Id"] = String(v);
      }
    }
    if (notify) return null;

    const text = reply.body.toString("utf8");
    if (reply.status >= 400) {
      throw new McpError(`${this.name}.${method}: HTTP ${reply.status}: ${text.slice(0, 300)}`);
    }
    for (const msg of parseMcpMessages(text)) {
      if (msg.id === payload.id) {
        if (msg.error) throw new McpError(`${this.name}.${method}: ${JSON.stringify(msg.error)}`);
        return msg.result && typeof msg.result === "object" ? msg.result : {};
      }
    }
    throw new McpError(`${this.name}.${method}: no matching JSON-RPC answer in ${text.slice(0, 300)}`);
  }

  async connect() {
    const init = await this.rpc("initialize", {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "planto", version: "0.2.0" },
    });
    const version = typeof init?.protocolVersion === "string" && init.protocolVersion
      ? init.protocolVersion
      : MCP_PROTOCOL_VERSION;
    this.headers["MCP-Protocol-Version"] = version;
    try {
      await this.rpc("notifications/initialized", {}, true);
    } catch {
      // Some minimal servers ignore or return 405 on notification; safe to proceed
    }

    const found = [];
    let cursor = null;
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      const res = await this.rpc("tools/list", cursor ? { cursor } : {});
      const list = Array.isArray(res?.tools) ? res.tools : [];
      for (const t of list) {
        if (t && typeof t === "object" && typeof t.name === "string" && t.name) {
          found.push({
            name: t.name,
            description: String(t.description || ""),
            inputSchema: t.inputSchema && typeof t.inputSchema === "object" ? t.inputSchema : { type: "object", properties: {} },
          });
        }
      }
      cursor = typeof res?.nextCursor === "string" && res.nextCursor ? res.nextCursor : null;
      if (!cursor) break;
    }
    this.tools = found;
    return this.tools;
  }

  async callTool(toolName, args = {}) {
    const res = await this.rpc("tools/call", {
      name: toolName,
      arguments: args && typeof args === "object" && !Array.isArray(args) ? args : {},
    });
    return formatCallResult(res);
  }
}

export class McpRegistry {
  constructor(session) {
    this.session = session;
    this.servers = new Map();        // serverName -> McpServerClient
    this.directMap = new Map();      // exposedFnName -> { server, tool }
    this.mode = "none";              // "none" | "direct" | "catalog"
    this.directToolDefs = [];
  }

  async connectAll() {
    if (!this.session.mcpServers.length) return this;
    const allTools = [];
    for (const spec of this.session.mcpServers) {
      if (!spec?.url) continue;
      const client = new McpServerClient(this.session, spec);
      try {
        const tools = await client.connect();
        this.servers.set(client.name, client);
        for (const t of tools) allTools.push({ server: client, tool: t });
        this.session.log(`MCP connected: ${client.name} (${tools.length} tools)`);
      } catch (err) {
        this.session.log(`MCP server ${spec.name || spec.url} unavailable: ${err.message}`);
      }
    }
    if (!allTools.length) return this;

    // Build candidate direct OpenAI tool definitions and measure schema footprint
    const usedNames = new Set();
    const defs = [];
    for (const { server, tool } of allTools) {
      let fnName = buildDirectFnName(server.name, tool.name);
      if (usedNames.has(fnName)) {
        let suffix = 2;
        while (usedNames.has(`${fnName.slice(0, 56)}_${suffix}`)) suffix += 1;
        fnName = `${fnName.slice(0, 56)}_${suffix}`;
      }
      usedNames.add(fnName);
      const schema = tool.inputSchema && tool.inputSchema.type === "object"
        ? tool.inputSchema
        : { type: "object", properties: tool.inputSchema?.properties || {}, ...(tool.inputSchema?.required ? { required: tool.inputSchema.required } : {}) };
      const def = {
        type: "function",
        function: {
          name: fnName,
          description: `[MCP ${server.name}] ${tool.description || tool.name}`.slice(0, 1024),
          parameters: schema,
        },
      };
      defs.push({ fnName, def, server, tool });
    }

    const totalChars = JSON.stringify(defs.map((d) => d.def)).length;
    if (defs.length <= DIRECT_MAX_TOOLS && totalChars <= DIRECT_MAX_CHARS) {
      this.mode = "direct";
      for (const entry of defs) {
        this.directMap.set(entry.fnName, { server: entry.server, tool: entry.tool });
        this.directToolDefs.push(entry.def);
      }
    } else {
      this.mode = "catalog";
    }
    return this;
  }

  getToolCount() {
    let n = 0;
    for (const srv of this.servers.values()) n += srv.tools.length;
    return n;
  }

  getOpenAITools() {
    if (this.mode === "direct") return this.directToolDefs;
    if (this.mode === "catalog") {
      return [
        {
          type: "function",
          function: {
            name: "mcp_find",
            description: "Search task MCP tools by keyword or server name and inspect their exact input schemas before calling mcp_call.",
            parameters: {
              type: "object",
              properties: {
                query: { type: "string", description: "Keyword(s) to match against tool name or description (empty string lists first 25 tools)." },
                server: { type: "string", description: "Optional MCP server name filter." },
              },
              required: ["query"],
            },
          },
        },
        {
          type: "function",
          function: {
            name: "mcp_call",
            description: "Invoke a task MCP tool by server name, tool name, and JSON arguments object.",
            parameters: {
              type: "object",
              properties: {
                server: { type: "string", description: "MCP server name." },
                tool: { type: "string", description: "Exact tool name on that server." },
                arguments: { type: "object", description: "Arguments object matching the tool's inputSchema." },
              },
              required: ["server", "tool"],
            },
          },
        },
      ];
    }
    return [];
  }

  getPromptSection() {
    if (this.mode === "none") return "";
    if (this.mode === "direct") {
      const names = [...this.servers.entries()].map(([name, srv]) => `${name} (${srv.tools.length} tools)`).join(", ");
      return `\n\nTask MCP servers connected directly as function tools (<server>__<tool>): ${names}.`;
    }
    // Compact catalog listing
    const lines = ["\n\nTask MCP servers connected via catalog tools (`mcp_find` to inspect parameters, `mcp_call` to invoke):"];
    for (const [name, srv] of this.servers.entries()) {
      const toolNames = srv.tools.map((t) => t.name);
      const preview = toolNames.length <= 150
        ? toolNames.join(", ")
        : `${toolNames.slice(0, 150).join(", ")}, ... (+${toolNames.length - 150} more; use mcp_find)`;
      lines.push(`- ${name} (${srv.tools.length} tools): ${preview}`);
    }
    return lines.join("\n");
  }

  /**
   * Stage 0.5 Zero-Token MCP World Discovery Map:
   * Lists connected MCP servers and highlights read-only inspection tools so Architect & PMD
   * never overlook emails, drafts, calendar invites, spreadsheets, or CAD/BIM apps stored in MCP worlds.
   */
  getReadOnlyDiscoverySummary() {
    if (this.mode === "none" || this.servers.size === 0) return "";
    const lines = [
      `Connected MCP world servers (${this.servers.size} server(s), ${this.getToolCount()} total tools):`,
    ];
    for (const [name, srv] of this.servers.entries()) {
      const ro = srv.tools.filter((t) => isReadOnlyMcpTool(t.name)).map((t) => t.name);
      const mutCount = srv.tools.filter((t) => isMutatingMcpTool(t.name)).length;
      const roPreview = ro.length
        ? ro.slice(0, 14).join(", ") + (ro.length > 14 ? `, ... (+${ro.length - 14} more)` : "")
        : srv.tools.slice(0, 8).map((t) => t.name).join(", ");
      lines.push(`- **${name}** (${srv.tools.length} tools; ${mutCount} mutating): read-only discovery -> \`${roPreview}\``);
    }
    lines.push("MANDATORY: Inspect all relevant read-only MCP sources (e.g. inbox/sent/drafts/calendar/project apps) BEFORE freezing the contract or issuing PASS; do NOT mutate MCP state during read-only stages.");
    return lines.join("\n");
  }

  /** Check whether a direct or catalog MCP tool call would mutate state (used to enforce read-only Architect/PMD). */
  isMutatingCall(toolName, args = {}) {
    if (this.mode === "direct" && this.directMap.has(toolName)) {
      return isMutatingMcpTool(this.directMap.get(toolName).tool.name);
    }
    if (this.mode === "catalog" && toolName === "mcp_call") {
      return isMutatingMcpTool(args?.tool || "");
    }
    return false;
  }

  handles(toolName) {
    if (this.mode === "direct") return this.directMap.has(toolName);
    if (this.mode === "catalog") return toolName === "mcp_find" || toolName === "mcp_call";
    return false;
  }

  async execute(toolName, args) {
    if (this.mode === "direct" && this.directMap.has(toolName)) {
      const { server, tool } = this.directMap.get(toolName);
      return await server.callTool(tool.name, args);
    }
    if (this.mode === "catalog" && toolName === "mcp_find") {
      const query = String(args?.query || "").trim().toLowerCase();
      const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
      const serverFilter = args?.server ? String(args.server).trim() : "";
      const matches = [];
      for (const [srvName, srv] of this.servers.entries()) {
        if (serverFilter && srvName !== serverFilter) continue;
        for (const t of srv.tools) {
          const hay = `${srvName} ${t.name} ${t.description}`.toLowerCase();
          if (!tokens.length || tokens.every((tok) => hay.includes(tok))) {
            matches.push({
              server: srvName,
              tool: t.name,
              description: t.description.slice(0, 400),
              inputSchema: t.inputSchema,
            });
          }
          if (matches.length >= 25) break;
        }
        if (matches.length >= 25) break;
      }
      if (!matches.length) return `No MCP tools matched query="${args?.query || ""}" server="${serverFilter}".`;
      return JSON.stringify(matches, null, 2);
    }
    if (this.mode === "catalog" && toolName === "mcp_call") {
      const srvName = String(args?.server || "");
      const targetTool = String(args?.tool || "");
      const srv = this.servers.get(srvName);
      if (!srv) {
        return `error: unknown MCP server "${srvName}". Available servers: ${[...this.servers.keys()].join(", ")}`;
      }
      if (!targetTool) return "error: tool name is required";
      return await srv.callTool(targetTool, args?.arguments || {});
    }
    return `error: unhandled MCP tool ${toolName}`;
  }
}
