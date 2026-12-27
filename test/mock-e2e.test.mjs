// Comprehensive offline E2E & unit tests for dsh-pmd-harness (no Docker, no real API keys required).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { WebSocket } from "ws";

import { startServer } from "../serve.mjs";
import { ContextFullError, LlmClient, isUpstreamTimeoutFailure } from "../src/llm-client.mjs";
import { Session, isAllowedMcpUrl, requiredText } from "../src/protocol.mjs";
import {
  CLOSURE,
  VERDICT,
  classifyTaskArchetype,
  classifyTaskComplexity,
  compactMessagesProgressive,
  compactMessagesProgressiveAsync,
  computeStageDeadline,
  enforceMachineHardGate,
  formatLedgerSummary,
  freezeEngineeringContract,
  nextHigherEffort,
  parseBlindVerdict,
  resolveModelContextProfile,
  resolveSpecialistDag,
} from "../src/dsh-governance.mjs";
import { McpServerClient, isMutatingMcpTool, isReadOnlyMcpTool } from "../src/mcp-client.mjs";
import {
  collapseArtificialSpecialistSplits,
  isUpstreamTimeoutOr5xxError,
  mergeFinalSummary,
  probeDeliverableSignature,
  probeFilesSha256,
} from "../src/orchestrator.mjs";
import {
  CREDENTIAL_RE,
  DSH_BLACKBOARD_PATH,
  DSH_HANDOFF_PATH,
  DSH_LEDGER_PATH,
  DSH_TOOL_CACHE_DIR,
  DshOfficeState,
  sha256Buf,
} from "../src/dsh-state.mjs";
import {
  buildMachineAuditPython,
  buildWorkspaceInventoryPython,
  collectCandidatePaths,
  compileContractMachineChecks,
  runMachineDeliverableAudit,
  runWorkspaceInventoryScan,
} from "../src/engineering-checks.mjs";
import { generateComparisonReport, generateReport, parseDevSetYaml } from "../scripts/report-charts.mjs";

/** Extract plain text from a message whose content may be a string or Claude cache-marked text block array. */
function msgText(m) {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) return m.content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n");
  return "";
}

/** Spin up a scripted local OpenAI-compatible SSE server. */
function startMockLlm(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    requests.push(body);
    await handler(body, requests.length, req, res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/v1`,
        requests,
        close: () => new Promise((r) => {
          server.closeAllConnections?.();
          server.close(r);
        }),
      });
    });
  });
}

/** Write an OpenAI SSE chat completion response (text and/or tool_calls). */
function sendSse(res, { content = "", toolCalls = null, thinkingBlocks = null, usage = { prompt_tokens: 100, completion_tokens: 40, prompt_tokens_details: { cached_tokens: 20 } }, finish = "stop" }) {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  if (thinkingBlocks) {
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { thinking_blocks: thinkingBlocks } }] })}\n\n`);
  }
  if (content) {
    const mid = Math.max(1, Math.floor(content.length / 2));
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(0, mid) } }] })}\n\n`);
    if (content.length > mid) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: content.slice(mid) } }] })}\n\n`);
    }
  }
  if (toolCalls && toolCalls.length) {
    toolCalls.forEach((tc, index) => {
      res.write(`data: ${JSON.stringify({
        choices: [{
          delta: {
            tool_calls: [{
              index,
              id: tc.id || `call_${index + 1}`,
              type: "function",
              function: { name: tc.name, arguments: JSON.stringify(tc.args || {}) },
            }],
          },
        }],
      })}\n\n`);
    });
  }
  res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: toolCalls?.length ? "tool_calls" : finish }], usage })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
}

/** Run a simulated PLE evaluator session over WebSocket against our harness server. */
async function runMockEvaluator({ port, task, files = {}, onExec, onHttp, onConnected }) {
  const vfs = new Map(Object.entries(files).map(([k, v]) => [k, Buffer.from(v, "utf8")]));
  const logs = [];
  const usages = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error("Mock evaluator timed out"));
    }, 15_000);

    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    ws.on("open", () => {
      ws.send(JSON.stringify({
        type: "task",
        protocol: 1,
        session: "test-session-1",
        workdir: "/app",
        limits: { agent_timeout_sec: 180, exec_timeout_sec: 600, max_output_bytes: 100000, max_write_bytes: 10000000 },
        mcp_servers: [],
        ...task,
      }));
      if (typeof onConnected === "function") onConnected(ws);
    });

    ws.on("message", async (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === "log") {
        logs.push(msg.text);
        return;
      }
      if (msg.type === "usage") {
        usages.push(msg);
        return;
      }
      if (msg.type === "done" || msg.type === "error") {
        clearTimeout(timer);
        ws.close();
        resolve({ outcome: msg, vfs, logs, usages });
        return;
      }
      if (msg.type === "exec") {
        const res = onExec ? await onExec(msg.command, vfs) : { exit_code: 0, output: "ok", truncated: false, timed_out: false };
        ws.send(JSON.stringify({ type: "result", id: msg.id, ...res }));
        return;
      }
      if (msg.type === "read_file") {
        if (!vfs.has(msg.path)) {
          ws.send(JSON.stringify({ type: "result", id: msg.id, ok: false, error: `ENOENT: ${msg.path}` }));
        } else {
          const buf = vfs.get(msg.path);
          ws.send(JSON.stringify({ type: "result", id: msg.id, ok: true, content_b64: buf.toString("base64"), size: buf.length, truncated: false }));
        }
        return;
      }
      if (msg.type === "write_file") {
        const chunk = Buffer.from(msg.content_b64 || "", "base64");
        const next = msg.append && vfs.has(msg.path) ? Buffer.concat([vfs.get(msg.path), chunk]) : chunk;
        vfs.set(msg.path, next);
        ws.send(JSON.stringify({ type: "result", id: msg.id, ok: true, size: next.length }));
        return;
      }
      if (msg.type === "http") {
        const res = onHttp
          ? await onHttp(msg)
          : { ok: false, error: "no mock MCP handler" };
        ws.send(JSON.stringify({ type: "result", id: msg.id, ...res }));
      }
    });
  });
}

test("Unit: governance verdict parser, MCP URL guard, and protocol text validator", () => {
  // v1.0.0 Strict Blind-Verdict Evidence Gate rejects bare PASS without concrete verification evidence
  const barePass = parseBlindVerdict("PASS");
  assert.equal(barePass.status, VERDICT.REWORK);
  assert.equal(barePass.closure, CLOSURE.UNCLOSED);
  assert.equal(barePass.claimedPass, true);
  assert.equal(barePass.evidenceDemoted, true);
  assert.equal(parseBlindVerdict("PASS", { strictEvidence: false }).status, VERDICT.PASS);
  assert.equal(
    parseBlindVerdict("Audited all files. Zero [HARD CONSTRAINT] issues.\n\nVERDICT: PASS").status,
    VERDICT.PASS,
  );
  assert.equal(
    parseBlindVerdict("VERDICT: REWORK\n1. [HARD CONSTRAINT] Beam stress exceeds limit.").status,
    VERDICT.REWORK,
  );
  assert.equal(parseBlindVerdict("Looks mostly okay but double check table 2.").status, VERDICT.REWORK);

  const servers = [{ name: "apps", url: "http://127.0.0.1:8000/mcp/" }];
  assert.equal(isAllowedMcpUrl("http://127.0.0.1:8000/mcp/", servers), true);
  assert.equal(isAllowedMcpUrl("http://127.0.0.1:8000/mcp/sub", servers), true);
  assert.equal(isAllowedMcpUrl("http://127.0.0.1:8000/mcp/../secret", servers), false);
  assert.equal(isAllowedMcpUrl("http://127.0.0.1:8000/mcp/%2fsecret", servers), false);
  assert.equal(isAllowedMcpUrl("https://evil.example.com/mcp/", servers), false);

  assert.equal(requiredText("ls -la", "command"), "ls -la");
  assert.throws(() => requiredText("", "command"));
  assert.throws(() => requiredText("bad\0cmd", "command"));
  assert.throws(() => requiredText("\uD800", "command"));
});

test("E2E 1: Direct mode smoke task (write_file + edit_file + read_file + bash + usage)", async () => {
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    if (turn === 1) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/hello.txt", content: "hello draft" } }],
      });
    }
    if (turn === 2) {
      return sendSse(res, {
        toolCalls: [{ name: "edit_file", args: { path: "/app/hello.txt", old_text: "draft", new_text: "world" } }],
      });
    }
    if (turn === 3) {
      return sendSse(res, {
        toolCalls: [
          { name: "read_file", args: { path: "/app/hello.txt" } },
          { name: "bash", args: { command: "echo verified" } },
        ],
      });
    }
    return sendSse(res, { content: "Delivered /app/hello.txt with verified content: hello world." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "auto" },
  });

  try {
    const { outcome, vfs, usages } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write 'hello world' to /app/hello.txt", limits: { agent_timeout_sec: 180 } },
    });
    assert.equal(outcome.type, "done");
    assert.match(outcome.final_message, /hello world/);
    assert.equal(vfs.get("/app/hello.txt")?.toString("utf8"), "hello world");
    assert.equal(usages.length, 4);
    // Verify Claude prompt cache_control breakpoints were applied automatically
    assert.equal(Array.isArray(mockLlm.requests[0].messages[0].content), true);
    assert.equal(mockLlm.requests[0].messages[0].content[0].cache_control?.type, "ephemeral");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 2: Streamable HTTP MCP direct mode (SSE response + Mcp-Session-Id + tools/call)", async () => {
  const seenHeaders = [];
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    const toolNames = (body.tools || []).map((t) => t.function.name);
    if (turn === 1) {
      assert.ok(toolNames.includes("apps__get_secret_code"), `expected apps__get_secret_code in ${toolNames}`);
      return sendSse(res, {
        toolCalls: [{ name: "apps__get_secret_code", args: { unit: "A1" } }],
      });
    }
    const lastTool = body.messages.at(-1);
    assert.match(lastTool.content, /CODE-7749/);
    return sendSse(res, { content: "Verified MCP code for unit A1: CODE-7749." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: {
        instruction: "Query unit A1 code from the MCP server.",
        mcp_servers: [{ name: "apps", url: "http://127.0.0.1:8000/mcp/", transport: "streamable-http" }],
      },
      onHttp: (req) => {
        seenHeaders.push(req.headers);
        const rpc = JSON.parse(Buffer.from(req.body_b64 || "", "base64").toString("utf8"));
        if (rpc.method === "initialize") {
          const payload = JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { protocolVersion: "2025-06-18" } });
          return { ok: true, status: 200, headers: { "Mcp-Session-Id": "sess-42" }, body_b64: Buffer.from(payload).toString("base64"), truncated: false };
        }
        if (rpc.method === "notifications/initialized") {
          return { ok: true, status: 202, headers: {}, body_b64: "", truncated: false };
        }
        if (rpc.method === "tools/list") {
          const sse = `event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              tools: [{ name: "get_secret_code", description: "Fetch code for a unit", inputSchema: { type: "object", properties: { unit: { type: "string" } }, required: ["unit"] } }],
            },
          })}\n\n`;
          return { ok: true, status: 200, headers: { "Content-Type": "text/event-stream" }, body_b64: Buffer.from(sse).toString("base64"), truncated: false };
        }
        if (rpc.method === "tools/call") {
          assert.equal(req.headers["Mcp-Session-Id"], "sess-42");
          assert.equal(req.headers["MCP-Protocol-Version"], "2025-06-18");
          const out = JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { content: [{ type: "text", text: "CODE-7749" }] } });
          return { ok: true, status: 200, headers: {}, body_b64: Buffer.from(out).toString("base64"), truncated: false };
        }
        return { ok: false, error: `unexpected method ${rpc.method}` };
      },
    });
    assert.equal(outcome.type, "done");
    assert.match(outcome.final_message, /CODE-7749/);
    assert.ok(seenHeaders.length >= 4);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 3: Large MCP catalog (>120 paginated tools) auto-switches to mcp_find + mcp_call", async () => {
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    const toolNames = (body.tools || []).map((t) => t.function.name);
    assert.ok(toolNames.includes("mcp_find"), "expected mcp_find in catalog mode");
    assert.ok(toolNames.includes("mcp_call"), "expected mcp_call in catalog mode");
    assert.ok(toolNames.length <= 10, `catalog mode should keep tool count lean, got ${toolNames.length}`);

    if (turn === 1) {
      return sendSse(res, { toolCalls: [{ name: "mcp_find", args: { query: "clash" } }] });
    }
    if (turn === 2) {
      assert.match(body.messages.at(-1).content, /cad_check_clash/);
      return sendSse(res, {
        toolCalls: [{ name: "mcp_call", args: { server: "world", tool: "cad_check_clash", arguments: { model: "hall.ifc" } } }],
      });
    }
    assert.match(body.messages.at(-1).content, /0 clashes/);
    return sendSse(res, { content: "CAD clash check passed: 0 clashes." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const page1 = Array.from({ length: 80 }, (_, i) => ({ name: `generic_tool_${i}`, description: "Helper", inputSchema: { type: "object", properties: {} } }));
    const page2 = [
      ...Array.from({ length: 60 }, (_, i) => ({ name: `sheet_tool_${i}`, description: "Sheet op", inputSchema: { type: "object", properties: {} } })),
      { name: "cad_check_clash", description: "Run 3D MEP clash check", inputSchema: { type: "object", properties: { model: { type: "string" } }, required: ["model"] } },
    ];

    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: {
        instruction: "Check 3D clashes for hall.ifc.",
        mcp_servers: [{ name: "world", url: "http://127.0.0.1:9000/mcp/", transport: "streamable-http" }],
      },
      onHttp: (req) => {
        const rpc = JSON.parse(Buffer.from(req.body_b64 || "", "base64").toString("utf8"));
        if (rpc.method === "initialize") {
          return { ok: true, status: 200, headers: {}, body_b64: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { protocolVersion: "2025-06-18" } })).toString("base64"), truncated: false };
        }
        if (rpc.method === "notifications/initialized") {
          return { ok: true, status: 202, headers: {}, body_b64: "", truncated: false };
        }
        if (rpc.method === "tools/list") {
          const result = rpc.params?.cursor === "p2" ? { tools: page2 } : { tools: page1, nextCursor: "p2" };
          return { ok: true, status: 200, headers: {}, body_b64: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result })).toString("base64"), truncated: false };
        }
        if (rpc.method === "tools/call") {
          return { ok: true, status: 200, headers: {}, body_b64: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: { content: [{ type: "text", text: "0 clashes" }] } })).toString("base64"), truncated: false };
        }
        return { ok: false, error: "unexpected" };
      },
    });
    assert.equal(outcome.type, "done");
    assert.match(outcome.final_message, /0 clashes/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 4: Full DSH-PMD 3-stage hard governance (Architect -> Buggy Worker -> Blind PMD Reject -> Rework -> PMD PASS)", async () => {
  const phasesObserved = [];
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    const sys = typeof body.messages[0].content === "string"
      ? body.messages[0].content
      : body.messages[0].content[0].text;
    const toolNames = (body.tools || []).map((t) => t.function.name);

    // Stage 1: Architect (read-only)
    if (sys.includes("Lead Engineering Architect")) {
      phasesObserved.push("architect");
      assert.equal(toolNames.includes("write_file"), false, "Architect must be read-only");
      if (body.messages.length === 2) {
        return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/spec.txt" } }] });
      }
      return sendSse(res, {
        content: "1. Deliverables: /app/design.txt\n3. Hard Constraints (G=1): safety_factor >= 1.50\n4. Objective: minimize weight",
      });
    }

    // Stage 3/5: PMD Blind Verifier (fresh context, read-only, Veil of Ignorance)
    if (sys.includes("Independent PMD Quality Director")) {
      phasesObserved.push("pmd_verify");
      assert.equal(toolNames.includes("write_file"), false, "PMD Verifier must be read-only");
      // Veil of Ignorance check: must NOT contain worker's internal tool history
      const userPrompt = typeof body.messages[1].content === "string"
        ? body.messages[1].content
        : body.messages[1].content[0].text;
      assert.match(userPrompt, /Frozen Engineering Acceptance Contract/);
      if (body.messages.length === 2) {
        return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/design.txt" } }] });
      }
      const diskContent = msgText(body.messages.at(-1));
      if (diskContent.includes("0.85")) {
        return sendSse(res, {
          content: "VERDICT: REWORK\n1. [HARD CONSTRAINT] /app/design.txt reports safety_factor=0.85 (< 1.50 required).",
        });
      }
      return sendSse(res, { content: "Recomputed /app/design.txt: safety_factor=1.75 >= 1.50.\nVERDICT: PASS" });
    }

    // Stage 2 & 4: Specialist Worker
    phasesObserved.push("worker");
    const lastMsg = body.messages.at(-1);
    const lastText = msgText(lastMsg);
    if (lastText.includes("Independent PMD Blind Audit Rejected")) {
      return sendSse(res, {
        toolCalls: [{ name: "edit_file", args: { path: "/app/design.txt", old_text: "0.85", new_text: "1.75" } }],
      });
    }
    if (lastMsg.role === "tool" && lastText.includes("edited /app/design.txt")) {
      return sendSse(res, { content: "Fixed /app/design.txt: safety_factor=1.75 (>= 1.50 verified)." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/design.txt", content: "safety_factor=0.85" } }],
      });
    }
    return sendSse(res, { content: "Delivered /app/design.txt with initial design." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "auto", maxReworkRounds: 2 },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: {
        instruction: "Design beam per /app/spec.txt and write /app/design.txt.",
        limits: { agent_timeout_sec: 21600 }, // 6-hour PLE task -> auto-routes to PMD governance!
      },
      files: { "/app/spec.txt": "Requirement: safety_factor >= 1.50" },
    });
    assert.equal(outcome.type, "done");
    assert.equal(vfs.get("/app/design.txt")?.toString("utf8"), "safety_factor=1.75");
    assert.match(outcome.final_message, /1\.75/);
    assert.ok(phasesObserved.includes("architect"));
    assert.ok(phasesObserved.includes("worker"));
    assert.equal(phasesObserved.filter((p) => p === "pmd_verify").length, 4, `phases=${phasesObserved.join(",")}`); // 2 rounds * (read_file + verdict)
    assert.ok(logs.some((l) => l.includes("verdict=REWORK")));
    assert.ok(logs.some((l) => l.includes("verdict=PASS")));
    assert.ok(logs.some((l) => l.includes("[DSH-Ledger]")));
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 5: ContextFull 400 triggers progressive compaction while preserving Claude thinking_blocks", async () => {
  let sawContext400 = false;
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    if (turn === 1) {
      return sendSse(res, {
        thinkingBlocks: [{ type: "thinking", thinking: "deep analysis", signature: "sig_abc123" }],
        toolCalls: [{ name: "read_file", args: { path: "/app/big.txt" } }],
      });
    }
    if (turn === 2) {
      sawContext400 = true;
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "prompt is too long: maximum context length exceeded" } }));
      return;
    }
    // Turn 3 after compaction: tool output shortened, Claude thinking_blocks preserved intact!
    const assistantMsg = body.messages.find((m) => m.role === "assistant");
    assert.equal(assistantMsg.thinking_blocks?.[0]?.signature, "sig_abc123");
    const toolMsg = body.messages.find((m) => m.role === "tool");
    assert.match(msgText(toolMsg), /DSH tier/);
    return sendSse(res, { content: "Recovered cleanly from context overflow." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Read /app/big.txt and summarize." },
      files: { "/app/big.txt": "X".repeat(12_000) },
    });
    assert.equal(sawContext400, true);
    assert.equal(outcome.type, "done");
    assert.match(outcome.final_message, /Recovered cleanly/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 6: Cancel mid-stream immediately sends done with partial streamed summary", async () => {
  let holdRes = null;
  const mockLlm = await startMockLlm((_body, _turn, _req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Partial verified progress on /app/out.md" } }] })}\n\n`);
    holdRes = res;
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Long task that gets cancelled." },
      onConnected: (ws) => {
        setTimeout(() => {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: "cancel", reason: "timeout" }));
          }
        }, 250);
      },
    });
    assert.equal(outcome.type, "done");
    assert.match(outcome.final_message, /Partial verified progress/);
  } finally {
    holdRes?.end();
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: full 4-tier DSH progressive compaction (T1 write_file/tool -> T2 prose -> T3 4-field anchor -> T4 recent cap)", () => {
  const msgs = [
    { role: "system", content: "sys" },
    { role: "user", content: "task" },
    { role: "assistant", content: "A".repeat(1500), tool_calls: [{ id: "w1", type: "function", function: { name: "write_file", arguments: JSON.stringify({ path: "/tmp/big.py", content: "x = 1\n".repeat(1000) }) } }] },
    { role: "tool", tool_call_id: "w1", content: "R0_" + "B".repeat(4000) },
    ...Array.from({ length: 10 }, (_, i) => ([
      { role: "assistant", content: "P".repeat(1200), tool_calls: [{ id: `t${i}`, type: "function", function: { name: "bash", arguments: `{"command":"echo ${i}"}` } }] },
      { role: "tool", tool_call_id: `t${i}`, content: `R${i}_` + "C".repeat(i >= 7 ? 9000 : 4000) },
    ])).flat(),
  ];
  const r = compactMessagesProgressive(msgs, { keepRecent: 6, charBudget: 18_000 });
  assert.equal(r.compacted, true);
  assert.deepEqual(r.tiersApplied, [1, 2, 3, 4]);
  assert.equal(msgs[0].content, "sys");
  assert.equal(msgs[1].content, "task");
  assert.match(msgs[2].content, /DSH Tier-3 Context Compaction Anchor/);
  assert.match(msgs[2].content, /\/tmp\/big\.py/);
  assert.ok(msgs.length <= 10, `expected Tier-3 fold to shrink message count, got ${msgs.length}`);
  assert.ok(r.afterChars < r.beforeChars * 0.4, `expected >60% char reduction, got ${r.beforeChars}->${r.afterChars}`);
});

