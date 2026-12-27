// Permanent Zero-Residue Purity, Secret, Blank-Clone & PLE Anti-Contamination CI Gate
// (mirrored from DSH Office v1.9.3 scripts/governance.test.cjs & scripts/build-cross-ci.mjs auditBlankPcPurity).
// Runs automatically under `npm test` to block secrets, developer machine paths, legacy cloud/commercial
// residues, and PLE dev-task overfitting before any GitHub push or Kaggle submission.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const SKIP_DIRS = new Set(["node_modules", ".git"]);
const TEXT_EXT_RE = /\.(?:mjs|js|cjs|json|yaml|yml|md|txt|html|css|svg|sh|ps1|nsi|sql)$/i;

/** Canonical list of all 29 official PLE public dev-set task slugs (must NEVER appear in src/ or serve.mjs). */
const PLE_DEV_TASK_SLUGS = Object.freeze([
  "data-hall-mep-routing",
  "fire-test-validation-memo",
  "data-hall-mep-routing-offset",
  "eor-review-corrections",
  "foundation-strategy",
  "landscape-sheet-revision",
  "data-center-site-model",
  "engineers-estimate-check",
  "footing-settlement-verification",
  "solar-supplemental-review",
  "solar-witness-test-package",
  "frame-extension-method",
  "fire-solve-convergence",
  "les-mesh-resolution",
  "mv-conveyance-study",
  "data-hall-device-takeoff",
  "division-26-specifications",
  "heat-rejection-life-cycle-cost",
  "cooling-water-flush-plan",
  "wind-diaphragm-shear",
  "seismic-diaphragm-shear",
  "roof-deck-design",
  "fill-compaction-acceptance",
  "shoring-design-verification",
  "emergency-spillway-check",
  "pre-application-capacity-response",
  "permission-to-operate-memo",
  "backfeed-energization-reply",
  "lv-cable-sizing",
]);

function walkRepo(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      out.push({ rel, full, isDir: true, name: entry.name });
      walkRepo(full, out);
    } else if (entry.isFile()) {
      out.push({ rel, full, isDir: false, name: entry.name });
    }
  }
  return out;
}

test("Purity Gate 1: Zero secret files, local state directories, or legacy cloud-gateway artifacts present in repo", () => {
  const forbiddenDirs = new Set([
    "portable-data",
    "runs",
    "tmp",
    "vision-tmp",
    "cloud-gateway",
    "report-out",
  ]);
  const forbiddenFileRe = /^(?:\.env(?:\..+)?|local\.env|vault[^/]*\.json|settings\.json|credits\.(?:js|css)|.*\.(?:pem|key|p12|pfx))$/i;

  const violations = [];
  for (const item of walkRepo(REPO_ROOT)) {
    if (item.isDir && forbiddenDirs.has(item.name.toLowerCase())) {
      violations.push(`forbidden directory: ${item.rel}`);
    } else if (!item.isDir && forbiddenFileRe.test(item.name)) {
      violations.push(`forbidden file: ${item.rel}`);
    }
  }
  assert.deepEqual(violations, [], `Forbidden secret/state artifacts found: ${violations.join("; ")}`);
});

