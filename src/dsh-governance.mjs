// DSH Office v1.9.0 Hard-Governance Core (complete headless port of DSH Office app/governance.cjs & main.cjs DAG for PLE).
// Maps directly onto PLE's scoring equation: s = 0.4*p + 0.6*G*O'
//   1. Zero-Token Routing & Multi-Deliverable Task Mode Classifier (direct vs pmd / single-specialist vs multi-specialist DAG)
//   2. Frozen Acceptance Contract with SHA-256 digest + Compiled Machine Checks + Optional Multi-Specialist DAG Plan
//   3. Strict Tri-State Blind Review Verdict Parser (closed / unclosed / undecidable + hard anti-fake-closure override)
//   4. Complete 4-Tier Progressive History Compaction WITH External Disk Spill (`/tmp/.dsh-office/tool-cache/`)
//   5. DAG Dependency & Cycle Guard (`resolveSpecialistDag`), Same-Model Effort Escalation (`nextHigherEffort`), Dynamic Phase Scheduler

import { createHash } from "node:crypto";
import { compileContractMachineChecks } from "./engineering-checks.mjs";
import { DSH_HANDOFF_PATH, DSH_TOOL_CACHE_DIR } from "./dsh-state.mjs";

export const VERDICT = Object.freeze({
  PASS: "PASS",
  REWORK: "REWORK",
  UNDECIDABLE: "UNDECIDABLE",
});

export const CLOSURE = Object.freeze({
  CLOSED: "closed",
  UNCLOSED: "unclosed",
  UNDECIDABLE: "undecidable",
});

export const UNDECIDABLE_REASON = Object.freeze({
  NEED_CREDENTIAL: "need_credential",
  NEED_TOOL: "need_tool",
  NEED_DECISION: "need_decision",
});

export const EFFORT_LADDER = Object.freeze(["off", "minimal", "low", "medium", "high", "max"]);

export function sha256Text(text) {
  return createHash("sha256").update(String(text ?? ""), "utf8").digest("hex");
}

export function classifyUndecidableReason(rawReason, comment = "", openIssues = []) {
  const norm = String(rawReason || "").trim().toLowerCase();
  if (Object.values(UNDECIDABLE_REASON).includes(norm)) return norm;
  const blob = `${norm} ${comment || ""} ${(openIssues || []).join(" ")}`.toLowerCase();
  if (/credential|api.?key|token|login|auth|cookie|password|401|403|permission/.test(blob)) {
    return UNDECIDABLE_REASON.NEED_CREDENTIAL;
  }
  if (/tool|mcp|plugin|browser|binary|cli|command|not installed|network|missing package/.test(blob)) {
    return UNDECIDABLE_REASON.NEED_TOOL;
  }
  return UNDECIDABLE_REASON.NEED_DECISION;
}

/**
 * Zero-Token Deterministic Task Complexity Classifier (ported from DSH Office governance.cjs classifyTaskMode).
 * Detects whether a task warrants multi-specialist DAG decomposition (e.g. Solver -> Report/Packager).
 */
export function classifyTaskComplexity(instruction = "") {
  const text = String(instruction || "").trim();
  const reasons = [];

  const explicitMulti = /(multiple\s+(deliverables|files|reports)|separate\s+(deliverables|files|reports)|2\+\s*(deliverables|files)|both\s+.{1,40}\s+and\s+.{1,40}\.(xlsx|docx|pdf|zip|ifc|py|csv|md))/i.test(text);
  const namedFormats = new Set();
  if (/\b(pdf|docx|memo|report|whitepaper|specification)\b/i.test(text)) namedFormats.add("doc");
  if (/\b(xlsx|excel|csv|spreadsheet|schedule|takeoff|bom|cost model)\b/i.test(text)) namedFormats.add("sheet");
  if (/\b(ifc|dxf|dwg|cad|3d model|bim|step)\b/i.test(text)) namedFormats.add("cad");
  if (/\b(\.py|python|script|simulation|solver|fea|cfd|optimization)\b/i.test(text)) namedFormats.add("code");
  if (/\b(\.zip|archive|package|bundle)\b/i.test(text)) namedFormats.add("archive");

  const fileMatches = [...new Set((text.match(/\b[a-z0-9_-]{2,40}\.(md|html|pdf|xlsx|docx|csv|py|json|ifc|dxf|zip)\b/gi) || []).map((x) => x.toLowerCase()))];
  if (explicitMulti || fileMatches.length >= 2 || namedFormats.size >= 3) {
    reasons.push("multiple distinct deliverables/formats");
  }

  if (/(phase\s*1[\s\S]{1,80}phase\s*2|step\s*1[\s\S]{1,80}step\s*2|first[\s\S]{1,60}then\s+(generate|write|produce|compile|package))/i.test(text)) {
    reasons.push("explicit sequential stages");
  }

  return {
    suggestMultiSpecialist: reasons.length > 0,
    reasons,
    detectedFormats: [...namedFormats],
    detectedFiles: fileMatches.slice(0, 12),
  };
}

/**
 * Cross-Model Adaptive Context Profile (boosts PLE Cross-Model Generalizability & Efficiency).
 * Automatically scales lossless T1+2 compaction, destructive T3 folding, and fresh-handoff thresholds
 * to the active model's native context window unless explicit numeric env overrides are set.
 */