test("E2E 7: Zero-Token Machine Hard-Gate overrides optimistic LLM PASS when deliverable is corrupt", async () => {
  let auditCalls = 0;
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/solution.py\n3. Hard Constraints: valid syntax" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      // Simulate an overly optimistic LLM verifier that says PASS even when Machine Preflight found a syntax error!
      return sendSse(res, {
        content: "Checks Executed:\n- Reviewed /app/solution.py structure and syntax checks.\nVERDICT: PASS",
      });
    }
    const lastText = msgText(body.messages.at(-1));
    if (lastText.includes("enforced by DSH Machine Hard-Gate")) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/solution.py", content: "print('fixed')\n" } }],
      });
    }
    if (body.messages.at(-1).role === "tool" && lastText.includes("wrote 15 bytes")) {
      return sendSse(res, { content: "Fixed /app/solution.py syntax error cleanly." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/solution.py", content: "print('broken'\n" } }],
      });
    }
    return sendSse(res, { content: "Wrote /app/solution.py." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2, fastReject: false },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write /app/solution.py", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          auditCalls += 1;
          const content = memFs.get("/app/solution.py")?.toString("utf8") || "";
          const broken = !content.includes("fixed");
          const report = {
            workdir: "/app",
            audited: [{ path: "/app/solution.py", exists: true, kind: "file", size_bytes: content.length, issues: broken ? ["Python syntax error: unterminated ("] : [] }],
            hard_failures: broken ? ["/app/solution.py: Python syntax error: unterminated ("] : [],
          };
          return { exit_code: 0, output: JSON.stringify(report), truncated: false, timed_out: false };
        }
        return { exit_code: 0, output: "ok", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(auditCalls, 2);
    assert.equal(vfs.get("/app/solution.py")?.toString("utf8"), "print('fixed')\n");
    assert.ok(logs.some((l) => l.includes("Machine Hard-Gate overrode PASS -> REWORK")));
    assert.match(outcome.final_message, /Fixed \/app\/solution\.py/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: candidate path extraction + Kaggle Writeup SVG/Markdown chart generator on real dev_set.yaml", () => {
  const paths = collectCandidatePaths({
    touchedFiles: ["/app/out/report.docx"],
    contractText: "Deliver /filesystem/proj/output/submission.zip and /app/files/model.ifc",
    workerSummary: "Ignore https://example.com/bad and keep /app/out/calc.xlsx.",
  });
  assert.ok(paths.includes("/app/out/report.docx"));
  assert.ok(paths.includes("/filesystem/proj/output/submission.zip"));
  assert.ok(paths.includes("/app/files/model.ifc"));
  assert.ok(paths.includes("/app/out/calc.xlsx"));
  assert.equal(paths.some((p) => p.includes("example.com")), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-ple-report-"));
  try {
    const inlineDevSetYaml = `tasks:
- id: wind-diaphragm-shear
  title: Roof diaphragm shears and shear-wall loads for wind
  domain: Structural engineering
  grading: checks
- id: data-hall-mep-routing
  title: Clash-free MEP routing through a data hall
  domain: Mechanical engineering
  grading: checks
- id: foundation-strategy
  title: Spread footings or aggregate piers for six data-campus building pads
  domain: Civil engineering
  grading: checks-judge
- id: lv-cable-sizing
  title: Low-voltage wire schedule with voltage drop and duct-bank ampacity
  domain: Electrical engineering
  grading: checks-judge
`;
    const inlineDevSetPath = path.join(tmpDir, "dev_set.fixture.yaml");
    fs.writeFileSync(inlineDevSetPath, inlineDevSetYaml, "utf8");
    const inlineDevMap = parseDevSetYaml(inlineDevSetYaml);
    assert.equal(inlineDevMap.size, 4, "inline fixture YAML must parse cleanly on any blank GitHub clone");

    const realDevSet = path.resolve("../ple/eval/dev_set.yaml");
    const useDevSetPath = fs.existsSync(realDevSet) ? realDevSet : inlineDevSetPath;
    if (fs.existsSync(realDevSet)) {
      const devMap = parseDevSetYaml(fs.readFileSync(realDevSet, "utf8"));
      assert.equal(devMap.size, 29, "should parse all 29 official PLE dev tasks when sibling ple repo exists");
    }

    const fakeResults = {
      submission: "planto",
      model: "google-cloud/claude-opus-5-5",
      judge_model: "claude-opus-5-5",
      date: "2026-12-12T00:00:00Z",
      tasks: [
        { id: "wind-diaphragm-shear", score: 0.88, measured: true, status: "ok", kind: "ok", seconds: 1400, tokens: { input: 6_000_000, cache: 4_800_000, output: 120_000 } },
        { id: "data-hall-mep-routing", score: 0.36, measured: true, status: "ok", kind: "ok", seconds: 4200, tokens: { input: 18_000_000, cache: 14_000_000, output: 350_000 } },
        { id: "foundation-strategy", score: 0.74, measured: true, status: "ok", kind: "ok", seconds: 2500, tokens: { input: 10_000_000, cache: 8_000_000, output: 200_000 } },
        { id: "lv-cable-sizing", score: 0.61, measured: true, status: "ok", kind: "ok", seconds: 2100, tokens: { input: 9_000_000, cache: 7_200_000, output: 180_000 } },
      ],
    };
    const resFile = path.join(tmpDir, "results.json");
    fs.writeFileSync(resFile, JSON.stringify(fakeResults), "utf8");
    const out = generateReport({ resultsPath: resFile, devSetPath: useDevSetPath, outDir: path.join(tmpDir, "charts") });
    const scoreSvg = fs.readFileSync(out.scoreSvgPath, "utf8");
    const failSvg = fs.readFileSync(out.failSvgPath, "utf8");
    const md = fs.readFileSync(out.mdPath, "utf8");

    assert.match(scoreSvg, /^<\?xml.*<svg/s);
    assert.match(scoreSvg, /G=0 Hard-Constraint Cap/);
    assert.match(failSvg, /Outcome &amp; Failure Buckets/);
    assert.match(md, /Structural engineering/);
    assert.match(md, /data-hall-mep-routing/);
    assert.equal(out.analysis.summary.taskCount, 4);

    // Cross-model comparison test (15-pt Stage 1 rubric)
    const resFileB = path.join(tmpDir, "results-b.json");
    const fakeResultsB = {
      ...fakeResults,
      model: "google-cloud/gemini-3.8-flash",
      tasks: fakeResults.tasks.map((t) => ({ ...t, score: Math.max(0.2, t.score - 0.12) })),
    };
    fs.writeFileSync(resFileB, JSON.stringify(fakeResultsB), "utf8");
    const cmp = generateComparisonReport({
      resultsPaths: [resFile, resFileB],
      devSetPath: useDevSetPath,
      outDir: path.join(tmpDir, "cmp"),
    });
    const cmpSvg = fs.readFileSync(cmp.svgPath, "utf8");
    const cmpMd = fs.readFileSync(cmp.mdPath, "utf8");
    assert.match(cmpSvg, /Cross-Model Generalizability Comparison/);
    assert.match(cmpMd, /gemini-3\.8-flash/);
    assert.match(cmpMd, /claude-opus-5-5/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("E2E 8: Multimodal view_image loads PNG drawing as image_url block cleanly", async () => {
  // Minimal valid 1x1 PNG bytes
  const tinyPng = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc000000301010018dd8d5b0000000049454e44ae426082",
    "hex",
  );
  let sawImageUrl = false;
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    if (turn === 1) {
      return sendSse(res, { toolCalls: [{ name: "view_image", args: { path: "/app/sheet1.png" } }] });
    }
    const imgUserMsg = body.messages.find(
      (m) => m.role === "user" && Array.isArray(m.content) && m.content.some((p) => p?.type === "image_url"),
    );
    if (imgUserMsg) {
      const part = imgUserMsg.content.find((p) => p?.type === "image_url");
      assert.match(part.image_url.url, /^data:image\/png;base64,/);
      sawImageUrl = true;
    }
    return sendSse(res, { content: "Inspected /app/sheet1.png drawing visually." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy-local-token", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const vfs = { "/app/sheet1.png": tinyPng };
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    const outcome = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 10_000);
      ws.on("open", () => {
        ws.send(JSON.stringify({
          type: "task",
          protocol: 1,
          session: "img-test",
          instruction: "Inspect /app/sheet1.png",
          workdir: "/app",
          limits: { agent_timeout_sec: 180, exec_timeout_sec: 600, max_output_bytes: 100000, max_write_bytes: 10000000 },
          mcp_servers: [],
        }));
      });
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw));
        if (m.type === "read_file") {
          const buf = vfs[m.path];
          ws.send(JSON.stringify({ type: "result", id: m.id, ok: Boolean(buf), content_b64: buf?.toString("base64") || "", size: buf?.length || 0, truncated: false }));
        } else if (m.type === "done" || m.type === "error") {
          clearTimeout(timer);
          ws.close();
          resolve(m);
        }
      });
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawImageUrl, true);
    assert.match(outcome.final_message, /sheet1\.png/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: DSH Office DAG cycle guard, complexity classifier, tri-state JSON verdict, effort ladder & node leases", async () => {
  // DAG resolution & cycle breaking
  const dag = resolveSpecialistDag([
    { id: "solver", name: "FEA Engineer", title: "Structural", deliverable: "/app/results.json", after: [] },
    { id: "reporter", name: "QA Writer", title: "Docs", deliverable: "/app/report.md", after: ["FEA Engineer", "unknown_ref", "reporter"] },
  ]);
  assert.equal(dag.length, 2);
  assert.deepEqual(dag[0].deps, []);
  assert.deepEqual(dag[1].deps, ["solver"]);

  const cyclic = resolveSpecialistDag([
    { id: "a", name: "A", deliverable: "/app/a.txt", after: ["b"] },
    { id: "b", name: "B", deliverable: "/app/b.txt", after: ["a"] },
  ]);
  assert.deepEqual(cyclic[0].deps, [], "cycle guard must break dependency cycles safely");
  assert.deepEqual(cyclic[1].deps, []);

  // Zero-token complexity classifier
  const cplx = classifyTaskComplexity("Phase 1: run FEA solver.py to compute forces. Phase 2: write report.docx and summary.xlsx.");
  assert.equal(cplx.suggestMultiSpecialist, true);
  assert.ok(cplx.detectedFormats.includes("doc"));
  assert.ok(cplx.detectedFormats.includes("sheet"));

  // Tri-state JSON verdict + undecidable reason classifier
  const vUndec = parseBlindVerdict(JSON.stringify({
    closure: "undecidable",
    comment: "Missing API key and login token for external portal",
    openIssues: ["401 unauthorized"],
  }));
  assert.equal(vUndec.closure, CLOSURE.UNDECIDABLE);
  assert.equal(vUndec.status, VERDICT.UNDECIDABLE);
  assert.equal(vUndec.undecidableReason, "need_credential");

  // Same-model reasoning effort escalation ladder
  assert.equal(nextHigherEffort("medium"), "high");
  assert.equal(nextHigherEffort("high"), "max");
  assert.equal(nextHigherEffort("max"), null);

  // Contract JSON extraction (deliverables + compiled checks + specialists)
  const contract = freezeEngineeringContract(`# Contract\n\`\`\`json\n${JSON.stringify({
    deliverables: ["/app/out.csv"],
    checks: [{ type: "required_columns", deliverable: "/app/out.csv", items: ["Member", "Ratio"] }],
    specialists: [{ id: "s1", name: "Eng1", deliverable: "/app/out.csv", after: [] }],
  })}\n\`\`\``);
  assert.deepEqual(contract.deliverables, ["/app/out.csv"]);
  assert.equal(contract.compiledChecks.length, 1);
  assert.equal(contract.specialists.length, 1);

  // Node Leases (acquire / double-claim block / expire / reap / re-acquire / release)
  const state = new DshOfficeState(null, { persistToTask: false, workdir: "/app" });
  const c1 = await state.acquireNodeLease("n1", { ttlMs: 1000, now: 10_000 });
  assert.equal(c1.acquired, true);
  const c2 = await state.acquireNodeLease("n1", { ttlMs: 1000, now: 10_500 });
  assert.equal(c2.acquired, false);
  assert.equal(c2.reason, "already_leased");
  const expired = state.reapExpiredLeases(12_000);
  assert.equal(expired.length, 1);
  const c3 = await state.acquireNodeLease("n1", { ttlMs: 1000, now: 12_100 });
  assert.equal(c3.acquired, true);
  assert.equal(c3.lease.attempt, 2);
  const rel = await state.releaseNodeLease("n1", c3.lease.leaseId, { status: "completed", now: 12_200 });
  assert.equal(rel.released, true);
});

test("E2E 9: Programmatic Fast-Reject saves 100% LLM review tokens on broken deliverable & logs disagreement", async () => {
  let verifierCalls = 0;
  let auditCalls = 0;
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/calc.py\n3. Hard Constraints: valid python syntax" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      verifierCalls += 1;
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/calc.py syntax passes and computes x = 42 cleanly.\nVERDICT: PASS",
      });
    }
    const lastText = msgText(body.messages.at(-1));
    if (lastText.includes("fast-rejected by DSH Programmatic QA")) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/calc.py", content: "x = 42\nprint(x)\n" } }],
      });
    }
    if (body.messages.at(-1).role === "tool" && lastText.includes("wrote 16 bytes")) {
      return sendSse(res, { content: "Status: done\nFixed /app/calc.py syntax error cleanly." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/calc.py", content: "x = (\n" } }],
      });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/calc.py." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2, fastReject: true },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write /app/calc.py", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          auditCalls += 1;
          const content = memFs.get("/app/calc.py")?.toString("utf8") || "";
          const broken = !content.includes("42");
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [{ path: "/app/calc.py", exists: true, kind: "file", size_bytes: content.length, sha256: "a".repeat(64), issues: broken ? ["Python syntax error"] : [] }],
              hard_failures: broken ? ["/app/calc.py: Python syntax error"] : [],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "no py", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(auditCalls, 2);
    assert.equal(verifierCalls, 1, "Round 1 fast-rejected at 0 LLM review tokens; only clean Round 2 invoked PMD LLM");
    assert.ok(logs.some((l) => l.includes("Programmatic Fast Review") && l.includes("0 LLM review tokens")));
    const ledger = JSON.parse(vfs.get(DSH_LEDGER_PATH).toString("utf8"));
    assert.equal(ledger.disagreements.length, 1, "Disagreement between worker self-report 'done' and hard failure must be logged");
    assert.ok(vfs.has(DSH_HANDOFF_PATH), "handoff.md ledger must be persisted to /tmp/.dsh-office/handoff.md");
    assert.ok(vfs.has(DSH_BLACKBOARD_PATH), "blackboard.md must be initialized in /tmp/.dsh-office/blackboard.md");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 10: Multi-Specialist DAG (solver -> reporter) + Upstream Write Sovereignty Lock (UPSTREAM_LOCKED) + Three-Segment Handoff", async () => {
  let sawUpstreamBlocked = false;
  let sawThreeSegmentHandoff = false;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/forces.json, /app/memo.md\n\`\`\`json\n${JSON.stringify({
          deliverables: ["/app/forces.json", "/app/memo.md"],
          specialists: [
            { id: "solver", name: "Structural Analyst", title: "FEA Engineer", deliverable: "/app/forces.json", task: "Compute forces into /app/forces.json", after: [] },
            { id: "reporter", name: "Technical Writer", title: "Report Engineer", deliverable: "/app/memo.md", task: "Write memo into /app/memo.md using locked /app/forces.json", after: ["solver"] },
          ],
        })}\n\`\`\``,
      });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Independently verified /app/forces.json (120.5 kips) and /app/memo.md cross-consistency.\nVERDICT: PASS",
      });
    }
    // Specialist 1: Structural Analyst
    if (sys.includes("Structural Analyst")) {
      if (body.messages.length === 2) {
        return sendSse(res, {
          toolCalls: [{ name: "write_file", args: { path: "/app/forces.json", content: JSON.stringify({ shear_kips: 120.5 }) } }],
        });
      }
      return sendSse(res, { content: "Status: done\nWrote verified shear forces to /app/forces.json." });
    }
    // Specialist 2: Technical Writer (tries to overwrite upstream locked /app/forces.json -> must be blocked!)
    if (sys.includes("Technical Writer")) {
      const userPrompt = msgText(body.messages[1]);
      if (userPrompt.includes("Upstream Three-Segment Handoff") && userPrompt.includes("Structural Analyst")) {
        sawThreeSegmentHandoff = true;
      }
      if (body.messages.length === 2) {
        return sendSse(res, {
          toolCalls: [{ name: "write_file", args: { path: "/app/forces.json", content: "{\"tampered\":true}" } }],
        });
      }
      const lastTool = msgText(body.messages.at(-1));
      if (lastTool.includes("State Sovereignty") && lastTool.includes("Structural Analyst")) {
        sawUpstreamBlocked = true;
        return sendSse(res, {
          toolCalls: [{ name: "write_file", args: { path: "/app/memo.md", content: "# Engineering Memo\nVerified shear = 120.5 kips." } }],
        });
      }
      return sendSse(res, { content: "Status: done\nWrote /app/memo.md without modifying locked upstream forces." });
    }
    return sendSse(res, { content: "Done." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1, multiSpecialist: true },
  });

  try {
    const { outcome, vfs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Compute /app/forces.json then write /app/memo.md.", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          const audited = [];
          for (const p of ["/app/forces.json", "/app/memo.md"]) {
            if (memFs.has(p)) {
              audited.push({ path: p, exists: true, kind: "file", size_bytes: memFs.get(p).length, sha256: "b".repeat(64), issues: [] });
            }
          }
          return { exit_code: 0, output: JSON.stringify({ workdir: "/app", audited, hard_failures: [] }), truncated: false, timed_out: false };
        }
        return { exit_code: 1, output: "no py", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawThreeSegmentHandoff, true, "Downstream specialist must receive Three-Segment Handoff from upstream");
    assert.equal(sawUpstreamBlocked, true, "DSH File Broker must block downstream overwrite of locked upstream deliverable");
    assert.equal(vfs.get("/app/forces.json")?.toString("utf8"), JSON.stringify({ shear_kips: 120.5 }), "Upstream deliverable must stay untampered");
    assert.match(vfs.get("/app/memo.md")?.toString("utf8") || "", /120\.5 kips/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 11: Pre-Write WAL + Automatic CAS G=1 Regression Rollback restores verified file when optimization breaks it", async () => {
  let verifierRound = 0;
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/design.py\n4. Objective: optimize weight" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      verifierRound += 1;
      if (verifierRound === 1) {
        return sendSse(res, { content: "VERDICT: REWORK\n1. [OPTIMIZATION] Try reducing beam weight while keeping syntax valid." });
      }
      return sendSse(res, {
        content: "Checks Executed:\n- Verified restored G=1 /app/design.py compiles cleanly with VALID_G1 = True.\nVERDICT: PASS",
      });
    }
    const lastText = msgText(body.messages.at(-1));
    if (lastText.includes("[OPTIMIZATION]")) {
      // Simulate worker breaking syntax during O' optimization!
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/design.py", content: "BROKEN_SYNTAX(\n" } }],
      });
    }
    if (body.messages.at(-1).role === "tool" && lastText.includes("wrote 15 bytes")) {
      return sendSse(res, { content: "Status: done\nAttempted optimization." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [{ name: "write_file", args: { path: "/app/design.py", content: "VALID_G1 = True\n" } }],
      });
    }
    return sendSse(res, { content: "Status: done\nWrote compliant G=1 baseline /app/design.py." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2, fastReject: true },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Design /app/design.py", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          const content = memFs.get("/app/design.py")?.toString("utf8") || "";
          const broken = content.includes("BROKEN_SYNTAX");
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [{ path: "/app/design.py", exists: true, kind: "file", size_bytes: content.length, sha256: "c".repeat(64), issues: broken ? ["Python syntax error"] : [] }],
              hard_failures: broken ? ["/app/design.py: Python syntax error"] : [],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "fallback to protocol CAS", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.ok(logs.some((l) => l.includes("CAS Regression Rollback")), "Must automatically trigger CAS rollback when rework breaks G=1");
    assert.equal(vfs.get("/app/design.py")?.toString("utf8"), "VALID_G1 = True\n", "Verified G=1 baseline must be restored from CAS");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: 4-Tier Progressive Compaction WITH Disk Spill preserves full outputs under /tmp/.dsh-office/tool-cache/", async () => {
  const spilled = new Map();
  const msgs = [
    { role: "system", content: "sys" },
    { role: "user", content: "task" },
    ...Array.from({ length: 8 }, (_, i) => ([
      { role: "assistant", content: "A".repeat(1200), tool_calls: [{ id: `c${i}`, type: "function", function: { name: "bash", arguments: `{"command":"run ${i}"}` } }] },
      { role: "tool", tool_call_id: `c${i}`, content: `OUT_${i}_` + "Z".repeat(5000) },
    ])).flat(),
  ];
  const res = await compactMessagesProgressiveAsync(msgs, {
    keepRecent: 6,
    charBudget: 18_000,
    spillFn: async (idx, content) => {
      const p = `${DSH_TOOL_CACHE_DIR}/step-${String(idx).padStart(3, "0")}-test.txt`;
      spilled.set(p, content);
      return p;
    },
  });
  assert.equal(res.compacted, true);
  assert.ok(res.spilledFiles.length >= 2, "Oversized tool outputs must be spilled to tool-cache");
  assert.ok(spilled.size >= 2);
  const recentTool = msgs.find((m) => m.role === "tool" && String(m.content).includes(DSH_TOOL_CACHE_DIR));
  assert.ok(recentTool, "Compacted tool output must embed exact read_file pointer to tool-cache");
});

