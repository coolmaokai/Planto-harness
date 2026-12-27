#!/usr/bin/env node
// Offline Kaggle Writeup Chart & Metrics Generator for PLE (zero external dependencies).
// Reads `eval/run.py`'s `results.json` (+ optional `eval/dev_set.yaml`) and outputs:
//   1. score-vs-cost.svg       — Mandatory Kaggle Writeup Figure 2 (Score vs. Cost/Tokens by discipline)
//   2. failure-breakdown.svg   — Mandatory Kaggle Writeup Figure 3 (Discipline & failure-bucket breakdown)
//   3. writeup-metrics.md      — Ready-to-paste summary tables for the <=2,000-word technical report
//
// Usage:
//   node scripts/report-charts.mjs --results runs/<run>/results.json [--dev-set ../ple/eval/dev_set.yaml] [--out report-out]

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DOMAIN_COLORS = {
  "Mechanical engineering": "#2563eb",
  "Electrical engineering": "#d97706",
  "Civil engineering": "#059669",
  "Structural engineering": "#dc2626",
  Unknown: "#64748b",
};

const DOMAIN_SHORT = {
  "Mechanical engineering": "Mechanical",
  "Electrical engineering": "Electrical",
  "Civil engineering": "Civil",
  "Structural engineering": "Structural",
  Unknown: "Other",
};

function escXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Minimal parser for `eval/dev_set.yaml` extracting id -> { domain, grading, title }. */
export function parseDevSetYaml(yamlText) {
  const map = new Map();
  let cur = null;
  for (const rawLine of String(yamlText || "").split(/\r?\n/)) {
    const idMatch = rawLine.match(/^\s*-\s+id:\s*(.+?)\s*$/);
    if (idMatch) {
      cur = { id: idMatch[1].replace(/^['"]|['"]$/g, ""), domain: "Unknown", grading: "unknown", title: "" };
      map.set(cur.id, cur);
      continue;
    }
    if (!cur) continue;
    const domMatch = rawLine.match(/^\s+domain:\s*(.+?)\s*$/);
    if (domMatch) cur.domain = domMatch[1].replace(/^['"]|['"]$/g, "");
    const grdMatch = rawLine.match(/^\s+grading:\s*(.+?)\s*$/);
    if (grdMatch) cur.grading = grdMatch[1].replace(/^['"]|['"]$/g, "");
    const titleMatch = rawLine.match(/^\s+title:\s*(.+?)\s*$/);
    if (titleMatch) cur.title = titleMatch[1].replace(/^['"]|['"]$/g, "");
  }
  return map;
}

/** Extract token counts from a task row regardless of nested key naming conventions. */
function extractTokens(task) {
  const t = task?.tokens && typeof task.tokens === "object" ? task.tokens : {};
  const input = Number(t.input ?? t.input_tokens ?? t.prompt_tokens ?? 0) || 0;
  const cache = Number(t.cache ?? t.cache_read ?? t.cache_read_tokens ?? t.cached_tokens ?? 0) || 0;
  const output = Number(t.output ?? t.output_tokens ?? t.completion_tokens ?? 0) || 0;
  return { input, cache, output, total: input + output };
}

/** Classify a task outcome into failure/quality buckets aligned with s = 0.4*p + 0.6*G*O'. */
export function classifyOutcome(task) {
  const status = String(task.status || "").toLowerCase();
  const kind = String(task.kind || "").toLowerCase();
  if (!task.measured) return "Unmeasured / Fault";
  if (status.includes("timeout") || kind.includes("timeout")) {
    return task.score > 0 ? "Timed Out (Partial)" : "Timed Out (0)";
  }
  if (task.score >= 0.7) return "Strong (>=0.70)";
  if (task.score > 0.405) return "Feasible, Sub-Optimal (0.41-0.69)";
  if (task.score > 0) return "Hard-Gate Capped (<=0.40)";
  return "Zero / Failed (0.00)";
}

/** Compute normalized enriched rows & aggregate KPIs from `results.json`. */
export function analyzeResults(resultsJson, devSetMap = new Map(), pricing = { inputPerM: 5, cachePerM: 0.5, outputPerM: 25 }) {
  const rows = (Array.isArray(resultsJson?.tasks) ? resultsJson.tasks : []).map((t) => {
    const meta = devSetMap.get(t.id) || { domain: "Unknown", grading: "unknown", title: "" };
    const tok = extractTokens(t);
    const uncachedInput = Math.max(0, tok.input - tok.cache);
    const costUsd =
      (uncachedInput / 1e6) * pricing.inputPerM
      + (tok.cache / 1e6) * pricing.cachePerM
      + (tok.output / 1e6) * pricing.outputPerM;
    return {
      id: t.id,
      domain: meta.domain,
      grading: meta.grading,
      title: meta.title,
      score: Number(t.score ?? 0),
      measured: Boolean(t.measured),
      status: String(t.status || ""),
      kind: String(t.kind || ""),
      seconds: Number(t.seconds ?? 0),
      tokens: tok,
      costUsd,
      bucket: classifyOutcome(t),
    };
  });

  const n = rows.length || 1;
  const meanScore = rows.reduce((acc, r) => acc + r.score, 0) / n;
  const totalCostUsd = rows.reduce((acc, r) => acc + r.costUsd, 0);
  const totalInput = rows.reduce((acc, r) => acc + r.tokens.input, 0);
  const totalCache = rows.reduce((acc, r) => acc + r.tokens.cache, 0);
  const totalOutput = rows.reduce((acc, r) => acc + r.tokens.output, 0);
  const meanMinutes = rows.reduce((acc, r) => acc + r.seconds, 0) / n / 60;
  const cacheHitRate = totalInput > 0 ? (totalCache / totalInput) * 100 : 0;

  return {
    submission: resultsJson?.submission || "planto",
    model: resultsJson?.model || "unknown",
    judgeModel: resultsJson?.judge_model || "unknown",
    date: resultsJson?.date || new Date().toISOString(),
    rows,
    summary: {
      taskCount: rows.length,
      measuredCount: rows.filter((r) => r.measured).length,
      meanScore,
      totalCostUsd,
      meanCostUsd: totalCostUsd / n,
      totalInput,
      totalCache,
      totalOutput,
      cacheHitRate,
      meanMinutes,
    },
  };
}

/** Render a grader-specific SVG marker shape centered at (cx, cy). */
function renderGraderMarker(grading, cx, cy, r, fill, stroke) {
  const x = cx.toFixed(1);
  const y = cy.toFixed(1);
  if (grading === "checks-judge") {
    const d = (r + 1.2).toFixed(1);
    const pts = `${x},${(cy - r - 1.2).toFixed(1)} ${(cx + r + 1.2).toFixed(1)},${y} ${x},${(cy + r + 1.2).toFixed(1)} ${(cx - r - 1.2).toFixed(1)},${y}`;
    return `<polygon points="${pts}" fill="${fill}" fill-opacity="0.9" stroke="${stroke}" stroke-width="1.5"/>`;
  }
  if (grading === "rubric") {
    const side = (r * 1.75).toFixed(1);
    const half = r * 0.875;
    return `<rect x="${(cx - half).toFixed(1)}" y="${(cy - half).toFixed(1)}" width="${side}" height="${side}" rx="1.8" fill="${fill}" fill-opacity="0.9" stroke="${stroke}" stroke-width="1.5"/>`;
  }
  return `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${fill}" fill-opacity="0.9" stroke="${stroke}" stroke-width="1.5"/>`;
}

/** Generate clean, self-contained Score-vs-Cost SVG scatter chart with collision-free labels. */
export function renderScoreVsCostSvg(analysis) {
  const W = 1040;
  const H = 600;
  const pad = { top: 88, right: 248, bottom: 72, left: 74 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxCost = Math.max(1, ...analysis.rows.map((r) => r.costUsd)) * 1.14;
  const xOf = (c) => pad.left + (c / maxCost) * plotW;
  const yOf = (s) => pad.top + (1 - Math.max(0, Math.min(1, s))) * plotH;

  const gridLines = [];
  for (let i = 0; i <= 5; i += 1) {
    const s = i * 0.2;
    const y = yOf(s);
    gridLines.push(`<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${pad.left + plotW}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`);
    gridLines.push(`<text x="${pad.left - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="#475569">${(s * 100).toFixed(0)}%</text>`);
  }
  for (let i = 0; i <= 5; i += 1) {
    const c = (maxCost * i) / 5;
    const x = xOf(c);
    gridLines.push(`<line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${pad.top + plotH}" stroke="#f1f5f9" stroke-width="1"/>`);
    gridLines.push(`<text x="${x.toFixed(1)}" y="${pad.top + plotH + 22}" text-anchor="middle" font-size="11.5" fill="#475569">$${c.toFixed(2)}</text>`);
  }

  const meanY = yOf(analysis.summary.meanScore);
  const capY = yOf(0.4);
  const strongY = yOf(0.7);

  // Select informative points to annotate: top Pareto performers, highest-cost runs, and <=40% hard-capped items
  const rowsWithPos = analysis.rows.map((r) => ({
    ...r,
    px: xOf(r.costUsd),
    py: yOf(r.score),
  }));
  const maxRowsToLabel = rowsWithPos.length <= 10 ? rowsWithPos.length : 14;
  const priorityScore = (r) => {
    if (r.score >= 0.95) return 100 - r.costUsd * 0.5;
    if (r.score <= 0.405) return 80 + (r.costUsd > maxCost * 0.45 ? 10 : 0) - r.score * 20;
    if (r.costUsd >= maxCost * 0.62) return 70;
    if (r.score >= 0.8 && r.costUsd <= maxCost * 0.35) return 65;
    return 0;
  };
  const labelTargets = [...rowsWithPos]
    .filter((r) => priorityScore(r) > 0)
    .sort((a, b) => priorityScore(b) - priorityScore(a))
    .slice(0, maxRowsToLabel)
    .sort((a, b) => a.py - b.py || a.px - b.px);

  // Greedy bounding-box collision solver inside plot bounds
  const placedBoxes = rowsWithPos.map((r) => ({
    x1: r.px - 9,
    y1: r.py - 9,
    x2: r.px + 9,
    y2: r.py + 9,
  }));
  // Reserve reference-line label zones on the right edge
  placedBoxes.push(
    { x1: pad.left + plotW - 195, y1: capY - 20, x2: pad.left + plotW, y2: capY + 2 },
    { x1: pad.left + plotW - 150, y1: meanY - 20, x2: pad.left + plotW, y2: meanY + 2 },
  );

  const overlaps = (a, b) => !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
  const labelEls = [];

  for (const r of labelTargets) {
    const shortId = r.id.length > 23 ? `${r.id.slice(0, 21)}..` : r.id;
    const textW = shortId.length * 5.0 + 6;
    const textH = 14;
    const candidates = [
      { dx: 11, dy: 4, anchor: "start" },
      { dx: -11, dy: 4, anchor: "end" },
      { dx: 11, dy: -12, anchor: "start" },
      { dx: -11, dy: -12, anchor: "end" },
      { dx: 11, dy: 18, anchor: "start" },
      { dx: -11, dy: 18, anchor: "end" },
      { dx: 14, dy: -26, anchor: "start" },
      { dx: -14, dy: -26, anchor: "end" },
      { dx: 14, dy: 30, anchor: "start" },
      { dx: -14, dy: 30, anchor: "end" },
      { dx: 22, dy: -40, anchor: "start" },
      { dx: -22, dy: -40, anchor: "end" },
      { dx: 22, dy: 44, anchor: "start" },
      { dx: -22, dy: 44, anchor: "end" },
      { dx: 0, dy: -22, anchor: "middle" },
      { dx: 0, dy: 28, anchor: "middle" },
      { dx: 36, dy: 56, anchor: "start" },
      { dx: -36, dy: 56, anchor: "end" },
      { dx: 36, dy: -54, anchor: "start" },
      { dx: -36, dy: -54, anchor: "end" },
      { dx: 0, dy: 58, anchor: "middle" },
      { dx: 0, dy: -56, anchor: "middle" },
      { dx: 64, dy: 70, anchor: "start" },
      { dx: -64, dy: 70, anchor: "end" },
    ];

    let chosen = null;
    for (const c of candidates) {
      const tx = r.px + c.dx;
      const ty = r.py + c.dy;
      const bx1 = c.anchor === "start" ? tx - 2 : c.anchor === "end" ? tx - textW + 2 : tx - textW / 2;
      const bx2 = bx1 + textW;
      const by1 = ty - 11;
      const by2 = by1 + textH;
      if (bx1 < pad.left + 4 || bx2 > pad.left + plotW - 4 || by1 < pad.top + 4 || by2 > pad.top + plotH - 4) continue;
      const box = { x1: bx1, y1: by1, x2: bx2, y2: by2 };
      if (!placedBoxes.some((b) => overlaps(box, b))) {
        chosen = { tx, ty, anchor: c.anchor, box };
        break;
      }
    }
    if (!chosen) continue;
    placedBoxes.push({
      x1: chosen.box.x1 - 2,
      y1: chosen.box.y1 - 1,
      x2: chosen.box.x2 + 2,
      y2: chosen.box.y2 + 1,
    });
    const dist = Math.hypot(chosen.tx - r.px, chosen.ty - r.py);
    const lx2 = chosen.anchor === "start" ? chosen.tx - 3 : chosen.anchor === "end" ? chosen.tx + 3 : chosen.tx;
    const ly2 = chosen.ty - 3.5;
    const leader = dist > 15
      ? `<line x1="${r.px.toFixed(1)}" y1="${r.py.toFixed(1)}" x2="${lx2.toFixed(1)}" y2="${ly2.toFixed(1)}" stroke="#94a3b8" stroke-width="0.9" stroke-dasharray="2 2"/>`
      : "";
    labelEls.push(
      `${leader}<rect x="${chosen.box.x1.toFixed(1)}" y="${chosen.box.y1.toFixed(1)}" width="${textW.toFixed(1)}" height="${textH}" rx="3" fill="#ffffff" fill-opacity="0.82"/><text x="${chosen.tx.toFixed(1)}" y="${chosen.ty.toFixed(1)}" text-anchor="${chosen.anchor}" font-size="9.5" font-weight="500" fill="#1e293b">${escXml(shortId)}</text>`,
    );
  }

  const dots = rowsWithPos.map((r) => {
    const color = DOMAIN_COLORS[r.domain] || DOMAIN_COLORS.Unknown;
    const radius = r.grading === "checks" ? 6.5 : 6;
    const stroke = r.measured ? "#ffffff" : "#0f172a";
    return `<g>${renderGraderMarker(r.grading, r.px, r.py, radius, color, stroke)}<title>${escXml(`${r.id} | ${r.domain} | ${r.grading} | score=${(r.score * 100).toFixed(1)}% | cost=$${r.costUsd.toFixed(2)}`)}</title></g>`;
  });

  const sideX = pad.left + plotW + 22;
  const legend = Object.entries(DOMAIN_COLORS)
    .filter(([dom]) => dom !== "Unknown" || analysis.rows.some((r) => r.domain === "Unknown"))
    .map(([dom, color], idx) => {
      const y = pad.top + 30 + idx * 26;
      const domRows = analysis.rows.filter((r) => r.domain === dom);
      const domMean = domRows.length ? (domRows.reduce((a, b) => a + b.score, 0) / domRows.length) * 100 : 0;
      return `<circle cx="${sideX + 10}" cy="${y}" r="5.5" fill="${color}"/><text x="${sideX + 23}" y="${y + 4}" font-size="11.5" fill="#1e293b">${escXml(DOMAIN_SHORT[dom])} (${domRows.length}, ${domMean.toFixed(1)}%)</text>`;
    });

  const checksN = analysis.rows.filter((r) => r.grading === "checks").length;
  const cjN = analysis.rows.filter((r) => r.grading === "checks-judge").length;
  const rubN = analysis.rows.filter((r) => r.grading === "rubric").length;
  const graderY = pad.top + 166;
  const kpiY = pad.top + 286;
  const zeroFails = analysis.rows.filter((r) => !r.measured || r.score <= 0).length;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Inter, Arial, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${pad.left}" y="34" font-size="20" font-weight="700" fill="#0f172a">${escXml(analysis.submission)} — PLE Dev Set Score vs. Estimated API Cost</text>
  <text x="${pad.left}" y="58" font-size="12.5" fill="#475569">Model: ${escXml(analysis.model)}  |  Mean Score: ${(analysis.summary.meanScore * 100).toFixed(2)}%  |  Total Est. Cost: $${analysis.summary.totalCostUsd.toFixed(2)}  |  KV Cache Hit: ${analysis.summary.cacheHitRate.toFixed(1)}%</text>

  <!-- Performance regime shading -->
  <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${(strongY - pad.top).toFixed(1)}" fill="#f0fdf4" fill-opacity="0.55"/>
  <rect x="${pad.left}" y="${capY.toFixed(1)}" width="${plotW}" height="${(pad.top + plotH - capY).toFixed(1)}" fill="#fffbeb" fill-opacity="0.7"/>
  <text x="${pad.left + 8}" y="${pad.top + 15}" font-size="10" font-weight="600" fill="#15803d">Strong Delivery Zone (&gt;=70%)</text>
  <text x="${pad.left + 8}" y="${pad.top + plotH - 8}" font-size="10" font-weight="600" fill="#b45309">Asymmetric Cliff Zone (&lt;=40%: G=0 forfeits 0.6·O')</text>

  ${gridLines.join("\n  ")}

  <line x1="${pad.left}" y1="${capY.toFixed(1)}" x2="${pad.left + plotW}" y2="${capY.toFixed(1)}" stroke="#d97706" stroke-width="1.6" stroke-dasharray="6 4"/>
  <text x="${pad.left + plotW - 6}" y="${(capY - 6).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#b45309">G=0 Hard-Constraint Cap (40%)</text>

  <line x1="${pad.left}" y1="${meanY.toFixed(1)}" x2="${pad.left + plotW}" y2="${meanY.toFixed(1)}" stroke="#0f766e" stroke-width="1.8" stroke-dasharray="4 4"/>
  <text x="${pad.left + plotW - 6}" y="${(meanY - 6).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#0f766e">Mean Score (${(analysis.summary.meanScore * 100).toFixed(1)}%)</text>

  <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
  ${labelEls.join("\n  ")}
  ${dots.join("\n  ")}

  <text x="${pad.left + plotW / 2}" y="${H - 20}" text-anchor="middle" font-size="13" font-weight="600" fill="#334155">Estimated API Cost per Task (USD, ref: $5/M in · $0.50/M cache · $25/M out)</text>
  <text x="22" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#334155" transform="rotate(-90 22 ${pad.top + plotH / 2})">Normalized PLE Score (%)</text>

  <!-- Right Sidebar: Disciplines, Grader Markers, Run Summary -->
  <rect x="${sideX - 6}" y="${pad.top}" width="214" height="142" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="${sideX + 6}" y="${pad.top + 18}" font-size="12" font-weight="700" fill="#0f172a">Disciplines (n, mean)</text>
  ${legend.join("\n  ")}

  <rect x="${sideX - 6}" y="${graderY - 12}" width="214" height="106" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
  <text x="${sideX + 6}" y="${graderY + 6}" font-size="12" font-weight="700" fill="#0f172a">Grader Marker Shape</text>
  ${renderGraderMarker("checks", sideX + 10, graderY + 26, 5.5, "#475569", "#ffffff")}
  <text x="${sideX + 23}" y="${graderY + 30}" font-size="11.5" fill="#1e293b">checks (${checksN} tasks)</text>
  ${renderGraderMarker("checks-judge", sideX + 10, graderY + 50, 5.5, "#475569", "#ffffff")}
  <text x="${sideX + 23}" y="${graderY + 54}" font-size="11.5" fill="#1e293b">checks-judge (${cjN} tasks)</text>
  ${renderGraderMarker("rubric", sideX + 10, graderY + 74, 5.5, "#475569", "#ffffff")}
  <text x="${sideX + 23}" y="${graderY + 78}" font-size="11.5" fill="#1e293b">rubric (${rubN} tasks)</text>

  <rect x="${sideX - 6}" y="${kpiY - 12}" width="214" height="156" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="${sideX + 6}" y="${kpiY + 8}" font-size="12" font-weight="700" fill="#0f172a">Run Efficiency Summary</text>
  <text x="${sideX + 6}" y="${kpiY + 30}" font-size="11.5" fill="#334155">Measured: <tspan font-weight="700" fill="#0f172a">${analysis.summary.measuredCount} / ${analysis.summary.taskCount}</tspan></text>
  <text x="${sideX + 6}" y="${kpiY + 50}" font-size="11.5" fill="#334155">Mean Cost: <tspan font-weight="700" fill="#0f172a">$${analysis.summary.meanCostUsd.toFixed(2)} / task</tspan></text>
  <text x="${sideX + 6}" y="${kpiY + 70}" font-size="11.5" fill="#334155">Avg Runtime: <tspan font-weight="700" fill="#0f172a">${analysis.summary.meanMinutes.toFixed(1)} min</tspan></text>
  <text x="${sideX + 6}" y="${kpiY + 90}" font-size="11.5" fill="#334155">KV Cache Hit: <tspan font-weight="700" fill="#0f766e">${analysis.summary.cacheHitRate.toFixed(1)}%</tspan></text>
  <text x="${sideX + 6}" y="${kpiY + 110}" font-size="11.5" fill="#334155">Total Tokens: <tspan font-weight="700" fill="#0f172a">${(analysis.summary.totalInput / 1e6).toFixed(1)}M in</tspan></text>
  <text x="${sideX + 6}" y="${kpiY + 130}" font-size="11.5" fill="#334155">Zero / Faults: <tspan font-weight="700" fill="${zeroFails === 0 ? "#15803d" : "#b91c1c"}">${zeroFails} tasks</tspan></text>
</svg>`;
}

/** Generate Failure Breakdown & Discipline Summary SVG. */
export function renderFailureBreakdownSvg(analysis) {
  const W = 1040;
  const H = 540;
  const disciplines = ["Mechanical engineering", "Electrical engineering", "Civil engineering", "Structural engineering"];
  const buckets = [
    { name: "Strong (>=0.70)", color: "#16a34a" },
    { name: "Feasible, Sub-Optimal (0.41-0.69)", color: "#2563eb" },
    { name: "Hard-Gate Capped (<=0.40)", color: "#f59e0b" },
    { name: "Timed Out (Partial)", color: "#ea580c" },
    { name: "Timed Out (0)", color: "#dc2626" },
    { name: "Zero / Failed (0.00)", color: "#991b1b" },
    { name: "Unmeasured / Fault", color: "#64748b" },
  ];

  const barLeft = 48;
  const barMaxW = 310;
  const capX = barLeft + Math.round(0.4 * barMaxW);
  const meanX = barLeft + Math.round(analysis.summary.meanScore * barMaxW);

  const leftBars = disciplines.map((dom, idx) => {
    const items = analysis.rows.filter((r) => r.domain === dom);
    const mean = items.length ? items.reduce((a, b) => a + b.score, 0) / items.length : 0;
    const capped = items.filter((r) => r.score > 0 && r.score <= 0.405).length;
    const y = 122 + idx * 66;
    const barW = Math.round(mean * barMaxW);
    const color = DOMAIN_COLORS[dom];
    return `
      <text x="${barLeft}" y="${y}" font-size="12.5" font-weight="600" fill="#1e293b">${escXml(DOMAIN_SHORT[dom])} (${items.length} tasks · ${capped} capped &lt;=40%)</text>
      <rect x="${barLeft}" y="${y + 8}" width="${barMaxW}" height="22" rx="5" fill="#f1f5f9"/>
      <rect x="${barLeft}" y="${y + 8}" width="${barW}" height="22" rx="5" fill="${color}"/>
      <text x="${barLeft + barW + 8}" y="${y + 24}" font-size="12.5" font-weight="700" fill="#0f172a">${(mean * 100).toFixed(1)}%</text>`;
  });

  // Grader-type mini summary cards in bottom-left
  const graderTypes = [
    { key: "rubric", label: "Rubric" },
    { key: "checks", label: "Checks" },
    { key: "checks-judge", label: "Checks+Judge" },
  ];
  const graderCards = graderTypes.map((g, idx) => {
    const items = analysis.rows.filter((r) => r.grading === g.key);
    const mean = items.length ? (items.reduce((a, b) => a + b.score, 0) / items.length) * 100 : 0;
    const capped = items.filter((r) => r.score > 0 && r.score <= 0.405).length;
    const cx = barLeft + idx * 130;
    return `
      <rect x="${cx}" y="424" width="120" height="72" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
      <text x="${cx + 10}" y="444" font-size="11" font-weight="700" fill="#475569">${escXml(g.label)} (${items.length})</text>
      <text x="${cx + 10}" y="469" font-size="18" font-weight="800" fill="#0f172a">${items.length ? `${mean.toFixed(1)}%` : "N/A"}</text>
      <text x="${cx + 10}" y="486" font-size="10.5" fill="#b45309">${capped} hard-capped</text>`;
  });

  const rightLeft = 510;
  const rightMaxW = 360;
  const totalTasks = Math.max(1, analysis.rows.length);
  const maxCount = Math.max(1, ...buckets.map((b) => analysis.rows.filter((r) => r.bucket === b.name).length));
  const rightBars = buckets.map((b, idx) => {
    const count = analysis.rows.filter((r) => r.bucket === b.name).length;
    const pct = ((count / totalTasks) * 100).toFixed(0);
    const y = 122 + idx * 46;
    const barW = Math.round((count / maxCount) * rightMaxW);
    return `
      <text x="${rightLeft}" y="${y}" font-size="12.5" font-weight="${count > 0 ? "600" : "400"}" fill="${count > 0 ? "#1e293b" : "#94a3b8"}">${escXml(b.name)}</text>
      <rect x="${rightLeft}" y="${y + 8}" width="${rightMaxW}" height="18" rx="4" fill="#f1f5f9"/>
      <rect x="${rightLeft}" y="${y + 8}" width="${barW}" height="18" rx="4" fill="${b.color}"/>
      <text x="${rightLeft + barW + 8}" y="${y + 22}" font-size="12" font-weight="700" fill="${count > 0 ? "#0f172a" : "#94a3b8"}">${count}${count > 0 ? ` (${pct}%)` : ""}</text>`;
  });

  const zeroCrashCount = analysis.rows.filter((r) => r.bucket.includes("Timed Out") || r.bucket.includes("Zero") || r.bucket.includes("Unmeasured")).length;
  const cappedCount = analysis.rows.filter((r) => r.bucket === "Hard-Gate Capped (<=0.40)").length;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Inter, Arial, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="48" y="36" font-size="20" font-weight="700" fill="#0f172a">${escXml(analysis.submission)} — Discipline Scores &amp; Failure Breakdown</text>
  <text x="48" y="58" font-size="12.5" fill="#475569">Dev Set Tasks: ${analysis.summary.taskCount}  |  Measured: ${analysis.summary.measuredCount}  |  Mean Score: ${(analysis.summary.meanScore * 100).toFixed(2)}%  |  Avg Runtime: ${analysis.summary.meanMinutes.toFixed(1)} min  |  KV Cache: ${analysis.summary.cacheHitRate.toFixed(1)}%</text>

  <!-- Left Panel -->
  <rect x="28" y="76" width="440" height="436" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.2"/>
  <text x="48" y="102" font-size="14" font-weight="700" fill="#0f172a">Mean Score by Engineering Discipline</text>
  ${leftBars.join("\n")}
  <line x1="${capX}" y1="112" x2="${capX}" y2="376" stroke="#d97706" stroke-width="1.2" stroke-dasharray="4 3"/>
  <text x="${capX - 5}" y="391" text-anchor="end" font-size="10" font-weight="700" fill="#b45309">40% G=0 cap</text>
  <line x1="${meanX}" y1="112" x2="${meanX}" y2="376" stroke="#0f766e" stroke-width="1.3" stroke-dasharray="3 3"/>
  <text x="${meanX + 5}" y="391" text-anchor="start" font-size="10" font-weight="700" fill="#0f766e">Mean ${(analysis.summary.meanScore * 100).toFixed(1)}%</text>
  <text x="48" y="414" font-size="12.5" font-weight="700" fill="#0f172a">Mean Score by Grader Type</text>
  ${graderCards.join("\n")}

  <!-- Right Panel -->
  <rect x="488" y="76" width="524" height="436" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.2"/>
  <text x="${rightLeft}" y="102" font-size="14" font-weight="700" fill="#0f172a">Outcome &amp; Failure Buckets (G=1 vs. G=0)</text>
  ${rightBars.join("\n")}

  <rect x="${rightLeft}" y="446" width="480" height="48" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="${rightLeft + 14}" y="466" font-size="11.5" font-weight="700" fill="#0f172a">Key Diagnostic: ${zeroCrashCount === 0 ? "0 Timeouts · 0 Crashes · 100% Usable Artifacts" : `${zeroCrashCount} Zero/Timeout/Fault Tasks`}</text>
  <text x="${rightLeft + 14}" y="484" font-size="11" fill="#475569">${cappedCount}/${analysis.summary.taskCount} tasks (${((cappedCount / totalTasks) * 100).toFixed(1)}%) sit in the &lt;=40% cliff — primary target of v1.0.0 fixes.</text>
</svg>`;
}

/** Generate Markdown metrics & failure-analysis summary ready for Kaggle Writeup. */
export function renderWriteupMarkdown(analysis) {
  const s = analysis.summary;
  const byDomain = new Map();
  for (const r of analysis.rows) {
    if (!byDomain.has(r.domain)) byDomain.set(r.domain, []);
    byDomain.get(r.domain).push(r);
  }
  const domainRows = [...byDomain.entries()].map(([dom, items]) => {
    const mean = items.reduce((a, b) => a + b.score, 0) / items.length;
    const cost = items.reduce((a, b) => a + b.costUsd, 0);
    const hardCapped = items.filter((i) => i.score > 0 && i.score <= 0.405).length;
    return `| ${dom} | ${items.length} | ${(mean * 100).toFixed(1)}% | $${cost.toFixed(2)} | ${hardCapped} |`;
  });

  const sortedAsc = [...analysis.rows].sort((a, b) => a.score - b.score);
  const bottomRows = sortedAsc.slice(0, 8).map(
    (r) => `| \`${r.id}\` | ${DOMAIN_SHORT[r.domain]} | \`${r.grading}\` | ${(r.score * 100).toFixed(1)}% | ${(r.seconds / 60).toFixed(1)}m | $${r.costUsd.toFixed(2)} | ${r.bucket} |`,
  );

  return `# ${analysis.submission} — PLE Dev-Set Evaluation Report

- **Model**: \`${analysis.model}\` (Judge: \`${analysis.judgeModel}\`)
- **Tasks Measured**: ${s.measuredCount} / ${s.taskCount}
- **Mean Dev Score**: **${(s.meanScore * 100).toFixed(2)}%**
- **Total Tokens**: ${(s.totalInput / 1e6).toFixed(2)}M input (${s.cacheHitRate.toFixed(1)}% cached) + ${(s.totalOutput / 1e6).toFixed(2)}M output
- **Estimated Cost**: $${s.totalCostUsd.toFixed(2)} total ($${s.meanCostUsd.toFixed(2)} / task)
- **Mean Runtime**: ${s.meanMinutes.toFixed(1)} min / task

## Discipline Breakdown

| Discipline | Tasks | Mean Score | Est. Cost | Hard-Gate Capped (<=40%) |
|---|---:|---:|---:|---:|
${domainRows.join("\n")}

## Lowest-Scoring Tasks (Failure Analysis Focus)

| Task | Discipline | Grader | Score | Runtime | Est. Cost | Outcome Bucket |
|---|---|---|---:|---:|---:|---|
${bottomRows.join("\n")}
`;
}

export function generateReport({ resultsPath, devSetPath, outDir, pricing }) {
  const results = JSON.parse(fs.readFileSync(resultsPath, "utf8"));
  const devSetMap = devSetPath && fs.existsSync(devSetPath)
    ? parseDevSetYaml(fs.readFileSync(devSetPath, "utf8"))
    : new Map();
  const analysis = analyzeResults(results, devSetMap, pricing);

  fs.mkdirSync(outDir, { recursive: true });
  const scoreSvgPath = path.join(outDir, "score-vs-cost.svg");
  const failSvgPath = path.join(outDir, "failure-breakdown.svg");
  const mdPath = path.join(outDir, "writeup-metrics.md");

  fs.writeFileSync(scoreSvgPath, renderScoreVsCostSvg(analysis), "utf8");
  fs.writeFileSync(failSvgPath, renderFailureBreakdownSvg(analysis), "utf8");
  fs.writeFileSync(mdPath, renderWriteupMarkdown(analysis), "utf8");
  return { analysis, scoreSvgPath, failSvgPath, mdPath };
}

/** Render side-by-side Cross-Model Generalizability SVG for the 15-pt Stage 1 rubric. */
export function renderCrossModelSvg(analyses) {
  const W = 960;
  const H = 520;
  const disciplines = ["Overall", "Mechanical engineering", "Electrical engineering", "Civil engineering", "Structural engineering"];
  const palette = ["#2563eb", "#059669", "#d97706", "#7c3aed"];
  const pad = { top: 96, right: 48, bottom: 72, left: 76 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const scoreFor = (a, dom) => {
    if (dom === "Overall") return a.summary.meanScore;
    const sub = a.rows.filter((r) => r.domain === dom);
    return sub.length ? sub.reduce((acc, r) => acc + r.score, 0) / sub.length : 0;
  };

  const grid = [];
  for (let i = 0; i <= 5; i += 1) {
    const s = i * 0.2;
    const y = pad.top + (1 - s) * plotH;
    grid.push(`<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${pad.left + plotW}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`);
    grid.push(`<text x="${pad.left - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="#475569">${(s * 100).toFixed(0)}%</text>`);
  }

  const groupW = plotW / disciplines.length;
  const barW = Math.min(46, Math.floor((groupW - 36) / Math.max(1, analyses.length)));
  const bars = [];

  disciplines.forEach((dom, gIdx) => {
    const groupX = pad.left + gIdx * groupW;
    const totalBarsW = barW * analyses.length + (analyses.length - 1) * 6;
    const startX = groupX + (groupW - totalBarsW) / 2;
    analyses.forEach((a, mIdx) => {
      const val = scoreFor(a, dom);
      const h = Math.max(2, val * plotH);
      const x = startX + mIdx * (barW + 6);
      const y = pad.top + plotH - h;
      const color = palette[mIdx % palette.length];
      bars.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="4" fill="${color}"/>`);
      bars.push(`<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a">${(val * 100).toFixed(0)}%</text>`);
    });
    const label = dom === "Overall" ? "Overall Mean" : DOMAIN_SHORT[dom];
    bars.push(`<text x="${(groupX + groupW / 2).toFixed(1)}" y="${pad.top + plotH + 24}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#1e293b">${escXml(label)}</text>`);
  });

  const legend = analyses.map((a, idx) => {
    const lx = pad.left + idx * 290;
    const color = palette[idx % palette.length];
    return `<rect x="${lx}" y="66" width="14" height="14" rx="3" fill="${color}"/><text x="${lx + 20}" y="77" font-size="12" font-weight="600" fill="#1e293b">${escXml(a.model)} (${(a.summary.meanScore * 100).toFixed(1)}%, $${a.summary.meanCostUsd.toFixed(2)}/task)</text>`;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Inter, Arial, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${pad.left}" y="36" font-size="20" font-weight="700" fill="#0f172a">Planto — Cross-Model Generalizability Comparison (29 Dev Tasks)</text>
  ${legend.join("\n  ")}
  ${grid.join("\n  ")}
  <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}" stroke="#94a3b8" stroke-width="1.2"/>
  ${bars.join("\n  ")}
</svg>`;
}

/** Generate Cross-Model Comparison SVG + Markdown table from 2+ `results.json` files. */
export function generateComparisonReport({ resultsPaths, devSetPath, outDir, pricing }) {
  const devSetMap = devSetPath && fs.existsSync(devSetPath)
    ? parseDevSetYaml(fs.readFileSync(devSetPath, "utf8"))
    : new Map();
  const analyses = resultsPaths.map((rp) => {
    const raw = JSON.parse(fs.readFileSync(rp, "utf8"));
    return analyzeResults(raw, devSetMap, pricing);
  });

  fs.mkdirSync(outDir, { recursive: true });
  const svgPath = path.join(outDir, "cross-model-comparison.svg");
  const mdPath = path.join(outDir, "cross-model-table.md");
  fs.writeFileSync(svgPath, renderCrossModelSvg(analyses), "utf8");

  const domMean = (a, dom) => {
    const sub = a.rows.filter((r) => r.domain === dom);
    return sub.length ? `${((sub.reduce((x, y) => x + y.score, 0) / sub.length) * 100).toFixed(1)}%` : "N/A";
  };
  const rowsMd = analyses.map(
    (a) => `| \`${a.model}\` | **${(a.summary.meanScore * 100).toFixed(1)}%** | ${domMean(a, "Structural engineering")} | ${domMean(a, "Civil engineering")} | ${domMean(a, "Electrical engineering")} | ${domMean(a, "Mechanical engineering")} | ${a.summary.meanMinutes.toFixed(1)} min | $${a.summary.meanCostUsd.toFixed(2)} |`,
  );
  const md = `## Cross-Model Generalizability Comparison

| Model | Mean Dev Score | Structural | Civil | Electrical | Mechanical | Avg Runtime | Est. Cost / Task |
|---|---:|---:|---:|---:|---:|---:|---:|
${rowsMd.join("\n")}
`;
  fs.writeFileSync(mdPath, md, "utf8");
  return { analyses, svgPath, mdPath };
}

// CLI entrypoint
const isDirect = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirect) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };
  const compareIdx = args.indexOf("--compare");
  const devSetPath = getArg("--dev-set", path.resolve("../ple/eval/dev_set.yaml"));
  const outDir = getArg("--out", path.resolve("report-out"));
  const pricing = {
    inputPerM: Number(getArg("--price-in", "5")),
    cachePerM: Number(getArg("--price-cache", "0.5")),
    outputPerM: Number(getArg("--price-out", "25")),
  };
  if (compareIdx >= 0) {
    const paths = [];
    for (let i = compareIdx + 1; i < args.length && !args[i].startsWith("--"); i += 1) paths.push(args[i]);
    if (paths.length < 2) {
      console.error("Usage: node scripts/report-charts.mjs --compare <runA/results.json> <runB/results.json> [--out <dir>]");
      process.exit(2);
    }
    const out = generateComparisonReport({ resultsPaths: paths, devSetPath, outDir, pricing });
    console.log(`Generated cross-model comparison assets in ${outDir}:`);
    console.log(`- ${out.svgPath}`);
    console.log(`- ${out.mdPath}`);
    process.exit(0);
  }
  const resultsPath = getArg("--results", "");
  if (!resultsPath) {
    console.error("Usage: node scripts/report-charts.mjs --results <results.json> [--dev-set <dev_set.yaml>] [--out <dir>]");
    process.exit(2);
  }
  const out = generateReport({ resultsPath, devSetPath, outDir, pricing });
  console.log(`Generated Kaggle writeup assets in ${outDir}:`);
  console.log(`- ${out.scoreSvgPath}`);
  console.log(`- ${out.failSvgPath}`);
  console.log(`- ${out.mdPath}`);
}