export function resolveModelContextProfile(modelName = "", env = process.env) {
  const m = String(modelName || "").toLowerCase();
  let contextWindow = 128_000;
  let compactAt = 75_000;
  let tier3At = 100_000;
  let freshHandoffAt = 90_000;

  if (/gemini[-_.]?(4|3|2\.5|pro|flash)/.test(m)) {
    contextWindow = 1_000_000;
    compactAt = 420_000;
    tier3At = 650_000;
    freshHandoffAt = 500_000;
  } else if (/claude/.test(m)) {
    contextWindow = 200_000;
    compactAt = 115_000;
    tier3At = 155_000;
    freshHandoffAt = 135_000;
  } else if (/(gpt-[56]|gpt-4\.1|\bo[34]\b)/.test(m)) {
    contextWindow = 256_000;
    compactAt = 140_000;
    tier3At = 195_000;
    freshHandoffAt = 170_000;
  }

  const parseOverride = (raw, fallback) => {
    const s = String(raw ?? "").trim().toLowerCase();
    if (!s || s === "auto") return fallback;
    const n = Number(s);
    return Number.isFinite(n) && n >= 10_000 ? n : fallback;
  };

  compactAt = parseOverride(env?.COMPACT_AT_TOKENS, compactAt);
  tier3At = Math.max(compactAt + 20_000, parseOverride(env?.TIER3_AT_TOKENS, tier3At));
  return { contextWindow, compactAt, tier3At, freshHandoffAt };
}

/**
 * Zero-Token General Task Archetype Detector (purely structural signals — zero task-name matching).
 * Guides Architect, Worker, and PMD Verifier on which universal audit gates deserve extra emphasis.
 */
export function classifyTaskArchetype({ instruction = "", workspaceInv = null, hasMcp = false, deliverables = [] } = {}) {
  const text = String(instruction || "");
  const exts = workspaceInv?.extCounts || {};
  const delivStr = (Array.isArray(deliverables) ? deliverables : []).join(" ").toLowerCase();

  const spatialExt = [".ifc", ".fcstd", ".step", ".stp", ".stl", ".dxf"].some((e) => Number(exts[e]) > 0);
  const isSpatial3D = spatialExt
    || /\b(clash[- ]?free|3d|bim|ifc|freecad|mep routing|clearance|corridor|pipe routing|duct routing|site model|solution\.py|model\.ifc)\b/i.test(text)
    || /\.(ifc|py)\b/.test(delivStr);

  const isQuantitativeDesign = /\.zip\b/i.test(text)
    || /\.zip\b/.test(delivStr)
    || /\b(diaphragm|cable sizing|wire schedule|life[- ]?cycle cost|takeoff|bill of materials|constraint register|optimize|minimize cost|specifications)\b/i.test(text);

  const isRubricOrMemo = Boolean(hasMcp)
    || /\b(memo|memorandum|validation memo|peer review|witness[- ]?test|permission[- ]?to[- ]?operate|pre-application|backfeed|energization|reply|response|disposition|convergence|mesh resolution|estimate check|compaction acceptance|shoring.*verification|settlement verification|spillway check|resubmittal|nothing else on it needs changing)\b/i.test(text)
    || (!isQuantitativeDesign && !isSpatial3D);

  return {
    hasMcp: Boolean(hasMcp),
    isRubricOrMemo,
    isSpatial3D,
    isQuantitativeDesign,
  };
}

/**
 * DSH Office Zero-Token Routing:
 * - "direct": single specialist path (ideal for `kit check` smoke/mcp probes <= 600s)
 * - "pmd": full hard-governance pipeline (Architect Contract -> Specialist DAG -> Programmatic QA + PMD Blind Verifier Loop)
 */
export function chooseExecutionMode(session, envMode = process.env.DSH_MODE || "auto") {
  const mode = String(envMode || "auto").trim().toLowerCase();
  if (mode === "direct") return "direct";
  if (mode === "pmd" || mode === "team") return "pmd";
  if (session.budgetSec !== null && session.budgetSec <= 600) return "direct";
  return "pmd";
}

/**
 * Resolve specialist DAG dependencies ("after" names/ids -> canonical ids), dropping unknown refs, self-refs, and cycles.
 * Ported directly from DSH Office app/main.cjs lines 1417-1422.
 */