test("Unit: Compiled Contract Machine Checks (headings, columns, keys, zip entries) compile cleanly into Python preflight", () => {
  const checks = compileContractMachineChecks([
    { type: "required_headings", deliverable: "/app/report.md", items: ["Executive Summary", "Calculations"] },
    { type: "required_columns", deliverable: "/app/bom.csv", items: ["Item", "Qty", "Cost"] },
    { type: "required_keys", deliverable: "/app/summary.json", items: ["dc_max", "feasible"] },
    { type: "min_rows", deliverable: "/app/bom.csv", minRows: 5 },
    { type: "required_zip_entries", deliverable: "/app/submission.zip", items: ["calculations.xlsx", "memo.pdf"] },
  ]);
  assert.equal(checks.length, 5);
  const py = buildMachineAuditPython(["/app/report.md", "/app/bom.csv", "/app/summary.json", "/app/submission.zip"], "/app", checks);
  assert.match(py, /required_headings/);
  assert.match(py, /required_columns/);
  assert.match(py, /required_keys/);
  assert.match(py, /required_zip_entries/);
});

test("E2E 12: Architect hitting maxTurns always gets a forced tool-free final synthesis turn (never freezes 0-char contract)", async () => {
  let archTurns = 0;
  let sawToolFreeArchitectTurn = false;
  let workerSawContract = false;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      archTurns += 1;
      const hasTools = Array.isArray(body.tools) && body.tools.length > 0;
      if (!hasTools) {
        sawToolFreeArchitectTurn = true;
        return sendSse(res, {
          content: "1. Deliverables: /app/out.txt\n3. Hard Constraints: MUST_PASS_ALL\n4. Objective: minimize cost",
        });
      }
      // Keep calling read_file until maxTurns forces wrap-up!
      return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/spec.txt" } }] });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/out.txt satisfies MUST_PASS_ALL constraint.\nVERDICT: PASS",
      });
    }
    if (msgText(body.messages[1]).includes("MUST_PASS_ALL")) {
      workerSawContract = true;
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/out.txt", content: "MUST_PASS_ALL verified" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/out.txt." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Solve /app/spec.txt -> /app/out.txt", limits: { agent_timeout_sec: 21600 } },
      files: { "/app/spec.txt": "Requirement: MUST_PASS_ALL" },
    });
    assert.equal(outcome.type, "done");
    assert.equal(archTurns, 12, "Architect should run 11 tool turns + 1 forced tool-free wrap-up turn");
    assert.equal(sawToolFreeArchitectTurn, true, "Final turn at maxTurns must strip tools so Architect emits contract");
    assert.equal(workerSawContract, true, "Worker must receive non-empty frozen contract");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: Hysteresis compaction trims bulky bash/edit_file args & caps per-round rework stage deadline", async () => {
  const msgs = [
    { role: "system", content: "sys" },
    { role: "user", content: "task" },
    {
      role: "assistant",
      content: "running script",
      tool_calls: [
        { id: "b1", type: "function", function: { name: "bash", arguments: JSON.stringify({ command: "echo start\n" + "x=1\n".repeat(1200) + "echo end" }) } },
        { id: "e1", type: "function", function: { name: "edit_file", arguments: JSON.stringify({ path: "/tmp/a.py", old_text: "a", new_text: "y=2\n".repeat(800) }) } },
      ],
    },
    { role: "tool", tool_call_id: "b1", content: "ok1" },
    { role: "tool", tool_call_id: "e1", content: "ok2" },
    ...Array.from({ length: 6 }, (_, i) => ([
      { role: "assistant", content: "work", tool_calls: [{ id: `k${i}`, type: "function", function: { name: "bash", arguments: `{"command":"echo ${i}"}` } }] },
      { role: "tool", tool_call_id: `k${i}`, content: "D".repeat(4500) },
    ])).flat(),
  ];
  const res = await compactMessagesProgressiveAsync(msgs, { keepRecent: 6, charBudget: 30_000, hysteresisRatio: 0.65 });
  assert.equal(res.compacted, true);
  assert.ok(res.afterChars <= res.beforeChars * 0.7, `expected hysteresis drop, got ${res.beforeChars}->${res.afterChars}`);
  assert.match(msgs[2].tool_calls[0].function.arguments, /historical bash command compacted/);
  assert.match(msgs[2].tool_calls[1].function.arguments, /chars edited in \/tmp\/a\.py/);

  // Rework stage deadline cap (<= 40 min even on a 6-hour task)
  const fakeSession = { budgetSec: 21600, secondsLeft: () => 18000, deadlineMs: Date.now() + 18000 * 1000 };
  const reworkEnd = computeStageDeadline(fakeSession, "rework");
  const reworkSec = (reworkEnd - Date.now()) / 1000;
  assert.ok(reworkSec <= 2410 && reworkSec >= 2300, `expected capped ~2400s rework deadline, got ${reworkSec}s`);

  // Verify workspace inventory & recursive ZIP deep audit python scripts compile cleanly
  assert.match(buildWorkspaceInventoryPython("/app"), /__DSH_INV_EOF__/);
  assert.match(buildMachineAuditPython(["/app/out.zip"], "/app"), /inner_audited/);
  assert.match(buildMachineAuditPython(["/app/plan.dxf"], "/app"), /check_dxf/);
});

