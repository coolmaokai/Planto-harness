// Streaming OpenAI-compatible LLM client for PLE egress proxy & local models (DSH Office v1.9.3 parity).
// - Uses undici EnvHttpProxyAgent with 30-min idle timeout (matching PLE egress proxy).
// - Preserves provider-specific reasoning fields (Claude thinking_blocks, Gemini extra_content, DeepSeek reasoning_content).
// - Applies Claude prompt cache_control breakpoints automatically.
// - Detects HTTP 413 / request-too-large / input-exceeds as ContextFullError, auto-strips unsupported stream_options/reasoning_effort/max_completion_tokens on HTTP 400.
// - Tracks consecutive upstream 502/504/timeout errors and attaches isUpstreamTimeout / consecutiveUpstreamErrors metadata so the orchestrator can trigger session reset & compaction cleanly.

import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { EnvHttpProxyAgent, fetch } from "undici";

const MAX_EFFORT_MODELS = ["claude", "glm", "gpt-6", "deepseek-v4"];
const DEFAULT_RETRY_WAITS_MS = [5000, 15000, 30000, 60000, 120000];
const CONTEXT_FULL_RE =
  /context.?(length|window|size|limit)|prompt is too long|maximum prompt length|too many tokens|exceed[^.]{0,40}(token|context)|request too large|payload too large|input.{0,40}exceeds/i;
const UPSTREAM_TIMEOUT_RE =
  /\b(502|504|524)\b|timed?\s*out|timeout|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|ETIMEDOUT|ECONNRESET|socket hang up|bad gateway|gateway timeout|upstream.{0,30}timeout/i;
const UNSUPPORTED_PARAM_RE =
  /unsupported|unrecogni[sz]ed|unknown|not supported|extra (inputs|fields)|extra_forbidden|unexpected/i;
const BAD_REQUEST_CODES = new Set([
  "invalid_request_error",
  "context_length_exceeded",
  "invalid_value",
  "invalid_prompt",
]);

export function isUpstreamTimeoutFailure(status, errOrText) {
  if (status === 502 || status === 504 || status === 524) return true;
  const msg = String(errOrText?.message || errOrText || "");
  const code = String(errOrText?.code || errOrText?.cause?.code || "");
  return UPSTREAM_TIMEOUT_RE.test(`${msg} ${code}`);
}

export class ModelError extends Error {
  constructor(message) {
    super(String(message || "Model error"));
    this.name = "ModelError";
  }
}

export class ContextFullError extends Error {
  constructor(message) {
    super(String(message || "Context window full"));
    this.name = "ContextFullError";
  }
}

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const presentFields = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v != null));

/** Merge streamed assistant delta fields cleanly across Claude, Gemini, DeepSeek, and OpenAI formats. */
function mergeDeltaField(prev, value, key) {
  if (["content", "reasoning_content", "reasoning"].includes(key) && typeof value === "string") {
    return (prev ?? "") + value;
  }
  if (key === "thinking_blocks" && Array.isArray(value)) {
    const blocks = Array.isArray(prev) ? prev : [];
    for (const block of value) {
      const last = blocks.at(-1);
      if (!last || last.signature || last.data || block?.data || last.type !== block?.type) {
        blocks.push({ ...block });
      } else {
        last.thinking = (last.thinking ?? "") + (block.thinking ?? "");
        if (block.signature) last.signature = block.signature;
      }
    }
    return blocks;
  }
  if (isPlainObject(prev) && isPlainObject(value)) {
    return {
      ...prev,
      ...Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mergeDeltaField(prev[k], v, k)])),
    };
  }
  if (Array.isArray(prev) && Array.isArray(value)) return [...prev, ...value];
  return value;
}

