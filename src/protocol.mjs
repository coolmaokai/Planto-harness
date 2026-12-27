// PLE Serve Protocol v1 client (WebSocket transport, concurrency guard, chunked file I/O, edit_file, HTTP proxy; DSH Office v1.9.3 usage accounting).
// Follows docs/protocol.md strictly so malformed-frame penalties and in-flight deadlocks never happen.

export const MAX_FRAME = 16 << 20;          // 16 MiB protocol frame cap
export const MAX_HTTP_BYTES = 10 * 1024 * 1024;
export const WRITE_CHUNK = 6 * 1024 * 1024; // 6 MiB raw (~8 MiB base64), safely under 10 MB write & 16 MiB frame caps
export const MAX_IN_FLIGHT = 6;             // stay below evaluator's 8-request concurrency ceiling so done/log never stall

export class Cancelled extends Error {
  constructor(message = "Task cancelled") {
    super(message);
    this.name = "Cancelled";
  }
}

export class TaskError extends Error {
  constructor(message) {
    super(String(message || "Task request failed"));
    this.name = "TaskError";
  }
}

/** Validate non-empty well-formed UTF-8 text without NUL bytes (avoids malformed-frame penalties). */
export function requiredText(value, fieldName) {
  if (typeof value !== "string" || value.length === 0 || value.includes("\0") || !value.isWellFormed()) {
    throw new TaskError(`${fieldName} must be non-empty well-formed text without NUL bytes`);
  }
  return value;
}

/** Validate optional text without NUL bytes or unpaired surrogates. */
export function validText(value, fieldName) {
  if (typeof value !== "string" || value.includes("\0") || !value.isWellFormed()) {
    throw new TaskError(`${fieldName} must be well-formed text without NUL bytes`);
  }
  return value;
}

/** Clamp timeout seconds into [1, maxTimeout]. */
function clampTimeout(value, fallback, maxAllowed) {
  const n = value == null ? fallback : Number(value);
  if (!Number.isFinite(n)) return Math.max(1, Math.min(fallback, maxAllowed));
  return Math.max(1, Math.min(Math.round(n), maxAllowed));
}

/** Normalize safe non-negative integer for protocol `usage` frames. */
function safeTokenCount(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.floor(num), Number.MAX_SAFE_INTEGER);
}

/** Check whether `targetUrl` is permitted under one of the task's `mcp_servers` URLs. */
export function isAllowedMcpUrl(targetUrl, mcpServers) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return false;
  const rawPath = parsed.pathname;
  // Protocol forbids `.`, `..`, backslashes, %2F, %5C, `;`, %3B
  if (/[\\;]|%2f|%5c|%3b/i.test(targetUrl)) return false;
  if (rawPath.split("/").some((seg) => seg === "." || seg === "..")) return false;

  for (const srv of mcpServers || []) {
    if (!srv?.url) continue;
    let base;
    try {
      base = new URL(srv.url);
    } catch {
      continue;
    }
    if (parsed.origin !== base.origin) continue;
    const basePath = base.pathname.endsWith("/") ? base.pathname : `${base.pathname}/`;
    const baseNoSlash = base.pathname.replace(/\/+$/, "");
    if (rawPath === base.pathname || rawPath === baseNoSlash || rawPath.startsWith(basePath)) {
      return true;
    }
  }
  return false;
}

/**
 * Simple async semaphore ensuring at most `MAX_IN_FLIGHT` protocol requests
 * run concurrently, leaving headroom below the evaluator's limit of 8.
 */
class Semaphore {
  constructor(limit) {
    this.limit = limit;
    this.active = 0;
    this.queue = [];
  }

  async acquire(signal) {
    if (signal?.aborted) throw new Cancelled();
    if (this.active < this.limit) {
      this.active += 1;
      return;
    }
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, signal, onAbort: null };
      if (signal) {
        entry.onAbort = () => {
          const idx = this.queue.indexOf(entry);
          if (idx >= 0) this.queue.splice(idx, 1);
          reject(new Cancelled());
        };
        signal.addEventListener("abort", entry.onAbort, { once: true });
      }
      this.queue.push(entry);
    });
  }

  release() {
    this.active = Math.max(0, this.active - 1);
    while (this.active < this.limit && this.queue.length > 0) {
      const next = this.queue.shift();
      if (next.signal && next.onAbort) {
        next.signal.removeEventListener("abort", next.onAbort);
      }
      this.active += 1;
      next.resolve();
      return;
    }
  }
}

