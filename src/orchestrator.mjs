// DSH Office v1.9.3 Full Headless Hard-Governance Orchestrator for PLE.
// Ports the complete non-UI DSH Office governance engine over PLE WebSocket RPC:
//   - Direct mode (for short <= 600s smoke/MCP checks): single specialist loop with File Broker + 4-tier spill compaction.
//   - Full PMD Hard-Governance mode (for real long-horizon PLE tasks):
//       Stage 0/0.5: Connect task MCP servers + initialize DshOfficeState (`/tmp/.dsh-office/`) + Dual Workspace/MCP Inventory
//       Stage 1: Architect (read-only) -> Freeze SHA-256 Engineering Acceptance Contract + Compiled Checks + Optional Specialist DAG
//       Stage 2: Lease-Based Specialist DAG Scheduler (1-3 specialists with cycle-guarded `after` deps, strict upstream closure guard,
//                shared Blackboard, Disk-Truth Context Anchor, Three-Segment Upstream Handoffs, Role/Path File Broker & Upstream Write Locks)
//       Stage 3/4: Per-Specialist Verification & Rework Loop:
//                  * Zero-Token Compiled Machine Preflight Audit (incl. structured warnings & evidence)
//                  * Binary-Safe CAS Snapshot + Automatic G=1 Regression Rollback
//                  * Programmatic-First Fast Review (0-token fast-reject on mechanical failures)
//                  * Independent PMD Blind Verifier (Veil of Ignorance, read-only, 5-gate audit, tri-state closure, post-review anti-stale SHA-256 guard)
//                  * Disagreement Logging + Per-Node Rework Token Cost Accounting + Same-Model Effort Escalation + Fresh-Handoff Rework

import { Cancelled } from "./protocol.mjs";
import { McpRegistry } from "./mcp-client.mjs";
import { ContextFullError } from "./llm-client.mjs";
import { DshOfficeState, DSH_BLACKBOARD_PATH, normalizeContainerPath, sha256Buf } from "./dsh-state.mjs";
import {
  CLOSURE,
  VERDICT,
  chooseExecutionMode,
  classifyTaskArchetype,
  classifyTaskComplexity,
  compactMessagesProgressiveAsync,
  computeStageDeadline,
  enforceMachineHardGate,
  estimateMessageTokens,
  formatLedgerSummary,
  freezeEngineeringContract,
  nextHigherEffort,
  parseBlindVerdict,
  resolveModelContextProfile,
  shouldEscalateReview,
} from "./dsh-governance.mjs";
import {
  buildArchitectSystemPrompt,
  buildDirectSystemPrompt,
  buildPmdVerifierSystemPrompt,
  buildWorkerSystemPrompt,
} from "./prompts.mjs";
import {
  compileContractMachineChecks,
  runMachineDeliverableAudit,
  runProgrammaticFastReview,
  runWorkspaceInventoryScan,
} from "./engineering-checks.mjs";

const RESULT_CHARS = Number(process.env.TOOL_RESULT_CHARS || 24_000);
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MiB raw cap for view_image multimodal blocks
const WRAP_UP_SEC = Number(process.env.WRAP_UP_SEC || 240);
const BATCH_TOOL_OUTPUT_CAP = Number(process.env.BATCH_TOOL_OUTPUT_CAP || 64_000);
const MAX_NUDGES = 3;
const MIN_STAGE_SEC = 120;

/**
 * Final-Message Completeness Guard:
 * For tasks where `final_message.md` is graded directly, never let a terse rework patch note
 * ("Fixed issues 1 and 2.") wipe out an earlier comprehensive executive engineering summary!
 */
export function mergeFinalSummary(prevSummary = "", reworkSummary = "") {
  const prev = String(prevSummary || "").trim();
  const next = String(reworkSummary || "").trim();
  if (!next) return prev;
  if (!prev) return next;
  const looksTersePatch = next.length < 500 && prev.length > 1000;
  if (looksTersePatch) {
    return `${prev}\n\n---\n### Post-Audit Updates & Final Verified Disposition\n${next}`;
  }
  return next;
}

const IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

