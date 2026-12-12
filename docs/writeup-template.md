Commit SHA: `<RUN git rev-parse HEAD AND PASTE 40-CHAR SHA HERE>`
Repository: `<PASTE GITHUB REPO URL HERE>`
Primary Model: `google-cloud/<CHOSEN-MODEL>` | Comparison Model(s): `google-cloud/<SECOND-MODEL>`
Judge Setup: `<claude-opus-5-5 via kit/model_proxy OR custom judge disclosure>`

# Planto: Hard-Governance Agent Harness for Physical-Engineering's Last Exam

## 1. Executive Summary & Core Insight (Insight & Failure Analysis — 25 pts)

Physical-Engineering's Last Exam (PLE) exposes a structural failure mode of single-loop coding agents under $s = 0.4\,p + 0.6\,G\,O'$: breaking even a single binding hard constraint ($G = 0$) caps item score at $0.40$ regardless of how plausible the prose or calculation looks. Across the 29 public dev tasks, early failure analysis reveals four recurring bottlenecks:
1. **Unchecked hard-constraint regressions ($G = 0$)** caused by mental-math shortcuts, unit-conversion slips, or unverified edits during optimization.
2. **Deliverable craft & format defects** (empty files, Excel `#REF!`/`#VALUE!` or uncached formulas, malformed ZIP directory layouts, syntax-broken generator scripts, or unread binary files).
3. **World-environment MCP catalog overload** on the 12 MCP-backed tasks where hundreds of tools bloat context and hit tool-count caps.
4. **Long-horizon context drift & timeout truncation** over multi-hour runs without structured phase budgets or progressive compaction.

**Planto** adapts the headless **DSH-PMD Hard-Governance Kernel** (originally built for multi-agent studio delivery) into a lightweight, pure Node.js 22 PLE harness that separates planning, execution, zero-token machine preflight checks, and blind independent verification.

## 2. System Architecture & Engineering Reasoning (Engineering Reasoning — 25 pts)

*(Insert Figure 1: `docs/architecture.svg`)*

1. **Zero-Token Mode Router (`DSH_MODE=auto`)**: Short probes ($\le 600$ s) take a single-specialist direct path; full multi-hour PLE tasks activate the 3-stage PMD hard-governance pipeline.
2. **Stage 1 — Read-Only Architect (Contract Freeze)**: Inspects `/app` and MCP tool catalogs without mutating workspace files, freezing a SHA-256 anchored **Engineering Acceptance Contract** explicitly separating deliverables, **Hard Constraints ($G = 1$)**, **Optimization Objective ($O'$)**, and an independent verification plan.
3. **Stage 2 — Specialist Engineer (Feasibility First, Then Optimize)**: Computes exclusively via Python scripts, locks a verified $G = 1$ solution on disk early, and only then iterates to improve $O'$ without regressing feasibility.
4. **Stage 3A — Zero-Token Machine Preflight Gate**: Before spending a single verifier LLM token, a read-only Python probe checks all touched/contracted paths inside the task container for 0-byte files, symlinks, `py_compile` syntax, ZIP integrity, Excel formula errors & cached values, DOCX/PDF readability, and IFC headers. **Any machine hard failure forcibly overrides an optimistic `PASS` into `REWORK`.**
5. **Stage 3B — PMD Independent Blind Verifier (Veil of Ignorance)**: Starts a clean conversation with zero worker trace, reviews raw task + frozen contract + objective machine audit, independently recomputes governing checks, and issues strict `VERDICT: PASS` or tagged `VERDICT: REWORK` gaps (up to 2 rework rounds).
6. **Hybrid Streamable HTTP MCP Proxy**: Exposes $\le 120$ tools ($\le 40$ KB schema) directly as `<server>__<tool>` functions; automatically switches larger world-environment catalogs to compact `mcp_find` + `mcp_call` lazy lookup.

## 3. Dev-Set Results & Cross-Model Generalizability (15 pts)

*(Fill from `scripts/report-charts.mjs --compare` output after running >= 2 models on the 29 public dev tasks)*

| Model (`model_api`) | Mean Dev Score | Structural (4) | Civil (9) | Electrical (9) | Mechanical (7) | Avg Runtime | Est. Cost / Task |
|---|---:|---:|---:|---:|---:|---:|---:|
| `google-cloud/<model-A>` | TBD% | TBD% | TBD% | TBD% | TBD% | TBD min | \$TBD |
| `google-cloud/<model-B>` | TBD% | TBD% | TBD% | TBD% | TBD% | TBD min | \$TBD |

*(Insert Figure 2: `score-vs-cost.svg` & Cross-Model Comparison SVG)*

## 4. Efficiency, Cost Scaling & Pareto Positioning (20 pts)

- **Prompt Cache Discipline**: Explicit Claude `cache_control: {"type": "ephemeral"}` breakpoints on system prompt + newest turn while keeping stored history immutable, achieving `TBD%` average cache hit rate.
- **Zero-Token Preflight Filtering**: Mechanical format/formula/ZIP checks cost **0 LLM tokens** and catch broken artifacts before burning verifier reasoning tokens.
- **2-Tier Progressive Context Compaction**: Trims older tool results while preserving recent tool outputs and signed Claude `thinking_blocks`, avoiding mid-task context overflows without resetting progress.
- **Dynamic Time-Budget Scheduling**: Allocates bounded budgets per stage (Architect $\le 12\%$, Worker reserves $25\%$ for blind audit/rework, guaranteed wrap-up buffer + 10 s `cancel` flush).

## 5. Failure Breakdown on the 29 Public Dev Tasks (Clarity & Visuals — 15 pts)

*(Insert Figure 3: `failure-breakdown.svg` and paste bottom-task failure analysis table from `writeup-metrics.md`)*

- **Where Hard Governance Helped Most**: `<Fill concrete examples from dev runs where PMD / Machine Preflight caught G=0 bugs and lifted score above 0.40>`
- **Remaining Failure Modes & Next Iterations**: `<Categorize remaining G=0, O' headroom, MCP, or timeout gaps honestly>`

## 6. Reproducibility

```bash
uv run python -m kit check ../dsh-ple-harness --env-file local.env --cancel-test
uv run python eval/run.py ../dsh-ple-harness --env-file local.env
```
