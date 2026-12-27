# Planto (`planto` v1.0.1) — Full DSH Office v1.9.3 Headless Governance Harness for PLE

A pure Node.js 22 (ESM, 2 pinned deps: `undici`, `ws`), pure-BYOK headless autonomous engineering agent harness delivering **DSH Office v1.9.3's full non-UI hard-governance kernel** over PLE Serve Protocol v1 WebSocket RPC for Google's **Physical-Engineering's Last Exam (PLE)**.

## Architecture (Mapped to $s = 0.4\,p + 0.6\,G\,O'$)

1. **Zero-Token Routing, Complexity & Archetype Classifier (`src/dsh-governance.mjs`)**:
   - Short timed probes ($\le 600$ s) route to fast `direct` mode; full multi-hour engineering tasks execute the complete DSH Office v1.9.3 hard-governance pipeline.
   - Input-vs-output filename disambiguation prevents read-only source bundles from triggering spurious multi-specialist splits.
   - Structural archetype classification (3D spatial/BIM, quantitative optimization, rubric/memo/MCP worlds) and model-aware adaptive context profiles (1M Gemini / 200K Claude / 256K GPT) scale thresholds cleanly across models.
2. **Stage 0.5 — Dual Corpus & MCP World Discovery (`src/engineering-checks.mjs` + `src/mcp-client.mjs`)**:
   - Zero-token workspace file inventory pre-scan (up to 50,000 files, automatically spilling complete manifests to `/tmp/.dsh-office/tool-cache/source-inventory.json` when oversized instead of silently truncating).
   - Read-only MCP World Discovery Map and baseline workspace file snapshot for pre-existing source mutation tracking.