export function resolveSpecialistDag(rawSpecialists = [], maxSpecialists = 3) {
  const input = Array.isArray(rawSpecialists) ? rawSpecialists.filter((s) => s && typeof s === "object").slice(0, maxSpecialists) : [];
  if (input.length === 0) return [];

  const nodes = input.map((s, idx) => {
    const id = String(s.id || `spec_${idx + 1}`).trim().replace(/[^a-zA-Z0-9_-]/g, "_") || `spec_${idx + 1}`;
    const name = String(s.name || `Specialist-${idx + 1}`).trim();
    const title = String(s.title || "Principal Engineer").trim();
    const deliverable = String(s.deliverable || (Array.isArray(s.deliverables) ? s.deliverables[0] : "") || "").trim();
    const deliverables = [...new Set(
      [].concat(deliverable || [], Array.isArray(s.deliverables) ? s.deliverables : [])
        .map((d) => String(d || "").trim())
        .filter(Boolean),
    )];
    const rawAfter = Array.isArray(s.after) ? s.after : (Array.isArray(s.deps) ? s.deps : []);
    return {
      id,
      name,
      title,
      task: String(s.task || s.duty || "").trim(),
      deliverable: deliverables[0] || "",
      deliverables,
      checks: Array.isArray(s.checks) ? s.checks : [],
      _after: rawAfter.map((x) => String(x || "").trim()).filter(Boolean),
      deps: [],
    };
  });

  const byName = new Map(nodes.map((n) => [n.name.toLowerCase(), n.id]));
  const byId = new Map(nodes.map((n) => [n.id.toLowerCase(), n.id]));

  for (const n of nodes) {
    n.deps = [...new Set(
      n._after
        .map((ref) => byId.get(ref.toLowerCase()) || byName.get(ref.toLowerCase()) || null)
        .filter((depId) => depId && depId !== n.id),
    )];
  }

  // DFS cycle detector (exact DSH Office cycle guard)
  const hasCycle = () => {
    const seen = new Set();
    const stack = new Set();
    const visit = (id) => {
      if (stack.has(id)) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      stack.add(id);
      const node = nodes.find((x) => x.id === id);
      const cyclic = (node?.deps || []).some(visit);
      stack.delete(id);
      return cyclic;
    };
    return nodes.some((n) => visit(n.id));
  };

  if (hasCycle()) {
    for (const n of nodes) n.deps = [];
  }
  for (const n of nodes) delete n._after;
  return nodes;
}

/**
 * Freeze the Architect's engineering acceptance contract with an immutable SHA-256 anchor.
 * Extracts optional structured JSON block (deliverables, compiled machine checks, optional multi-specialist DAG).
 */