test("E2E 13: Stage 0.5 Zero-Token Workspace Inventory injects manifest & visual cues into Architect and Clean-Room PMD", async () => {
  let archSawManifest = false;
  let archSawVisualCue = false;
  let workerSawMarginPolicy = false;
  let pmdSawManifest = false;
  let pmdSawCleanRoomRule = false;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    const user1 = msgText(body.messages[1]);
    if (sys.includes("Lead Engineering Architect")) {
      if (user1.includes("Zero-Token Workspace File Manifest") && user1.includes("/app/specs/S-201.pdf")) archSawManifest = true;
      if (sys.includes("Visual Assets Detected")) archSawVisualCue = true;
      return sendSse(res, { content: "1. Deliverables: /app/report.md\n3. Hard Constraints: D/C <= 1.0" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      if (user1.includes("Zero-Token Workspace Source Manifest") && user1.includes("/app/specs/S-201.pdf")) pmdSawManifest = true;
      if (sys.includes("CLEAN-ROOM RULE") && sys.includes("Gate 3")) pmdSawCleanRoomRule = true;
      return sendSse(res, { content: "Checks Executed:\n- Clean-room check passed.\nVERDICT: PASS" });
    }
    if (sys.includes("Asymmetric Safety Margin") && sys.includes("view_image")) workerSawMarginPolicy = true;
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/report.md", content: "# Report\nVerified D/C = 0.88 <= 0.90." } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/report.md." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Audit /app/specs/S-201.pdf and write /app/report.md.", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd) => {
        if (cmd.includes("__DSH_INV_EOF__")) {
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              total_files: 2,
              truncated: false,
              ext_counts: { ".pdf": 1, ".dxf": 1 },
              files: [
                { rel: "specs/S-201.pdf", abs: "/app/specs/S-201.pdf", bytes: 42000, ext: ".pdf" },
                { rel: "specs/plan.dxf", abs: "/app/specs/plan.dxf", bytes: 18000, ext: ".dxf" },
              ],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "skip", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(archSawManifest, true, "Architect must receive Stage 0.5 Workspace File Manifest");
    assert.equal(archSawVisualCue, true, "Architect must receive visual asset cue when PDF/DXF present");
    assert.equal(workerSawMarginPolicy, true, "Worker must receive Asymmetric Safety Margin & view_image guidance");
    assert.equal(pmdSawManifest, true, "PMD Verifier must receive Workspace Source Manifest for Gate 1 Corpus Audit");
    assert.equal(pmdSawCleanRoomRule, true, "PMD Verifier must enforce Clean-Room Rule & Gate 3 Safety Margin Stress Test");
    assert.ok(logs.some((l) => l.includes("Stage 0.5:") && l.includes("discovered 2")));
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: collectCandidatePaths excludes untouched pre-existing read-only input files & /tmp scripts", () => {
  const paths = collectCandidatePaths({
    touchedFiles: ["/tmp/solve.py", "/app/output/final.docx"],
    contractDeliverables: ["/app/output/final.docx"],
    contractText: "Read /app/inputs/raw_data.csv and /app/inputs/budget.xlsx, write /app/output/final.docx.",
    workerSummary: "Inspected /app/inputs/raw_data.csv and /tmp/solve.py; delivered /app/output/final.docx.",
    excludeInputPaths: ["/app/inputs/raw_data.csv", "/app/inputs/budget.xlsx"],
  });
  assert.deepEqual(paths, ["/app/output/final.docx"], "Must audit only real deliverables, never read-only inputs or /tmp scripts");
});

test("E2E 14: Transient empty reply preserves working memory (no Tier-3 amnesia) & leaked JSON tool_calls nudges cleanly", async () => {
  let workerTurn = 0;
  let sawPreservedHistoryAfterEmpty = false;
  let sawLeakedJsonNudge = false;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/out.txt" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/out.txt retains KEY_FACT_9981 cleanly.\nVERDICT: PASS",
      });
    }
    workerTurn += 1;
    if (workerTurn === 1) {
      return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/spec.txt" } }] });
    }
    if (workerTurn === 2) {
      // Simulate transient empty reply from provider
      return sendSse(res, { content: "" });
    }
    if (workerTurn === 3) {
      // Verify working memory was NOT wiped by Tier-3 fold!
      const allText = body.messages.map(msgText).join("\n");
      sawPreservedHistoryAfterEmpty = allText.includes("KEY_FACT_9981") && !allText.includes("DSH Tier-3 Context Compaction Anchor");
      // Now simulate a leaked {"tool_calls": [...]} reply!
      return sendSse(res, { content: '{"tool_calls": [{"name": "write_file", "arguments": {"path": "/app/out.txt", "content": "done"}}]}' });
    }
    if (workerTurn === 4) {
      sawLeakedJsonNudge = msgText(body.messages.at(-1)).includes("malformed/unexecuted tool call");
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/out.txt", content: "KEY_FACT_9981 verified" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/out.txt cleanly." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome, vfs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Read /app/spec.txt and write /app/out.txt", limits: { agent_timeout_sec: 21600 } },
      files: { "/app/spec.txt": "KEY_FACT_9981" },
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawPreservedHistoryAfterEmpty, true, "Single transient empty reply must NOT wipe working memory via Tier-3 fold");
    assert.equal(sawLeakedJsonNudge, true, "Leaked JSON {\"tool_calls\":...} must trigger nudge instead of exiting early");
    assert.equal(vfs.get("/app/out.txt")?.toString("utf8"), "KEY_FACT_9981 verified");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 15: Smart Multi-Specialist DAG Guard collapses artificial /tmp/ intermediate splits into 1 cohesive specialist", async () => {
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/output/submission.zip\n\`\`\`json\n${JSON.stringify({
          deliverables: ["/app/output/submission.zip"],
          specialists: [
            { id: "solver", name: "Solver", title: "FEM", deliverable: "/tmp/locked/calc.xlsx", task: "Solve", after: [] },
            { id: "packager", name: "Packager", title: "Docs", deliverable: "/app/output/submission.zip", task: "Zip", after: ["solver"] },
          ],
        })}\n\`\`\``,
      });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/output/submission.zip exists and matches frozen contract.\nVERDICT: PASS",
      });
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/output/submission.zip", content: "PK_VALID_CONTENT_1234567890" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/output/submission.zip in 1 cohesive pass." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1, multiSpecialist: true },
  });

  try {
    const { outcome, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Build /app/output/submission.zip", limits: { agent_timeout_sec: 21600 } },
    });
    assert.equal(outcome.type, "done");
    assert.ok(logs.some((l) => l.includes("specialists=1")), "Artificial /tmp/ split must collapse to 1 cohesive specialist");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: High-Retention compaction (allowTier3=false) preserves all turns & recent outputs while trimming Tier 1+2", async () => {
  const mkMsgs = () => [
    { role: "system", content: "sys" },
    { role: "user", content: "task spec" },
    ...Array.from({ length: 12 }, (_, i) => ([
      { role: "assistant", content: `Step ${i}: ` + "A".repeat(1200), tool_calls: [{ id: `t${i}`, type: "function", function: { name: "bash", arguments: `{"command":"echo ${i}"}` } }] },
      { role: "tool", tool_call_id: `t${i}`, content: `OUTPUT_${i}_` + "Z".repeat(5000) },
    ])).flat(),
  ];

  // With allowTier3=false: Tier 1+2 trim old messages, NO Tier-3 fold, and recent messages stay intact (no Tier-4 truncation)!
  const m1 = mkMsgs();
  const r1 = await compactMessagesProgressiveAsync(m1, { keepRecent: 6, charBudget: 25_000, hysteresisRatio: 0.72, allowTier3: false });
  assert.equal(r1.compacted, true);
  assert.equal(r1.tiersApplied.includes(3), false, "allowTier3=false must NEVER fold turns via Tier 3");
  assert.equal(r1.tiersApplied.includes(4), false, "allowTier3=false must NOT chop recent tool results via Tier 4");
  assert.equal(m1.length, 26, "message count must be preserved when Tier 3 is disabled");
  assert.ok(m1.at(-1).content.length > 5000, "most recent tool output must remain 100% intact");

  // With allowTier3=true under high pressure: Tier 3 folds early turns cleanly while still protecting last 4 messages from Tier 4!
  const m2 = mkMsgs();
  const r2 = await compactMessagesProgressiveAsync(m2, { keepRecent: 6, charBudget: 18_000, hysteresisRatio: 0.65, allowTier3: true });
  assert.equal(r2.tiersApplied.includes(3), true, "allowTier3=true should fold early turns under extreme pressure");
  assert.ok(m2.at(-1).content.length > 5000, "most recent tool output must stay intact when !forceHard");
});