/** Reassemble SSE chat-completion stream into a single assistant message + usage + finish_reason. */
async function readSseReply(body, onText) {
  const message = { role: "assistant", content: "" };
  const calls = [];
  const byIndex = new Map();
  const byId = new Map();
  let usage = null;
  let finish = null;
  let lastCall = null;
  let done = false;
  let buffer = "";
  const decoder = new TextDecoder();

  for await (const bytes of body) {
    const lines = (buffer + decoder.decode(bytes, { stream: true })).split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === "[DONE]") {
        done = true;
        continue;
      }
      let chunk;
      try {
        chunk = JSON.parse(dataStr);
      } catch {
        continue;
      }
      if (chunk?.error) {
        const { code, type } = chunk.error;
        const status = Number(code);
        const text = `model: ${JSON.stringify(chunk.error).slice(0, 300)}`;
        if (CONTEXT_FULL_RE.test(text)) throw new ContextFullError(text);
        const isBad =
          (status >= 400 && status < 500 && ![408, 409, 429].includes(status))
          || BAD_REQUEST_CODES.has(type)
          || BAD_REQUEST_CODES.has(code);
        throw isBad ? new ModelError(text) : new Error(text);
      }
      if (chunk?.usage) usage = chunk.usage;
      const choice = chunk?.choices?.[0];
      if (choice?.finish_reason != null) finish = choice.finish_reason;
      const { tool_calls: parts, ...fields } = choice?.delta ?? {};
      for (const [k, v] of Object.entries(presentFields(fields))) {
        message[k] = mergeDeltaField(message[k], v, k);
      }
      if (fields.content && typeof onText === "function") {
        onText(message.content);
      }
      for (const { index, id, function: fn, ...callFields } of parts ?? []) {
        let call = byId.get(id) ?? (index == null ? (id ? undefined : lastCall) : byIndex.get(index));
        if (call?.id && id && call.id !== id) call = undefined;
        if (!call) {
          call = { id: "", type: "function", function: { name: "", arguments: "" } };
          calls.push(call);
        }
        if (index != null) byIndex.set(index, call);
        if (id) byId.set(id, call);
        lastCall = call;
        const { name, arguments: args, ...fnFields } = fn ?? {};
        Object.assign(call, presentFields(callFields));
        Object.assign(call.function, presentFields(fnFields));
        call.id ||= id ?? "";
        call.function.name ||= name ?? "";
        call.function.arguments += args ?? "";
      }
    }
  }

  if (finish == null && !done && buffer.trim().slice(5).trim() !== "[DONE]") {
    throw new Error("model: stream ended before finish_reason or [DONE]");
  }
  return finalizeMessage(message, calls, usage, finish);
}

/** Parse a non-streaming JSON chat completion response as fallback. */
function parseJsonReply(json, onText) {
  if (json?.error) {
    const text = `model: ${JSON.stringify(json.error).slice(0, 300)}`;
    if (CONTEXT_FULL_RE.test(text)) throw new ContextFullError(text);
    throw new ModelError(text);
  }
  const choice = json?.choices?.[0];
  if (!choice?.message) throw new Error("model: response missing choices[0].message");
  const message = { role: "assistant", ...choice.message };
  if (typeof message.content === "string" && message.content && typeof onText === "function") {
    onText(message.content);
  }
  const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  return finalizeMessage(message, calls, json.usage ?? null, choice.finish_reason ?? "stop");
}

function finalizeMessage(message, calls, usage, finish) {
  message.content ||= null;
  for (const call of calls) {
    call.id ||= `call_${randomUUID()}`;
    call.type ||= "function";
    call.function ||= { name: "", arguments: "{}" };
    call.function.arguments = String(call.function.arguments ?? "");
  }
  if (calls.length > 0) message.tool_calls = calls;
  else delete message.tool_calls;

  // Claude refuses unsigned thinking blocks echoed back on later turns
  const keepSigned = (blocks) => blocks.filter((b) => b?.signature || b?.data);
  for (const holder of [message, message.provider_specific_fields]) {
    if (Array.isArray(holder?.thinking_blocks)) {
      holder.thinking_blocks = keepSigned(holder.thinking_blocks);
    }
  }
  return { message, usage, finish };
}