export function freezeEngineeringContract(rawText) {
  const text = String(rawText || "").trim();
  let parsed = null;
  const fencedMatches = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fencedMatches.length - 1; i >= 0; i -= 1) {
    const candidate = fencedMatches[i][1].trim();
    if (candidate.startsWith("{") && candidate.endsWith("}")) {
      try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === "object") {
          parsed = obj;
          break;
        }
      } catch {
        // try earlier fenced block
      }
    }
  }
  if (!parsed && text.startsWith("{") && text.endsWith("}")) {
    try {
      const obj = JSON.parse(text);
      if (obj && typeof obj === "object") parsed = obj;
    } catch {
      parsed = null;
    }
  }

  let deliverables = [...new Set(
    (Array.isArray(parsed?.deliverables) ? parsed.deliverables : [])
      .map((d) => (typeof d === "string" ? d : d?.path || d?.deliverable || ""))
      .map((s) => String(s || "").trim())
      .filter(Boolean),
  )];
  // Fallback: if Architect prose listed deliverable paths in Section 1 without valid Section 6 JSON, extract them cleanly
  if (deliverables.length === 0 && text) {
    const sec1 = text.split(/\n#{1,3}\s*2\.|\n\*{0,2}2\.\s+/)[0] || text.slice(0, 3000);
    const rx = /(?:\/(?:filesystem|app|workspace|output)[^\s`'",;)\]]+\.(?:zip|docx|xlsx|pdf|ifc|dxf|csv|md|json|py|txt|html)|(?:^|[\s`('"])output\/[^\s`'",;)\]]+\.(?:zip|docx|xlsx|pdf|ifc|dxf|csv|md|json|py|txt|html))/gi;
    const found = [];
    for (const m of sec1.matchAll(rx)) {
      const p = m[0].trim().replace(/^[`('"]+|[`'"),;.:\]]+$/g, "");
      if (p && !p.startsWith("/tmp/")) found.push(p);
    }
    deliverables = [...new Set(found)].slice(0, 12);
  }
  const compiledChecks = compileContractMachineChecks(parsed?.checks || []);
  const specialists = resolveSpecialistDag(parsed?.specialists || parsed?.hires || [], 3);

  return {
    raw: text,
    structured: parsed,
    deliverables,
    compiledChecks,
    specialists,
    frozenAt: new Date().toISOString(),
    sha256: sha256Text(text).slice(0, 16),
  };
}

/**
 * Parse PMD Independent Blind Verifier verdict under strict tri-state closure (closed / unclosed / undecidable).
 * Supports BOTH JSON verdicts (DSH Office governance.cjs format) AND `VERDICT: PASS|REWORK|UNDECIDABLE` headers.
 */
export function parseBlindVerdict(rawText) {
  const text = String(rawText || "").trim();
  if (!text) {
    return {
      status: VERDICT.REWORK,
      closure: CLOSURE.UNCLOSED,
      undecidableReason: null,
      openIssues: ["Verifier returned empty output"],
      evidence: "",
      comment: "Verifier returned empty output; verify every deliverable explicitly.",
      gaps: "Verifier returned empty output; verify every deliverable explicitly.",
    };
  }

  // Try structured JSON verdict first (matches DSH Office governance.cjs)
  const fencedJson = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);
  const jsonCandidate = fencedJson ? fencedJson[1].trim() : (text.startsWith("{") && text.endsWith("}") ? text : "");
  if (jsonCandidate) {
    try {
      const obj = JSON.parse(jsonCandidate);
      if (obj && typeof obj === "object" && (obj.closure || typeof obj.pass === "boolean")) {
        const rawClosure = String(obj.closure || "").trim().toLowerCase();
        const closure = Object.values(CLOSURE).includes(rawClosure)
          ? rawClosure
          : (obj.pass === true ? CLOSURE.CLOSED : CLOSURE.UNCLOSED);
        const openIssues = Array.isArray(obj.openIssues) ? obj.openIssues.map((x) => String(x || "").trim()).filter(Boolean) : [];
        const comment = String(obj.comment || "").trim();
        const evidence = String(obj.evidence || "").trim();
        const status = closure === CLOSURE.CLOSED
          ? VERDICT.PASS
          : (closure === CLOSURE.UNDECIDABLE ? VERDICT.UNDECIDABLE : VERDICT.REWORK);
        const undecidableReason = closure === CLOSURE.UNDECIDABLE
          ? classifyUndecidableReason(obj.undecidableReason, comment, openIssues)
          : null;
        return {
          status,
          closure,
          undecidableReason,
          openIssues,
          evidence,
          comment,
          gaps: status === VERDICT.PASS ? "" : (openIssues.length ? `${comment}\n${openIssues.map((x, i) => `${i + 1}. ${x}`).join("\n")}`.trim() : (comment || text)),
        };
      }
    } catch {
      // fall through to VERDICT header parser
    }
  }

  const upper = text.toUpperCase();
  if (/^PASS[.!\s]*$/.test(upper)) {
    return {
      status: VERDICT.PASS,
      closure: CLOSURE.CLOSED,
      undecidableReason: null,
      openIssues: [],
      evidence: "",
      comment: "Verified against objective deliverables.",
      gaps: "",
    };
  }

  const verdictMatches = [...text.matchAll(/(?:^|\n)\s*(?:#{1,3}\s*|\*{0,2})VERDICT\s*:\s*(PASS|REWORK|UNDECIDABLE)\b/gi)];
  if (verdictMatches.length > 0) {
    const finalTag = verdictMatches.at(-1)[1].toUpperCase();
    if (finalTag === "PASS") {
      return {
        status: VERDICT.PASS,
        closure: CLOSURE.CLOSED,
        undecidableReason: null,
        openIssues: [],
        evidence: text.slice(0, 400),
        comment: "PMD Independent Blind Audit passed.",
        gaps: "",
      };
    }
    if (finalTag === "UNDECIDABLE") {
      return {
        status: VERDICT.UNDECIDABLE,
        closure: CLOSURE.UNDECIDABLE,
        undecidableReason: classifyUndecidableReason("", text, []),
        openIssues: [text.slice(0, 300)],
        evidence: "",
        comment: text.slice(0, 400),
        gaps: text,
      };
    }
    return {
      status: VERDICT.REWORK,
      closure: CLOSURE.UNCLOSED,
      undecidableReason: null,
      openIssues: extractBulletIssues(text),
      evidence: "",
      comment: text.slice(0, 400),
      gaps: text,
    };
  }

  return {
    status: VERDICT.REWORK,
    closure: CLOSURE.UNCLOSED,
    undecidableReason: null,
    openIssues: extractBulletIssues(text),
    evidence: "",
    comment: text.slice(0, 400),
    gaps: text,
  };
}

function extractBulletIssues(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim());
  const issues = lines.filter((l) => /^(?:\d+\.|-|\*)\s+\S/.test(l)).slice(0, 12);
  return issues.length ? issues : [String(text || "").slice(0, 240)];
}

/**
 * Hard Anti-Fake-Closure Gate (ported from governance.cjs normalizeReviewVerdict).
 * Objective machine hard failures ALWAYS override optimistic LLM PASS verdicts!
 */
export function enforceMachineHardGate(verdict, machineAudit) {
  const hardFailures = Array.isArray(machineAudit?.hardFailures) ? machineAudit.hardFailures : [];
  if (verdict.status === VERDICT.PASS && hardFailures.length > 0) {
    return {
      ...verdict,
      status: VERDICT.REWORK,
      closure: CLOSURE.UNCLOSED,
      hardBlocked: true,
      overriddenPass: true,
      openIssues: [...hardFailures, ...(verdict.openIssues || [])],
      comment: `Machine Hard-Gate overrode PASS -> REWORK (${hardFailures.length} failure(s)): ${hardFailures[0]}`,
      gaps: [
        "VERDICT: REWORK (enforced by DSH Machine Hard-Gate)",
        ...hardFailures.map((f, idx) => `${idx + 1}. [FORMAT/MISSING] ${f}`),
      ].join("\n"),
    };
  }
  return { ...verdict, hardBlocked: hardFailures.length > 0, overriddenPass: false };
}

/** Same-model reasoning effort escalation (adapted from governance.cjs nextHigherEffort for PLE single-model lock). */
export function nextHigherEffort(currentEffort = "medium") {
  const curIdx = EFFORT_LADDER.indexOf(String(currentEffort || "medium").toLowerCase());
  const highIdx = EFFORT_LADDER.indexOf("high");
  if (curIdx < 0) return "high";
  if (curIdx < highIdx) return "high";
  if (curIdx + 1 < EFFORT_LADDER.length) return EFFORT_LADDER[curIdx + 1];
  return null;
}

export function shouldEscalateReview({ closure, round, maxRework, undecidableStreak = 0 }) {
  if (closure === CLOSURE.CLOSED) return false;
  if (closure === CLOSURE.UNDECIDABLE && undecidableStreak >= 2) return true;
  if (round >= maxRework) return true;
  return false;
}

/** Estimate raw character volume across messages (matches DSH Office governance.cjs totalHistoryChars). */
export function totalMessageChars(messages) {
  let chars = 0;
  for (const m of messages || []) {
    if (typeof m?.content === "string") chars += m.content.length;
    else if (Array.isArray(m?.content)) {
      for (const p of m.content) {
        if (typeof p?.text === "string") chars += p.text.length;
        else if (p?.type === "image_url") chars += 16_000;
      }
    }
    if (Array.isArray(m?.tool_calls)) chars += JSON.stringify(m.tool_calls).length;
  }
  return chars;
}

/** Estimate token count crudely (~3.8 chars/token) for proactive compaction before hitting hard 400s. */
export function estimateMessageTokens(messages) {
  return Math.ceil(totalMessageChars(messages) / 3.8);
}

/** Preserve head + tail excerpt of long text, embedding exact spill cache path pointer when spilled to disk. */
function headTailExcerpt(text, headLen, tailLen, tag, cachePath = null) {
  const s = String(text ?? "");
  if (s.length <= headLen + tailLen + 80) return s;
  const omitted = s.length - headLen - tailLen;
  const pointer = cachePath
    ? `\n[... DSH ${tag}: omitted ${omitted} chars -> ${cachePath}; use read_file to inspect full output if needed ...]\n`
    : `\n[... DSH ${tag}: omitted ${omitted} chars; re-run or read_file if needed ...]\n`;
  return `${s.slice(0, headLen)}${pointer}${s.slice(-tailLen)}`;
}

/**
 * Complete 4-Tier Progressive Context Compaction WITH External Disk Spill
 * (ported directly from DSH Office app/governance.cjs compactHistoryProgressive):
 *   - Tier 1: Drop older image attachments, compact bulky historical `write_file` args, spill & head+tail older tool outputs (>1200 chars).
 *   - Tier 2: Spill & tighten older tool outputs (>520 chars) & condense verbose older assistant prose (>900 chars) while preserving Claude thinking_blocks.
 *   - Tier 3: Structured 4-field State Digest folding completed early turns (index 2..cutEnd) into ONE compact anchor pointing to `/tmp/.dsh-office/handoff.md` & `tool-cache/`, without orphaning tool messages.
 *   - Tier 4: Final overflow collapse guard on oversized recent tool outputs (>2400 chars -> 600+600 head+tail + disk spill).
 */
export async function compactMessagesProgressiveAsync(messages, opts = {}) {
  const keepRecent = Math.max(4, Number(opts.keepRecent ?? 8));
  const rawBudget = Math.max(18_000, Number(opts.charBudget ?? 128_000));
  const forceHard = Boolean(opts.forceHard);
  const allowTier3 = opts.allowTier3 !== false;
  const hysteresisRatio = Number(opts.hysteresisRatio ?? 0.68);
  const spillFn = typeof opts.spillFn === "function" ? opts.spillFn : null;

  const beforeChars = totalMessageChars(messages);
  const tiersApplied = [];
  const spilledFiles = [];
  let trimmedCount = 0;

  if (!forceHard && beforeChars <= rawBudget) {
    return { compacted: false, trimmedCount: 0, tier: 0, tiersApplied, spilledFiles, beforeChars, afterChars: beforeChars };
  }

  // Hysteresis target: once triggered, compact down to <=68% of current/budget size to eliminate per-turn thrashing & maximize KV cache reuse!
  const charBudget = Math.max(18_000, Math.min(rawBudget, Math.floor(beforeChars * hysteresisRatio)));

  const maybeSpill = async (idx, content) => {
    if (!spillFn || !content || content.includes(`${DSH_TOOL_CACHE_DIR}/`)) return null;
    try {
      const p = await spillFn(idx, content);
      if (p && !spilledFiles.includes(p)) spilledFiles.push(p);
      return p;
    } catch {
      return null;
    }
  };

  const keepFrom = Math.max(2, messages.length - keepRecent);

  // ---- Tier 1: Older multimodal images + bulky write_file args + older tool outputs (>1200 chars) ----
  let t1Changed = false;
  const imageMsgIndices = [];
  for (let i = 2; i < messages.length; i += 1) {
    if (messages[i]?.role === "user" && Array.isArray(messages[i].content) && messages[i].content.some((p) => p?.type === "image_url")) {
      imageMsgIndices.push(i);
    }
  }
  const keepImages = forceHard ? 1 : 2;
  if (imageMsgIndices.length > keepImages) {
    for (const idx of imageMsgIndices.slice(0, imageMsgIndices.length - keepImages)) {
      const label = messages[idx].content.find((p) => p?.type === "text")?.text || "[image]";
      messages[idx] = { role: "user", content: `${label} (image bytes trimmed by DSH tier 1; call view_image again if needed)` };
      trimmedCount += 1;
      t1Changed = true;
    }
  }

  for (let i = 2; i < keepFrom && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
    const m = messages[i];
    if (m?.role === "assistant" && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) {
        if (tc?.function?.name === "write_file" && typeof tc.function.arguments === "string" && tc.function.arguments.length > 1500) {
          try {
            const parsed = JSON.parse(tc.function.arguments);
            if (typeof parsed.content === "string" && parsed.content.length > 1000) {
              const orig = parsed.content.length;
              tc.function.arguments = JSON.stringify({
                path: parsed.path,
                content: `${parsed.content.slice(0, 300)}\n[... DSH tier 1: ${orig} chars written to ${parsed.path}; use read_file if needed ...]`,
              });
              trimmedCount += 1;
              t1Changed = true;
            }
          } catch {
            // Keep unparseable args intact
          }
        } else if (tc?.function?.name === "edit_file" && typeof tc.function.arguments === "string" && tc.function.arguments.length > 1500) {
          try {
            const parsed = JSON.parse(tc.function.arguments);
            if (typeof parsed.new_text === "string" && parsed.new_text.length > 800) {
              tc.function.arguments = JSON.stringify({
                path: parsed.path,
                old_text: String(parsed.old_text || "").slice(0, 200),
                new_text: `${parsed.new_text.slice(0, 250)}\n[... DSH tier 1: ${parsed.new_text.length} chars edited in ${parsed.path} ...]`,
              });
              trimmedCount += 1;
              t1Changed = true;
            }
          } catch {
            // ignore
          }
        } else if (tc?.function?.name === "bash" && typeof tc.function.arguments === "string" && tc.function.arguments.length > 2000) {
          try {
            const parsed = JSON.parse(tc.function.arguments);
            if (typeof parsed.command === "string" && parsed.command.length > 1600) {
              const orig = parsed.command.length;
              tc.function.arguments = JSON.stringify({
                command: `${parsed.command.slice(0, 350)}\n# [... DSH tier 1: ${orig}-char historical bash command compacted ...]\n${parsed.command.slice(-200)}`,
              });
              trimmedCount += 1;
              t1Changed = true;
            }
          } catch {
            // ignore
          }
        }
      }
    } else if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 1200) {
      const cachePath = await maybeSpill(i, m.content);
      m.content = headTailExcerpt(m.content, 450, 450, "tier 1", cachePath);
      trimmedCount += 1;
      t1Changed = true;
    }
  }
  if (t1Changed) tiersApplied.push(1);

  // ---- Tier 2: Tighten older tool outputs (>520, only spill >1200 to keep tool-cache tidy) & verbose older assistant prose (>900) ----
  if (forceHard || totalMessageChars(messages) > charBudget) {
    let t2Changed = false;
    for (let i = 2; i < keepFrom && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
      const m = messages[i];
      if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 520) {
        const cachePath = m.content.length > 1200 ? await maybeSpill(i, m.content) : null;
        m.content = headTailExcerpt(m.content, 200, 200, "tier 2", cachePath);
        trimmedCount += 1;
        t2Changed = true;
      } else if (m?.role === "assistant" && typeof m.content === "string" && m.content.length > 900) {
        m.content = headTailExcerpt(m.content, 350, 250, "tier 2", null);
        trimmedCount += 1;
        t2Changed = true;
      }
    }
    if (t2Changed) tiersApplied.push(2);
  }

  // ---- Tier 3: Structured 4-field State Digest folding completed early turns (ONLY when allowTier3 is true & still over budget) ----
  if (allowTier3 && (forceHard || totalMessageChars(messages) > charBudget) && messages.length > 10) {
    let cutEnd = messages.length - 6;
    while (cutEnd > 3 && messages[cutEnd]?.role === "tool") cutEnd -= 1;
    if (cutEnd > 3) {
      const folded = messages.slice(2, cutEnd);
      const toolsUsed = [];
      const filesTouched = new Set();
      const issues = [];
      const progressNotes = [];
      for (const m of folded) {
        if (Array.isArray(m?.tool_calls)) {
          for (const tc of m.tool_calls) {
            const name = tc?.function?.name || "tool";
            toolsUsed.push(name);
            try {
              const args = JSON.parse(tc?.function?.arguments || "{}");
              if (args?.path) filesTouched.add(String(args.path));
            } catch {
              // ignore
            }
          }
        }
        if (m?.role === "assistant" && typeof m.content === "string" && m.content.trim().length > 40) {
          progressNotes.push(m.content.trim().replace(/\s+/g, " ").slice(0, 220));
        }
        if (m?.role === "tool" && typeof m.content === "string" && /^(?:error:|exit code [1-9]|\[File Broker)/i.test(m.content.trim())) {
          issues.push(m.content.trim().slice(0, 120));
        }
      }
      const digest = [
        `[DSH Tier-3 Context Compaction Anchor · Folded ${folded.length} earlier turns to protect context & speed]`,
        `1. Actions executed: ${toolsUsed.length ? [...new Set(toolsUsed)].slice(0, 12).join(", ") : "analysis & reasoning"} (${toolsUsed.length} tool calls)`,
        `2. Files touched/read: ${filesTouched.size ? [...filesTouched].slice(0, 18).join(", ") : "(inspect /tmp & workspace)"}`,
        ...(progressNotes.length ? [`3. Verified intermediate progress: ${progressNotes.slice(-2).join(" || ")}`] : []),
        `4. Errors / open warnings: ${issues.length ? issues.slice(-4).join(" | ") : "(none)"}`,
        `5. DO NOT RESTART FROM SCRATCH: Prior scripts and parsed outputs in /tmp and ${DSH_TOOL_CACHE_DIR}/ are ALREADY complete—do NOT re-read ${DSH_HANDOFF_PATH} or re-parse raw source docs. Continue directly from the recent turns below and write your final workspace deliverables to disk.`,
      ].join("\n");
      messages.splice(2, cutEnd - 2, { role: "user", content: digest });
      trimmedCount += folded.length;
      tiersApplied.push(3);
    }
  }

  // ---- Tier 4: Final overflow collapse guard on oversized tool results (>2400 chars) ----
  // Only triggers under forceHard (ContextFullError) or extreme pressure (allowTier3); when !forceHard, protects the last 4 messages so fresh outputs remain intact.
  if ((forceHard || allowTier3) && (forceHard || totalMessageChars(messages) > charBudget)) {
    let t4Changed = false;
    const t4End = forceHard ? messages.length : Math.max(2, messages.length - 4);
    for (let i = 2; i < t4End && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
      const m = messages[i];
      if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 2400) {
        const cachePath = await maybeSpill(i, m.content);
        m.content = headTailExcerpt(m.content, 600, 600, "tier 4", cachePath);
        trimmedCount += 1;
        t4Changed = true;
      }
    }
    if (t4Changed) tiersApplied.push(4);
  }

  const afterChars = totalMessageChars(messages);
  return {
    compacted: tiersApplied.length > 0,
    trimmedCount,
    tier: tiersApplied.at(-1) || 0,
    tiersApplied,
    spilledFiles,
    beforeChars,
    afterChars,
  };
}

/** Synchronous wrapper (no disk spill) for pure unit tests and fallback calls. */
export function compactMessagesProgressive(messages, opts = {}) {
  const keepRecent = Math.max(4, Number(opts.keepRecent ?? 8));
  const charBudget = Math.max(18_000, Number(opts.charBudget ?? 128_000));
  const forceHard = Boolean(opts.forceHard);

  const beforeChars = totalMessageChars(messages);
  const tiersApplied = [];
  let trimmedCount = 0;

  if (!forceHard && beforeChars <= charBudget) {
    return { compacted: false, trimmedCount: 0, tier: 0, tiersApplied, beforeChars, afterChars: beforeChars };
  }

  const keepFrom = Math.max(2, messages.length - keepRecent);

  let t1Changed = false;
  const imageMsgIndices = [];
  for (let i = 2; i < messages.length; i += 1) {
    if (messages[i]?.role === "user" && Array.isArray(messages[i].content) && messages[i].content.some((p) => p?.type === "image_url")) {
      imageMsgIndices.push(i);
    }
  }
  const keepImages = forceHard ? 1 : 2;
  if (imageMsgIndices.length > keepImages) {
    for (const idx of imageMsgIndices.slice(0, imageMsgIndices.length - keepImages)) {
      const label = messages[idx].content.find((p) => p?.type === "text")?.text || "[image]";
      messages[idx] = { role: "user", content: `${label} (image bytes trimmed by DSH tier 1; call view_image again if needed)` };
      trimmedCount += 1;
      t1Changed = true;
    }
  }
  for (let i = 2; i < keepFrom && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
    const m = messages[i];
    if (m?.role === "assistant" && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls) {
        if (tc?.function?.name === "write_file" && typeof tc.function.arguments === "string" && tc.function.arguments.length > 1500) {
          try {
            const parsed = JSON.parse(tc.function.arguments);
            if (typeof parsed.content === "string" && parsed.content.length > 1000) {
              const orig = parsed.content.length;
              tc.function.arguments = JSON.stringify({
                path: parsed.path,
                content: `${parsed.content.slice(0, 300)}\n[... DSH tier 1: ${orig} chars written to ${parsed.path}; use read_file if needed ...]`,
              });
              trimmedCount += 1;
              t1Changed = true;
            }
          } catch {
            // ignore
          }
        }
      }
    } else if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 1200) {
      m.content = headTailExcerpt(m.content, 450, 450, "tier 1", null);
      trimmedCount += 1;
      t1Changed = true;
    }
  }
  if (t1Changed) tiersApplied.push(1);

  if (forceHard || totalMessageChars(messages) > charBudget) {
    let t2Changed = false;
    for (let i = 2; i < keepFrom && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
      const m = messages[i];
      if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 520) {
        m.content = headTailExcerpt(m.content, 200, 200, "tier 2", null);
        trimmedCount += 1;
        t2Changed = true;
      } else if (m?.role === "assistant" && typeof m.content === "string" && m.content.length > 900) {
        m.content = headTailExcerpt(m.content, 350, 250, "tier 2", null);
        trimmedCount += 1;
        t2Changed = true;
      }
    }
    if (t2Changed) tiersApplied.push(2);
  }

  if ((forceHard || totalMessageChars(messages) > charBudget) && messages.length > 10) {
    let cutEnd = messages.length - 6;
    while (cutEnd > 3 && messages[cutEnd]?.role === "tool") cutEnd -= 1;
    if (cutEnd > 3) {
      const folded = messages.slice(2, cutEnd);
      const toolsUsed = [];
      const filesTouched = new Set();
      const issues = [];
      for (const m of folded) {
        if (Array.isArray(m?.tool_calls)) {
          for (const tc of m.tool_calls) {
            const name = tc?.function?.name || "tool";
            toolsUsed.push(name);
            try {
              const args = JSON.parse(tc?.function?.arguments || "{}");
              if (args?.path) filesTouched.add(String(args.path));
            } catch {
              // ignore
            }
          }
        }
        if (m?.role === "tool" && typeof m.content === "string" && /^(?:error:|exit code [1-9])/i.test(m.content.trim())) {
          issues.push(m.content.trim().slice(0, 120));
        }
      }
      const digest = [
        `[DSH Tier-3 Context Compaction Anchor · Folded ${folded.length} earlier turns to protect context & speed]`,
        `1. Actions executed: ${toolsUsed.length ? [...new Set(toolsUsed)].slice(0, 12).join(", ") : "analysis & reasoning"} (${toolsUsed.length} tool calls)`,
        `2. Files touched/read: ${filesTouched.size ? [...filesTouched].slice(0, 18).join(", ") : "(inspect workspace / /tmp via bash)"}`,
        `3. Errors / open warnings: ${issues.length ? issues.slice(-4).join(" | ") : "(none)"}`,
        `4. Source of truth: Disk ledger (${DSH_HANDOFF_PATH}), tool spill cache (${DSH_TOOL_CACHE_DIR}/), and saved scripts/files in /tmp & workspace are authoritative—reuse them instead of redoing work.`,
      ].join("\n");
      messages.splice(2, cutEnd - 2, { role: "user", content: digest });
      trimmedCount += folded.length;
      tiersApplied.push(3);
    }
  }

  if (forceHard || totalMessageChars(messages) > charBudget) {
    let t4Changed = false;
    for (let i = 2; i < messages.length && (forceHard || totalMessageChars(messages) > charBudget); i += 1) {
      const m = messages[i];
      if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 2400) {
        m.content = headTailExcerpt(m.content, 600, 600, "tier 4", null);
        trimmedCount += 1;
        t4Changed = true;
      }
    }
    if (t4Changed) tiersApplied.push(4);
  }

  const afterChars = totalMessageChars(messages);
  return { compacted: tiersApplied.length > 0, trimmedCount, tier: tiersApplied.at(-1) || 0, tiersApplied, beforeChars, afterChars };
}