function guessImageMime(filePath, bytes) {
  const lower = String(filePath || "").toLowerCase();
  for (const [ext, mime] of Object.entries(IMAGE_MIME)) {
    if (lower.endsWith(ext)) return mime;
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

const WRAP_UP_PROMPT = "Time is almost up for this stage. Stop calling tools immediately and reply with your complete, concise summary.";
const MAX_UPSTREAM_RECOVERIES = 2;

function clipOutput(text, limit = RESULT_CHARS) {
  const str = String(text ?? "");
  if (str.length <= limit) return str;
  const half = Math.floor(limit / 2);
  return `${str.slice(0, half)}\n[... ${str.length - limit} characters clipped ...]\n${str.slice(-half)}`;
}

/**
 * Lossless single-tool output clipper: spills full original output to `/tmp/.dsh-office/tool-cache/`
 * BEFORE clipping the middle so engineers can inspect omitted lines via `read_file(start_line, end_line)`.
 */
async function clipOutputWithSpill(text, { limit = RESULT_CHARS, spillFn = null, spillStep = 0 } = {}) {
  const str = String(text ?? "");
  if (str.length <= limit) return str;
  let spillPath = null;
  if (typeof spillFn === "function") {
    try {
      spillPath = await spillFn(spillStep, str);
    } catch {
      spillPath = null;
    }
  }
  const half = Math.floor(limit / 2);
  const spillHint = spillPath
    ? ` -> full output spilled to ${spillPath}; use read_file with start_line/end_line to inspect omitted lines`
    : "";
  return `${str.slice(0, half)}\n[... ${str.length - limit} characters clipped${spillHint} ...]\n${str.slice(-half)}`;
}

/** Classify transient upstream 502/503/504/timeout/dropped-stream errors eligible for fresh-prefix stage recovery. */
export function isUpstreamTimeoutOr5xxError(err) {
  if (!err || err instanceof Cancelled || err instanceof ContextFullError) return false;
  if (err.name === "ModelError") return false;
  if (err.isUpstreamTimeout || Number(err.consecutiveUpstreamErrors) > 0) return true;
  const status = Number(err.httpStatus ?? err.status ?? err.statusCode ?? 0);
  if (status === 408 || status === 500 || status === 502 || status === 503 || status === 504) return true;
  const msg = String(err.message || err || "");
  const code = String(err.code || err.cause?.code || "");
  return (
    /\b(502|503|504|408)\b|timed?\s*out|timeout|stream ended before|bad gateway|gateway time|upstream|socket hang up|ECONNRESET|ETIMEDOUT|UND_ERR_(HEADERS|BODY)_TIMEOUT/i.test(msg)
    || /^(ETIMEDOUT|ECONNRESET|EPIPE|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT)$/i.test(code)
  );
}

/** Perturb early message prefix on upstream recovery so stateful bridges start a fresh conversation instead of resuming a hung session. */
function tagMessageForFreshPrefix(msg, recoveryAttempt) {
  if (!msg || typeof msg !== "object") return;
  const marker = `[DSH Session Recovery #${recoveryAttempt}: fresh context prefix initialized after upstream timeout/502]`;
  if (typeof msg.content === "string") {
    if (!msg.content.includes(marker)) msg.content += `\n\n${marker}`;
  } else if (Array.isArray(msg.content)) {
    const already = msg.content.some((p) => typeof p?.text === "string" && p.text.includes(marker));
    if (!already) msg.content = [...msg.content, { type: "text", text: `\n\n${marker}` }];
  }
}

/**
 * True-disk deliverable signature probe including sha256sum prefix (with stat fallback)
 * so same-size edits within 1s are detected accurately without being fooled by stray helper writes.
 */
export async function probeDeliverableSignature(session, targetPaths = []) {
  const paths = [...new Set((targetPaths || []).filter((p) => p && !String(p).startsWith("/tmp/")))];
  if (!paths.length || !session) return "";
  try {
    const cmd = paths
      .map((p) => {
        const qp = JSON.stringify(p);
        return `if [ -s ${qp} ] && [ -f ${qp} ]; then h=$(sha256sum -- ${qp} 2>/dev/null | cut -c1-16); st=$(stat -c '%s:%Y' -- ${qp} 2>/dev/null); printf 'DSH_SIG|%s|%s|%s\\n' ${qp} "\${st:-EXISTS}" "$h"; fi`;
      })
      .join("; ");
    const probe = await session.exec(cmd, 15);
    if (probe.exit_code === 0) {
      const raw = String(probe.output || "");
      const sigLines = raw
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("DSH_SIG|"));
      if (sigLines.length > 0) return sigLines.join("|");
      if (!raw.trim()) return "";
    }
  } catch {
    // fall through to protocol readFile fallback
  }
  const parts = [];
  for (const p of paths) {
    try {
      const r = await session.readFile(p);
      if (r?.bytes && r.bytes.length > 0) {
        parts.push(`DSH_SIG|${p}|${r.size}|${sha256Buf(r.bytes).slice(0, 16)}`);
      }
    } catch {
      // file missing on disk
    }
  }
  return parts.join("|");
}

/**
 * Compute full SHA-256 content hashes for post-review anti-stale verification (exec sha256sum/python3 with readFile fallback).
 * Returns { method: "exec" | "readFile" | "none", hashes: Map<string, string | null> } where null means missing.
 */
export async function probeFilesSha256(session, targetPaths = []) {
  const paths = [...new Set((targetPaths || []).filter((p) => p && !String(p).startsWith("/tmp/")))].slice(0, 40);
  const hashes = new Map();
  if (!paths.length || !session) return { method: "none", hashes };
  try {
    const cmd = paths
      .map((p) => {
        const qp = JSON.stringify(p);
        return `if [ -f ${qp} ]; then h=$(sha256sum -- ${qp} 2>/dev/null | awk '{print $1}'); if [ -z "$h" ]; then h=$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' ${qp} 2>/dev/null); fi; printf 'DSH_HASH|%s|%s\\n' ${qp} "\${h:-MISSING}"; else printf 'DSH_HASH|%s|MISSING\\n' ${qp}; fi`;
      })
      .join("; ");
    const probe = await session.exec(cmd, 15);
    if (probe.exit_code === 0) {
      const lines = String(probe.output || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("DSH_HASH|"));
      if (lines.length > 0) {
        for (const line of lines) {
          const firstSep = line.indexOf("|");
          const lastSep = line.lastIndexOf("|");
          if (lastSep > firstSep) {
            const filePath = line.slice(firstSep + 1, lastSep);
            const digest = line.slice(lastSep + 1).trim().toLowerCase();
            hashes.set(filePath, /^[0-9a-f]{64}$/.test(digest) ? digest : null);
          }
        }
        return { method: "exec", hashes };
      }
    }
  } catch {
    // fall through to protocol readFile fallback
  }
  for (const p of paths) {
    try {
      const r = await session.readFile(p);
      if (r?.bytes && !r.truncated) {
        hashes.set(p, sha256Buf(r.bytes));
      } else if (r?.truncated) {
        hashes.set(p, `truncated:${r.size}`);
      } else {
        hashes.set(p, null);
      }
    } catch {
      hashes.set(p, null);
    }
  }
  return { method: "readFile", hashes };
}

/** Format optional structured `warnings` & `evidence` emitted by Machine Preflight for the PMD Blind Verifier. */
function formatMachineWarningsAndEvidence(machineAudit) {
  const rawWarnings = Array.isArray(machineAudit?.warnings) ? machineAudit.warnings : [];
  const rawEvidence = Array.isArray(machineAudit?.evidence) ? machineAudit.evidence : [];
  const warnLines = rawWarnings
    .map((w) => {
      if (typeof w === "string") return w.trim();
      if (w && typeof w === "object") {
        const loc = w.location || w.file || w.path || "";
        const msg = w.detail || w.message || w.reason || JSON.stringify(w);
        return loc ? `${loc}: ${msg}` : String(msg);
      }
      return "";
    })
    .filter(Boolean);
  const evLines = rawEvidence
    .map((e) => {
      if (typeof e === "string") return e.trim();
      if (e && typeof e === "object") {
        const loc = e.location || e.cell || e.file || e.path || "";
        const det = e.detail || e.value || e.message || JSON.stringify(e);
        if (loc && e.file && loc === e.file && !e.detail) return "";
        return loc ? `${loc} · ${det}` : String(det);
      }
      return "";
    })
    .filter(Boolean);

  if (!warnLines.length && !evLines.length) return "";
  const sections = [
    "## Machine Preflight Warnings & Unverified Formula/Audit Evidence (VERIFY INDEPENDENTLY!)",
    "Verify every warning, uncovered formula, cross-file total, and register/reference lint item below independently before issuing VERDICT: PASS.",
  ];
  if (warnLines.length) {
    sections.push("### Warnings");
    for (const w of warnLines.slice(0, 40)) sections.push(`- [WARNING] ${w}`);
    if (warnLines.length > 40) sections.push(`- [... ${warnLines.length - 40} more warning(s)]`);
  }
  if (evLines.length) {
    sections.push("### Audit Evidence");
    for (const e of evLines.slice(0, 50)) sections.push(`- ${e}`);
    if (evLines.length > 50) sections.push(`- [... ${evLines.length - 50} more evidence record(s)]`);
  }
  return sections.join("\n");
}

/**
 * Smart Multi-Specialist DAG Guard (mirrors DSH Office governance.cjs `filterArtificialTempSplits`):
 * Keeps multi-specialist splits ONLY when >= 2 specialists own distinct non-temp workspace deliverables;
 * otherwise collapses artificial `/tmp/` or duplicate splits into 1 cohesive specialist while cleanly merging all `task` scopes!
 */
export function collapseArtificialSpecialistSplits(
  rawSpecialists = [],
  { workdir = "/app", contractDeliverables = [], multiSpecialistEnabled = true } = {},
) {
  const list = Array.isArray(rawSpecialists) ? rawSpecialists : [];
  const isTempLike = (rawPath) => {
    const norm = rawPath ? normalizeContainerPath(rawPath, workdir) : "";
    if (!norm) return true;
    const lower = norm.toLowerCase();
    return lower.startsWith("/tmp/")
      || lower.includes("/.dsh-office/")
      || lower.includes("/.office/")
      || /(^|\/)(temp|scratch|draft-tmp|intermediate)[_-]/i.test(lower);
  };
  const realEntries = list.filter((s) => !isTempLike(s?.deliverable));
  const distinctWorkspaceTargets = new Set(
    realEntries.map((s) => normalizeContainerPath(s.deliverable, workdir).toLowerCase()),
  );
  if (multiSpecialistEnabled && list.length >= 2 && distinctWorkspaceTargets.size >= 2) {
    return list;
  }
  const mergedTask = list.length === 1
    ? String(list[0]?.task || list[0]?.duty || "").trim()
    : list
        .map((m, idx) => {
          const desc = String(m?.task || m?.duty || "").trim();
          if (!desc) return "";
          const label = m?.title || m?.name || `Step ${idx + 1}`;
          return `${idx + 1}. [${label}] ${desc}`;
        })
        .filter(Boolean)
        .join("\n");
  const primaryReal = realEntries[0] || list.find((s) => s?.deliverable && !isTempLike(s.deliverable));
  const fallbackDeliverables = list.flatMap((s) => s.deliverables || []).filter((p) => p && !isTempLike(p));
  return [
    {
      id: "spec_1",
      name: "Principal Engineer",
      title: "Lead Physical Engineer",
      task: mergedTask,
      deliverable: contractDeliverables[0] || primaryReal?.deliverable || "",
      deliverables: contractDeliverables.length ? contractDeliverables : fallbackDeliverables,
      checks: list.flatMap((s) => s.checks || []),
      deps: [],
    },
  ];
}

function parseWorkerSelfStatus(text) {
  const first = String(text || "").trim().split("\n")[0] || "";
  if (/\bblocked\b|受阻/i.test(first)) return "blocked";
  if (/\bpartial\b|部分完成/i.test(first)) return "partial";
  return "done";
}

function makeBuiltinTools(readOnly = false) {
  const tools = [
    {
      type: "function",
      function: {
        name: "bash",
        description: readOnly
          ? "Run a READ-ONLY bash command inside the task container (default 120s, max 600s). Do NOT modify workspace deliverables."
          : "Run a bash command inside the task container (default 120s, max 600s). Returns exit code and stdout/stderr.",
        parameters: {
          type: "object",
          properties: {
            command: { type: "string", description: "Shell command to run via bash -c." },
            timeout_sec: { type: "integer", description: "Optional timeout in seconds (1..600, default 120)." },
          },
          required: ["command"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "read_file",
        description: "Read a UTF-8 text file inside the task container (up to 10 MB), including /tmp/.dsh-office/handoff.md, blackboard.md, and tool-cache/ files. Pass optional 1-based start_line and end_line to slice large logs, CSVs, or code files cleanly.",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Absolute or workdir-relative file path." },
            start_line: { type: "integer", description: "Optional 1-based inclusive start line number for slicing large files." },
            end_line: { type: "integer", description: "Optional 1-based inclusive end line number for slicing large files." },
          },
          required: ["path"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "view_image",
        description: "Visually inspect a PNG/JPEG/WebP/GIF engineering drawing, CAD render, chart, or rendered PDF page (<= 4 MB).",
        parameters: {
          type: "object",
          properties: {
            path: { type: "string", description: "Absolute or workdir-relative image path inside the task container." },
          },
          required: ["path"],
        },
      },
    },
  ];

  if (!readOnly) {
    tools.push(
      {
        type: "function",
        function: {
          name: "write_file",
          description: "Create or overwrite a text file inside the task container via DSH File Broker (pre-write WAL/CAS backed; respects locked upstream deliverables).",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string", description: "Absolute or workdir-relative file path." },
              content: { type: "string", description: "Full UTF-8 text content to write." },
            },
            required: ["path", "content"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "edit_file",
          description: "Replace an exact text snippet inside an existing UTF-8 text file via DSH File Broker (pre-write WAL/CAS backed).",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string", description: "File path to edit." },
              old_text: { type: "string", description: "Exact existing text to replace." },
              new_text: { type: "string", description: "Replacement text." },
              replace_all: { type: "boolean", description: "Replace all occurrences if true (default false)." },
            },
            required: ["path", "old_text", "new_text"],
          },
        },
      },
    );
  }
  return tools;
}

/** Execute a single model tool call safely through DSH File Broker & Circuit Breaker. */
async function executeToolCall({ session, mcp, dsh, fn, readOnly, agentId, agentName, agentRole, round, toolFailCounts, spillFn = null, spillStep = 0 }) {
  let args;
  try {
    args = JSON.parse(fn.arguments || "{}");
    if (typeof args !== "object" || args === null || Array.isArray(args)) {
      throw new Error("arguments must be a JSON object");
    }
    fn.arguments = JSON.stringify(args);
  } catch (err) {
    fn.arguments = "{}";
    return { text: `error: invalid JSON arguments (${err.message}); send a valid JSON object`, failed: true };
  }

  const failKey = fn.name === "mcp_call"
    ? `mcp_call:${args.server || ""}:${args.tool || ""}`
    : fn.name;
  const priorFails = toolFailCounts?.get(failKey) || 0;

  // DSH Builtin-Runtime Circuit Breaker: halt infinite retry loops on repeatedly failing MCP calls
  if (mcp.handles(fn.name) && priorFails >= 4) {
    return {
      text: `[DSH Circuit Breaker] Tool ${failKey} has failed ${priorFails} times in a row and is temporarily blocked to prevent an infinite loop. Stop retrying this call and proceed using workspace files or alternative tools.`,
      failed: true,
    };
  }

  let out = { text: "", failed: false };
  try {
    if (fn.name === "bash") {
      const timeout = args.timeout_sec != null ? Number(args.timeout_sec) : 120;
      const r = await session.exec(args.command, timeout);
      const flags = [r.timed_out ? "TIMED_OUT" : null, r.truncated ? "TRUNCATED" : null].filter(Boolean).join(", ");
      const header = flags ? `exit code ${r.exit_code} (${flags})` : `exit code ${r.exit_code}`;
      out = {
        text: await clipOutputWithSpill(`${header}\n${r.output}`, { limit: RESULT_CHARS, spillFn, spillStep }),
        failed: r.exit_code !== 0 || r.timed_out,
      };
    } else if (fn.name === "read_file") {
      const r = dsh
        ? await dsh.brokerReadFile({ filePath: args.path, agentId, agentName, agentRole })
        : { ok: true, ...(await session.readFile(args.path)) };
      if (!r.ok) {
        out = { text: `error: ${r.reason}`, failed: true };
      } else {
        const note = r.truncated ? `\n[file has ${r.size} bytes; read_file returns at most 10 MB]` : "";
        const fullText = r.bytes.toString("utf8");
        const hasStart = args.start_line != null && args.start_line !== "";
        const hasEnd = args.end_line != null && args.end_line !== "";
        if (hasStart || hasEnd) {
          const rawStart = hasStart ? Math.trunc(Number(args.start_line)) : 1;
          const rawEnd = hasEnd ? Math.trunc(Number(args.end_line)) : Infinity;
          if (!Number.isFinite(rawStart) || (hasEnd && !Number.isFinite(rawEnd))) {
            out = { text: "error: start_line and end_line must be valid integers", failed: true };
          } else {
            const lines = fullText.split(/\r?\n/);
            const totalLines = lines.length;
            const s = Math.max(1, rawStart);
            const e = Math.min(totalLines, rawEnd);
            if (s > totalLines) {
              out = { text: `[EOF: start_line ${s} exceeds file length (${totalLines} lines)]${note}`, failed: false };
            } else if (e < s) {
              out = { text: `error: end_line (${rawEnd}) must be >= start_line (${rawStart})`, failed: true };
            } else {
              let sliced = lines.slice(s - 1, e).map((l, i) => `${s + i}: ${l}`).join("\n");
              if (sliced.length > RESULT_CHARS) {
                sliced = `${sliced.slice(0, RESULT_CHARS)}\n[... Slice truncated at ${RESULT_CHARS} chars; request a smaller start_line/end_line range (total ${totalLines} lines) ...]`;
              } else {
                sliced += `\n[Lines ${s}-${e} of ${totalLines}]`;
              }
              out = { text: sliced + note, failed: false };
            }
          }
        } else {
          const clipped = await clipOutputWithSpill(fullText, { limit: RESULT_CHARS, spillFn, spillStep });
          out = { text: clipped + note, failed: false };
        }
      }
    } else if (fn.name === "view_image") {
      const r = dsh
        ? await dsh.brokerReadFile({ filePath: args.path, agentId, agentName, agentRole })
        : { ok: true, ...(await session.readFile(args.path)) };
      if (!r.ok) {
        out = { text: `error: ${r.reason}`, failed: true };
      } else if (r.truncated || r.bytes.length > MAX_IMAGE_BYTES) {
        out = {
          text: `error: image ${args.path} is ${r.size} bytes (limit 4 MB); resize or crop it via Python/Pillow into /tmp/preview.png and call view_image on that.`,
          failed: true,
        };
      } else {
        const mime = guessImageMime(args.path, r.bytes);
        if (!mime) {
          out = { text: `error: unsupported image format for ${args.path}; convert to PNG/JPEG first.`, failed: true };
        } else {
          const dataUrl = `data:${mime};base64,${r.bytes.toString("base64")}`;
          out = {
            text: `Loaded image ${args.path} (${mime}, ${r.bytes.length} bytes). Inspect the attached image in the following message.`,
            image: { path: args.path, mime, dataUrl },
            failed: false,
          };
        }
      }
    } else if (fn.name === "write_file") {
      if (readOnly) {
        out = { text: "error: write_file is disabled during read-only stage", failed: true };
      } else if (dsh) {
        const r = await dsh.brokerWriteFile({
          filePath: args.path,
          content: args.content,
          agentId,
          agentName,
          agentRole,
          round,
          readOnly,
        });
        out = r.ok
          ? { text: `wrote ${r.size} bytes to ${args.path}`, failed: false }
          : { text: `error: ${r.reason}`, failed: true };
      } else {
        const size = await session.writeFile(args.path, args.content, false);
        out = { text: `wrote ${size} bytes to ${args.path}`, failed: false };
      }
    } else if (fn.name === "edit_file") {
      if (readOnly) {
        out = { text: "error: edit_file is disabled during read-only stage", failed: true };
      } else if (dsh) {
        const r = await dsh.brokerEditFile({
          filePath: args.path,
          oldText: args.old_text,
          newText: args.new_text,
          replaceAll: Boolean(args.replace_all),
          agentId,
          agentName,
          agentRole,
          round,
          readOnly,
        });
        out = r.ok
          ? { text: `edited ${args.path} (${r.replacements} replacement(s), now ${r.size} bytes)`, failed: false }
          : { text: `error: ${r.reason}`, failed: true };
      } else {
        const r = await session.editFile(args.path, args.old_text, args.new_text, Boolean(args.replace_all));
        out = { text: `edited ${args.path} (${r.replacements} replacement(s), now ${r.size} bytes)`, failed: false };
      }
    } else if (mcp.handles(fn.name)) {
      if (readOnly && mcp.isMutatingCall(fn.name, args)) {
        out = {
          text: `[DSH MCP Broker] error: mutating MCP call \`${fn.name}\` is blocked during read-only stage (${agentRole}). Use read-only discovery tools only.`,
          failed: true,
        };
      } else {
        const res = await mcp.execute(fn.name, args);
        const isErr = /^error:/i.test(String(res || "").trim());
        out = {
          text: await clipOutputWithSpill(res, { limit: RESULT_CHARS, spillFn, spillStep }),
          failed: isErr,
        };
      }
    } else {
      out = { text: `error: unknown tool "${fn.name}"`, failed: true };
    }
  } catch (err) {
    if (err instanceof Cancelled) throw err;
    out = { text: `error: ${err?.message || String(err)}`, failed: true };
  }

  // Update DSH tool-failure consecutive counter & inject anti-loop notice at >=2 consecutive fails
  if (toolFailCounts) {
    if (out.failed) {
      const nextFails = priorFails + 1;
      toolFailCounts.set(failKey, nextFails);
      if (nextFails >= 2) {
        out.text += `\n\n[DSH Anti-Loop Notice] Tool \`${failKey}\` failed ${nextFails} consecutive times. Do NOT repeat the exact same failing call; inspect the error carefully, change approach, or write your deliverable with available verified data.`;
      }
    } else {
      toolFailCounts.delete(failKey);
    }
  }
  return out;
}

/**
 * Run one conversation loop (Architect, Specialist Worker, Direct, or PMD Verifier) until the model replies without tools
 * or the stage deadline triggers graceful wrap-up.
 */
async function runAgentStage({
  session,
  llm,
  mcp,
  dsh = null,
  messages,
  phase,
  readOnly = false,
  stageDeadlineMs = null,
  updateSessionSummary = false,
  maxTurns = 200,
  agentId = "worker",
  agentName = "Specialist",
  agentRole = "employee",
  round = 0,
  stageKind = "initial",
  effortOverride = null,
  targetDeliverables = [],
  contextProfile = null,
}) {
  const ctx = contextProfile || resolveModelContextProfile(llm?.model);
  const compactAtTokens = ctx.compactAt;
  const tier3AtTokens = ctx.tier3At;
  const tools = [...makeBuiltinTools(readOnly), ...mcp.getOpenAITools()];
  const toolFailCounts = new Map();
  let nudges = 0;
  let head = "";
  let turns = 0;
  let lastPromptTokens = 0;
  let endedOnEmptyNudge = false;
  let checkpointNudges = 0;
  let lastCompactTurn = -10;
  let upstreamRecoveries = 0;

  const spillFn = dsh ? (idx, content) => dsh.spillToolOutput(idx, content) : null;
  const workspaceTargets = (targetDeliverables || []).filter((p) => p && !String(p).startsWith("/tmp/"));
  const isReworkPhase = !readOnly && phase.includes("rework");
  let stageWorkspaceWrites = 0;

  // Snapshot deliverable sha256/stat signature before rework starts so checkpoint detects actual target file updates!
  const reworkBaselineSig = isReworkPhase ? await probeDeliverableSignature(session, workspaceTargets) : "";

  while (turns < maxTurns) {
    turns += 1;
    if (session.abort.signal.aborted) throw new Cancelled();

    // Proactive 4-tier context compaction with Model-Aware Adaptive Memory:
    //   - Tier 1+2 (lossless disk spill + old script arg trimming) triggers at model-scaled compactAtTokens, preserving ALL turns.
    //   - Destructive Tier 3 turn-folding triggers ONLY under extreme pressure (>= tier3AtTokens) and NEVER during Stage 1 Architect!
    const estTokens = Math.max(estimateMessageTokens(messages), lastPromptTokens);
    const shouldCompact = estTokens >= compactAtTokens
      && (turns - lastCompactTurn >= 2 || estTokens >= Math.floor(compactAtTokens * 1.25));
    if (shouldCompact) {
      const allowTier3 = phase !== "architect" && estTokens >= tier3AtTokens;
      const c = await compactMessagesProgressiveAsync(messages, {
        keepRecent: 10,
        charBudget: Math.floor(compactAtTokens * 2.5),
        hysteresisRatio: 0.72,
        allowTier3,
        spillFn,
      });
      if (c.compacted) {
        lastCompactTurn = turns;
        session.log(
          `[${phase}] proactive compaction tiers=[${c.tiersApplied.join(",")}] allowT3=${allowTier3} trimmed=${c.trimmedCount} spilled=${c.spilledFiles.length} (${c.beforeChars}->${c.afterChars} chars, est=${estTokens}/${compactAtTokens})`,
        );
        lastPromptTokens = Math.min(lastPromptTokens, estimateMessageTokens(messages));
      }
    }

    const effectiveDeadline =
      stageDeadlineMs != null && session.deadlineMs != null
        ? Math.min(stageDeadlineMs, session.deadlineMs)
        : (stageDeadlineMs ?? session.deadlineMs);

    const stageLeftSec = effectiveDeadline != null ? (effectiveDeadline - Date.now()) / 1000 : null;
    const scaledWrapUp = session.budgetSec !== null
      ? Math.min(WRAP_UP_SEC, Math.max(15, Math.floor(session.budgetSec * 0.15)))
      : WRAP_UP_SEC;
    const wrapUpMargin = phase === "worker" || phase === "direct" || phase.includes("rework")
      ? scaledWrapUp
      : Math.min(scaledWrapUp, 90);
    const turnLimitWrap = turns >= maxTurns;
    const wrapUp = turnLimitWrap || (stageLeftSec !== null && stageLeftSec <= wrapUpMargin);
    const wrapPrompt = phase === "architect"
      ? "Turn/time budget reached for planning. Stop calling tools immediately and output the complete Frozen Engineering Acceptance Contract (all 6 sections: Deliverables Manifest, Source Inventory, ALL Hard Constraints G=1, Design Objective O', Verification Plan, and JSON Execution Spec) now."
      : phase.includes("pmd_verify")
        ? "Turn/time budget reached for blind verification. Stop calling tools immediately and output your final VERDICT: PASS, VERDICT: REWORK (with numbered defects), or VERDICT: UNDECIDABLE now."
        : WRAP_UP_PROMPT;

    if (wrapUp && messages.at(-1)?.content !== wrapPrompt) {
      messages.push({ role: "user", content: wrapPrompt });
    }

    let callSignal = session.abort.signal;
    if (stageLeftSec !== null && !wrapUp) {
      const msUntilWrap = Math.max(1000, Math.round((stageLeftSec - wrapUpMargin) * 1000));
      callSignal = AbortSignal.any([session.abort.signal, AbortSignal.timeout(msUntilWrap)]);
    }

    let reply;
    try {
      reply = await llm.chat({
        session,
        messages,
        tools: wrapUp ? [] : tools,
        toolChoice: wrapUp ? "none" : "auto",
        signal: callSignal,
        phase,
        effortOverride: effortOverride || undefined,
        onText: (partial) => {
          if (updateSessionSummary) session.summary = head + partial;
        },
      });
    } catch (err) {
      if (err instanceof ContextFullError) {
        const allowT3 = phase !== "architect" && messages.length > 18;
        const c = await compactMessagesProgressiveAsync(messages, {
          forceHard: true,
          allowTier3: allowT3,
          keepRecent: 6,
          charBudget: Math.min(130_000, Math.floor(compactAtTokens * 1.8)),
          spillFn,
        });
        if (c.compacted) {
          lastCompactTurn = turns;
          lastPromptTokens = estimateMessageTokens(messages);
          session.log(`[${phase}] context-full recovery tiers=[${c.tiersApplied.join(",")}] allowT3=${allowT3} trimmed=${c.trimmedCount} spilled=${c.spilledFiles.length} (${c.beforeChars}->${c.afterChars} chars)`);
          continue;
        }
      }
      if (session.abort.signal.aborted) throw new Cancelled();
      if (callSignal.aborted && !session.abort.signal.aborted) continue;
      if (isUpstreamTimeoutOr5xxError(err)) {
        upstreamRecoveries += 1;
        const leftSec = session.secondsLeft();
        if (upstreamRecoveries <= MAX_UPSTREAM_RECOVERIES && (leftSec === null || leftSec > 60)) {
          const allowT3 = phase !== "architect" && messages.length > 14;
          const c = await compactMessagesProgressiveAsync(messages, {
            forceHard: true,
            allowTier3: allowT3,
            keepRecent: 6,
            charBudget: Math.min(110_000, Math.floor(compactAtTokens * 1.5)),
            spillFn,
          });
          tagMessageForFreshPrefix(messages[1] || messages[0], upstreamRecoveries);
          const reframePrompt = phase === "architect"
            ? `[DSH Upstream Recovery ${upstreamRecoveries}/${MAX_UPSTREAM_RECOVERIES}] Previous call hit an upstream timeout/502 error. A fresh session with compacted context has been started. Continue directly and output the complete Frozen Engineering Acceptance Contract (all 6 sections).`
            : phase.includes("pmd_verify")
              ? `[DSH Upstream Recovery ${upstreamRecoveries}/${MAX_UPSTREAM_RECOVERIES}] Previous verification call hit an upstream timeout/502 error. A fresh session with compacted context has been started. Continue your clean-room audit directly and output your final VERDICT (PASS, REWORK, or UNDECIDABLE).`
              : `[DSH Upstream Recovery ${upstreamRecoveries}/${MAX_UPSTREAM_RECOVERIES}] Previous call hit an upstream timeout/502 error. A fresh session with compacted context has been started. Do NOT restart from scratch — reuse existing scripts/files in /tmp and workspace, finish writing and verifying all target deliverables on disk, and provide your complete summary.`;
          messages.push({ role: "user", content: reframePrompt });
          llm.resetUpstreamErrors?.();
          lastCompactTurn = turns;
          lastPromptTokens = estimateMessageTokens(messages);
          session.log(
            `[${phase}] upstream timeout/502 recovery ${upstreamRecoveries}/${MAX_UPSTREAM_RECOVERIES}: forced fresh session prefix + emergency compaction tiers=[${c.tiersApplied.join(",")}] (${c.beforeChars}->${c.afterChars} chars); err=${String(err?.message || err).slice(0, 180)}`,
          );
          continue;
        }
        const errMsg = String(err?.message || err).slice(0, 300);
        session.log(
          `[${phase}] upstream timeout/502 persisted after ${upstreamRecoveries - 1} recovery attempt(s); gracefully returning with preserved summary/deliverables (${errMsg})`,
        );
        const preserved = (head || (updateSessionSummary ? session.summary : "") || "").trim();
        const fallbackText = preserved
          || `[DSH Graceful Degrade] Stage "${phase}" ended after repeated upstream timeout/502 errors (${errMsg.slice(0, 180)}). Preserved partial workspace deliverables on disk.`;
        if (updateSessionSummary && fallbackText && !session.summary) session.summary = fallbackText;
        return {
          text: fallbackText,
          lastPromptTokens,
          endedOnEmptyNudge: true,
          upstreamFailed: true,
          upstreamError: errMsg,
        };
      }
      throw err;
    }

    const { message, usage, finish } = reply;
    if (usage) {
      const pTok = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0) || 0;
      const oTok = Number(usage.completion_tokens ?? usage.output_tokens ?? 0) || 0;
      const cTok = Number(
        usage.prompt_tokens_details?.cached_tokens
        ?? usage.prompt_cache_hit_tokens
        ?? usage.cache_read_input_tokens
        ?? usage.cache_read_tokens
        ?? 0,
      ) || 0;
      if (pTok) lastPromptTokens = pTok;
      if (dsh && agentId) {
        dsh.recordNodeTokenUsage({
          nodeId: agentId,
          agentName,
          stageKind,
          round,
          inputTokens: pTok,
          outputTokens: oTok,
          cacheReadTokens: cTok,
        });
      }
    }
    const text = head + (message.content ?? "");

    if (wrapUp || !message.tool_calls || message.tool_calls.length === 0) {
      const cutOff = finish === "length";
      const leakedToolCall = !wrapUp && (
        /^\s*(?:```[a-z]*\s*)?(?:DSH_TOOL_CALLS\b|<tool_call>|\{\s*"tool_calls"\s*:)/i.test(text)
        || (text.length > 400 && /"tool_calls"\s*:\s*\[\s*\{\s*"name"\s*:/.test(text.slice(0, 600)))
      );
      if (leakedToolCall && nudges < MAX_NUDGES) {
        nudges += 1;
        messages.push({ role: "assistant", content: text.slice(0, 1000) });
        messages.push({
          role: "user",
          content: "Your last message contained a malformed/unexecuted tool call instead of invoking a tool cleanly. Re-issue a valid tool call (for multi-line Python scripts, ALWAYS use `write_file` to save `/tmp/script.py` and then call `bash` with `python3 /tmp/script.py` — never embed huge scripts inside bash heredocs!).",
        });
        continue;
      }
      if (wrapUp || (text.trim().length > 0 && !cutOff) || nudges >= MAX_NUDGES) {
        if (!text.trim() && nudges >= MAX_NUDGES) endedOnEmptyNudge = true;
        if (message.content) messages.push(message);
        if (updateSessionSummary && text.trim()) session.summary = text.trim();
        return { text: text.trim(), lastPromptTokens, endedOnEmptyNudge };
      }
      nudges += 1;
      head = text;
      // On transient empty replies: NEVER wipe working memory with forceHard Tier-3 fold!
      // Only run gentle Tier 1+2 compaction if repeated or actually above token threshold.
      if (!text.trim() && (nudges >= 2 || estTokens >= compactAtTokens)) {
        const c = await compactMessagesProgressiveAsync(messages, {
          forceHard: false,
          allowTier3: false,
          keepRecent: 8,
          charBudget: Math.floor(compactAtTokens * 2.0),
          spillFn,
        });
        if (c.compacted) {
          session.log(`[${phase}] gentle empty-reply compaction tiers=[${c.tiersApplied.join(",")}] trimmed=${c.trimmedCount}`);
          lastPromptTokens = Math.min(lastPromptTokens, estimateMessageTokens(messages));
        }
      }
      if (message.content) messages.push(message);
      messages.push({
        role: "user",
        content: cutOff
          ? "Your reply was cut off at the token limit; continue directly from where you stopped."
          : "Your previous turn returned empty output (transient drop). Continue directly from where you stopped—do NOT restart or re-read earlier files, and write your final workspace deliverables to disk.",
      });
      continue;
    }

    nudges = 0;
    head = "";
    messages.push(message);

    const attachedImages = [];
    const batchResults = [];
    for (const call of message.tool_calls) {
      session.log(`[${phase}] tool ${call.function.name} ${String(call.function.arguments || "").slice(0, 180)}`);
      const result = await executeToolCall({
        session,
        mcp,
        dsh,
        fn: call.function,
        readOnly,
        agentId,
        agentName,
        agentRole,
        round,
        toolFailCounts,
        spillFn,
        spillStep: messages.length + batchResults.length,
      });
      batchResults.push({ call, result });
      if (result.image) attachedImages.push(result.image);
      if (!result.failed && (call.function.name === "write_file" || call.function.name === "edit_file")) {
        try {
          const parsedArgs = JSON.parse(call.function.arguments || "{}");
          if (parsedArgs?.path && !String(parsedArgs.path).startsWith("/tmp/")) {
            stageWorkspaceWrites += 1;
          }
        } catch {
          // ignore
        }
      }
    }

    // DSH Single-Turn Batch Tool-Output Guard:
    // Prevents a single multi-tool burst (e.g. 10+ parallel read_file calls = 160KB+) from exploding context in one turn.
    const batchTotalChars = batchResults.reduce((acc, item) => acc + String(item.result.text || "").length, 0);
    if (batchResults.length > 1 && batchTotalChars > BATCH_TOOL_OUTPUT_CAP) {
      const perItemCap = Math.max(3600, Math.floor(BATCH_TOOL_OUTPUT_CAP / batchResults.length));
      let spilledBatch = 0;
      for (let bi = 0; bi < batchResults.length; bi += 1) {
        const { call, result } = batchResults[bi];
        const raw = String(result.text || "");
        if (raw.length > perItemCap) {
          let cachePath = null;
          if (spillFn) {
            try {
              cachePath = await spillFn(messages.length + bi, raw);
            } catch {
              cachePath = null;
            }
          }
          const half = Math.max(1200, Math.floor(perItemCap / 2) - 120);
          const hint = cachePath ? ` -> full output spilled to ${cachePath}` : "";
          result.text = `${raw.slice(0, half)}\n[... DSH Batch Guard: trimmed ${raw.length - half * 2} chars from parallel ${call.function.name} burst${hint}; query specific tables/lines with Python instead of bulk-dumping files ...]\n${raw.slice(-half)}`;
          spilledBatch += 1;
        }
      }
      if (spilledBatch > 0) {
        session.log(`[${phase}] DSH Batch Guard trimmed ${spilledBatch}/${batchResults.length} parallel tool outputs (${batchTotalChars} chars -> <=${BATCH_TOOL_OUTPUT_CAP})`);
      }
    }

    for (const { call, result } of batchResults) {
      messages.push({ role: "tool", tool_call_id: call.id, content: result.text });
    }

    const totalLeft = session.secondsLeft();
    if (messages.at(-1)?.role === "tool") {
      const remMin = totalLeft !== null ? `${Math.max(0, Math.floor(totalLeft / 60))} min` : "untimed";
      const turnsLeft = maxTurns - turns;
      const countdown = !readOnly && turnsLeft > 0 && turnsLeft <= 8
        ? ` | FINAL ${turnsLeft} TURNS OF THIS STAGE — WRITE & VERIFY ALL DELIVERABLES ON DISK NOW!`
        : "";
      messages.at(-1).content += `\n[Stage turn ${turns}/${maxTurns} | Task time remaining: ${remMin}${countdown}]`;
    }

    // DSH 3-Tier True-Disk Deliverable & Rework-Update Pace Controller:
    //   - Initial worker: Soft trigger at Turn 14, Hard Mandate at Turn 24, Emergency Mandate at Turn 36 if 0 deliverables exist on disk!
    //   - Rework (missing deliverables): Turn 6 & Turn 14 Direct-Build enforcement.
    //   - Rework (pre-existing deliverables): Turn 14 & Turn 26 Rework-Update enforcement (checks actual disk stat change!).
    const isWritePhase = !readOnly && (phase.includes("worker") || isReworkPhase);
    const checkTurns = isReworkPhase
      ? (reworkBaselineSig ? [14, 26] : [6, 14, 24])
      : [14, 24, 36];
    if (
      isWritePhase
      && checkpointNudges < checkTurns.length
      && checkTurns.includes(turns)
      && messages.at(-1)?.role === "tool"
    ) {
      const targetHint = workspaceTargets.length ? ` (${workspaceTargets.join(", ")})` : "";
      if (isReworkPhase && reworkBaselineSig) {
        const curSig = await probeDeliverableSignature(session, workspaceTargets);
        if (curSig === reworkBaselineSig) {
          checkpointNudges += 1;
          messages.at(-1).content += `\n\n[DSH REWORK UPDATE CHECKPOINT ${checkpointNudges}/${checkTurns.length} - Turn ${turns}/${maxTurns}] NONE of your target workspace deliverables have been UPDATED on disk yet during this rework round${targetHint}! Stop open-ended investigation right now, apply the PMD fixes in your builder script, and regenerate the updated deliverables on disk within the next 3 turns.`;
          session.log(`[${phase}] injected DSH Rework Update Checkpoint ${checkpointNudges}/${checkTurns.length} at turn ${turns}`);
        }
      } else {
        const deliverableExistsOnDisk = workspaceTargets.length > 0
          ? Boolean(await probeDeliverableSignature(session, workspaceTargets))
          : stageWorkspaceWrites > 0;
        if (!deliverableExistsOnDisk) {
          checkpointNudges += 1;
          const strictness = checkpointNudges >= 2 ? "MANDATORY BUILD GATE" : "DELIVERABLE CHECKPOINT";
          messages.at(-1).content += `\n\n[DSH ${strictness} ${checkpointNudges}/${checkTurns.length} - Turn ${turns}/${maxTurns}] ZERO final workspace deliverables exist on disk yet${targetHint}! DO NOT write another /tmp/inspect_*.py exploration script. Persist your verified facts to /tmp/.dsh-office/blackboard.md and IMMEDIATELY write & run /tmp/build_deliverables.py within the next 3 turns to generate a complete, G=1 compliant v1 deliverable on disk. Refine O' ONLY AFTER v1 exists on disk!`;
          session.log(`[${phase}] injected DSH ${strictness} ${checkpointNudges}/${checkTurns.length} at turn ${turns}`);
        }
      }
    }

    if (attachedImages.length > 0) {
      const parts = [
        { type: "text", text: `Attached image(s) from view_image: ${attachedImages.map((i) => i.path).join(", ")}` },
        ...attachedImages.map((img) => ({ type: "image_url", image_url: { url: img.dataUrl } })),
      ];
      messages.push({ role: "user", content: parts });
    }
  }

  return { text: head || session.summary || "", lastPromptTokens, endedOnEmptyNudge };
}