/** Mark system prompt + newest message with Claude ephemeral cache_control without mutating stored messages. */
export function applyClaudeCacheMarkers(messages, enableCacheMark) {
  if (!enableCacheMark || !messages.length) return messages;
  const mark = { type: "ephemeral" };
  const lastIdx = messages.length - 1;
  return messages.map((m, i) => {
    if (i !== 0 && i !== lastIdx) return m;
    if (typeof m.content === "string" && m.content.length > 0) {
      return { ...m, content: [{ type: "text", text: m.content, cache_control: mark }] };
    }
    if (Array.isArray(m.content) && m.content.length > 0) {
      const copy = m.content.map((part, idx) =>
        idx === m.content.length - 1 && isPlainObject(part)
          ? { ...part, cache_control: mark }
          : part,
      );
      return { ...m, content: copy };
    }
    return { ...m, cache_control: mark };
  });
}

export function defaultReasoningEffort(modelName) {
  const lower = String(modelName || "").toLowerCase();
  return MAX_EFFORT_MODELS.some((m) => lower.includes(m)) ? "max" : "high";
}

export class LlmClient {
  constructor(opts = {}) {
    this.model = opts.model ?? process.env.MODEL_NAME ?? "";
    const baseUrl = opts.baseUrl ?? process.env.MODEL_BASE_URL ?? process.env.OPENAI_BASE_URL ?? "";
    this.chatUrl = `${String(baseUrl).replace(/\/+$/, "")}/chat/completions`;
    this.apiKey = opts.apiKey ?? process.env.MODEL_API_KEY ?? process.env.OPENAI_API_KEY ?? "";
    this.effort = opts.effort ?? process.env.REASONING_EFFORT ?? defaultReasoningEffort(this.model);
    this.maxOutputTokens = Number(opts.maxOutputTokens ?? process.env.MAX_OUTPUT_TOKENS ?? 32000);
    this.idleMs = Number(opts.idleSec ?? process.env.MODEL_IDLE_SEC ?? 1800) * 1000;
    this.cacheMark = this.model.toLowerCase().includes("claude");
    this.retryWaitsMs = Array.isArray(opts.retryWaitsMs) ? opts.retryWaitsMs : DEFAULT_RETRY_WAITS_MS;
    this.sendReasoningEffort = opts.sendReasoningEffort !== false;
    this.sendStreamOptions = opts.sendStreamOptions !== false;
    this.useMaxCompletionTokens = true;
    this.consecutiveUpstreamErrors = 0;
    this.maxUpstreamRetries = Math.max(1, Number(opts.maxUpstreamRetries ?? process.env.LLM_MAX_UPSTREAM_RETRIES ?? 2));
    this.dispatcher = new EnvHttpProxyAgent({
      headersTimeout: this.idleMs,
      bodyTimeout: this.idleMs,
    });
  }

  resetUpstreamErrors() {
    this.consecutiveUpstreamErrors = 0;
  }

  async close() {
    try {
      await this.dispatcher.close();
    } catch {
      // Ignore close errors
    }
  }