test("E2E 16: Missing-deliverable rework injects Direct-Build Mode & Rework Update Checkpoint catches stale deliverables", async () => {
  let sawDirectBuildBanner = false;
  let workerPass = 0;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/out/memo.docx\n\`\`\`json\n{"deliverables": ["/app/out/memo.docx"]}\n\`\`\``,
      });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, { content: "Checks Executed:\n- Verified /app/out/memo.docx.\nVERDICT: PASS" });
    }
    const allUserText = body.messages.filter((m) => m.role === "user").map(msgText).join("\n");
    if (allUserText.includes("[DSH DIRECT BUILD MODE")) {
      sawDirectBuildBanner = true;
      const alreadyWrote = body.messages.some((m) => m.role === "tool" && msgText(m).includes("wrote "));
      if (!alreadyWrote) {
        return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/out/memo.docx", content: "VALID_DOCX_REBUILT" } }] });
      }
      return sendSse(res, { content: "Status: done\nRebuilt /app/out/memo.docx via Direct-Build Mode." });
    }
    workerPass += 1;
    // Initial worker fails to write deliverable -> triggers Fast-Reject + Direct-Build Mode rework!
    return sendSse(res, { content: "Status: partial\nFinished reading docs but did not write file yet." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2 },
  });

  try {
    let auditRound = 0;
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write /app/out/memo.docx", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          auditRound += 1;
          const exists = memFs.has("/app/out/memo.docx");
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: exists
                ? [{ path: "/app/out/memo.docx", exists: true, kind: "file", size_bytes: 18, issues: [] }]
                : [{ path: "/app/out/memo.docx", exists: false, kind: "missing", size_bytes: 0, issues: ["File does not exist"] }],
              hard_failures: exists ? [] : ["/app/out/memo.docx: File does not exist"],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 0, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(workerPass, 1);
    assert.equal(sawDirectBuildBanner, true, "Missing-deliverable rework must inject [DSH DIRECT BUILD MODE]");
    assert.equal(auditRound, 2);
    assert.equal(vfs.get("/app/out/memo.docx")?.toString("utf8"), "VALID_DOCX_REBUILT");
    assert.ok(logs.some((l) => l.includes("directBuild=true")));
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 17: Single-Turn Batch Guard spills oversized parallel read_file burst (>64k chars) & Architect fallback extracts deliverables", async () => {
  // Unit check: freezeEngineeringContract fallback extracts Section 1 deliverable path even without Section 6 JSON
  const proseContract = freezeEngineeringContract("1. Deliverables Manifest:\n- `/filesystem/electrical__lv_cable_sizing__blind/output/submission.zip`\n2. Source Inventory:\n- /filesystem/other/spec.pdf");
  assert.deepEqual(proseContract.deliverables, ["/filesystem/electrical__lv_cable_sizing__blind/output/submission.zip"]);

  let sawBatchGuardNotice = false;
  let workerTurn = 0;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/out.txt" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/out.txt contains BATCH_GUARD_OK cleanly.\nVERDICT: PASS",
      });
    }
    workerTurn += 1;
    if (workerTurn === 1) {
      // Simulate 6 parallel huge read_file calls (6 * 14,000 = 84,000 chars > 64,000 cap!)
      return sendSse(res, {
        toolCalls: [1, 2, 3, 4, 5, 6].map((n) => ({ name: "read_file", args: { path: `/app/doc_${n}.txt` } })),
      });
    }
    if (workerTurn === 2) {
      const toolMsgs = body.messages.filter((m) => m.role === "tool").map(msgText);
      const totalToolLen = toolMsgs.reduce((a, b) => a + b.length, 0);
      sawBatchGuardNotice = toolMsgs.some((t) => t.includes("DSH Batch Guard")) && totalToolLen < 70_000;
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/out.txt", content: "BATCH_GUARD_OK" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/out.txt." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const files = {};
    for (let n = 1; n <= 6; n += 1) files[`/app/doc_${n}.txt`] = `DOC_${n}_START\n` + "Q".repeat(14_000) + `\nDOC_${n}_END`;
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Read /app/doc_1..6.txt and write /app/out.txt", limits: { agent_timeout_sec: 21600 } },
      files,
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawBatchGuardNotice, true, "Parallel read_file burst (>64k chars) must be trimmed/spilled by DSH Batch Guard");
    assert.ok(logs.some((l) => l.includes("DSH Batch Guard trimmed 6/6")));
    assert.equal(vfs.get("/app/out.txt")?.toString("utf8"), "BATCH_GUARD_OK");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("Unit: v0.9.0 Cross-Model adaptive context profiles, task archetype detector, MCP read/write classifier & Final-Message Guard", () => {
  // Adaptive context profiles across model families
  const gem = resolveModelContextProfile("google-cloud/gemini-4-neon", { COMPACT_AT_TOKENS: "auto", TIER3_AT_TOKENS: "auto" });
  assert.equal(gem.contextWindow, 1_000_000);
  assert.equal(gem.compactAt, 420_000);
  assert.equal(gem.tier3At, 650_000);

  const claude = resolveModelContextProfile("google-cloud/claude-opus-5-5", { COMPACT_AT_TOKENS: "auto" });
  assert.equal(claude.contextWindow, 200_000);
  assert.equal(claude.compactAt, 115_000);
  assert.equal(claude.tier3At, 155_000);

  const custom = resolveModelContextProfile("gemini-4-neon", { COMPACT_AT_TOKENS: "90000", TIER3_AT_TOKENS: "150000" });
  assert.equal(custom.compactAt, 90_000);
  assert.equal(custom.tier3At, 150_000);

  // Task archetype detection
  const spatial = classifyTaskArchetype({ instruction: "Write clash-free 3D MEP routing in output/solution.py", workspaceInv: { extCounts: { ".ifc": 1 } }, hasMcp: false });
  assert.equal(spatial.isSpatial3D, true);

  const memo = classifyTaskArchetype({ instruction: "Write validation memo for E119 test; nothing else on it needs changing.", workspaceInv: { extCounts: { ".pdf": 3 } }, hasMcp: true });
  assert.equal(memo.isRubricOrMemo, true);
  assert.equal(memo.hasMcp, true);

  // MCP read-only vs mutating classifier
  assert.equal(isReadOnlyMcpTool("list_messages"), true);
  assert.equal(isReadOnlyMcpTool("search_emails"), true);
  assert.equal(isMutatingMcpTool("send_email"), true);
  assert.equal(isMutatingMcpTool("delete_event"), true);
  assert.equal(isMutatingMcpTool("list_messages"), false);

  // Final-Message Completeness Guard
  const richPrev = "Executive Memo: " + "Detailed validated engineering findings and dispositions. ".repeat(30);
  const tersePatch = "Status: done\nFixed defects 1 and 2.";
  const merged = mergeFinalSummary(richPrev, tersePatch);
  assert.match(merged, /Executive Memo:/);
  assert.match(merged, /Post-Audit Updates & Final Verified Disposition/);
  assert.match(merged, /Fixed defects 1 and 2/);

  const fullReplacement = "Status: done\n" + "Complete self-contained updated executive validation memo covering all items.".repeat(15);
  assert.equal(mergeFinalSummary(richPrev, fullReplacement), fullReplacement);

  // Verify v0.9.0 Machine Preflight script includes baseline mutation diff, IFC IfcProduct check & Python AST check
  const pyScript = buildMachineAuditPython(["/app/output/solution.py"], "/app", [], [{ abs: "/app/inputs/spec.pdf", bytes: 1000, mtime_ns: 12345 }]);
  assert.match(pyScript, /modified_inputs/);
  assert.match(pyScript, /IfcProduct/);
  assert.match(pyScript, /ast\.parse/);
});