test("Purity Gate 2: Zero live API keys, local developer machine paths, or private CLI bridge leaks", () => {
  const forbiddenPatterns = [
    { name: "OpenAI-style live API key", re: /\bsk-[A-Za-z0-9]{20,}\b/ },
    { name: "Google live API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
    { name: "GitHub PAT/OAuth token", re: /\bgh[po]_[A-Za-z0-9]{20,}\b/ },
    { name: "Hardcoded Bearer token", re: /\bBearer\s+[A-Za-z0-9._-]{24,}\b/ },
    { name: "Legacy Starter Tokenhub key", re: /STARTER_TOKENHUB_KEY/ },
    { name: "Windows local developer path", re: /[A-Za-z]:\\(?:Users|Projects|Program)/i },
    { name: "macOS local developer path", re: /\/Users\/[A-Za-z0-9._-]+/ },
    { name: "Private local CLI bridge ref", re: /local-cli-bridge/i },
    { name: "Private Gemini CLI adapter ref", re: /dsh-llm-gemini-cli/i },
    { name: "Private TokenUsageMonitor ref", re: /TokenUsageMonitor/i },
  ];

  const hits = [];
  for (const item of walkRepo(REPO_ROOT)) {
    if (item.isDir || !TEXT_EXT_RE.test(item.name)) continue;
    if (item.rel === "test/purity.test.mjs") continue;
    const raw = fs.readFileSync(item.full, "utf8");
    for (const { name, re } of forbiddenPatterns) {
      if (re.test(raw)) hits.push(`${item.rel} matched ${name} (${re})`);
    }
  }
  assert.deepEqual(hits, [], `Secrets or developer-path leaks detected:\n  ${hits.join("\n  ")}`);
});

test("Purity Gate 3: Zero DSH Office legacy cloud-gateway, credit, or commercial referral residues (v1.9.3 mirror)", () => {
  const forbiddenLegacy = [
    /planto-ai\.com\/(?:office|services|checkout|products)/i,
    /PLANTO_CLOUD_API_KEY/,
    /office:cloud(?:Status|Activate|Redeem|CreateOrder)/,
    /CLOUD_DEFAULT_PACKAGES/,
    /planto_credits/i,
    /\bOfficeCredits\b/,
    /\bcredits\.(?:js|css)\b/i,
    /\b(?:NEED_CLOUD_CREDITS|INSUFFICIENT_CREDITS)\b/,
    /cloud-gateway/i,
    /co-from=skill/i,
    /nexscope\.ai/i,
    /\bdsh-seat\b/i,
    /\blemonsqueezy\b/i,
    /\balipay\b/i,
    /\bwechatpay\b/i,
    /积分充值/,
    /云端积分/,
    /云端积分收银台/,
    /企业单席位/,
  ];

  const hits = [];
  for (const item of walkRepo(REPO_ROOT)) {
    if (item.isDir || !TEXT_EXT_RE.test(item.name)) continue;
    if (item.rel === "test/purity.test.mjs") continue;
    const raw = fs.readFileSync(item.full, "utf8");
    for (const re of forbiddenLegacy) {
      if (re.test(raw)) hits.push(`${item.rel} matched ${re}`);
    }
  }
  assert.deepEqual(hits, [], `Legacy cloud-credit / commercial residue detected:\n  ${hits.join("\n  ")}`);
});

test("Purity Gate 4: PLE Anti-Contamination Gate — zero PLE dev-task slugs hardcoded anywhere in src/ or serve.mjs", () => {
  const slugs = new Set(PLE_DEV_TASK_SLUGS);
  const siblingDevSet = path.resolve(REPO_ROOT, "..", "ple", "eval", "dev_set.yaml");
  if (fs.existsSync(siblingDevSet)) {
    const yaml = fs.readFileSync(siblingDevSet, "utf8");
    for (const m of yaml.matchAll(/^\s*-\s+id:\s*(.+?)\s*$/gm)) {
      const id = m[1].replace(/^['"]|['"]$/g, "").trim();
      if (id) slugs.add(id);
    }
  }
  assert.ok(slugs.size >= 29, `expected >= 29 PLE dev-task slugs, got ${slugs.size}`);

  const codeFiles = walkRepo(REPO_ROOT).filter(
    (item) => !item.isDir && (item.rel === "serve.mjs" || item.rel.startsWith("src/")),
  );
  assert.ok(codeFiles.length >= 8, "expected serve.mjs and src/*.mjs files");

  const hits = [];
  for (const file of codeFiles) {
    const lower = fs.readFileSync(file.full, "utf8").toLowerCase();
    for (const slug of slugs) {
      if (lower.includes(slug.toLowerCase())) {
        hits.push(`${file.rel} contains PLE dev-task slug "${slug}"`);
      }
    }
  }
  assert.deepEqual(hits, [], `PLE Anti-Contamination violation:\n  ${hits.join("\n  ")}`);
});

test("Purity Gate 5: submission.yaml, package.json, serve.mjs & README consistency", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const subRaw = fs.readFileSync(path.join(REPO_ROOT, "submission.yaml"), "utf8");
  const servePath = path.join(REPO_ROOT, "serve.mjs");

  assert.equal(fs.existsSync(servePath), true, "serve.mjs must exist");
  assert.equal(pkg.name, "planto");
  assert.equal(pkg.type, "module");
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), ["undici", "ws"], "harness must keep exact 2 pinned runtime deps");

  assert.match(subRaw, /^name:\s*planto\s*$/m);
  assert.match(subRaw, /^model_api:\s*\S+/m);
  assert.match(subRaw, /^install:\s*cd \{src\} && npm ci\b/m);
  assert.match(subRaw, /^serve:\s*node \{src\}\/serve\.mjs\s*$/m);

  // Verify every env var declared in submission.yaml is actively referenced in src/
  const allSrc = walkRepo(path.join(REPO_ROOT, "src"))
    .filter((f) => !f.isDir && f.name.endsWith(".mjs"))
    .map((f) => fs.readFileSync(f.full, "utf8"))
    .join("\n");
  const envSection = subRaw.split(/^env:\s*$/m)[1] || "";
  const declaredVars = [...envSection.matchAll(/^\s+([A-Z][A-Z0-9_]+)\s*:/gm)].map((m) => m[1]);
  assert.ok(declaredVars.length >= 5, "expected declared submission.yaml env vars");
  for (const envVar of declaredVars) {
    assert.ok(allSrc.includes(envVar), `submission.yaml env var "${envVar}" is not referenced in src/`);
  }
});