  async chat({ session, messages, tools = [], toolChoice = "auto", signal, onText, phase = "worker", effortOverride }) {
    const reqEffort = effortOverride || this.effort;
    let retryIdx = 0;
    let paramAdaptations = 0;
    let callUpstreamErrors = 0;

    while (true) {
      const payload = {
        model: this.model,
        messages: applyClaudeCacheMarkers(messages, this.cacheMark),
        stream: true,
      };
      if (this.sendStreamOptions) {
        payload.stream_options = { include_usage: true };
      }
      if (this.useMaxCompletionTokens) payload.max_completion_tokens = this.maxOutputTokens;
      else payload.max_tokens = this.maxOutputTokens;

      if (this.sendReasoningEffort && reqEffort) {
        payload.reasoning_effort = reqEffort;
      }
      if (Array.isArray(tools) && tools.length > 0) {
        payload.tools = tools;
        payload.tool_choice = toolChoice;
      }

      let error;
      let retry = false;
      let upstream = false;
      let httpStatus = null;
      try {
        const res = await fetch(this.chatUrl, {
          method: "POST",
          body: JSON.stringify(payload),
          signal,
          dispatcher: this.dispatcher,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
        });

        if (res.ok) {
          const contentType = String(res.headers.get("content-type") || "").toLowerCase();
          const reply = contentType.includes("application/json")
            ? parseJsonReply(await res.json(), onText)
            : await readSseReply(res.body, onText);
          this.consecutiveUpstreamErrors = 0;
          if (reply.usage && session) {
            session.reportUsage(this.model, reply.usage, phase);
          }
          return reply;
        }

        httpStatus = res.status;
        const errText = await res.text();
        const snippet = errText.slice(0, 4000);
        if (res.status === 413 || (res.status === 400 && CONTEXT_FULL_RE.test(snippet))) {
          throw new ContextFullError(`model: HTTP ${res.status} context full: ${snippet.slice(0, 300)}`);
        }
        // Auto-adapt if a server rejects stream_options, reasoning_effort (or "max"), or max_completion_tokens
        if (
          res.status === 400
          && paramAdaptations < 4
          && (UNSUPPORTED_PARAM_RE.test(snippet) || /reasoning_effort|stream_options|max_completion_tokens/i.test(snippet))
        ) {
          if (this.sendStreamOptions && /stream_options/i.test(snippet)) {
            this.sendStreamOptions = false;
            paramAdaptations += 1;
            session?.log("endpoint does not accept stream_options; retrying without stream_options");
            continue;
          }
          if (this.sendReasoningEffort && /reasoning_effort/i.test(snippet)) {
            paramAdaptations += 1;
            if (payload.reasoning_effort === "max") {
              this.effort = "high";
              effortOverride = "high";
              session?.log("endpoint rejected reasoning_effort=max; stepping down to high");
              continue;
            }
            this.sendReasoningEffort = false;
            session?.log("endpoint does not accept reasoning_effort; retrying without it");
            continue;
          }
          if (this.useMaxCompletionTokens && /max_completion_tokens/i.test(snippet)) {
            this.useMaxCompletionTokens = false;
            paramAdaptations += 1;
            session?.log("endpoint does not accept max_completion_tokens; switching to max_tokens");
            continue;
          }
        }
        retry = [408, 409, 429].includes(res.status) || res.status >= 500;
        upstream = isUpstreamTimeoutFailure(res.status, snippet);
        error = new (retry ? Error : ModelError)(`model: HTTP ${res.status}: ${snippet.slice(0, 300)}`);
        error.httpStatus = res.status;
      } catch (caught) {
        if (caught instanceof ContextFullError || caught instanceof ModelError) {
          throw caught;
        }
        error = caught instanceof Error ? caught : new Error(String(caught));
        retry = !signal?.aborted;
        upstream = !signal?.aborted && isUpstreamTimeoutFailure(httpStatus, error);
      }

      if (upstream) {
        this.consecutiveUpstreamErrors += 1;
        callUpstreamErrors += 1;
        error.isUpstreamTimeout = true;
        error.consecutiveUpstreamErrors = this.consecutiveUpstreamErrors;
        if (httpStatus != null && error.httpStatus == null) error.httpStatus = httpStatus;
        if (callUpstreamErrors >= this.maxUpstreamRetries) {
          session?.log(
            `[${phase}] ${callUpstreamErrors} consecutive upstream timeout/502/504 failure(s) (total=${this.consecutiveUpstreamErrors}); surfacing for session reset & compaction`,
          );
          throw error;
        }
      }

      const waitMs = retryIdx < this.retryWaitsMs.length ? this.retryWaitsMs[retryIdx] : null;
      retryIdx += 1;
      if (!retry || waitMs === null) throw error;
      session?.log(`[${phase}] ${String(error?.message || error).slice(0, 300)}; retry in ${Math.round(waitMs / 1000)}s`);
      await sleep(waitMs, undefined, { signal });
    }
  }
}