/** Execute one Specialist Node through Work -> Machine Preflight + CAS G=1 Rollback Guard -> Fast-Review / Blind PMD Verify -> Targeted Rework & Escalation. */
async function executeSpecialistNode({
  session,
  llm,
  mcp,
  dsh,
  contract,
  workspaceInv,
  spec,
  specialists,
  completedMap,
  remainingNodes,
  totalMinutes,
  mcpSection,
  maxReworkRounds,
  fastReject,
  allowIntermediateFastPass,
  isTerminalNode,
  contextProfile,
  archetype,
  mcpDiscovery = "",
}) {
  const upstreamRecords = (spec.deps || []).map((depId) => completedMap.get(depId)).filter(Boolean);
  const handoffBlock = dsh.formatThreeSegmentHandoff(upstreamRecords);
  const ledgerAnchor = dsh.buildLedgerContextAnchor({
    currentGoal: session.instruction.slice(0, 300),
    deliverable: spec.deliverable || spec.deliverables[0] || "",
    nodeId: spec.id,
  });
  const teamRosterBlock = specialists.length > 1
    ? [
        "## Specialist Team DAG Roster (focus strictly on your own node)",
        ...specialists.map(
          (s) => `- **${s.name}** (${s.title}, id=\`${s.id}\`) -> \`${s.deliverable || "workspace"}\`${s.deps?.length ? ` [after ${s.deps.join(", ")}]` : ""}${s.id === spec.id ? "  <-- YOU" : ""}`,
        ),
      ].join("\n")
    : "";

  const nodeDeliverables = spec.deliverables.length ? spec.deliverables : contract.deliverables;
  const nodeCompiledChecks = [
    ...(contract.compiledChecks || []),
    ...compileContractMachineChecks(spec.checks || []),
  ];

  const buildInitialUserContent = () => [
    session.instruction,
    "",
    "---",
    `## Frozen Engineering Acceptance Contract (sha256: ${contract.sha256})`,
    contract.raw,
    "",
    ledgerAnchor,
    ...(teamRosterBlock ? ["", teamRosterBlock] : []),
    ...(spec.task ? ["", `## Your Assigned Specialist Scope (${spec.name} — ${spec.title})`, spec.task] : []),
    ...(handoffBlock ? [handoffBlock] : []),
  ].join("\n");

  const nodePrefix = specialists.length > 1 ? `${spec.id}_` : "";
  let currentEffort = llm.effort || "high";
  let effortEscalated = false;
  let undecidableStreak = 0;

  let workerMessages = [
    { role: "system", content: buildWorkerSystemPrompt(session.workdir, mcpSection, totalMinutes, specialists.length > 1 ? spec : null, Boolean(workspaceInv?.hasVisualAssets), archetype) },
    { role: "user", content: buildInitialUserContent() },
  ];

  const baselineFiles = Array.isArray(workspaceInv?.files) ? workspaceInv.files : [];
  const excludeInputPaths = baselineFiles.map((f) => f.abs).filter(Boolean);

  session.log(`[DSH] Executing specialist ${spec.id} (${spec.name}) -> ${spec.deliverable || "(contract deliverables)"}`);
  let workerRes = await runAgentStage({
    session,
    llm,
    mcp,
    dsh,
    messages: workerMessages,
    phase: `${nodePrefix}worker`,
    readOnly: false,
    stageDeadlineMs: computeStageDeadline(session, "worker", { remainingNodes }),
    updateSessionSummary: isTerminalNode,
    maxTurns: 75,
    agentId: spec.id,
    agentName: spec.name,
    agentRole: "employee",
    round: 0,
    stageKind: "initial",
    effortOverride: currentEffort,
    targetDeliverables: nodeDeliverables,
    contextProfile,
  });

  let workerSummary = workerRes.text;
  let finalRecord = null;
  let dynamicMaxRework = maxReworkRounds;

  for (let round = 1; round <= dynamicMaxRework; round += 1) {
    const left = session.secondsLeft();
    if (left !== null && left < WRAP_UP_SEC + MIN_STAGE_SEC) {
      session.log(`[DSH] Skipping PMD blind verify for ${spec.id} round ${round} (only ${Math.round(left)}s remaining)`);
      break;
    }

    session.log(`[DSH] Stage 3/3 (${spec.id}): Zero-Token Compiled Machine Preflight + PMD Audit (round ${round}/${dynamicMaxRework})`);
    let machineAudit = await runMachineDeliverableAudit(session, {
      touchedFiles: [...session.touchedFiles],
      contractText: contract.raw,
      contractDeliverables: nodeDeliverables,
      compiledChecks: nodeCompiledChecks,
      workerSummary,
      excludeInputPaths,
      baselineFiles,
    });
    session.log(
      `[DSH] Machine Preflight (${spec.id}) round ${round}: ran=${machineAudit.ran} candidates=${machineAudit.candidateCount} existing=${machineAudit.existingFiles.length} new=${machineAudit.newFiles?.length || 0} modifiedInputs=${machineAudit.modifiedInputs?.length || 0} hard_failures=${machineAudit.hardFailures.length} warnings=${machineAudit.warnings?.length || 0}`,
    );

    // ---- CAS Snapshot & Automatic G=1 Regression Rollback Guard ----
    const prevBest = dsh.bestSnapshots.get(spec.id);
    const regressedFromVerified = Boolean(
      round > 1
      && prevBest
      && machineAudit.ran
      && (
        (prevBest.hardFailureCount === 0 && machineAudit.hardFailures.length > 0)
        || (machineAudit.hardFailures.length > prevBest.hardFailureCount)
        || (prevBest.files.length > 0 && machineAudit.existingFiles.length === 0)
      ),
    );

    if (regressedFromVerified) {
      const rb = await dsh.restoreBestSnapshot(
        spec.id,
        `Round ${round} regressed (hard_failures ${prevBest.hardFailureCount} -> ${machineAudit.hardFailures.length})`,
      );
      session.log(`[DSH] CAS Regression Rollback (${spec.id}): restored ${rb.restored} verified file(s) from ${prevBest.tag}`);
      // Re-audit after automatic CAS rollback so PMD sees the cleanly restored G=1 state
      machineAudit = await runMachineDeliverableAudit(session, {
        touchedFiles: [...session.touchedFiles],
        contractText: contract.raw,
        contractDeliverables: nodeDeliverables,
        compiledChecks: nodeCompiledChecks,
        workerSummary,
        excludeInputPaths,
        baselineFiles,
      });
    } else if (machineAudit.existingFiles.length > 0) {
      const snap = await dsh.captureDeliverableSnapshot(
        spec.id,
        machineAudit.existingFiles.map((f) => f.path),
        { round, hardFailureCount: machineAudit.hardFailures.length, closed: false, tag: `${spec.id}-r${round}` },
      );
      if (snap) {
        session.log(`[DSH] CAS Snapshot (${spec.id}): saved ${snap.files.length} deliverable(s) tag=${snap.tag} hard_failures=${snap.hardFailureCount}`);
      }
    }

    const employeeStatus = workerRes.endedOnEmptyNudge ? "partial" : parseWorkerSelfStatus(workerSummary);
    const primaryFile = machineAudit.existingFiles[0] || null;

    // ---- Programmatic-First Fast Review (0 LLM review tokens on mechanical failures, or fast-pass on intermediate nodes) ----
    const fastReview = runProgrammaticFastReview({
      machineAudit,
      expectedDeliverables: spec.deliverables,
      employeeOk: !workerRes.endedOnEmptyNudge,
      employeeStatus,
      allowFastPass: allowIntermediateFastPass && !isTerminalNode,
      fastReject,
    });

    let verdict;
    let pmdUpstreamFailed = false;
    let postReviewPrimarySha = primaryFile?.sha256 || null;
    if (fastReview.fastDecided) {
      verdict = fastReview.verdict;
      session.log(`[DSH] Programmatic Fast Review (${spec.id}) round ${round} verdict=${verdict.status} (0 LLM review tokens)`);
    } else {
      const reviewTargetPaths = [
        ...new Set([
          ...machineAudit.existingFiles.map((f) => f.path),
          ...nodeDeliverables,
        ].filter((p) => p && !String(p).startsWith("/tmp/"))),
      ];
      const preReviewHashes = await probeFilesSha256(session, reviewTargetPaths);
      const machineProofBlock = formatMachineWarningsAndEvidence(machineAudit);

      // Fresh conversation — zero worker reasoning trace (Clean-Room Veil of Ignorance)
      const verifyMessages = [
        { role: "system", content: buildPmdVerifierSystemPrompt(session.workdir, mcpSection, Boolean(workspaceInv?.hasVisualAssets), archetype) },
        {
          role: "user",
          content: [
            "## Original Engineering Task",
            session.instruction,
            ...(workspaceInv?.ran ? ["", "## Zero-Token Workspace Source Manifest (for Gate 1 Corpus Coverage Audit)", workspaceInv.reportText] : []),
            ...(mcpDiscovery ? ["", "## Zero-Token MCP World Discovery Map (verify zero missed emails/calendar/app state)", mcpDiscovery] : []),
            "",
            `## Frozen Engineering Acceptance Contract (sha256: ${contract.sha256})`,
            contract.raw,
            ...(spec.task ? ["", `## Audited Specialist Node: ${spec.name} (${spec.title})`, spec.task] : []),
            "",
            "## Zero-Token Deep Compiled Machine Preflight Audit Report (objective disk + inner-ZIP + source-mutation diff checks)",
            machineAudit.reportText,
            ...(machineProofBlock ? ["", machineProofBlock] : []),
            "",
            "## Worker's Delivery Summary (untrusted — verify via Clean-Room independent recomputation from raw inputs AND check Gate 5 completeness)",
            workerSummary || "(no summary provided)",
          ].join("\n"),
        },
      ];

      const verifyRes = await runAgentStage({
        session,
        llm,
        mcp,
        dsh,
        messages: verifyMessages,
        phase: `${nodePrefix}pmd_verify_r${round}`,
        readOnly: true,
        stageDeadlineMs: computeStageDeadline(session, "verify"),
        updateSessionSummary: false,
        maxTurns: 25,
        agentId: spec.id,
        agentName: spec.name,
        agentRole: "pmd",
        round,
        stageKind: "review",
        contextProfile,
      });

      if (verifyRes.upstreamFailed) {
        pmdUpstreamFailed = true;
        verdict = {
          status: VERDICT.UNDECIDABLE,
          closure: CLOSURE.UNDECIDABLE,
          undecidableReason: "need_tool",
          hardBlocked: machineAudit.hardFailures.length > 0,
          overriddenPass: false,
          openIssues: [`PMD blind audit interrupted by repeated upstream timeout/502: ${verifyRes.upstreamError || "upstream error"}`],
          evidence: "",
          comment: "PMD blind audit interrupted by repeated upstream timeout/502; preserving current workspace deliverables.",
          gaps: "",
        };
      } else {
        verdict = enforceMachineHardGate(parseBlindVerdict(verifyRes.text), machineAudit);
        if (verdict.overriddenPass) {
          session.log(`[DSH] Machine Hard-Gate overrode PASS -> REWORK (${machineAudit.hardFailures.length} failure(s))`);
        }

        // Post-Review Anti-Stale SHA-256 Check (mirrors DSH Office main.cjs:1780-1783 & governance.cjs superseded guard):
        // Re-hash deliverables after PMD completes; reject CLOSED if any deliverable mutated or disappeared mid-review!
        if ((verdict.closure === CLOSURE.CLOSED || verdict.status === VERDICT.PASS) && reviewTargetPaths.length > 0) {
          const postReviewHashes = await probeFilesSha256(session, reviewTargetPaths);
          const mutatedPaths = [];
          if (preReviewHashes.method !== "none" && postReviewHashes.method !== "none") {
            for (const p of reviewTargetPaths) {
              if (preReviewHashes.hashes.get(p) !== postReviewHashes.hashes.get(p)) {
                mutatedPaths.push(p);
              }
            }
          }
          if (postReviewHashes.method === "exec") {
            for (const f of machineAudit.existingFiles) {
              if (f.sha256 && /^[0-9a-f]{64}$/i.test(f.sha256)) {
                const postH = postReviewHashes.hashes.get(f.path);
                if (postH !== f.sha256.toLowerCase() && !mutatedPaths.includes(f.path)) {
                  mutatedPaths.push(f.path);
                }
              }
            }
          }
          if (primaryFile?.path && postReviewHashes.hashes.has(primaryFile.path)) {
            if (postReviewHashes.method === "exec" || mutatedPaths.length > 0) {
              postReviewPrimarySha = postReviewHashes.hashes.get(primaryFile.path) ?? null;
            }
          }
          if (mutatedPaths.length > 0) {
            const reason = `Deliverable mutated during PMD review (superseded): ${mutatedPaths.join(", ")}`;
            verdict = {
              ...verdict,
              status: VERDICT.REWORK,
              closure: CLOSURE.UNCLOSED,
              superseded: true,
              hardBlocked: true,
              overriddenPass: true,
              comment: reason,
              openIssues: [reason, ...(verdict.openIssues || [])],
              gaps: `VERDICT: REWORK (superseded — deliverable mutated mid-review)\n1. [FORMAT/MISSING] ${reason}. Re-verify the current on-disk artifact(s) cleanly.`,
            };
            session.log(`[DSH] Anti-Stale Guard (${spec.id}): rejected PASS -> REWORK (superseded: ${mutatedPaths.join(", ")})`);
          }
        }
      }
      session.log(`[DSH] PMD Blind Audit (${spec.id}) round ${round} verdict=${verdict.status}`);
    }

    // Strict Closure Guard (mirrors DSH Office main.cjs:1780-1783):
    // Block PASS/CLOSED if the worker stage ended on repeated empty nudges or self-reported `blocked`.
    if (
      (verdict.closure === CLOSURE.CLOSED || verdict.status === VERDICT.PASS)
      && (workerRes.endedOnEmptyNudge || employeeStatus === "blocked")
    ) {
      const reason = workerRes.endedOnEmptyNudge
        ? "Worker ended on repeated empty replies without clean completion; cannot close as PASS."
        : "Worker self-reported status=blocked; cannot close as PASS while blocked.";
      verdict = {
        ...verdict,
        status: VERDICT.REWORK,
        closure: CLOSURE.UNCLOSED,
        hardBlocked: true,
        overriddenPass: true,
        comment: reason,
        openIssues: [reason, ...(verdict.openIssues || [])],
        gaps: `VERDICT: REWORK (Strict Closure Guard)\n1. [HARD CONSTRAINT] ${reason}`,
      };
      session.log(`[DSH] Strict Closure Guard (${spec.id}): blocked PASS -> REWORK (endedOnEmptyNudge=${workerRes.endedOnEmptyNudge}, employeeStatus=${employeeStatus})`);
    }

    // ---- Disagreement Log (Employee Claim vs Objective Verification — never smoothed over) ----
    if (employeeStatus === "done" && verdict.closure !== CLOSURE.CLOSED) {
      await dsh.recordDisagreement({
        nodeId: spec.id,
        agentName: spec.name,
        deliverable: spec.deliverable || primaryFile?.path || "",
        round,
        agentClaimStatus: employeeStatus,
        verdictClosure: verdict.closure,
        undecidableReason: verdict.undecidableReason || null,
        hardBlocked: Boolean(verdict.hardBlocked),
        machineSummary: `hard_failures=${machineAudit.hardFailures.length}`,
        reviewComment: verdict.comment || verdict.gaps,
      });
    }

    undecidableStreak = verdict.closure === CLOSURE.UNDECIDABLE ? undecidableStreak + 1 : 0;

    // ---- Autonomous Same-Model Effort Escalation (adapted from governance.cjs pickEscalationUpgrade) ----
    let escalatedNow = false;
    if (
      verdict.closure !== CLOSURE.CLOSED
      && !effortEscalated
      && shouldEscalateReview({ closure: verdict.closure, round, maxRework: dynamicMaxRework, undecidableStreak })
    ) {
      const higher = nextHigherEffort(currentEffort);
      const timeLeft = session.secondsLeft();
      if (higher && (timeLeft === null || timeLeft >= WRAP_UP_SEC + MIN_STAGE_SEC * 2)) {
        effortEscalated = true;
        escalatedNow = true;
        currentEffort = higher;
        dynamicMaxRework += 1;
        session.log(`[DSH] Autonomous Effort Escalation (${spec.id}): stepping reasoning_effort -> ${higher} for final recovery round ${round + 1}`);
      }
    }

    const approvedNow = verdict.closure === CLOSURE.CLOSED;
    if (approvedNow && machineAudit.existingFiles.length > 0) {
      await dsh.captureDeliverableSnapshot(
        spec.id,
        machineAudit.existingFiles.map((f) => f.path),
        { round, hardFailureCount: 0, closed: true, tag: `${spec.id}-closed-r${round}` },
      );
    }

    finalRecord = await dsh.recordNodeCheckpoint({
      id: spec.id,
      name: spec.name,
      title: spec.title,
      deliverable: spec.deliverable || primaryFile?.path || "",
      deliverables: nodeDeliverables.length ? nodeDeliverables : machineAudit.existingFiles.map((f) => f.path),
      round,
      closure: verdict.closure,
      undecidableReason: verdict.undecidableReason || null,
      approved: approvedNow,
      status: employeeStatus,
      deliverableSha256: primaryFile?.sha256 || null,
      postReviewSha256: postReviewPrimarySha || null,
      superseded: Boolean(verdict.superseded),
      deliverableBytes: primaryFile?.sizeBytes || 0,
      reviewComment: verdict.comment || "",
      reviewEvidence: verdict.evidence || "",
      machineSummary: `candidates=${machineAudit.candidateCount}, hard_failures=${machineAudit.hardFailures.length}`,
      openIssues: verdict.openIssues || [],
      escalated: escalatedNow,
      fastReview: Boolean(verdict.fastReview),
      report: workerSummary,
    });

    const effectivelyApproved = approvedNow && !finalRecord?.state?.superseded && finalRecord?.state?.closure !== CLOSURE.UNCLOSED;
    if (effectivelyApproved || pmdUpstreamFailed) {
      break;
    }

    if (round >= dynamicMaxRework) {
      break;
    }

    const leftAfterVerify = session.secondsLeft();
    if (leftAfterVerify !== null && leftAfterVerify < WRAP_UP_SEC + MIN_STAGE_SEC) {
      session.log(`[DSH] Not enough time left for rework (${spec.id}) round ${round} (${Math.round(leftAfterVerify)}s left)`);
      break;
    }

    // DSH Three-Segment Fresh Handoff when prior worker context is very heavy or stalled (model-context scaled!)
    const freshTokenCap = contextProfile?.freshHandoffAt || 240_000;
    const needFreshHandoff =
      workerRes.endedOnEmptyNudge
      || workerRes.lastPromptTokens >= freshTokenCap
      || workerMessages.length >= 110;

    const missingAllDeliverables = machineAudit.ran && machineAudit.existingFiles.length === 0;
    const directBuildBanner = missingAllDeliverables
      ? `\n\n[DSH DIRECT BUILD MODE — CRITICAL] ZERO target workspace deliverables exist on disk yet (${nodeDeliverables.join(", ") || "check Frozen Contract"})! DO NOT re-read raw source documents one by one. Your extracted files and solver scripts are ALREADY on disk in /tmp/! Within the next 3 turns, write a clean Python builder script via \`write_file\` into /tmp/build_deliverables.py and execute it via \`bash\` to generate EVERY required workspace deliverable on disk, then verify it.`
      : "";

    const finalMsgNote = "\n\n[FINAL MESSAGE COMPLETENESS REQUIREMENT] Your final reply replaces the session's final_message (which may be directly graded!). Always return a COMPLETE, SELF-CONTAINED engineering executive summary containing all final answers, verified numerical results, dispositions, missing-evidence statements, and deliverable paths — NEVER a terse 'Fixed defects 1-2' patch note!";

    const escalationNote = escalatedNow
      ? `\n\n[DSH Autonomous Escalation] Reasoning effort has been escalated to \`${currentEffort}\`. Carefully re-derive governing physics/code equations from scratch and eliminate every remaining defect.`
      : "";

    if (needFreshHandoff) {
      session.log(
        `[DSH] Dispatching fresh-handoff rework (${spec.id}) round ${round} (prior msgs=${workerMessages.length}, tokens=${workerRes.lastPromptTokens}, empty=${workerRes.endedOnEmptyNudge}, directBuild=${missingAllDeliverables})`,
      );
      const freshAnchor = dsh.buildLedgerContextAnchor({
        currentGoal: session.instruction.slice(0, 300),
        deliverable: spec.deliverable || spec.deliverables[0] || "",
        nodeId: spec.id,
      });
      workerMessages = [
        { role: "system", content: buildWorkerSystemPrompt(session.workdir, mcpSection, totalMinutes, specialists.length > 1 ? spec : null, Boolean(workspaceInv?.hasVisualAssets), archetype) },
        {
          role: "user",
          content: [
            "## Original Engineering Task",
            session.instruction,
            "",
            `## Frozen Engineering Acceptance Contract (sha256: ${contract.sha256})`,
            contract.raw,
            "",
            freshAnchor,
            "",
            "## Existing Workspace Scripts & Machine Audit (reuse already computed scripts on disk!)",
            `Files touched so far: ${[...session.touchedFiles].join(", ") || "(none tracked)"}`,
            machineAudit.reportText,
            "",
            `## Independent PMD Blind Audit Rejected Delivery (Round ${round}/${dynamicMaxRework})`,
            "Reuse valid analysis/solver scripts already saved in /tmp or workspace instead of starting from scratch, fix EVERY defect below (starting with missing deliverables & [HARD CONSTRAINT] items), verify the final deliverables on disk, and reply with a complete updated summary.",
            "",
            verdict.gaps + directBuildBanner + escalationNote + finalMsgNote,
          ].join("\n"),
        },
      ];
    } else {
      session.log(`[DSH] Dispatching targeted rework (${spec.id}) round ${round} to ${spec.name} (directBuild=${missingAllDeliverables})`);
      workerMessages.push({
        role: "user",
        content: [
          `## Independent PMD Blind Audit Rejected Delivery (Round ${round}/${dynamicMaxRework})`,
          "Fix every defect listed below, starting with [HARD CONSTRAINT], [PROVENANCE/SCOPE], and [FORMAT/MISSING] items, then re-verify your updated deliverables before replying with a complete updated delivery summary.",
          "",
          verdict.gaps + directBuildBanner + escalationNote + finalMsgNote,
        ].join("\n"),
      });
    }

    workerRes = await runAgentStage({
      session,
      llm,
      mcp,
      dsh,
      messages: workerMessages,
      phase: `${nodePrefix}worker_rework_r${round}`,
      readOnly: false,
      stageDeadlineMs: computeStageDeadline(session, "rework"),
      updateSessionSummary: isTerminalNode,
      maxTurns: 45,
      agentId: spec.id,
      agentName: spec.name,
      agentRole: "employee",
      round,
      stageKind: "rework",
      effortOverride: currentEffort,
      targetDeliverables: nodeDeliverables,
      contextProfile,
    });
    if (!workerRes.upstreamFailed || !workerSummary) {
      workerSummary = mergeFinalSummary(workerSummary, workerRes.text);
    }
    if (isTerminalNode && workerSummary) session.summary = workerSummary;
    if (workerRes.upstreamFailed) break;
  }

  // Final post-rework safety guard: if last rework regressed from a verified CAS snapshot without another verify round, restore CAS!
  const finalBest = dsh.bestSnapshots.get(spec.id);
  if (finalBest && (!finalRecord || finalRecord.state?.closure !== CLOSURE.CLOSED)) {
    const postAudit = await runMachineDeliverableAudit(session, {
      touchedFiles: [...session.touchedFiles],
      contractText: contract.raw,
      contractDeliverables: nodeDeliverables,
      compiledChecks: nodeCompiledChecks,
      workerSummary,
      excludeInputPaths,
      baselineFiles,
    });
    if (postAudit.ran && postAudit.hardFailures.length > finalBest.hardFailureCount) {
      const rb = await dsh.restoreBestSnapshot(
        spec.id,
        `Final safety rollback: post-rework hard_failures (${postAudit.hardFailures.length}) > best verified snapshot (${finalBest.hardFailureCount})`,
      );
      session.log(`[DSH] Final CAS Safety Rollback (${spec.id}): restored ${rb.restored} verified file(s)`);
    }
  }

  if (!finalRecord) {
    finalRecord = await dsh.recordNodeCheckpoint({
      id: spec.id,
      name: spec.name,
      title: spec.title,
      deliverable: spec.deliverable || "",
      deliverables: nodeDeliverables,
      round: 0,
      closure: CLOSURE.UNCLOSED,
      approved: false,
      status: parseWorkerSelfStatus(workerSummary),
      report: workerSummary,
    });
  }

  return { record: finalRecord, summary: workerSummary };
}