3. **Stage 1 — Lead Architect (Read-Only Contract Freeze, max 12 turns)**:
   - Inspects workspace specifications, drawings, and read-only MCP state (mutating MCP calls blocked by broker), then freezes an immutable SHA-256 **Engineering Acceptance Contract** covering Deliverables Manifest, Exhaustive Source & Revision Inventory, **Hard Constraints ($G=1$)**, **Design Objective ($O'$)**, Verification Plan, **Compiled Machine Checks** (`required_headings`, `required_columns`, `required_keys`, `min_rows`, `required_zip_entries`, `xlsx_cell`, `cross_file_total`), and an optional duplicate-free, cycle-guarded **Specialist DAG** (`after` dependencies).
   - Artificial `/tmp/` or duplicate-deliverable specialist splits automatically collapse into one cohesive specialist while preserving and merging all task scopes.
4. **Stage 2 — Lease-Based Specialist Execution, True-Disk Pace Controller & Unified File Broker (`src/orchestrator.mjs` + `src/dsh-state.mjs`)**:
   - All governance state lives strictly inside `/tmp/.dsh-office/` (zero workspace pollution): role/path write sovereignty (`architect` & `pmd` strictly read-only; expanded credential/secret deny guard; internal metadata write-protected; verified closed upstream deliverables locked read-only with `UPSTREAM_LOCKED`; optional `expectedHash` optimistic lock).
   - Strict DAG upstream closure guard blocks dispatching downstream specialists whenever an upstream dependency fails to close as `CLOSED`.
   - **True-Disk Pace Controller**: Hash-backed (`sha256sum` prefix + `stat` fallback) 3-Tier Deliverable Checkpoint and Rework-Update Checkpoint (max 75 turns initial / max 45 turns rework), immune to stray helper writes and same-size edits within 1 s.
   - Pre-write WAL (`wal.jsonl`) + Binary-Safe CAS (`cas/<sha256>`) + **Automatic $G=1$ Regression Rollback** (up to 32 MiB snapshots automatically restored if optimization regresses into $G=0$).
   - Shared Parameter Blackboard (`blackboard.md`), Persistent Checkpoint Ledger (`ledger.json`), Human/Agent Handoff (`handoff.md`), Three-Segment Upstream Handoffs, Disagreement Log, Per-Node & Rework Token Cost Accounting, TTL Node Leases (`leases.json`), Final-Message Completeness Guard, and **Upstream 502/Timeout Resilience** (up to 2 fresh-prefix emergency-compaction recoveries per stage + graceful partial-deliverable salvage).
5. **4-Tier Progressive Context Compaction, Lossless Spill & `read_file` Line Slicing (`src/dsh-governance.mjs` + `src/orchestrator.mjs`)**:
   - Single-tool outputs (`> 24 KB`) and parallel multi-tool bursts (`> 64 KB`) spill full original outputs losslessly to `/tmp/.dsh-office/tool-cache/` before clipping; `read_file` supports 1-based `start_line` / `end_line` slicing for huge logs, CSVs, and code files.
   - High-retention dual-threshold hysteresis compaction: Tier 1–2 lossless disk spill & bulky script/prose trimming; gated Tier 3 State Digest folding (never applied to Architect); Tier 4 recent-turn protection preserving Claude signed `thinking_blocks` and Gemini thought signatures.
6. **Zero-Token Deep Machine Preflight, Programmatic Fast-Reject & 5-Gate Clean-Room PMD Blind Verifier (`src/engineering-checks.mjs` + `src/prompts.mjs` + `src/orchestrator.mjs`)**:
   - Single read-only Python preflight probe covering: zero-token **Excel formula evaluation**, stale-cache (`max(0.01, 1e-4*|val|)` display-rounding tolerance) & circular-reference detection, BOM/quote row arithmetic, `xlsx_cell`, contradiction-only **cross-file labelled total consistency** (`cross_file_total`), recursive nested **ZIP** inspection (up to depth 5, duplicate entries, path-segment matching), strict OOXML (`.xlsx`/`.docx`/`.pptx` XML & `.rels`), strict **PDF** (`xref`/`startxref`/`/Root`/`%%EOF`), **DXF** balanced `SECTION`/`ENDSEC`, 3D **IFC BVH** solid-collision & wall flush-touch checks, Python AST syntax, reference/register hygiene linting, baseline source-mutation diff, and structured `warnings`/`evidence` forwarded directly to PMD.
   - **Programmatic Fast-Reject**: Immediately bounces mechanical failures at **0 LLM review tokens** and logs employee-vs-audit disagreements.
   - **5-Gate Clean-Room PMD Blind Verifier (Veil of Ignorance, read-only, max 25 turns)**: Enforces (1) Exhaustive Corpus & Bidirectional Requirement-Register Coverage, (2) Clean-Room Independent Physics & Numerical Recomputation, (3) Asymmetric Safety-Margin Stress Test ($D/C \le 0.92$ & fencepost spacing), (4) Visual (`view_image`), 3D BVH & Artifact Audit, and (5) **Evidence Provenance Honesty & Epistemic Withholding** (prohibiting proxy/provisional substitution when governing studies or tests are absent, auditing communication routing and coupled hold-points).
   - **Strict Tri-State Closure & Anti-Stale Guard**: Evidence-gated `PASS` / `REWORK` / `UNDECIDABLE`, hard machine-failure override, post-review SHA-256 re-hash rejecting mid-review mutations (`superseded`), blocked/empty-nudge worker guard, autonomous same-model reasoning-effort escalation, and Fresh-Handoff Rework.
7. **Pure BYOK Client, Multimodal Vision, Hybrid MCP Proxy & Zero-Residue Purity Gate (`src/llm-client.mjs` + `src/protocol.mjs` + `test/`)**:
   - Pure BYOK OpenAI-compatible streaming client with HTTP 413/400 `ContextFullError` recovery, `stream_options`/`reasoning_effort` auto-adaptation, and `prompt_cache_hit_tokens` / `cache_creation_input_tokens` accounting.
   - Built-in `view_image` multimodal inspection for PNG/JPEG/WebP/GIF engineering drawings & rendered PDF pages, plus Streamable HTTP MCP proxy (HTTP 307 redirect handling; direct `<server>__<tool>` exposure vs. `mcp_find` + `mcp_call` catalog mode for >120 tools or >40 KB).
   - Offline reproducible test suite & **Zero-Residue Purity Gate** (`npm test`: 49/49 PASS incl. live Python 3 preflight regression tests) enforcing zero tracked secrets, zero local dev-machine paths, zero legacy commercial/cloud residues, and zero hardcoded task IDs in `src/`.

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
