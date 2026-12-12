# Planto (`planto`) — Full DSH Office v1.9.0 Headless Governance Harness for PLE

A pure Node.js 22 (ESM, 2 pinned deps: `undici`, `ws`) headless autonomous engineering agent harness porting **DSH Office v1.9.0's complete non-UI governance kernel** over PLE Serve Protocol v1 WebSocket RPC for Google's **Physical-Engineering's Last Exam (PLE)**.

## Architecture (Mapped to $s = 0.4\,p + 0.6\,G\,O'$)

1. **Zero-Token Routing & Complexity Classifier (`src/dsh-governance.mjs`)**: Short timed checks ($\le 600$ s) route to fast `direct` mode; full multi-hour engineering tasks execute the complete DSH Office hard-governance pipeline (auto-detecting cohesive single-specialist vs. 2–3 node multi-specialist DAG splits).
2. **Stage 1 — Lead Architect (Read-Only Contract Freeze)**: Inspects workspace specs & MCP apps read-only (max 8 turns), then freezes an immutable SHA-256 **Engineering Acceptance Contract** with explicit deliverables, **Hard Constraints ($G=1$)**, **Design Objective ($O'$)**, **Compiled Machine Checks**, and an optional cycle-guarded **Specialist DAG** (`after` dependencies).
3. **Unified File Broker & State Sovereignty (`src/dsh-state.mjs`)**: All task-side governance metadata lives strictly inside `/tmp/.dsh-office/` (never polluting the task workspace):
   - Role/path permission enforcement (`architect` & `pmd` strictly read-only; internal metadata write-protected; verified closed upstream deliverables locked read-only with `UPSTREAM_LOCKED`).
   - Pre-write WAL (`wal.jsonl`) + Content-Addressed Storage (`cas/<sha256>`) + **Automatic $G=1$ Regression Rollback** (snapshots verified deliverables up to 32 MiB and automatically restores them if a later optimization round regresses into $G=0$!).
   - Shared Parameter Blackboard (`blackboard.md`), Persistent Checkpoint Ledger (`ledger.json`), Human/Agent Handoff (`handoff.md`), Three-Segment Upstream Handoffs, Disagreement Log, Per-Node Rework Cost Ledger, and TTL Node Leases (`leases.json`).
4. **4-Tier Progressive Context Compaction WITH External Disk Spill (`src/dsh-governance.mjs` + `src/dsh-state.mjs`)**:
   - Tier 1: Drop older images, trim bulky historical `write_file` args, spill & head+tail older tool outputs (`>1200` chars) to `/tmp/.dsh-office/tool-cache/step-NNN-<hash>.txt`.
   - Tier 2: Tighten older tool outputs & verbose assistant prose while preserving Claude signed `thinking_blocks` and Gemini thought signatures.
   - Tier 3: Fold completed early turns into a structured 4-field State Digest anchor pointing to `/tmp/.dsh-office/handoff.md` and `tool-cache/` without orphaning tool calls.
   - Tier 4: Cap oversized recent tool outputs with disk spill.
5. **Zero-Token Compiled Machine Checks, Programmatic Fast-Reject & PMD Blind Verifier (`src/engineering-checks.mjs` + `src/orchestrator.mjs`)**:
   - Compiles contract assertions (`required_headings`, `required_columns`, `required_keys`, `min_rows`, `required_zip_entries`) + format audits (`.xlsx` errors & uncached formulas, `.docx`, `.pdf`, `.zip`, `.ifc`, `.py`, `.csv`, `.json`, stub detection, SHA-256) into one read-only Python preflight probe.
   - **Programmatic Fast-Reject**: Immediately rejects mechanical failures at **0 LLM review tokens** and logs employee-vs-audit disagreements.
   - **PMD Independent Blind Verifier (Veil of Ignorance)**: Fresh read-only context with zero worker trace; strict tri-state closure (`PASS` / `REWORK` / `UNDECIDABLE`); hard anti-fake-closure gate overrides optimistic `PASS` if any machine check failed; autonomous same-model reasoning-effort escalation (`medium -> high -> max`) + Fresh-Handoff Rework.
6. **Multimodal Inspection & Hybrid Streamable HTTP MCP Proxy (`src/mcp-client.mjs`)**: Built-in `view_image` for PNG/JPEG engineering drawings/PDF renders; direct `<server>__<tool>` exposure for small MCP catalogs and `mcp_find` + `mcp_call` for large catalogs (>120 tools or >40 KB).

## Quick Local Verification (No Docker Required)

```bash
npm ci
npm test
```

## Kaggle Writeup Figures Generator

```bash
npm run report -- --results ../ple/runs/<run>/results.json --dev-set ../ple/eval/dev_set.yaml --out report-out
npm run report -- --compare ../ple/runs/<runA>/results.json ../ple/runs/<runB>/results.json --dev-set ../ple/eval/dev_set.yaml --out report-cmp
```

## Official Kit & Dev-Set Evaluation (Requires WSL2 / Linux + Docker)

```bash
# From the google-research/ple repository root:
uv run python -m kit validate ../dsh-ple-harness
uv run python -m kit check ../dsh-ple-harness --env-file local.env --cancel-test
uv run python eval/run.py ../dsh-ple-harness --env-file local.env
```