export class Session {
  constructor(ws, taskMessage) {
    this.ws = ws;
    this.task = taskMessage;
    this.id = String(taskMessage.session || "session");
    this.instruction = String(taskMessage.instruction || "");
    this.workdir = String(taskMessage.workdir || "/app");
    this.limits = taskMessage.limits || {};
    this.mcpServers = Array.isArray(taskMessage.mcp_servers) ? taskMessage.mcp_servers : [];

    this.startedAt = Date.now();
    const budgetSec = this.limits.agent_timeout_sec;
    this.budgetSec = typeof budgetSec === "number" && budgetSec > 0 ? budgetSec : null;
    this.deadlineMs = this.budgetSec !== null ? this.startedAt + this.budgetSec * 1000 : null;
    this.execMaxSec = typeof this.limits.exec_timeout_sec === "number" && this.limits.exec_timeout_sec > 0
      ? this.limits.exec_timeout_sec
      : 600;

    this.abort = new AbortController();
    this.waiting = new Map();
    this.seq = 0;
    this.sem = new Semaphore(MAX_IN_FLIGHT);
    this.finished = false;
    this.summary = "";
    this.touchedFiles = new Set();

    // Built-in Token Ledger (mirrors DSH Office v1.9.3 token-ledger.cjs for score-vs-cost reporting)
    this.ledger = {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
      byPhase: {},
    };
  }

  secondsLeft() {
    if (this.deadlineMs === null) return null;
    return Math.max(0, (this.deadlineMs - Date.now()) / 1000);
  }

  elapsedSeconds() {
    return (Date.now() - this.startedAt) / 1000;
  }

  sendRaw(obj) {
    if (this.ws.readyState !== this.ws.OPEN) return false;
    const frame = JSON.stringify(obj);
    if (Buffer.byteLength(frame) > MAX_FRAME) return false;
    this.ws.send(frame);
    return true;
  }

  log(text) {
    const clean = String(text ?? "").replace(/\0/g, "").slice(0, 16000);
    if (!clean) return;
    this.sendRaw({ type: "log", text: clean });
  }

  reportUsage(model, usage, phase = "worker") {
    if (!usage || typeof usage !== "object") return;
    const cacheRead = safeTokenCount(
      usage.prompt_tokens_details?.cached_tokens
      ?? usage.prompt_cache_hit_tokens
      ?? usage.cache_read_input_tokens
      ?? usage.cache_read_tokens
      ?? 0,
    );
    const cacheCreation = safeTokenCount(
      usage.cache_creation_input_tokens
      ?? usage.prompt_tokens_details?.cache_creation_tokens
      ?? 0,
    );
    const input = safeTokenCount(
      usage.prompt_tokens != null
        ? safeTokenCount(usage.prompt_tokens)
        : (usage.input_tokens != null
          ? safeTokenCount(usage.input_tokens) + cacheRead + cacheCreation
          : 0),
    );
    const output = safeTokenCount(usage.completion_tokens ?? usage.output_tokens ?? 0);
    this.ledger.calls += 1;
    this.ledger.inputTokens += input;
    this.ledger.outputTokens += output;
    this.ledger.cacheReadTokens += cacheRead;
    this.ledger.cacheCreationTokens += cacheCreation;
    if (!this.ledger.byPhase[phase]) {
      this.ledger.byPhase[phase] = {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
      };
    }
    const p = this.ledger.byPhase[phase];
    p.calls += 1;
    p.inputTokens += input;
    p.outputTokens += output;
    p.cacheReadTokens += cacheRead;
    p.cacheCreationTokens += cacheCreation;

    this.sendRaw({
      type: "usage",
      model: typeof model === "string" ? model : null,
      input_tokens: input,
      output_tokens: output,
      cache_read_tokens: cacheRead,
    });
  }

  async request(payload) {
    if (this.abort.signal.aborted) throw new Cancelled();
    await this.sem.acquire(this.abort.signal);
    const id = String(++this.seq);
    const frame = JSON.stringify({ ...payload, id });
    if (Buffer.byteLength(frame) > MAX_FRAME) {
      this.sem.release();
      throw new TaskError("Request exceeds 16 MiB protocol frame limit");
    }
    return new Promise((resolve, reject) => {
      if (this.abort.signal.aborted) {
        this.sem.release();
        return reject(new Cancelled());
      }
      if (this.ws.readyState !== this.ws.OPEN) {
        this.sem.release();
        return reject(new Cancelled("WebSocket is closed"));
      }
      this.waiting.set(id, { resolve, reject });
      try {
        this.ws.send(frame);
      } catch (err) {
        this.waiting.delete(id);
        this.sem.release();
        reject(new Cancelled(err?.message || "WebSocket send failed"));
      }
    });
  }