/** Main entry: solve one PLE task session using Full DSH Office v1.9.3 Hard Governance. */
export async function solveTask(session, llm, opts = {}) {
  const maxReworkRounds = Number(opts.maxReworkRounds ?? process.env.MAX_REWORK_ROUNDS ?? 2);
  const mode = chooseExecutionMode(session, opts.mode ?? process.env.DSH_MODE ?? "auto");
  const fastReject = opts.fastReject ?? (String(process.env.DSH_FAST_REJECT ?? "true").toLowerCase() !== "false");
  const allowIntermediateFastPass = opts.allowIntermediateFastPass ?? (String(process.env.DSH_FAST_PASS_INTERMEDIATE ?? "false").toLowerCase() === "true");
  const multiSpecialistEnabled = opts.multiSpecialist ?? (String(process.env.DSH_MULTI_SPECIALIST ?? "true").toLowerCase() !== "false");
  const dagConcurrency = Math.max(1, Math.min(2, Number(opts.dagConcurrency ?? process.env.DSH_DAG_CONCURRENCY ?? 2)));
  const totalMinutes = session.budgetSec !== null ? Math.round(session.budgetSec / 60) : null;
  const contextProfile = resolveModelContextProfile(llm.model, process.env);

  const dsh = new DshOfficeState(session, { persistToTask: mode !== "direct" || opts.persistToTask === true });

  session.log(
    `[DSH] session=${session.id} mode=${mode} model=${llm.model} ctx=${Math.round(contextProfile.contextWindow / 1000)}k(compact=${Math.round(contextProfile.compactAt / 1000)}k/t3=${Math.round(contextProfile.tier3At / 1000)}k) workdir=${session.workdir} budget=${totalMinutes ?? "untimed"}m fastReject=${fastReject} multiSpec=${multiSpecialistEnabled} dagConc=${dagConcurrency}`,
  );

  // Stage 0: Connect task MCP servers (documents, spreadsheets, email, CAD)
  const mcp = new McpRegistry(session);
  await mcp.connectAll();
  const mcpSection = mcp.getPromptSection();
  const mcpDiscovery = mcp.getReadOnlyDiscoverySummary();

  // ---- Fast Direct Mode (smoke / MCP checks / explicit direct) ----
  if (mode === "direct") {
    const messages = [
      { role: "system", content: buildDirectSystemPrompt(session.workdir, mcpSection, totalMinutes) },
      { role: "user", content: session.instruction },
    ];
    const directRes = await runAgentStage({
      session,
      llm,
      mcp,
      dsh,
      messages,
      phase: "direct",
      readOnly: false,
      stageDeadlineMs: computeStageDeadline(session, "direct"),
      updateSessionSummary: true,
      agentId: "direct",
      agentName: "Direct Engineer",
      agentRole: "employee",
      contextProfile,
    });
    session.log(formatLedgerSummary(session, dsh));
    return directRes.text || session.summary;
  }

  // ---- Full DSH Office v1.9.3 Deep Hard-Governance Pipeline ----
  const complexity = classifyTaskComplexity(session.instruction);
  const workspaceInv = await runWorkspaceInventoryScan(session);
  const archetype = classifyTaskArchetype({
    instruction: session.instruction,
    workspaceInv,
    hasMcp: mcp.getToolCount() > 0,
  });
  if (workspaceInv.ran || mcpDiscovery) {
    session.log(
      `[DSH] Stage 0.5: Dual Inventory discovered ${workspaceInv.totalFiles} workspace file(s) (visual=${workspaceInv.hasVisualAssets}, sheets=${workspaceInv.hasSpreadsheets}) & ${mcp.getToolCount()} MCP tool(s) | archetype(rubric=${archetype.isRubricOrMemo}, spatial3D=${archetype.isSpatial3D}, quant=${archetype.isQuantitativeDesign})`,
    );
  }

  session.log(
    `[DSH] Stage 1/3: Architect freezing Engineering Acceptance Contract (multiSpecialistHint=${complexity.suggestMultiSpecialist})`,
  );

  const archPromptParts = [session.instruction];
  if (workspaceInv.ran) {
    archPromptParts.push(
      "\n---\n## Zero-Token Workspace File Manifest (inspect ALL governing specs, drawings, addenda, and models listed below)\n" + workspaceInv.reportText,
    );
  }
  if (mcpDiscovery) {
    archPromptParts.push(
      "\n---\n## Zero-Token MCP World Discovery Map (query relevant read-only apps before freezing contract!)\n" + mcpDiscovery,
    );
  }
  const archUserPrompt = archPromptParts.join("\n");

  const archMessages = [
    { role: "system", content: buildArchitectSystemPrompt(session.workdir, mcpSection, complexity, workspaceInv.hasVisualAssets, archetype) },
    { role: "user", content: archUserPrompt },
  ];
  const archRes = await runAgentStage({
    session,
    llm,
    mcp,
    dsh,
    messages: archMessages,
    phase: "architect",
    readOnly: true,
    stageDeadlineMs: computeStageDeadline(session, "architect"),
    updateSessionSummary: false,
    maxTurns: 12,
    agentId: "architect",
    agentName: "Lead Architect",
    agentRole: "architect",
    stageKind: "initial",
    contextProfile,
  });
  const contract = freezeEngineeringContract(archRes.text);
  const finalArchetype = classifyTaskArchetype({
    instruction: session.instruction,
    workspaceInv,
    hasMcp: mcp.getToolCount() > 0,
    deliverables: contract.deliverables,
  });

  // Smart Multi-Specialist DAG Guard (mirrors DSH Office filterArtificialTempSplits):
  // Only split into 2-3 specialists when >= 2 specialists own DISTINCT real workspace deliverables outside /tmp/;
  // when collapsing artificial /tmp/ splits into 1 specialist, merge all `task` descriptions cleanly!
  const specialists = collapseArtificialSpecialistSplits(contract.specialists, {
    workdir: session.workdir,
    contractDeliverables: contract.deliverables,
    multiSpecialistEnabled,
  });

  // Normalize specialist deliverable paths against workdir for exact File Broker & Machine Check matching
  for (const s of specialists) {
    if (s.deliverable) s.deliverable = normalizeContainerPath(s.deliverable, session.workdir);
    s.deliverables = [...new Set((s.deliverables || []).map((d) => normalizeContainerPath(d, session.workdir)).filter(Boolean))];
  }

  session.log(
    `[DSH] Contract frozen sha256=${contract.sha256} deliverables=${contract.deliverables.length} compiledChecks=${contract.compiledChecks.length} specialists=${specialists.length}`,
  );

  await dsh.initProjectLedger({
    title: session.id,
    goal: session.instruction,
    contract,
    specialists,
  });

  // ---- Stage 2 & 3: Lease-Based Specialist DAG Scheduler ----
  const completedMap = new Map(); // specId -> checkpoint record
  const summaries = [];
  const running = new Set();

  while (completedMap.size < specialists.length) {
    if (session.abort.signal.aborted) throw new Cancelled();
    const ready = specialists.filter(
      (s) => !completedMap.has(s.id) && !running.has(s.id) && (s.deps || []).every((d) => completedMap.has(d)),
    );
    if (!ready.length) break;

    // Strict DAG Upstream Guard (mirrors DSH Office main.cjs:1944-1950):
    // Block dispatching downstream specialists when ANY upstream dependency ended UNCLOSED/not approved.
    const runnable = [];
    for (const s of ready) {
      const blockedBy = (s.deps || []).filter((depId) => {
        const rec = completedMap.get(depId);
        return !rec || rec.state?.closure !== CLOSURE.CLOSED || !rec.state?.approved;
      });
      if (blockedBy.length > 0) {
        const issue = `Upstream not accepted (ended UNCLOSED): ${blockedBy.join(", ")}`;
        session.log(`[DSH] DAG Upstream Guard: blocking downstream specialist ${s.id} (${s.name}) — ${issue}`);
        const blockedRec = await dsh.recordNodeCheckpoint({
          id: s.id,
          name: s.name,
          title: s.title,
          deliverable: s.deliverable || "",
          deliverables: s.deliverables || [],
          round: 0,
          closure: CLOSURE.UNCLOSED,
          approved: false,
          status: "blocked",
          reviewComment: issue,
          openIssues: [issue],
          report: issue,
        });
        completedMap.set(s.id, blockedRec || {
          id: s.id,
          name: s.name,
          title: s.title,
          deliverable: s.deliverable || "",
          process: { round: 0, status: "blocked" },
          state: { closure: CLOSURE.UNCLOSED, approved: false, openIssues: [issue] },
          result: { report: issue },
        });
        summaries.push(`### ${s.name} (${s.title})\n[Blocked] ${issue}`);
        continue;
      }
      runnable.push(s);
    }
    if (!runnable.length) continue;

    const batch = runnable.slice(0, dagConcurrency);
    const remainingNodes = specialists.length - completedMap.size;

    await Promise.all(
      batch.map(async (spec) => {
        running.add(spec.id);
        const claim = await dsh.acquireNodeLease(spec.id, { workerId: `${session.id}:${spec.id}` });
        const leaseId = claim.lease?.leaseId || null;
        const hbTimer = leaseId
          ? setInterval(() => {
              dsh.renewNodeLease(spec.id, leaseId).catch(() => {});
            }, 60_000)
          : null;
        if (hbTimer?.unref) hbTimer.unref();

        try {
          const isTerminalNode = !specialists.some((other) => (other.deps || []).includes(spec.id));
          const res = await executeSpecialistNode({
            session,
            llm,
            mcp,
            dsh,
            contract,
            workspaceInv,
            spec,
            specialists,
            completedMap,
            remainingNodes,
            totalMinutes,
            mcpSection,
            maxReworkRounds,
            fastReject,
            allowIntermediateFastPass,
            isTerminalNode,
            contextProfile,
            archetype: finalArchetype,
            mcpDiscovery,
          });
          completedMap.set(spec.id, res.record);
          if (res.summary) {
            summaries.push(specialists.length > 1 ? `### ${spec.name} (${spec.title})\n${res.summary}` : res.summary);
          }
          if (leaseId) await dsh.releaseNodeLease(spec.id, leaseId, { status: "completed" });
        } catch (err) {
          if (leaseId) await dsh.releaseNodeLease(spec.id, leaseId, { status: "failed", reason: String(err?.message || err) });
          throw err;
        } finally {
          if (hbTimer) clearInterval(hbTimer);
          running.delete(spec.id);
        }
      }),
    );
  }

  session.log(formatLedgerSummary(session, dsh));
  const finalSummary = summaries.join("\n\n").trim();
  return finalSummary || session.summary;
}