test("E2E 18: Stage 0.5 MCP World Discovery Map + Read-Only MCP Broker blocks mutating MCP calls during Architect & PMD", async () => {
  let archSawMcpMap = false;
  let archBlockedSend = false;
  let pmdSawMcpMap = false;
  let mailSendCalls = 0;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    const user1 = msgText(body.messages[1]);
    if (sys.includes("Lead Engineering Architect")) {
      if (user1.includes("Zero-Token MCP World Discovery Map") && user1.includes("list_messages")) archSawMcpMap = true;
      if (body.messages.length === 2) {
        // Architect tries both read-only list_messages AND forbidden mutating send_email
        return sendSse(res, {
          toolCalls: [
            { name: "mail__list_messages", args: {} },
            { name: "mail__send_email", args: { to: "boss@example.com", body: "oops" } },
          ],
        });
      }
      const allTools = body.messages.filter((m) => m.role === "tool").map(msgText).join("\n");
      if (allTools.includes("[DSH MCP Broker]") && allTools.includes("blocked during read-only stage")) archBlockedSend = true;
      return sendSse(res, { content: "1. Deliverables: /app/output/memo.md" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      if (user1.includes("Zero-Token MCP World Discovery Map")) pmdSawMcpMap = true;
      return sendSse(res, { content: "Checks Executed:\n- Verified MCP & memo.\nVERDICT: PASS" });
    }
    // Worker writes memo AND invokes mail__send_email legitimately
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [
          { name: "write_file", args: { path: "/app/output/memo.md", content: "# Memo\nReviewed inbox amendment." } },
          { name: "mail__send_email", args: { to: "client@example.com", body: "Final memo ready." } },
        ],
      });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/output/memo.md and sent reply." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: {
        instruction: "Check mail inbox and write /app/output/memo.md then reply by email.",
        limits: { agent_timeout_sec: 21600 },
        mcp_servers: [{ name: "mail", url: "http://127.0.0.1:8000/mcp" }],
      },
      onHttp: (req) => {
        const rpc = JSON.parse(Buffer.from(req.body_b64 || "", "base64").toString("utf8") || "{}");
        const replyJson = (obj, status = 200) => ({
          ok: true,
          status,
          headers: { "Content-Type": "application/json" },
          body_b64: Buffer.from(JSON.stringify(obj), "utf8").toString("base64"),
          truncated: false,
        });
        if (rpc.method === "initialize") return replyJson({ jsonrpc: "2.0", id: rpc.id, result: { protocolVersion: "2025-06-18" } });
        if (rpc.method === "notifications/initialized") return { ok: true, status: 202, headers: {}, body_b64: "", truncated: false };
        if (rpc.method === "tools/list") {
          return replyJson({
            jsonrpc: "2.0",
            id: rpc.id,
            result: {
              tools: [
                { name: "list_messages", description: "List inbox emails", inputSchema: { type: "object", properties: {} } },
                { name: "send_email", description: "Send an email", inputSchema: { type: "object", properties: { to: { type: "string" }, body: { type: "string" } } } },
              ],
            },
          });
        }
        if (rpc.method === "tools/call") {
          if (rpc.params.name === "send_email") mailSendCalls += 1;
          return replyJson({ jsonrpc: "2.0", id: rpc.id, result: { content: [{ type: "text", text: "ok" }] } });
        }
        return replyJson({ jsonrpc: "2.0", id: rpc.id, result: {} });
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(archSawMcpMap, true, "Architect must receive Stage 0.5 MCP World Discovery Map");
    assert.equal(archBlockedSend, true, "Read-only MCP Broker must block mutating mail__send_email during Architect");
    assert.equal(pmdSawMcpMap, true, "PMD Verifier must receive Stage 0.5 MCP World Discovery Map");
    assert.equal(mailSendCalls, 1, "Only Worker (not Architect) should execute mutating send_email");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 19: PMD Gate 5 Provenance Audit + Final-Message Guard preserves rich executive summary when rework is terse", async () => {
  let pmdSawGate5 = false;
  let pmdRound = 0;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/output/validation_memo.md" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      pmdRound += 1;
      if (sys.includes("Gate 5 — Evidence Provenance Honesty") && sys.includes("Missing-Evidence Honesty")) pmdSawGate5 = true;
      if (pmdRound === 1) {
        return sendSse(res, { content: "VERDICT: REWORK\n1. [PROVENANCE/SCOPE] Explicitly state Run ID is absent from file server." });
      }
      return sendSse(res, { content: "Checks Executed:\n- Gate 5 provenance & scope verified.\nVERDICT: PASS" });
    }
    const lastText = msgText(body.messages.at(-1));
    if (lastText.includes("Independent PMD Blind Audit Rejected")) {
      return sendSse(res, { toolCalls: [{ name: "edit_file", args: { path: "/app/output/validation_memo.md", old_text: "draft", new_text: "Run ID is absent from file server." } }] });
    }
    if (body.messages.at(-1)?.role === "tool" && lastText.includes("edited /app/output/validation_memo.md")) {
      // Simulate a terse rework patch reply — Final-Message Guard must preserve the rich executive summary!
      return sendSse(res, { content: "Status: done\nUpdated memo to state Run ID is absent." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/output/validation_memo.md", content: "# Validation Memo\ndraft" } }] });
    }
    return sendSse(res, {
      content: "Status: done\n## Complete Executive Validation Findings\n" + "Detailed verified numbers, thermal lag +13 min, uncertainty bounds, and scope disposition. ".repeat(20),
    });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2 },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write validation memo at /app/output/validation_memo.md", limits: { agent_timeout_sec: 21600 } },
    });
    assert.equal(outcome.type, "done");
    assert.equal(pmdSawGate5, true, "PMD Verifier must enforce Gate 5 Provenance/Anti-Overclaiming audit");
    assert.match(outcome.final_message, /Complete Executive Validation Findings/, "Final-Message Guard must preserve rich executive findings");
    assert.match(outcome.final_message, /Post-Audit Updates & Final Verified Disposition/);
    assert.match(outcome.final_message, /Run ID is absent/);
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("E2E 20: Machine Preflight reports PRE-EXISTING SOURCE FILE MUTATIONS & auto-audits newly created workspace files to PMD", async () => {
  let pmdSawMutationWarning = false;
  let pmdSawNewFile = false;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    const user1 = msgText(body.messages[1]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: "1. Deliverables: /app/output/final_memo.md" });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      if (user1.includes("PRE-EXISTING SOURCE FILE MUTATIONS") && user1.includes("[MODIFIED INPUT] /app/specs/original.pdf")) pmdSawMutationWarning = true;
      if (user1.includes("Newly Created Workspace Files") && user1.includes("/app/output/extra_memo.docx")) pmdSawNewFile = true;
      return sendSse(res, { content: "Checks Executed:\n- Audited source mutations & newly created files.\nVERDICT: PASS" });
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/output/final_memo.md", content: "# Final Memo\nVerified." } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered memo." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Write /app/output/final_memo.md; do not modify existing server files.", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd) => {
        if (cmd.includes("__DSH_INV_EOF__")) {
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              total_files: 1,
              truncated: false,
              ext_counts: { ".pdf": 1 },
              files: [{ rel: "specs/original.pdf", abs: "/app/specs/original.pdf", bytes: 5000, mtime_ns: 1000, ext: ".pdf" }],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [
                { path: "/app/output/final_memo.md", exists: true, kind: "file", size_bytes: 24, issues: [] },
                { path: "/app/output/extra_memo.docx", exists: true, kind: "file", size_bytes: 12000, issues: [] },
              ],
              hard_failures: [],
              new_files: ["/app/output/final_memo.md", "/app/output/extra_memo.docx"],
              modified_inputs: [{ path: "/app/specs/original.pdf", old_bytes: 5000, new_bytes: 5120 }],
              deleted_inputs: [],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 0, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(pmdSawMutationWarning, true, "PMD must receive PRE-EXISTING SOURCE FILE MUTATIONS warning");
    assert.equal(pmdSawNewFile, true, "PMD must receive auto-discovered newly created workspace files");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("v0.9.1 McpServerClient follows HTTP 307 Temporary Redirect (/mcp/ -> /mcp) cleanly", async () => {
  const seenUrls = [];
  const fakeSession = {
    http: async ({ url, body }) => {
      seenUrls.push(url);
      if (url.endsWith("/mcp/")) {
        return {
          status: 307,
          headers: { location: "http://127.0.0.1:8000/mcp" },
          body: Buffer.from(""),
          truncated: false,
        };
      }
      const parsed = JSON.parse(body);
      if (parsed.method === "initialize") {
        return {
          status: 200,
          headers: { "mcp-session-id": "sess-307" },
          body: Buffer.from(JSON.stringify({ jsonrpc: "2.0", id: parsed.id, result: { protocolVersion: "2025-06-18" } })),
          truncated: false,
        };
      }
      if (parsed.method === "notifications/initialized") {
        return { status: 202, headers: {}, body: Buffer.from(""), truncated: false };
      }
      if (parsed.method === "tools/list") {
        return {
          status: 200,
          headers: {},
          body: Buffer.from(JSON.stringify({
            jsonrpc: "2.0",
            id: parsed.id,
            result: { tools: [{ name: "list_mails", description: "List emails", inputSchema: { type: "object", properties: {} } }] },
          })),
          truncated: false,
        };
      }
      return { status: 404, headers: {}, body: Buffer.from("unknown"), truncated: false };
    },
  };
  const client = new McpServerClient(fakeSession, { name: "apps", url: "http://127.0.0.1:8000/mcp/" });
  const tools = await client.connect();
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, "list_mails");
  assert.equal(client.url, "http://127.0.0.1:8000/mcp", "307 redirect should update client URL so subsequent calls skip redirect");
  assert.equal(seenUrls[0], "http://127.0.0.1:8000/mcp/");
  assert.equal(seenUrls[1], "http://127.0.0.1:8000/mcp");
  assert.equal(seenUrls.filter((u) => u.endsWith("/mcp/")).length, 1, "Only the first call should hit /mcp/ before updating URL");
});

test("v0.9.1 buildMachineAuditPython embeds zero-token IFC BVH solid-collision & wall flush-touch audit", () => {
  const script = buildMachineAuditPython(["/app/output/model.ifc"], "/app", [], []);
  assert.match(script, /ifcopenshell\.geom\.tree\(\)/);
  assert.match(script, /clash_collision_many\(geom_prods, geom_prods, allow_touching=False\)/);
  assert.match(script, /bvh_hard_clashes/);
  assert.match(script, /bvh_wall_flush_touches/);
});

// ============================================================================
// v1.0.0 Tests — DSH Office v1.9.3 Full Parity & Universal PLE Failure Fixes
// ============================================================================

test("v1.0.0 Unit: Strict Blind-Verdict Evidence Gate rejects bare PASS, blank-evidence JSON & non-empty openIssues JSON", () => {
  // Bare PASS and bare VERDICT: PASS without concrete evidence must demote to REWORK
  for (const raw of ["PASS", "VERDICT: PASS", "VERDICT: PASS\nLooks good."]) {
    const v = parseBlindVerdict(raw);
    assert.equal(v.status, VERDICT.REWORK, `expected REWORK for ${JSON.stringify(raw)}`);
    assert.equal(v.closure, CLOSURE.UNCLOSED);
    assert.equal(v.claimedPass, true);
    assert.equal(v.evidenceDemoted, true);
  }

  // JSON closed with blank evidence -> demoted to REWORK
  const blankEv = parseBlindVerdict(JSON.stringify({ closure: "closed", pass: true, evidence: "   ", openIssues: [] }));
  assert.equal(blankEv.status, VERDICT.REWORK);
  assert.equal(blankEv.closure, CLOSURE.UNCLOSED);
  assert.equal(blankEv.evidenceDemoted, true);

  // JSON closed with non-empty openIssues -> demoted to REWORK
  const openIss = parseBlindVerdict(JSON.stringify({
    closure: "closed",
    pass: true,
    evidence: "Verified /app/report.md",
    openIssues: ["Missing tie-down calculation on Line C"],
  }));
  assert.equal(openIss.status, VERDICT.REWORK);
  assert.equal(openIss.closure, CLOSURE.UNCLOSED);
  assert.equal(openIss.evidenceDemoted, true);

  // JSON closed with pass=false -> demoted to REWORK
  const contra = parseBlindVerdict(JSON.stringify({
    closure: "closed",
    pass: false,
    evidence: "Checked /app/report.md",
    openIssues: [],
  }));
  assert.equal(contra.status, VERDICT.REWORK);
  assert.equal(contra.evidenceDemoted, true);

  // Valid JSON closed with concrete evidence & empty openIssues -> PASS
  const validJson = parseBlindVerdict(JSON.stringify({
    closure: "closed",
    pass: true,
    evidence: "Independently recomputed /app/out.xlsx: max D/C = 0.84 <= 0.90",
    openIssues: [],
  }));
  assert.equal(validJson.status, VERDICT.PASS);
  assert.equal(validJson.closure, CLOSURE.CLOSED);
  assert.equal(validJson.evidenceDemoted, false);

  // Valid text PASS with Checks Executed: -> PASS
  const validText = parseBlindVerdict("Checks Executed:\n- Recomputed /app/out.xlsx D/C=0.84.\nVERDICT: PASS");
  assert.equal(validText.status, VERDICT.PASS);
  assert.equal(validText.closure, CLOSURE.CLOSED);

  // enforceMachineHardGate still attributes overriddenPass=true even when raw LLM verdict was bare PASS
  const overridden = enforceMachineHardGate(parseBlindVerdict("PASS"), {
    hardFailures: ["/app/calc.py: Python syntax error"],
  });
  assert.equal(overridden.status, VERDICT.REWORK);
  assert.equal(overridden.overriddenPass, true);
  assert.equal(overridden.hardBlocked, true);
});

test("v1.0.0 Unit: resolveSpecialistDag serializes duplicate deliverables, surgically breaks cycles & collapseArtificialSpecialistSplits merges tasks", () => {
  // Duplicate deliverable across two parallel nodes must be serialized (s2 waits for s1)
  const dupDag = resolveSpecialistDag([
    { id: "s1", name: "Analyst", deliverable: "/app/output/model.xlsx", task: "Build base workbook", after: [] },
    { id: "s2", name: "Refiner", deliverable: "/app/output/model.xlsx", task: "Add sensitivity tab", after: [] },
  ]);
  assert.equal(dupDag.length, 2);
  assert.deepEqual(dupDag[0].deps, []);
  assert.deepEqual(dupDag[1].deps, ["s1"], "duplicate deliverable writers must be serialized to prevent concurrent clobber");

  // Overlapping secondary deliverable gets deduplicated while preserving distinct primary deliverable
  const overlapSec = resolveSpecialistDag([
    { id: "a", name: "A", deliverables: ["/app/calc.xlsx"], after: [] },
    { id: "b", name: "B", deliverables: ["/app/report.md", "/app/calc.xlsx"], after: [] },
  ]);
  assert.deepEqual(overlapSec[1].deliverables, ["/app/report.md"]);
  assert.ok(overlapSec[1].deps.includes("a"));

  // Surgical cycle breaking: a <-> b cycle is broken while valid non-cyclic edge c -> b is PRESERVED!
  const partialCycle = resolveSpecialistDag([
    { id: "a", name: "A", deliverable: "/app/a.txt", after: ["b"] },
    { id: "b", name: "B", deliverable: "/app/b.txt", after: ["a"] },
    { id: "c", name: "C", deliverable: "/app/c.txt", after: ["b"] },
  ]);
  assert.deepEqual(partialCycle[0].deps, []);
  assert.deepEqual(partialCycle[1].deps, []);
  assert.deepEqual(partialCycle[2].deps, ["b"], "valid non-cyclic downstream dep must be preserved when breaking cyclic SCC");

  // collapseArtificialSpecialistSplits merges task descriptions when collapsing /tmp/ splits
  const collapsed = collapseArtificialSpecialistSplits(
    [
      { id: "s1", name: "Solver", title: "FEA", deliverable: "/tmp/stage/forces.json", task: "Run finite-element solver", deliverables: ["/tmp/stage/forces.json"] },
      { id: "s2", name: "Packager", title: "Docs", deliverable: "/app/output/submission.zip", task: "Package final zip archive", deliverables: ["/app/output/submission.zip"] },
    ],
    { workdir: "/app", contractDeliverables: ["/app/output/submission.zip"], multiSpecialistEnabled: true },
  );
  assert.equal(collapsed.length, 1);
  assert.match(collapsed[0].task, /Run finite-element solver/);
  assert.match(collapsed[0].task, /Package final zip archive/);
});

test("v1.0.0 Unit: classifyTaskComplexity disambiguates read-only input filenames from requested output deliverables", () => {
  const singleOut = classifyTaskComplexity(
    "Read boring_log.pdf, site_plan.dxf, and load_table.xlsx and write /app/output/memo.md.",
  );
  assert.deepEqual(singleOut.detectedFiles, ["memo.md"], "input files after 'Read' must NOT be treated as deliverables");
  assert.equal(singleOut.suggestMultiSpecialist, false);

  const transformSingle = classifyTaskComplexity("Convert raw_input.csv into final_schedule.xlsx.");
  assert.deepEqual(transformSingle.detectedFiles, ["final_schedule.xlsx"]);
  assert.equal(transformSingle.suggestMultiSpecialist, false);

  const trueMulti = classifyTaskComplexity(
    "From /app/inputs/raw_data.csv and spec.pdf, generate /app/output/calc.xlsx and /app/output/report.docx.",
  );
  assert.deepEqual(trueMulti.detectedFiles, ["calc.xlsx", "report.docx"]);
  assert.equal(trueMulti.suggestMultiSpecialist, true);
});

test("v1.0.0 Unit: expanded CREDENTIAL_RE, brokerWriteFile expectedHash ESTALE lock & recordNodeCheckpoint superseded SHA-256 guard", async () => {
  // Expanded CREDENTIAL_RE blocks secrets/keys/env/ssh/aws
  for (const secretPath of [
    "/app/.env",
    "/app/.env.production",
    "/app/local.env",
    "/app/.ssh/id_rsa",
    "/app/.aws/credentials",
    "/app/certs/server.pem",
    "/app/private.key",
    "/app/.npmrc",
    "/app/.git-credentials",
  ]) {
    assert.equal(CREDENTIAL_RE.test(secretPath), true, `expected CREDENTIAL_RE to block ${secretPath}`);
  }
  assert.equal(CREDENTIAL_RE.test("/app/output/report.md"), false);

  // Mock session for brokerWriteFile expectedHash & recordNodeCheckpoint superseded checks
  const memFs = new Map([["/app/output/calc.txt", Buffer.from("v1_content", "utf8")]]);
  const fakeSession = {
    id: "unit-state",
    workdir: "/app",
    abort: new AbortController(),
    readFile: async (p) => {
      if (!memFs.has(p)) throw new Error(`ENOENT: ${p}`);
      const bytes = memFs.get(p);
      return { bytes, size: bytes.length, truncated: false };
    },
    writeFile: async (p, content, append = false) => {
      const chunk = Buffer.isBuffer(content) ? content : Buffer.from(String(content), "utf8");
      const next = append && memFs.has(p) ? Buffer.concat([memFs.get(p), chunk]) : chunk;
      memFs.set(p, next);
      return next.length;
    },
  };
  const dsh = new DshOfficeState(fakeSession, { persistToTask: true });
  await dsh.initProjectLedger({
    title: "Unit",
    goal: "Check ESTALE & superseded",
    specialists: [{ id: "spec_1", name: "Eng", title: "PE", deliverable: "/app/output/calc.txt", deps: [] }],
  });

  const v1Hash = sha256Buf(Buffer.from("v1_content", "utf8"));
  // Stale expectedHash must be rejected with ESTALE without mutating file
  const staleRes = await dsh.brokerWriteFile({
    filePath: "/app/output/calc.txt",
    content: "should_not_write",
    expectedHash: "0".repeat(64),
  });
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.code, "ESTALE");
  assert.equal(staleRes.actualHash, v1Hash);
  assert.equal(memFs.get("/app/output/calc.txt").toString("utf8"), "v1_content");
  assert.ok(dsh.audit.some((a) => a.kind === "stale_write_rejected" && a.code === "ESTALE"));

  // Matching expectedHash succeeds and returns new sha256
  const okRes = await dsh.brokerWriteFile({
    filePath: "/app/output/calc.txt",
    content: "v2_content",
    expectedHash: v1Hash,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.sha256, sha256Buf(Buffer.from("v2_content", "utf8")));

  // recordNodeCheckpoint anti-stale superseded check: expectedSha !== postReviewSha256 forces unclosed + not locked
  const rec = await dsh.recordNodeCheckpoint({
    id: "spec_1",
    name: "Eng",
    title: "PE",
    deliverable: "/app/output/calc.txt",
    round: 1,
    closure: CLOSURE.CLOSED,
    approved: true,
    deliverableSha256: v1Hash,
    postReviewSha256: okRes.sha256,
    reviewEvidence: "Verified v1",
  });
  assert.equal(rec.state.superseded, true);
  assert.equal(rec.state.closure, CLOSURE.UNCLOSED);
  assert.equal(rec.state.approved, false);
  assert.equal(Object.keys(dsh.getLockedFiles()).length, 0, "superseded deliverable must NOT be locked");
  assert.match(dsh.renderHandoffMarkdown(), /\[SUPERSEDED\]/);
});

test("v1.0.0 Unit: engineering-checks compiles xlsx_cell & cross_file_total, surfaces warnings/evidence, and supports spill-backed Stage 0.5 inventory", async () => {
  const checks = compileContractMachineChecks([
    { type: "xlsx_cell", deliverable: "/app/quote.xlsx", sheet: "Summary", cell: "C10", expected: 12500, tolerance: 0.01 },
    { type: "cross_file_total", files: ["/app/quote.xlsx", "/app/memo.docx"], expected: 12500, tolerance: 1.0 },
  ]);
  assert.equal(checks.length, 2);
  assert.equal(checks[0].kind, "xlsx_cell");
  assert.equal(checks[0].cell, "C10");
  assert.equal(checks[1].kind, "cross_file_total");

  const auditPy = buildMachineAuditPython(["/app/quote.xlsx", "/app/package.zip", "/app/spec.md", "/app/register.csv"], "/app", checks, []);
  assert.match(auditPy, /audit_delivery_set/);
  assert.match(auditPy, /check_pptx/);
  assert.match(auditPy, /check_ooxml_package/);
  assert.match(auditPy, /reference_hygiene/);
  assert.match(auditPy, /register_audit/);
  assert.match(auditPy, /xlsx_cell/);
  assert.match(auditPy, /cross_file_total/);

  const invPy = buildWorkspaceInventoryPython("/app");
  assert.match(invPy, /source-inventory\.json/);
  assert.match(invPy, /50000/);

  // runMachineDeliverableAudit forwards structured warnings & evidence
  const mockSession = {
    workdir: "/app",
    exec: async (cmd) => {
      if (cmd.includes("__DSH_AUDIT_EOF__")) {
        return {
          exit_code: 0,
          output: JSON.stringify({
            workdir: "/app",
            audited: [{ path: "/app/quote.xlsx", exists: true, kind: "file", size_bytes: 4096, sha256: "d".repeat(64), issues: [] }],
            hard_failures: [],
            warnings: ["quote.xlsx: Summary!D12 not recalculated (unsupported function VLOOKUP)"],
            evidence: [{ kind: "quote_total", file: "/app/quote.xlsx", location: "Summary!C10", expected: 12500, actual: 12500, pass: true, detail: "SUM = 12500" }],
          }),
          truncated: false,
          timed_out: false,
        };
      }
      if (cmd.includes("__DSH_INV_EOF__")) {
        return {
          exit_code: 0,
          output: JSON.stringify({
            workdir: "/app",
            total_files: 210,
            truncated: false,
            budget_exceeded: false,
            spilled_to: "/tmp/.dsh-office/tool-cache/source-inventory.json",
            ext_counts: { ".pdf": 210 },
            files: Array.from({ length: 165 }, (_, i) => ({ rel: `doc_${i}.pdf`, abs: `/app/doc_${i}.pdf`, bytes: 1024, ext: ".pdf" })),
          }),
          truncated: false,
          timed_out: false,
        };
      }
      return { exit_code: 0, output: "", truncated: false, timed_out: false };
    },
  };

  const auditRes = await runMachineDeliverableAudit(mockSession, { contractDeliverables: ["/app/quote.xlsx"], compiledChecks: checks });
  assert.equal(auditRes.ran, true);
  assert.equal(auditRes.warnings.length, 1);
  assert.match(auditRes.warnings[0], /VLOOKUP/);
  assert.equal(auditRes.evidence.length, 1);
  assert.equal(auditRes.evidence[0].location, "Summary!C10");

  const invRes = await runWorkspaceInventoryScan(mockSession);
  assert.equal(invRes.ran, true);
  assert.equal(invRes.totalFiles, 210);
  assert.equal(invRes.spilledTo, "/tmp/.dsh-office/tool-cache/source-inventory.json");
  assert.match(invRes.reportText, /source-inventory\.json/);

  // On Linux/WSL environments with real python3 installed, verify the generated Python scripts compile & execute live
  const pyProbe = spawnSync("python3", ["-c", "import sys; print(sys.version_info[0])"], { encoding: "utf8", timeout: 3000 });
  if (pyProbe.status === 0 && String(pyProbe.stdout || "").trim() === "3") {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-py-check-"));
    try {
      const specMd = path.join(tmpDir, "spec.md");
      fs.writeFileSync(specMd, "# Spec\n\n## References\n- ASCE 7-22\n- ACI 318-19\n\n## Body\nOnly ASCE 7-22 is cited here. Total: $500.00\n", "utf8");
      const regCsv = path.join(tmpDir, "constraint_register.csv");
      fs.writeFileSync(regCsv, "id,category,citation,status\nR1,Strength,ASCE 7-22,Pass\nR2,Drift,,Pass\n", "utf8");
      const livePy = buildMachineAuditPython([specMd, regCsv], tmpDir, [], []);
      const pyCode = livePy.replace(/^python3 - <<'__DSH_AUDIT_EOF__'\n/, "").replace(/\n__DSH_AUDIT_EOF__$/, "");
      const execRes = spawnSync("python3", ["-"], { input: pyCode, encoding: "utf8", timeout: 10_000 });
      assert.equal(execRes.status, 0, `live audit python failed: ${execRes.stderr || execRes.error}`);
      const parsed = JSON.parse(execRes.stdout);
      assert.ok(Array.isArray(parsed.warnings) && parsed.warnings.length >= 1, "live linter must flag uncited reference / empty register citation");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test("v1.0.0 E2E: True-Disk Pace Controller is NOT fooled by stray /app/notes.txt write + probeDeliverableSignature detects same-size edits", async () => {
  // Unit check: probeDeliverableSignature includes content sha256 so same-size edits produce different signatures
  let fileContent = "AAAA";
  const sigSession = {
    exec: async () => ({ exit_code: 1, output: "" }),
    readFile: async () => ({ bytes: Buffer.from(fileContent, "utf8"), size: fileContent.length, truncated: false }),
  };
  const sig1 = await probeDeliverableSignature(sigSession, ["/app/output/final.zip"]);
  fileContent = "BBBB";
  const sig2 = await probeDeliverableSignature(sigSession, ["/app/output/final.zip"]);
  assert.notEqual(sig1, sig2, "same-size content change must produce a distinct deliverable signature");

  // E2E check: worker writes stray /app/notes.txt on turn 1, never writes target /app/output/final.zip -> Turn 14 MUST still fire checkpoint!
  let workerTurn = 0;
  let sawTurn14Checkpoint = false;
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/output/final.zip\n\`\`\`json\n{"deliverables":["/app/output/final.zip"]}\n\`\`\``,
      });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/output/final.zip exists on disk.\nVERDICT: PASS",
      });
    }
    workerTurn += 1;
    if (workerTurn === 1) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/notes.txt", content: "scratch notes" } }] });
    }
    if (workerTurn <= 14) {
      return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/notes.txt" } }] });
    }
    if (workerTurn === 15) {
      const lastTool = msgText(body.messages.at(-1));
      sawTurn14Checkpoint = lastTool.includes("DELIVERABLE CHECKPOINT 1/3 - Turn 14");
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/output/final.zip", content: "PK_FINAL_ZIP_DATA_123456" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/output/final.zip." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const { outcome, logs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Deliver /app/output/final.zip", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd) => {
        if (cmd.includes("DSH_SIG|")) return { exit_code: 1, output: "" }; // use protocol readFile fallback
        return { exit_code: 0, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawTurn14Checkpoint, true, "stray /app/notes.txt write must NOT disable Turn-14 True-Disk Deliverable Checkpoint");
    assert.ok(logs.some((l) => l.includes("injected DSH DELIVERABLE CHECKPOINT 1/3 at turn 14")));
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("v1.0.0 E2E: Lossless single-tool spill (>24 KB), read_file start_line/end_line slicing & PMD warnings/evidence injection", async () => {
  let sawSpillHint = false;
  let sawSlicedLines = false;
  let pmdSawWarningsBlock = false;
  let workerTurn = 0;

  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: `1. Deliverables: /app/out.md\n\`\`\`json\n{"deliverables":["/app/out.md"]}\n\`\`\`` });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      const u1 = msgText(body.messages[1]);
      if (u1.includes("Machine Preflight Warnings & Unverified Formula/Audit Evidence") && u1.includes("VLOOKUP") && u1.includes("Summary!C10")) {
        pmdSawWarningsBlock = true;
      }
      return sendSse(res, {
        content: "Checks Executed:\n- Audited /app/out.md and verified all preflight warnings.\nVERDICT: PASS",
      });
    }
    workerTurn += 1;
    if (workerTurn === 1) {
      return sendSse(res, { toolCalls: [{ name: "bash", args: { command: "dump_big_log" } }] });
    }
    if (workerTurn === 2) {
      const lastTool = msgText(body.messages.at(-1));
      sawSpillHint = lastTool.includes("/tmp/.dsh-office/tool-cache/") && lastTool.includes("start_line/end_line");
      return sendSse(res, { toolCalls: [{ name: "read_file", args: { path: "/app/lines.txt", start_line: 3, end_line: 5 } }] });
    }
    if (workerTurn === 3) {
      const lastTool = msgText(body.messages.at(-1));
      sawSlicedLines = lastTool.includes("3: LINE_THREE") && lastTool.includes("5: LINE_FIVE") && !lastTool.includes("1: LINE_ONE") && lastTool.includes("[Lines 3-5 of 7]");
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/out.md", content: "# Verified Output\nLINE_THREE..LINE_FIVE ok." } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/out.md." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1 },
  });

  try {
    const bigLog = "HEADER\n" + "LOG_ROW_PAYLOAD_1234567890\n".repeat(1200) + "FOOTER";
    const { outcome, vfs } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Inspect log & /app/lines.txt and write /app/out.md", limits: { agent_timeout_sec: 21600 } },
      files: { "/app/lines.txt": "LINE_ONE\nLINE_TWO\nLINE_THREE\nLINE_FOUR\nLINE_FIVE\nLINE_SIX\nLINE_SEVEN" },
      onExec: (cmd, memFs) => {
        if (cmd === "dump_big_log") return { exit_code: 0, output: bigLog, truncated: false, timed_out: false };
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          const content = memFs.get("/app/out.md") || Buffer.alloc(0);
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [{ path: "/app/out.md", exists: content.length > 0, kind: "file", size_bytes: content.length, sha256: sha256Buf(content), issues: [] }],
              hard_failures: [],
              warnings: ["quote.xlsx: Summary!D12 not recalculated (VLOOKUP)"],
              evidence: [{ kind: "formula", file: "/app/out.md", location: "Summary!C10", expected: 200, actual: 200, pass: true, detail: "=A2*B2 -> 200" }],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawSpillHint, true, "single tool output >24KB must spill losslessly to tool-cache with start_line/end_line hint");
    const spilledKeys = [...vfs.keys()].filter((k) => k.startsWith(`${DSH_TOOL_CACHE_DIR}/`));
    assert.ok(spilledKeys.length >= 1, "full >24KB single-tool output must be written into /tmp/.dsh-office/tool-cache/");
    assert.ok(vfs.get(spilledKeys[0]).toString("utf8").includes("FOOTER"));
    assert.equal(sawSlicedLines, true, "read_file start_line/end_line must return exact 1-based numbered slice");
    assert.equal(pmdSawWarningsBlock, true, "PMD prompt must include Machine Preflight warnings and evidence");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("v1.0.0 E2E: DAG Upstream-Unclosed Guard blocks downstream specialist + Post-Review Mid-Review Mutation triggers superseded REWORK", async () => {
  // Part A: Upstream specialist fails PMD -> downstream specialist MUST be blocked and NEVER invoked
  let downstreamInvoked = false;
  const mockDagLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/a.json, /app/b.md\n\`\`\`json\n${JSON.stringify({
          deliverables: ["/app/a.json", "/app/b.md"],
          specialists: [
            { id: "up", name: "Upstream Solver", title: "PE", deliverable: "/app/a.json", task: "Solve A", after: [] },
            { id: "down", name: "Downstream Writer", title: "PE", deliverable: "/app/b.md", task: "Write B", after: ["up"] },
          ],
        })}\n\`\`\``,
      });
    }
    if (sys.includes("Downstream Writer")) {
      downstreamInvoked = true;
      return sendSse(res, { content: "Status: done\nShould never run." });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      return sendSse(res, { content: "VERDICT: REWORK\n1. [HARD CONSTRAINT] /app/a.json failed independent check." });
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/a.json", content: "{\"ok\":false}" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/a.json." });
  });

  const srvA = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "claude-opus-5-5", baseUrl: mockDagLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 1, multiSpecialist: true },
  });

  try {
    const { outcome, logs } = await runMockEvaluator({
      port: srvA.port,
      task: { instruction: "Compute /app/a.json then write /app/b.md.", limits: { agent_timeout_sec: 21600 } },
    });
    assert.equal(outcome.type, "done");
    assert.equal(downstreamInvoked, false, "DAG Upstream Guard must block downstream specialist when upstream ended UNCLOSED");
    assert.ok(logs.some((l) => l.includes("DAG Upstream Guard: blocking downstream specialist down")));
  } finally {
    srvA.wss.close();
    await mockDagLlm.close();
  }

  // Part B: Deliverable mutates mid-review -> Anti-Stale SHA-256 Guard overrides PASS -> REWORK (superseded)
  let pmdCall = 0;
  let mutatedDuringReview = false;
  let sharedVfs = null;
  const mockStaleLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, { content: `1. Deliverables: /app/design.md\n\`\`\`json\n{"deliverables":["/app/design.md"]}\n\`\`\`` });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      pmdCall += 1;
      if (pmdCall === 1 && sharedVfs && !mutatedDuringReview) {
        mutatedDuringReview = true;
        sharedVfs.set("/app/design.md", Buffer.from("# Mutated Mid-Review Content\n", "utf8"));
      }
      return sendSse(res, {
        content: "Checks Executed:\n- Verified /app/design.md constraints and formatting.\nVERDICT: PASS",
      });
    }
    if (body.messages.length === 2) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/design.md", content: "# Initial Content\n" } }] });
    }
    return sendSse(res, { content: "Status: done\nDelivered /app/design.md cleanly." });
  });

  const srvB = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockStaleLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2 },
  });

  try {
    const { outcome, logs } = await runMockEvaluator({
      port: srvB.port,
      task: { instruction: "Write /app/design.md", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        sharedVfs = memFs;
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          const buf = memFs.get("/app/design.md") || Buffer.alloc(0);
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [{ path: "/app/design.md", exists: buf.length > 0, kind: "file", size_bytes: buf.length, sha256: sha256Buf(buf), issues: [] }],
              hard_failures: [],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(mutatedDuringReview, true);
    assert.ok(logs.some((l) => l.includes("Anti-Stale Guard") && l.includes("superseded")), "mid-review file mutation must trigger Anti-Stale Guard");
    assert.equal(pmdCall, 2, "round 1 superseded PASS must trigger rework and clean round 2 PMD PASS");
  } finally {
    srvB.wss.close();
    await mockStaleLlm.close();
  }
});

test("v1.0.0 E2E/Unit: HTTP 413 ContextFull recovery, HTTP 400 stream_options fallback & prompt_cache_hit_tokens / cache_creation_input_tokens accounting", async () => {
  // Unit check: Session.reportUsage parses prompt_cache_hit_tokens & cache_creation_input_tokens
  const sentFrames = [];
  const fakeWs = { OPEN: 1, readyState: 1, send: (s) => sentFrames.push(JSON.parse(s)) };
  const sess = new Session(fakeWs, { session: "u-cache", instruction: "test", workdir: "/app" });
  sess.reportUsage("deepseek-r1", { prompt_tokens: 1000, prompt_cache_hit_tokens: 800, completion_tokens: 200 }, "worker");
  assert.equal(sess.ledger.cacheReadTokens, 800);
  assert.equal(sess.ledger.inputTokens, 1000);
  sess.reportUsage("claude-opus-5-5", { input_tokens: 100, cache_read_input_tokens: 400, cache_creation_input_tokens: 250, output_tokens: 50 }, "worker");
  assert.equal(sess.ledger.cacheReadTokens, 1200);
  assert.equal(sess.ledger.cacheCreationTokens, 250);
  assert.equal(sess.ledger.inputTokens, 1750);
  assert.match(formatLedgerSummary(sess), /cacheWrite=250/);

  // E2E check: Turn 1 rejects stream_options with 400 -> strips & succeeds; Turn 2 returns HTTP 413 -> compacts & succeeds
  let saw400StreamOpts = false;
  let saw413 = false;
  const mockLlm = await startMockLlm((body, turn, _req, res) => {
    if (turn === 1 && body.stream_options) {
      saw400StreamOpts = true;
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "unknown field: stream_options is not supported" } }));
      return;
    }
    if (turn === 2) {
      assert.equal(body.stream_options, undefined, "stream_options must be stripped after 400 fallback");
      return sendSse(res, {
        toolCalls: [{ name: "read_file", args: { path: "/app/big.txt" } }],
        usage: { prompt_tokens: 500, prompt_cache_hit_tokens: 350, completion_tokens: 40 },
      });
    }
    if (turn === 3) {
      saw413 = true;
      res.writeHead(413, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "request too large for endpoint" } }));
      return;
    }
    return sendSse(res, {
      content: "Recovered from stream_options 400 and HTTP 413 cleanly.",
      usage: { prompt_tokens: 300, prompt_cache_hit_tokens: 200, completion_tokens: 30 },
    });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "deepseek-v4", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome, usages } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Read /app/big.txt and report." },
      files: { "/app/big.txt": "Z".repeat(12_000) },
    });
    assert.equal(outcome.type, "done");
    assert.equal(saw400StreamOpts, true);
    assert.equal(saw413, true);
    assert.match(outcome.final_message, /Recovered from stream_options 400 and HTTP 413/);
    assert.ok(usages.some((u) => u.cache_read_tokens === 350), "prompt_cache_hit_tokens must flow into protocol usage frames");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("v1.0.0 E2E: Category F upstream 502/timeout recovery (fresh-prefix compaction recovery + persistent-502 graceful degrade without crashing)", async () => {
  assert.equal(isUpstreamTimeoutFailure(502, "Bad Gateway"), true);
  assert.equal(isUpstreamTimeoutOr5xxError(Object.assign(new Error("gateway timeout"), { isUpstreamTimeout: true })), true);
  assert.equal(isUpstreamTimeoutOr5xxError(new ContextFullError("full")), false);

  // Case 1: Two 502s trigger orchestrator fresh-prefix recovery #1, then Turn 3 succeeds cleanly
  let reqCount = 0;
  let sawFreshPrefixRecovery = false;
  const mockRecoverLlm = await startMockLlm((body, _turn, _req, res) => {
    reqCount += 1;
    if (reqCount === 1) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/partial.txt", content: "saved_v1" } }] });
    }
    if (reqCount === 2 || reqCount === 3) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Antigravity CLI timed out after 360s" } }));
      return;
    }
    const allText = body.messages.map(msgText).join("\n");
    sawFreshPrefixRecovery = allText.includes("DSH Session Recovery #1") && allText.includes("DSH Upstream Recovery 1/2");
    return sendSse(res, { content: "Recovered cleanly after upstream 502 timeout with /app/partial.txt intact." });
  });

  const srv1 = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-carbon", baseUrl: mockRecoverLlm.url, apiKey: "dummy", retryWaitsMs: [5, 5], maxUpstreamRetries: 2 }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv1.port,
      task: { instruction: "Write /app/partial.txt and finish." },
    });
    assert.equal(outcome.type, "done");
    assert.equal(sawFreshPrefixRecovery, true, "orchestrator must perturb early prefix and inject recovery prompt after 502s");
    assert.equal(vfs.get("/app/partial.txt")?.toString("utf8"), "saved_v1");
    assert.ok(logs.some((l) => l.includes("upstream timeout/502 recovery 1/2")));
  } finally {
    srv1.wss.close();
    await mockRecoverLlm.close();
  }

  // Case 2: Persistent 502s exhaust all recoveries -> MUST return `done` gracefully (never crash with `error`!)
  let failReq = 0;
  const mockPersist502Llm = await startMockLlm((_body, _turn, _req, res) => {
    failReq += 1;
    if (failReq === 1) {
      return sendSse(res, { toolCalls: [{ name: "write_file", args: { path: "/app/deliverable.txt", content: "partial_work_preserved" } }] });
    }
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { message: "502 Bad Gateway: upstream CLI timed out" } }));
  });

  const srv2 = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-carbon", baseUrl: mockPersist502Llm.url, apiKey: "dummy", retryWaitsMs: [5, 5], maxUpstreamRetries: 2 }),
    solveOpts: { mode: "direct" },
  });

  try {
    const { outcome, vfs, logs } = await runMockEvaluator({
      port: srv2.port,
      task: { instruction: "Write /app/deliverable.txt and finish." },
    });
    assert.equal(outcome.type, "done", "persistent upstream 502 must degrade gracefully to done rather than crashing serve.mjs");
    assert.match(outcome.final_message, /Graceful Degrade|upstream timeout\/502/i);
    assert.equal(vfs.get("/app/deliverable.txt")?.toString("utf8"), "partial_work_preserved");
    assert.ok(logs.some((l) => l.includes("gracefully returning with preserved summary/deliverables")));
  } finally {
    srv2.wss.close();
    await mockPersist502Llm.close();
  }
});