  receive(message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "result" && typeof message.id === "string" && this.waiting.has(message.id)) {
      const entry = this.waiting.get(message.id);
      this.waiting.delete(message.id);
      this.sem.release();
      entry.resolve(message);
      return;
    }
    if (message.type === "cancel") {
      this.cancel(message.reason || "timeout");
    }
  }

  cancel(reason = "timeout") {
    if (!this.abort.signal.aborted) {
      this.log(`received cancel (${reason}); flushing summary`);
      this.abort.abort(new Cancelled(reason));
    }
    for (const { reject } of this.waiting.values()) {
      this.sem.release();
      reject(new Cancelled(reason));
    }
    this.waiting.clear();
    this.finish({
      type: "done",
      final_message: this.summary || "Stopped: the time limit was reached before final summary.",
    });
  }

  finish(message) {
    if (this.finished) return;
    this.finished = true;
    if (message.type === "done") {
      const finalMsg = String(message.final_message ?? "").slice(0, 950_000);
      this.sendRaw({ type: "done", final_message: finalMsg });
    } else if (message.type === "error") {
      this.sendRaw({ type: "error", message: String(message.message ?? "harness error").slice(0, 2000) });
    }
  }

  // ---- High-level container primitives ----

  async exec(command, timeoutSec = 120) {
    const cmd = requiredText(command, "command");
    const left = this.secondsLeft();
    const maxSec = left !== null ? Math.max(1, Math.min(this.execMaxSec, Math.floor(left - 2))) : this.execMaxSec;
    const t = clampTimeout(timeoutSec, 120, maxSec);
    const res = await this.request({ type: "exec", command: cmd, timeout_sec: t });
    if (res.ok === false) throw new TaskError(res.error || "exec failed");
    return {
      exit_code: res.exit_code ?? -1,
      output: String(res.output ?? ""),
      truncated: Boolean(res.truncated),
      timed_out: Boolean(res.timed_out),
    };
  }

  async readFile(filePath) {
    const p = requiredText(filePath, "path");
    const res = await this.request({ type: "read_file", path: p });
    if (!res.ok) throw new TaskError(res.error || `Failed to read ${p}`);
    return {
      bytes: Buffer.from(String(res.content_b64 || ""), "base64"),
      size: Number(res.size ?? 0),
      truncated: Boolean(res.truncated),
    };
  }

  async writeFile(filePath, content, append = false, opts = {}) {
    const p = requiredText(filePath, "path");
    const track = opts.internal !== true;
    let buf;
    if (typeof content === "string") {
      validText(content, "content");
      buf = Buffer.from(content, "utf8");
    } else if (Buffer.isBuffer(content) || content instanceof Uint8Array) {
      buf = Buffer.from(content);
    } else {
      throw new TaskError("content must be text or bytes");
    }

    if (buf.length === 0) {
      const res = await this.request({ type: "write_file", path: p, content_b64: "", append: Boolean(append) });
      if (!res.ok) throw new TaskError(res.error || `Failed to write ${p}`);
      if (track) this.touchedFiles.add(p);
      return Number(res.size ?? 0);
    }

    let size = 0;
    for (let offset = 0; offset < buf.length; offset += WRITE_CHUNK) {
      const chunk = buf.subarray(offset, Math.min(buf.length, offset + WRITE_CHUNK));
      const res = await this.request({
        type: "write_file",
        path: p,
        content_b64: chunk.toString("base64"),
        append: Boolean(append) || offset > 0,
      });
      if (!res.ok) throw new TaskError(res.error || `Failed to write ${p}`);
      size = Number(res.size ?? size);
    }
    if (track) this.touchedFiles.add(p);
    return size;
  }

  async editFile(filePath, oldText, newText, replaceAll = false) {
    const p = requiredText(filePath, "path");
    const target = requiredText(oldText, "old_text");
    const replacement = validText(newText, "new_text");
    const { bytes, truncated, size } = await this.readFile(p);
    if (truncated) {
      throw new TaskError(`${p} is ${size} bytes (>10 MB); edit it via a Python script in bash instead.`);
    }
    const text = bytes.toString("utf8");
    let count = 0;
    let idx = text.indexOf(target);
    while (idx !== -1) {
      count += 1;
      idx = text.indexOf(target, idx + target.length);
    }
    if (count === 0) {
      throw new TaskError(`old_text not found in ${p}`);
    }
    if (count > 1 && !replaceAll) {
      throw new TaskError(`old_text matched ${count} times in ${p}; provide more surrounding context or set replace_all=true`);
    }
    const updated = replaceAll ? text.split(target).join(replacement) : text.replace(target, () => replacement);
    const written = await this.writeFile(p, updated, false);
    return { replacements: replaceAll ? count : 1, size: written };
  }

  async http({ url, method = "POST", headers = {}, body = Buffer.alloc(0), timeoutSec = 120 }) {
    const target = requiredText(url, "url");
    if (!isAllowedMcpUrl(target, this.mcpServers)) {
      throw new TaskError(`HTTP URL is not under any declared task MCP server: ${target}`);
    }
    const buf = typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body || []);
    if (buf.length > MAX_HTTP_BYTES) {
      throw new TaskError(`HTTP body exceeds 10 MB limit (${buf.length} bytes)`);
    }
    const t = clampTimeout(timeoutSec, 120, this.execMaxSec);
    const res = await this.request({
      type: "http",
      method: String(method || "POST").toUpperCase(),
      url: target,
      headers: headers && typeof headers === "object" ? headers : {},
      body_b64: buf.toString("base64"),
      timeout_sec: t,
    });
    if (!res.ok) throw new TaskError(res.error || `HTTP request failed for ${target}`);
    return {
      status: Number(res.status ?? 0),
      headers: res.headers && typeof res.headers === "object" ? res.headers : {},
      body: Buffer.from(String(res.body_b64 || ""), "base64"),
      truncated: Boolean(res.truncated),
    };
  }
}