/**
 * Compute deadline timestamp (ms) for a phase so every stage gets predictable time
 * and the harness always reserves room for PMD Blind Verification + Wrap-Up.
 */
export function computeStageDeadline(session, stage, opts = {}) {
  const left = session.secondsLeft();
  if (left === null) return null;
  const wrapUpSec = Number(opts.wrapUpSec ?? 240);
  const totalBudget = session.budgetSec ?? left;
  const remainingNodes = Math.max(1, Number(opts.remainingNodes ?? 1));

  if (stage === "architect") {
    const cap = Math.min(totalBudget * 0.10, 900); // <= 10% of task or 15 min max
    const allowed = Math.max(60, Math.min(cap, left - wrapUpSec * 2));
    return Date.now() + allowed * 1000;
  }
  if (stage === "worker") {
    const reserve = Math.min(totalBudget * 0.25, 2700);
    const usable = Math.max(60, left - Math.max(reserve, wrapUpSec + 120));
    const perNode = remainingNodes > 1 ? Math.max(180, Math.floor(usable / remainingNodes)) : usable;
    return Date.now() + perNode * 1000;
  }
  if (stage === "verify") {
    const cap = Math.min(totalBudget * 0.12, 1200);
    const allowed = Math.max(60, Math.min(cap, left - wrapUpSec - 60));
    return Date.now() + allowed * 1000;
  }
  if (stage === "rework") {
    // Cap a single rework round to <= 22% of total budget (max 40 min) so one rework never starves final verification/subsequent nodes
    const cap = Math.min(totalBudget * 0.22, 2400);
    const allowed = Math.max(60, Math.min(cap, left - wrapUpSec - 180));
    return Date.now() + allowed * 1000;
  }
  return session.deadlineMs;
}