function findRealPython3() {
  for (const bin of ["python3", "python"]) {
    const probe = spawnSync(bin, ["-c", "import sys; print(sys.version_info[0])"], { encoding: "utf8", timeout: 3000 });
    if (probe.status === 0 && String(probe.stdout || "").trim() === "3") return bin;
  }
  return null;
}

test("v1.0.0 Regression: cross_file_total skips non-monetary files without hard_failures, never starves LLM PMD, and still flags >=2 contradicting totals", async () => {
  // 1) Static contract on generated Python script
  const checks = compileContractMachineChecks([
    { type: "cross_file_total", files: ["/app/design_record.json", "/app/calc.xlsx", "/app/basis.md", "/app/plan.dxf"] },
  ]);
  const auditPy = buildMachineAuditPython(["/app/design_record.json", "/app/calc.xlsx", "/app/basis.md", "/app/plan.dxf"], "/app", checks, []);
  assert.match(auditPy, /warnings\.append\(f"cross_file_total: no identifiable monetary\/quantity total in \{f\} \(skipped\)"\)/);
  assert.match(auditPy, /if len\(distinct_files\) < 2:\s+continue/);
  assert.match(auditPy, /max\(1\.0,\s*0\.005 \* max\(abs\(exp\), abs\(val\)\)\)/);

  // 2) Live Python 3 execution across all 5 cross_file_total edge cases (when python3 is installed on host/WSL)
  const pyBin = findRealPython3();
  if (pyBin) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-cft-reg-"));
    try {
      const fJson = path.join(tmpDir, "design_record.json");
      const fMd = path.join(tmpDir, "design_basis.md");
      const fDxf = path.join(tmpDir, "plan.dxf");
      const fNotes = path.join(tmpDir, "notes.txt");
      const fQuoteA = path.join(tmpDir, "quote_a.md");
      const fQuoteB = path.join(tmpDir, "quote_b.md");
      const fQuoteMatch = path.join(tmpDir, "quote_match.md");

      fs.writeFileSync(fJson, JSON.stringify({ status: "ok", drift_ratio: 0.008 }), "utf8");
      fs.writeFileSync(fMd, "# Design Basis\nAll governing load combinations satisfy D/C <= 0.90.\n", "utf8");
      fs.writeFileSync(fDxf, "0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n", "utf8");
      fs.writeFileSync(fNotes, "Engineering calculation notes without currency totals.\n", "utf8");
      fs.writeFileSync(fQuoteA, "# Cost Summary\nGrand Total: $10,000.00\n", "utf8");
      fs.writeFileSync(fQuoteB, "# Executive Summary\nGrand Total: $12,500.00\n", "utf8");
      fs.writeFileSync(fQuoteMatch, "# Executive Summary\nGrand Total: $10,010.00\n", "utf8");

      const runAudit = (paths, compiled) => {
        const script = buildMachineAuditPython(paths, tmpDir, compiled, []);
        const code = script.replace(/^python3 - <<'__DSH_AUDIT_EOF__'\n/, "").replace(/\n__DSH_AUDIT_EOF__$/, "");
        const res = spawnSync(pyBin, ["-"], { input: code, encoding: "utf8", timeout: 10_000 });
        assert.equal(res.status, 0, `live audit python failed: ${res.stderr || res.error}`);
        return JSON.parse(res.stdout);
      };

      // (a) 4 explicitly listed non-monetary files -> 0 hard_failures, 4 informational skipped warnings
      const rNonMonetary = runAudit(
        [fJson, fMd, fDxf, fNotes],
        compileContractMachineChecks([{ type: "cross_file_total", files: [fJson, fMd, fDxf, fNotes] }]),
      );
      assert.deepEqual(rNonMonetary.hard_failures, [], "non-monetary files must never trigger cross_file_total hard_failures");
      assert.equal(
        rNonMonetary.warnings.filter((w) => w.includes("cross_file_total: no identifiable monetary/quantity total")).length,
        4,
        "explicitly listed non-monetary files should emit informational skipped warnings",
      );

      // (b) Wildcard empty files: [] with non-monetary files -> 0 hard_failures AND 0 cross_file_total warnings
      const rWildcard = runAudit(
        [fJson, fMd, fDxf, fNotes],
        compileContractMachineChecks([{ type: "cross_file_total", files: [] }]),
      );
      assert.deepEqual(rWildcard.hard_failures, []);
      assert.equal(rWildcard.warnings.filter((w) => w.includes("cross_file_total")).length, 0);

      // (c) 1 monetary + 1 non-monetary -> 0 hard_failures (<2 monetary files)
      const rOneMonetary = runAudit(
        [fQuoteA, fJson],
        compileContractMachineChecks([{ type: "cross_file_total", files: [fQuoteA, fJson] }]),
      );
      assert.deepEqual(rOneMonetary.hard_failures, [], "single monetary file + non-monetary file must NOT fail cross_file_total");

      // (d) >=2 distinct files with contradicting totals -> MUST emit hard_failure
      const rContradict = runAudit(
        [fQuoteA, fQuoteB],
        compileContractMachineChecks([{ type: "cross_file_total", files: [fQuoteA, fQuoteB] }]),
      );
      assert.ok(
        rContradict.hard_failures.some((h) => h.includes("Cross-file total mismatch")),
        `expected hard_failure for contradicting totals, got: ${JSON.stringify(rContradict.hard_failures)}`,
      );

      // (e) >=2 distinct files within default 0.5% tolerance ($10,000 vs $10,010) -> 0 hard_failures
      const rWithinTol = runAudit(
        [fQuoteA, fQuoteMatch],
        compileContractMachineChecks([{ type: "cross_file_total", files: [fQuoteA, fQuoteMatch] }]),
      );
      assert.deepEqual(rWithinTol.hard_failures, [], "totals within default 0.5% tolerance must pass");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // 3) E2E Orchestrator check: non-monetary cross_file_total warnings (0 hard_failures) must NOT trigger Fast-Reject and MUST reach LLM PMD
  let pmdInvoked = false;
  let pmdSawSkippedWarning = false;
  const mockLlm = await startMockLlm((body, _turn, _req, res) => {
    const sys = msgText(body.messages[0]);
    if (sys.includes("Lead Engineering Architect")) {
      return sendSse(res, {
        content: `1. Deliverables: /app/design_record.json, /app/basis.md\n\`\`\`json\n${JSON.stringify({
          deliverables: ["/app/design_record.json", "/app/basis.md"],
          checks: [{ type: "cross_file_total", files: ["/app/design_record.json", "/app/basis.md"] }],
        })}\n\`\`\``,
      });
    }
    if (sys.includes("Independent PMD Quality Director")) {
      pmdInvoked = true;
      pmdSawSkippedWarning = msgText(body.messages[1]).includes("no identifiable monetary/quantity total");
      return sendSse(res, {
        content: "Checks Executed:\n- Audited /app/design_record.json and /app/basis.md independently.\nVERDICT: PASS",
      });
    }
    if (body.messages.length === 2) {
      return sendSse(res, {
        toolCalls: [
          { name: "write_file", args: { path: "/app/design_record.json", content: '{"ok":true}' } },
          { name: "write_file", args: { path: "/app/basis.md", content: "# Design Basis\nVerified." } },
        ],
      });
    }
    return sendSse(res, { content: "Status: done\nDelivered design_record.json and basis.md." });
  });

  const srv = await startServer({
    port: 0,
    quiet: true,
    llmFactory: () => new LlmClient({ model: "gemini-4-neon", baseUrl: mockLlm.url, apiKey: "dummy", retryWaitsMs: [10] }),
    solveOpts: { mode: "pmd", maxReworkRounds: 2 },
  });

  try {
    const { outcome } = await runMockEvaluator({
      port: srv.port,
      task: { instruction: "Deliver /app/design_record.json and /app/basis.md", limits: { agent_timeout_sec: 21600 } },
      onExec: (cmd, memFs) => {
        if (cmd.includes("__DSH_AUDIT_EOF__")) {
          const rec = memFs.get("/app/design_record.json") || Buffer.alloc(0);
          const md = memFs.get("/app/basis.md") || Buffer.alloc(0);
          return {
            exit_code: 0,
            output: JSON.stringify({
              workdir: "/app",
              audited: [
                { path: "/app/design_record.json", exists: rec.length > 0, kind: "file", size_bytes: rec.length, sha256: sha256Buf(rec), issues: [] },
                { path: "/app/basis.md", exists: md.length > 0, kind: "file", size_bytes: md.length, sha256: sha256Buf(md), issues: [] },
              ],
              hard_failures: [],
              warnings: [
                "cross_file_total: no identifiable monetary/quantity total in /app/design_record.json (skipped)",
                "cross_file_total: no identifiable monetary/quantity total in /app/basis.md (skipped)",
              ],
              evidence: [],
            }),
            truncated: false,
            timed_out: false,
          };
        }
        return { exit_code: 1, output: "", truncated: false, timed_out: false };
      },
    });
    assert.equal(outcome.type, "done");
    assert.equal(pmdInvoked, true, "cross_file_total skipped warnings must NOT fast-reject or starve LLM PMD");
    assert.equal(pmdSawSkippedWarning, true, "LLM PMD should receive informational cross_file_total skipped warnings");
  } finally {
    srv.wss.close();
    await mockLlm.close();
  }
});

test("v1.0.0 Regression: check_xlsx formula-vs-cached tolerance allows 2-decimal display rounding (max(0.01, 1e-4*|val|)) while catching stale caches", () => {
  const auditPy = buildMachineAuditPython(["/app/calc.xlsx"], "/app", [], []);
  assert.match(auditPy, /tol = max\(0\.01,\s*1e-4 \* abs\(eval_val\)\)/);

  const pyBin = findRealPython3();
  if (!pyBin) return;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-xlsx-tol-"));
  try {
    const mkXlsxPy = `
import sys, zipfile
def make_xlsx(out_path, a1, b1, cached_c1):
    ct = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
    rels = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    wb = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Calc" sheetId="1" r:id="rId1"/></sheets></workbook>'
    wbrels = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
    sheet = f'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>{a1}</v></c><c r="B1"><v>{b1}</v></c><c r="C1"><f>A1*B1</f><v>{cached_c1}</v></c></row></sheetData></worksheet>'
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", ct)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("xl/workbook.xml", wb)
        zf.writestr("xl/_rels/workbook.xml.rels", wbrels)
        zf.writestr("xl/worksheets/sheet1.xml", sheet)

base = sys.argv[1]
make_xlsx(base + "/rounded_2dec.xlsx", "104.0646666667", "3", "312.19")
make_xlsx(base + "/rounded_small.xlsx", "0.617", "2", "1.23")
make_xlsx(base + "/stale_cache.xlsx", "104.0646666667", "3", "320.00")
make_xlsx(base + "/large_ok.xlsx", "500000", "2", "1000050")
make_xlsx(base + "/large_stale.xlsx", "500000", "2", "1000500")
`;
    const gen = spawnSync(pyBin, ["-c", mkXlsxPy, tmpDir], { encoding: "utf8", timeout: 10_000 });
    assert.equal(gen.status, 0, `xlsx fixture generator failed: ${gen.stderr}`);

    const auditFile = (name) => {
      const target = path.join(tmpDir, name);
      const script = buildMachineAuditPython([target], tmpDir, [], []);
      const code = script.replace(/^python3 - <<'__DSH_AUDIT_EOF__'\n/, "").replace(/\n__DSH_AUDIT_EOF__$/, "");
      const res = spawnSync(pyBin, ["-"], { input: code, encoding: "utf8", timeout: 10_000 });
      assert.equal(res.status, 0, `xlsx audit failed for ${name}: ${res.stderr || res.error}`);
      return JSON.parse(res.stdout);
    };

    const rRounded = auditFile("rounded_2dec.xlsx");
    assert.deepEqual(rRounded.hard_failures, [], `2-decimal display rounding (312.194 vs 312.19) must pass: ${JSON.stringify(rRounded.hard_failures)}`);

    const rSmall = auditFile("rounded_small.xlsx");
    assert.deepEqual(rSmall.hard_failures, [], `small-value 2-decimal rounding (1.234 vs 1.23) must pass: ${JSON.stringify(rSmall.hard_failures)}`);

    const rStale = auditFile("stale_cache.xlsx");
    assert.ok(
      rStale.hard_failures.some((h) => h.includes("Stale/mismatched Excel cache")),
      `genuinely stale cache (312.194 vs 320.00) must hard-fail, got: ${JSON.stringify(rStale.hard_failures)}`,
    );

    const rLargeOk = auditFile("large_ok.xlsx");
    assert.deepEqual(rLargeOk.hard_failures, [], `large value within 1e-4 relative tol (1000000 vs 1000050) must pass`);

    const rLargeStale = auditFile("large_stale.xlsx");
    assert.ok(
      rLargeStale.hard_failures.some((h) => h.includes("Stale/mismatched Excel cache")),
      `large value outside 1e-4 relative tol (1000000 vs 1000500) must hard-fail`,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