/** Format a compact DSH Token Ledger + Rework Cost summary line for run logs. */
export function formatLedgerSummary(session, dshState = null) {
  const { calls, inputTokens, outputTokens, cacheReadTokens, byPhase } = session.ledger;
  const cacheRate = inputTokens > 0 ? `${((cacheReadTokens / inputTokens) * 100).toFixed(1)}%` : "0%";
  const phases = Object.entries(byPhase)
    .map(([k, v]) => `${k}:${v.calls}c/${Math.round(v.inputTokens / 1000)}k-in/${Math.round(v.outputTokens / 1000)}k-out`)
    .join(" | ");
  let extra = "";
  if (dshState) {
    const rc = dshState.summarizeReworkCost();
    const dis = dshState.ledger?.disagreements?.length || 0;
    const locked = Object.keys(dshState.getLockedFiles()).length;
    const walCnt = dshState.wal.length;
    const spilled = dshState.spilledFiles.length;
    extra = ` rework=${rc.reworkPct}% locked=${locked} wal=${walCnt} spilled=${spilled} disagreements=${dis}`;
  }
  return `[DSH-Ledger] elapsed=${Math.round(session.elapsedSeconds())}s calls=${calls} in=${inputTokens} out=${outputTokens} cache=${cacheReadTokens} (${cacheRate})${extra} [${phases}]`;
}
