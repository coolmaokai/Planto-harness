// DSH Office v1.9.3 Zero-Token Compiled Machine Verification & Programmatic Fast-Review Gate
// (full parity port of DSH Office app/governance.cjs, app/delivery-workbook.cjs, app/delivery-audit.cjs, and app/delivery-archive.cjs).
// Runs ONE read-only Python preflight probe inside the task container BEFORE invoking the LLM PMD Blind Verifier:
//   - Existence, regular file (no symlink), non-empty (>=20 chars / >=32B), SHA-256 fingerprint, stub/placeholder guard
//   - Deep Excel evaluation: OOXML/.rels integrity, formula re-evaluation (+ - * / % SUM ROUND AVERAGE MIN MAX),
//     stale-cache & circular-ref detection, totals/summary uncached-formula veto, general BOM/takeoff/quote arithmetic
//   - Strict document & archive integrity: recursive nested .zip (up to depth 5, 120 entries / 64 MB budget, duplicate-entry detection),
//     OOXML XML/.rels checks for .xlsx/.docx/.pptx, strict .pdf markers (startxref/xref/Root/%%EOF), balanced .dxf SECTION/ENDSEC,
//     zero-token IFC 3D BVH solid-collision/wall-touch audit, .py AST/syntax, .json/.yaml/.csv/.tsv/.md/.html
//   - Cross-file labelled monetary/quantity total consistency (`audit_delivery_set` / `cross_file_total`)
//   - Zero-token bidirectional References <-> Body linter & compliance/constraint register hygiene linter
//   - Contract-compiled checks: required_headings, required_columns, required_keys, min_rows, required_zip_entries, xlsx_cell, cross_file_total
//   - Programmatic Fast-Reject: immediately bounces obvious mechanical failures at 0 LLM review tokens!
//   - Spill-backed Stage 0.5 Workspace Inventory (50,000 file cap / 5s budget, spills >160 files or >10 KB to tool-cache)

import path from "node:path";

/**
 * Extract candidate deliverable paths from the frozen contract, specialist deliverables, worker summary, and tracked touched files.
 */
export function collectCandidatePaths({
  touchedFiles = [],
  contractText = "",
  contractDeliverables = [],
  workerSummary = "",
  excludeInputPaths = [],
}) {
  const seen = new Set();
  const normKey = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+/g, "/").trim().toLowerCase();
  const explicitSet = new Set((contractDeliverables || []).map(normKey).filter(Boolean));
  const touchedSet = new Set(
    (touchedFiles || [])
      .map((p) => String(p || "").trim())
      .filter((p) => p && !p.startsWith("/tmp/"))
      .map(normKey),
  );
  const inputExcludeSet = new Set((excludeInputPaths || []).map(normKey).filter(Boolean));

  const add = (p, { isExplicit = false } = {}) => {
    const clean = String(p || "").trim().replace(/^['"`(]+|['"`),.;:]+$/g, "");
    if (!clean || clean.length > 512 || clean.includes("\0") || clean.includes("..")) return;
    if (!clean.startsWith("/") && !clean.includes("/")) return;
    if (/^https?:\/\//i.test(clean) || clean.startsWith("//")) return;
    if (clean.startsWith("/tmp/.dsh-office/")) return;
    const k = normKey(clean);
    // Never audit untouched pre-existing read-only source/input files unless explicitly declared as deliverables or modified!
    if (!isExplicit && !explicitSet.has(k) && !touchedSet.has(k)) {
      if (inputExcludeSet.has(k)) return;
      if (clean.startsWith("/tmp/")) return;
    }
    seen.add(clean);
  };

  for (const p of contractDeliverables || []) add(p, { isExplicit: true });
  for (const p of touchedFiles || []) {
    if (!String(p || "").startsWith("/tmp/")) add(p, { isExplicit: true });
  }

  // Only regex-scrape paths from text when explicit deliverables were not provided (or to catch newly created output paths),
  // strictly filtering out pre-existing read-only input files and /tmp helper scripts.
  const pathRe = /(?:\/(?:app|filesystem|workspace|output)\/[A-Za-z0-9_.\-\/]+(?:\.[A-Za-z0-9]{1,8})?)/g;
  for (const blob of [workerSummary, ...(explicitSet.size === 0 ? [contractText] : [])]) {
    const matches = String(blob || "").match(pathRe) || [];
    for (const m of matches) add(m, { isExplicit: false });
  }
  return [...seen].slice(0, 60);
}

/**
 * Compile structured runnable checks from explicit Architect/Contract checks (ported from governance.cjs compileMachineChecks).
 * Supports: required_headings, required_columns, required_keys, min_rows, required_zip_entries, xlsx_cell, cross_file_total.
 */
export function compileContractMachineChecks(explicitChecks = []) {
  const compiled = [];
  for (const raw of Array.isArray(explicitChecks) ? explicitChecks : []) {
    if (!raw || typeof raw !== "object") continue;
    const type = String(raw.type || raw.kind || "").trim().toLowerCase();
    const deliverable = raw.deliverable || raw.path ? String(raw.deliverable || raw.path).trim() : "";
    if (type === "headings" || type === "required_headings") {
      const items = [].concat(raw.items || raw.headings || []).map((s) => String(s || "").trim()).filter(Boolean);
      if (items.length) compiled.push({ kind: "required_headings", deliverable, items });
    } else if (type === "columns" || type === "required_columns") {
      const items = [].concat(raw.items || raw.columns || []).map((s) => String(s || "").trim()).filter(Boolean);
      if (items.length) compiled.push({ kind: "required_columns", deliverable, items });
    } else if (type === "keys" || type === "required_keys") {
      const items = [].concat(raw.items || raw.keys || []).map((s) => String(s || "").trim()).filter(Boolean);
      if (items.length) compiled.push({ kind: "required_keys", deliverable, items });
    } else if (type === "min_rows") {
      const minRows = Math.max(1, Number(raw.minRows || raw.min || 1));
      compiled.push({ kind: "min_rows", deliverable, minRows });
    } else if (type === "zip_entries" || type === "required_zip_entries") {
      const items = [].concat(raw.items || raw.entries || []).map((s) => String(s || "").trim()).filter(Boolean);
      if (items.length) compiled.push({ kind: "required_zip_entries", deliverable, items });
    } else if (type === "xlsx_cell") {
      const cell = String(raw.cell || raw.ref || "").trim().toUpperCase();
      const sheet = raw.sheet ? String(raw.sheet).trim() : "";
      const hasExpected = raw.expected !== undefined && raw.expected !== null && String(raw.expected) !== "";
      const nonEmpty = Boolean(raw.non_empty || raw.nonEmpty || !hasExpected);
      const tolRaw = raw.tolerance !== undefined && raw.tolerance !== null ? Number(raw.tolerance) : 0.005;
      if (cell) {
        compiled.push({
          kind: "xlsx_cell",
          deliverable,
          sheet,
          cell,
          expected: hasExpected ? raw.expected : null,
          non_empty: nonEmpty,
          tolerance: Number.isFinite(tolRaw) && tolRaw >= 0 ? tolRaw : 0.005,
        });
      }
    } else if (type === "cross_file_total") {
      const files = [].concat(raw.files || raw.deliverables || []).map((s) => String(s || "").trim()).filter(Boolean);
      const hasExpected = raw.expected !== undefined && raw.expected !== null && String(raw.expected) !== "";
      const tolRaw = raw.tolerance !== undefined && raw.tolerance !== null ? Number(raw.tolerance) : null;
      compiled.push({
        kind: "cross_file_total",
        deliverable,
        files,
        expected: hasExpected ? raw.expected : null,
        tolerance: tolRaw !== null && Number.isFinite(tolRaw) && tolRaw >= 0 ? tolRaw : null,
      });
    }
  }
  return compiled;
}

/**
 * Build a read-only Python preflight script that inspects every candidate path + compiled contract checks
 * inside the task container without modifying any file on disk.
 */
export function buildMachineAuditPython(candidatePaths = [], workdir = "/app", compiledChecks = [], baselineFiles = []) {
  const pathsJson = JSON.stringify(candidatePaths);
  const workdirJson = JSON.stringify(workdir);
  const checksJson = JSON.stringify(compiledChecks || []);
  const compactBaseline = [];
  let baselineBytes = 2;
  for (const f of Array.isArray(baselineFiles) ? baselineFiles : []) {
    if (!f?.abs) continue;
    const tuple = [f.abs, f.bytes ?? null, f.mtime_ns ?? null];
    const sz = JSON.stringify(tuple).length + 1;
    if (compactBaseline.length >= 200 || baselineBytes + sz > 18_000) break;
    compactBaseline.push(tuple);
    baselineBytes += sz;
  }
  const baselineJson = JSON.stringify(compactBaseline);

  return `python3 - <<'__DSH_AUDIT_EOF__'
import ast, csv, hashlib, html, io, json, math, os, posixpath, py_compile, re, sys, tempfile, urllib.parse, xml.etree.ElementTree as ET, zipfile
from pathlib import Path

candidates = json.loads(${JSON.stringify(pathsJson)})
workdir = json.loads(${JSON.stringify(workdirJson)})
compiled_checks = json.loads(${JSON.stringify(checksJson)})
baseline_files = json.loads(${JSON.stringify(baselineJson)})

STUB_RE = re.compile(r"(todo|tbd|placeholder|coming soon|待补充|占位|敬请期待)", re.I)
EXCEL_ERR_RE = re.compile(r"#(?:REF!|VALUE!|NAME\\?|DIV/0!|N/A\\b|NUM!|NULL!|SPILL!|CALC!)", re.I)
SUMMARY_LABEL_RE = re.compile(
    r"^(?:grand\\s*total|subtotal|sub-total|net\\s*total|overall\\s*total|project\\s*total|total(?:\\s+(?:cost|price|amount|sum|budget|estimate|value|weight|load|qty|quantity|quote))?|summary|balance|总计|共计|合计|小计|总金额|总价|合计金额|报价合计|报价总计)$",
    re.I,
)
SUMMARY_SHEET_RE = re.compile(r"(?:summary|total|totals|dashboard|overview|cost|quote|estimate|汇总|总表|报价)", re.I)
AGG_FORMULA_RE = re.compile(r"\\b(?:SUM|AVERAGE|AVG|SUBTOTAL|SUMIF|SUMIFS|SUMPRODUCT)\\s*\\(", re.I)

QTY_HEADER_RE = re.compile(r"^(?:qty|quantity|count|units|orderqty|takeoffqty|estqty|数量|采购数量|工程量|件数)$", re.I)
PRICE_HEADER_RE = re.compile(r"^(?:unitprice|unitcost|unitrate|priceperunit|costperunit|unitmaterialcost|price|单价|单位价格|综合单价)$", re.I)
TOTAL_HEADER_RE = re.compile(r"^(?:linetotal|extprice|extcost|extendedprice|extendedcost|totalprice|totalcost|subtotal|amount|total|合计|金额|小计|总价|总金额|行合计|行金额|合价)$", re.I)
ADJUSTMENT_HEADER_RE = re.compile(r"(?:discount|tax|vat|shipping|freight|markup|contingency|overhead|profit|escalation|allowance|rebate|labor|install|折扣|优惠|税率|税额|满减|运费|手续费|管理费|利润|税金)", re.I)
GRAND_TOTAL_LABEL_RE = re.compile(r"^(?:grandtotal|totalcost|totalamount|totalprice|projecttotal|quotetotal|nettotal|contracttotal|总计|总金额|合计金额|报价合计|报价总计|合同金额)$", re.I)
ROW_TOTAL_LABEL_RE = re.compile(r"^(?:grandtotal|total|totalcost|totalamount|totalprice|subtotal|sum|总计|共计|合计|总金额|总价|报价合计)$", re.I)

MONETARY_TOTAL_RE = re.compile(
    r"(?:总金额|合计金额|报价合计|总报价|报价总计|合同金额|总价|总计|合计|\\bgrand[\\s_]*total\\b|\\btotal(?:[\\s_]*(?:amount|cost|price|estimate|budget|quote))?\\b)"
    r"[\\x22'”\\s:：=,|*·]*(?:为|是|人民币|RMB|CNY|USD)?\\s*[\\x22¥￥$€]?\\s*([+-]?\\d(?:\\d|,\\d{3})*(?:\\.\\d+)?)(?![\\d%％])",
    re.I,
)
MONETARY_SKIP_SUFFIX_RE = re.compile(r"^\\s*(?:人|件|个|份|次|%|％|行|台|页|items?\\b|rows?\\b|pages?\\b|sheets?\\b|files?\\b|entries\\b|circuits?\\b)", re.I)

STD_ID_RE = re.compile(
    r"\\b(?:ASCE(?:/SEI)?|ACI|AISC|AISI|ASTM|ANSI|ASME|ASHRAE|AWS|AWWA|NFPA|NEC|IEEE|NEMA|NETA|TIA|EIA|ISO|IEC|UL|FM|IBC|IFC|IMC|IPC|IECC|OSHA|EPA|UFC|UFGS|MIL-STD|AASHTO|API|ISA|SMACNA|MSS|NACE|SSPC|CSA|EN|BS|DIN|JIS|GB/T|GB|JGJ|DL/T)\\s*[A-Z]?\\d+(?:[.\\-/]\\d+)*(?:[A-Z])?\\b",
    re.I,
)
STD_YEAR_SUFFIX_RE = re.compile(r"(?:[-:]\\s*(?:19|20)?\\d{2}|\\s*\\((?:19|20)\\d{2}\\))$")

REG_FILE_RE = re.compile(r"(?:register|constraint|compliance|requirement|criteria|traceability|checklist|matrix)", re.I)
REG_ID_COL_RE = re.compile(r"(?:^|\\b)(?:req|requirement|constraint|rule|clause|criterion|criteria|code|id|item|family)(?:\\b|_|$)", re.I)
REG_CIT_COL_RE = re.compile(r"(?:source|citation|reference|ref\\b|document|doc\\b|section|standard|basis|authority|governing|spec)", re.I)
REG_CAT_COL_RE = re.compile(r"(?:category|family|discipline|type|group|domain|severity|priority|class|tier|binding)", re.I)
REG_STAT_COL_RE = re.compile(r"(?:status|compliance|pass|verified|verification|check|result|disposition|margin|limit|threshold)", re.I)
EMPTY_CIT_TOKENS = {"", "n/a", "na", "none", "tbd", "todo", "-", "--", "null", "?"}

def sha256_file(path):
    try:
        if os.path.getsize(path) > 50 * 1024 * 1024:
            return None
        h = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()
    except Exception:
        return None

def parse_numeric(val):
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else None
    s = str(val or "").strip()
    if not s:
        return None
    s = re.sub(r"^[¥￥$€]\\s*", "", s)
    s = re.sub(r"\\s*元$", "", s)
    if not re.match(r"^[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d*)?(?:[Ee][+-]?\\d+)?$", s):
        return None
    try:
        n = float(s.replace(",", ""))
        return n if math.isfinite(n) else None
    except Exception:
        return None

def near(a, b, tol=0.005):
    if a is None or b is None:
        return False
    if not (math.isfinite(a) and math.isfinite(b)):
        return False
    return abs(a - b) <= tol + max(abs(a), abs(b)) * 1e-12

def near_bom(a, b):
    if a is None or b is None:
        return False
    if not (math.isfinite(a) and math.isfinite(b)):
        return False
    tol = max(1.0, 0.01 * max(abs(a), abs(b)))
    return abs(a - b) <= tol

def clean_header(val):
    s = str(val or "").strip().lower()
    s = re.sub(r"[(（][^()（）]*[)）]", "", s)
    s = re.sub(r"[\\s_\\-.]+", "", s)
    return s

def col_index(col_str):
    n = 0
    for ch in col_str.upper():
        n = n * 26 + (ord(ch) - 64)
    return n - 1

def col_name(idx):
    out = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out

def norm_zip_member(name):
    return str(name or "").replace("\\\\", "/").lstrip("./")

def parse_csv_rows(text):
    clean = text.lstrip("\\ufeff")
    lines = [l for l in clean.splitlines() if l.strip()]
    if not lines:
        return [], []
    delim = "\\t" if ("\\t" in lines[0] and "," not in lines[0]) else ","
    try:
        reader = csv.reader(io.StringIO(clean), delimiter=delim)
        rows = [r for r in reader if any(str(c).strip() for c in r)]
        if not rows:
            return [], []
        header = [str(c).strip() for c in rows[0]]
        return header, rows[1:5001]
    except Exception:
        header = [c.strip() for c in lines[0].split(delim)]
        data = [[c.strip() for c in l.split(delim)] for l in lines[1:5001]]
        return header, data

def parse_csv_header_and_rows(text):
    header, data_rows = parse_csv_rows(text)
    return [c for c in header if c], len(data_rows)

def extract_md_table_headers(text):
    lines = text.splitlines()
    headers = []
    for i in range(len(lines) - 1):
        if "|" in lines[i] and re.match(r"^\\s*\\|?[\\s:-]+\\|[\\s|:-]*$", lines[i + 1]):
            cols = [c.strip() for c in lines[i].split("|") if c.strip()]
            headers.extend(cols)
    return headers

def check_zip_duplicates_and_safety(zf):
    issues = []
    seen = set()
    names = []
    for zi in zf.infolist():
        raw_name = zi.filename.replace("\\\\", "/")
        if not raw_name:
            issues.append("Corrupt ZIP entry with empty name")
            continue
        if raw_name.startswith("/") or re.match(r"^[A-Za-z]:", raw_name) or ".." in raw_name.split("/") or "\\x00" in raw_name:
            issues.append(f"Unsafe path traversal entry inside ZIP: {zi.filename}")
            continue
        if raw_name.endswith("/") and zi.file_size == 0:
            continue
        norm = raw_name.lstrip("./")
        if norm in seen:
            issues.append(f"Duplicate ZIP entry: {raw_name}")
            continue
        seen.add(norm)
        if zi.flag_bits & 0x1:
            issues.append(f"Cannot validate encrypted ZIP entry: {raw_name}")
            continue
        names.append((zi, raw_name, norm))
    return names, issues

def check_ooxml_package(zf, entrypoint):
    issues = []
    raw_names = [norm_zip_member(zi.filename) for zi in zf.infolist() if not (zi.filename.endswith("/") and zi.file_size == 0)]
    entry_set = set(raw_names)
    entry_set_low = {n.lower() for n in raw_names}
    for req in ("[Content_Types].xml", "_rels/.rels", entrypoint):
        if req not in entry_set and req.lower() not in entry_set_low:
            issues.append(f"Missing Office package part: {req}")
    checked_xml = 0
    for zi in zf.infolist():
        name = norm_zip_member(zi.filename)
        if name.endswith("/") or not re.search(r"\\.(?:xml|rels)$", name, re.I):
            continue
        if zi.file_size > 32 * 1024 * 1024:
            continue
        checked_xml += 1
        if checked_xml > 500:
            break
        try:
            raw = zf.read(zi)
            txt = raw.decode("utf-8", errors="replace")
            if re.search(r"<!(?:DOCTYPE|ENTITY)\\b", txt, re.I):
                issues.append(f"Forbidden DOCTYPE/ENTITY in Office XML: {name}")
                continue
            root = ET.fromstring(raw)
        except Exception as exc:
            issues.append(f"Malformed Office XML ({name}): {exc}")
            continue
        if name.lower().endswith(".rels"):
            base_dir = posixpath.dirname(posixpath.dirname(name))
            for rel in root.iter():
                tag = rel.tag.split("}")[-1]
                if tag != "Relationship":
                    continue
                tmode = str(rel.attrib.get("TargetMode", "")).strip().lower()
                if tmode == "external":
                    continue
                target = str(rel.attrib.get("Target", "")).split("#")[0].strip()
                if not target or target.upper() == "NULL":
                    continue
                try:
                    target = urllib.parse.unquote(target)
                except Exception:
                    pass
                target = target.replace("\\\\", "/")
                if target.startswith("/"):
                    key = posixpath.normpath(target).lstrip("/")
                else:
                    key = posixpath.normpath(posixpath.join("/", base_dir, target)).lstrip("/")
                if key and key not in entry_set and key.lower() not in entry_set_low:
                    issues.append(f"{name} -> missing part {key}")
    return issues

def extract_monetary_totals_from_text(file_label, text, section_prefix="", limit=5000):
    totals = []
    lines = text.splitlines()
    for idx, line in enumerate(lines, start=1):
        for m in MONETARY_TOTAL_RE.finditer(line):
            val = parse_numeric(m.group(1))
            if val is None:
                continue
            suffix = line[m.end():]
            if MONETARY_SKIP_SUFFIX_RE.match(suffix):
                continue
            if re.match(r"^\\s*万元", suffix):
                val *= 10000.0
            elif re.match(r"^\\s*亿元", suffix):
                val *= 100000000.0
            loc = f"{section_prefix}L{idx}" if not section_prefix else f"{section_prefix}:L{idx}"
            totals.append({"file": file_label, "location": loc, "value": val})
            if len(totals) >= limit:
                return totals
    return totals

def normalize_std_id(token):
    s = re.sub(r"\\s+", " ", token.strip().upper())
    s = STD_YEAR_SUFFIX_RE.sub("", s).strip()
    return s

def lint_document_references(text, file_label):
    warnings = []
    evidence = []
    info_block = None
    lines = text.splitlines()
    ref_start = None
    ref_level = None
    for i, line in enumerate(lines):
        s = line.strip()
        m_md = re.match(r"^(#{1,6})\\s+(?:\\d+(?:\\.\\d+)*\\s+)?REFERENCES\\b", s, re.I)
        if m_md:
            ref_start = i
            ref_level = len(m_md.group(1))
            break
        if re.match(r"^(?:(?:PART\\s+\\d+|SECTION\\s+\\d+|\\d+(?:\\.\\d+)*)\\s+)?REFERENCES\\s*:?\\s*$", s, re.I):
            ref_start = i
            ref_level = 0
            break
    if ref_start is None:
        return info_block, warnings, evidence
    ref_end = len(lines)
    for j in range(ref_start + 1, len(lines)):
        s = lines[j].strip()
        if ref_level > 0:
            m_next = re.match(r"^(#{1,6})\\s+\\S", s)
            if m_next and len(m_next.group(1)) <= ref_level:
                ref_end = j
                break
        else:
            if re.match(r"^(?:PART\\s+[2-9]\\b|SECTION\\s+\\d+\\b|[1-9]\\.\\d+\\s+[A-Z]{3,}|#{1,3}\\s+\\S)", s):
                ref_end = j
                break
    ref_text = "\\n".join(lines[ref_start + 1:ref_end])
    body_text = "\\n".join(lines[:ref_start] + lines[ref_end:])
    refs_listed = {normalize_std_id(m.group(0)) for m in STD_ID_RE.finditer(ref_text)}
    body_cited = {normalize_std_id(m.group(0)) for m in STD_ID_RE.finditer(body_text)}
    refs_listed.discard("")
    body_cited.discard("")
    if not refs_listed and not body_cited:
        return info_block, warnings, evidence
    uncited = sorted(refs_listed - body_cited)
    unlisted = sorted(body_cited - refs_listed)
    info_block = {
        "listed_standards": len(refs_listed),
        "body_cited_standards": len(body_cited),
        "uncited_in_body": uncited[:15],
        "unlisted_in_refs": unlisted[:15],
    }
    if uncited:
        warnings.append(
            f"{file_label}: Reference hygiene — {len(uncited)} standard(s) listed in References appear uncited in body: {', '.join(uncited[:8])}"
        )
    if unlisted:
        warnings.append(
            f"{file_label}: Reference hygiene — {len(unlisted)} standard(s) cited in body are missing from References: {', '.join(unlisted[:8])}"
        )
    ok = (len(uncited) == 0 and len(unlisted) == 0)
    evidence.append({
        "kind": "reference_hygiene",
        "file": file_label,
        "location": f"{file_label}!References",
        "expected": "100% bidirectional References <-> Body citation match",
        "actual": f"{len(refs_listed)} listed, {len(body_cited)} cited ({len(uncited)} uncited, {len(unlisted)} unlisted)",
        "pass": ok,
        "detail": "All referenced standards match body citations" if ok else f"uncited={uncited[:5]}, unlisted={unlisted[:5]}",
    })
    return info_block, warnings, evidence

def lint_register_table(headers, data_rows, file_label, sheet_name=None):
    warnings = []
    evidence = []
    if not headers:
        return None, warnings, evidence
    clean_cols = [str(h or "").strip() for h in headers]
    has_id = any(REG_ID_COL_RE.search(c) for c in clean_cols)
    cit_cols = [i for i, c in enumerate(clean_cols) if REG_CIT_COL_RE.search(c)]
    cat_cols = [i for i, c in enumerate(clean_cols) if REG_CAT_COL_RE.search(c)]
    has_stat = any(REG_STAT_COL_RE.search(c) for c in clean_cols)
    name_matches = bool(REG_FILE_RE.search(file_label) or (sheet_name and REG_FILE_RE.search(sheet_name)))
    sig_count = int(has_id) + int(bool(cit_cols)) + int(bool(cat_cols)) + int(has_stat)
    if not (name_matches and (sig_count >= 1 or len(clean_cols) >= 3)) and sig_count < 3:
        return None, warnings, evidence
    non_empty_rows = [r for r in data_rows if any(str(c or "").strip() for c in r)]
    row_count = len(non_empty_rows)
    empty_cit = 0
    if cit_cols:
        for r in non_empty_rows:
            vals = [str(r[idx] if idx < len(r) else "").strip().lower() for idx in cit_cols]
            if all(v in EMPTY_CIT_TOKENS for v in vals):
                empty_cit += 1
    distinct_cats = []
    cat_seen = set()
    cat_col_name = clean_cols[cat_cols[0]] if cat_cols else None
    if cat_cols:
        ci = cat_cols[0]
        for r in non_empty_rows:
            v = str(r[ci] if ci < len(r) else "").strip()
            if v and v.lower() not in EMPTY_CIT_TOKENS and v not in cat_seen:
                cat_seen.add(v)
                distinct_cats.append(v)
    loc = f"{file_label}!{sheet_name}" if sheet_name else file_label
    cit_col_names = [clean_cols[i] for i in cit_cols]
    reg_info = {
        **({"sheet": sheet_name} if sheet_name else {}),
        "row_count": row_count,
        "citation_columns": cit_col_names[:6],
        "empty_citation_cells": empty_cit,
        "category_column": cat_col_name,
        "distinct_categories_count": len(distinct_cats),
        "distinct_categories": distinct_cats[:25],
    }
    if not cit_cols:
        warnings.append(f"{loc}: Register hygiene — no source/citation column detected ({row_count} row(s))")
    elif empty_cit > 0:
        warnings.append(f"{loc}: Register hygiene — {empty_cit}/{row_count} row(s) have empty/placeholder citation cells in {cit_col_names[:4]}")
    if row_count < 3:
        warnings.append(f"{loc}: Register hygiene — only {row_count} row(s) detected; verify all governing constraints are enumerated")
    ok = (row_count >= 1 and bool(cit_cols) and empty_cit == 0)
    evidence.append({
        "kind": "register_hygiene",
        "file": file_label,
        "location": loc,
        "expected": "populated register with non-empty source citations",
        "actual": f"{row_count} rows, {empty_cit} empty citations, {len(distinct_cats)} distinct categories",
        "pass": ok,
        "detail": f"rows={row_count}, empty_citations={empty_cit}, categories={len(distinct_cats)}",
    })
    return reg_info, warnings, evidence

# ---------- Deep Zero-Token Excel Evaluator (delivery-workbook.cjs parity) ----------

class _FormulaUnsupported(Exception):
    pass

class _FormulaHardError(Exception):
    pass

def _eval_excel_formula(formula, default_sheet, read_cell_fn, read_range_fn):
    s = str(formula or "").strip()
    if s.startswith("="):
        s = s[1:].strip()
    if not s or len(s) > 512:
        raise _FormulaUnsupported("empty or formula exceeds 512 chars")
    n = len(s)
    pos = [0]

    def skip_ws():
        while pos[0] < n and s[pos[0]].isspace():
            pos[0] += 1

    def peek():
        skip_ws()
        return s[pos[0]:]

    def take_rx(pat):
        skip_ws()
        m = pat.match(s, pos[0])
        if m:
            pos[0] = m.end()
        return m

    RX_NUM = re.compile(r"(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?")
    RX_FUNC = re.compile(r"([A-Za-z_][A-Za-z0-9_.]*)\\s*\\(")
    RX_SHEET_REF = re.compile(r"(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_. ]*))!\\$?([A-Za-z]{1,3})\\$?([1-9]\\d*)(?::\\$?([A-Za-z]{1,3})\\$?([1-9]\\d*))?")
    RX_LOCAL_REF = re.compile(r"\\$?([A-Za-z]{1,3})\\$?([1-9]\\d*)(?::\\$?([A-Za-z]{1,3})\\$?([1-9]\\d*))?")

    def parse_ref_or_range():
        m = take_rx(RX_SHEET_REF)
        if m:
            sh = m.group(1).replace("''", "'") if m.group(1) is not None else m.group(2).strip()
            c1, r1 = m.group(3).upper(), int(m.group(4))
            if m.group(5):
                return ("range", sh, c1, r1, m.group(5).upper(), int(m.group(6)))
            return ("cell", sh, f"{c1}{r1}")
        m = take_rx(RX_LOCAL_REF)
        if m:
            c1, r1 = m.group(1).upper(), int(m.group(2))
            if m.group(3):
                return ("range", default_sheet, c1, r1, m.group(3).upper(), int(m.group(4)))
            return ("cell", default_sheet, f"{c1}{r1}")
        return None

    def parse_args_values(fn_name):
        vals = []
        skip_ws()
        if pos[0] < n and s[pos[0]] == ")":
            pos[0] += 1
            return vals
        while True:
            skip_ws()
            saved = pos[0]
            ref_tok = parse_ref_or_range()
            if ref_tok and ref_tok[0] == "range":
                skip_ws()
                if pos[0] < n and s[pos[0]] in (",", ")"):
                    _, sh, c1, r1, c2, r2 = ref_tok
                    vals.extend(read_range_fn(sh, c1, r1, c2, r2))
                else:
                    pos[0] = saved
                    vals.append(parse_expr())
            else:
                pos[0] = saved
                vals.append(parse_expr())
            skip_ws()
            if pos[0] < n and s[pos[0]] == ",":
                pos[0] += 1
                continue
            if pos[0] < n and s[pos[0]] == ")":
                pos[0] += 1
                return vals
            raise _FormulaUnsupported(f"syntax in {fn_name}()")

    def parse_atom():
        skip_ws()
        if pos[0] >= n:
            raise _FormulaUnsupported("unexpected end of formula")
        ch = s[pos[0]]
        if ch == "(":
            pos[0] += 1
            v = parse_expr()
            skip_ws()
            if pos[0] >= n or s[pos[0]] != ")":
                raise _FormulaUnsupported("unmatched '('")
            pos[0] += 1
            return v
        if ch == "-":
            pos[0] += 1
            return -parse_atom()
        if ch == "+":
            pos[0] += 1
            return parse_atom()
        m_num = take_rx(RX_NUM)
        if m_num:
            return float(m_num.group(0))
        m_fn = take_rx(RX_FUNC)
        if m_fn:
            fname = m_fn.group(1).upper()
            if fname == "ROUND":
                v = parse_expr()
                skip_ws()
                if pos[0] >= n or s[pos[0]] != ",":
                    raise _FormulaUnsupported("ROUND missing digits")
                pos[0] += 1
                d_val = parse_expr()
                skip_ws()
                if pos[0] >= n or s[pos[0]] != ")":
                    raise _FormulaUnsupported("ROUND missing ')'")
                pos[0] += 1
                digits = int(round(d_val))
                if digits < -6 or digits > 12:
                    raise _FormulaUnsupported("ROUND digits out of range")
                if digits >= 0:
                    scale = 10.0 ** digits
                    return math.copysign(math.floor(abs(v) * scale + 0.5 + 1e-12) / scale, v)
                scale = 10.0 ** (-digits)
                return math.copysign(math.floor(abs(v) / scale + 0.5 + 1e-12) * scale, v)
            if fname == "ABS":
                v = parse_expr()
                skip_ws()
                if pos[0] >= n or s[pos[0]] != ")":
                    raise _FormulaUnsupported("ABS missing ')'")
                pos[0] += 1
                return abs(v)
            if fname in ("SUM", "AVERAGE", "AVG", "MIN", "MAX"):
                vals = parse_args_values(fname)
                if fname == "SUM":
                    return float(sum(vals))
                if fname in ("AVERAGE", "AVG"):
                    if not vals:
                        raise _FormulaHardError("#DIV/0!")
                    return float(sum(vals)) / float(len(vals))
                if fname == "MIN":
                    return float(min(vals)) if vals else 0.0
                if fname == "MAX":
                    return float(max(vals)) if vals else 0.0
            raise _FormulaUnsupported(f"unsupported function {fname}")
        ref_tok = parse_ref_or_range()
        if ref_tok:
            if ref_tok[0] == "cell":
                return read_cell_fn(ref_tok[1], ref_tok[2], in_agg=False)
            raise _FormulaUnsupported("bare range outside aggregate")
        raise _FormulaUnsupported(f"unexpected token near {s[pos[0]:pos[0]+16]!r}")

    def parse_product():
        val = parse_atom()
        while True:
            skip_ws()
            if pos[0] >= n:
                break
            ch = s[pos[0]]
            if ch == "%":
                pos[0] += 1
                val /= 100.0
                continue
            if ch in ("*", "/"):
                pos[0] += 1
                rhs = parse_atom()
                if ch == "/":
                    if rhs == 0:
                        raise _FormulaHardError("#DIV/0!")
                    val = val / rhs
                else:
                    val = val * rhs
                continue
            break
        return val

    def parse_expr():
        val = parse_product()
        while True:
            skip_ws()
            if pos[0] >= n:
                break
            ch = s[pos[0]]
            if ch in ("+", "-"):
                pos[0] += 1
                rhs = parse_product()
                val = val + rhs if ch == "+" else val - rhs
                continue
            break
        return val

    res = parse_expr()
    skip_ws()
    if pos[0] != n or not math.isfinite(res):
        raise _FormulaUnsupported("trailing tokens or non-finite result")
    return res

def _load_xlsx_sheets_xml(zf):
    def read_xml(name):
        try:
            return ET.fromstring(zf.read(name))
        except Exception:
            return None
    shared = []
    ss_root = read_xml("xl/sharedStrings.xml")
    if ss_root is not None:
        for si in ss_root:
            if si.tag.split("}")[-1] == "si":
                parts = [el.text or "" for el in si.iter() if el.tag.split("}")[-1] == "t"]
                shared.append("".join(parts))
    rels = {}
    rels_root = read_xml("xl/_rels/workbook.xml.rels")
    if rels_root is not None:
        for rel in rels_root.iter():
            if rel.tag.split("}")[-1] == "Relationship":
                rid = rel.attrib.get("Id", "")
                tgt = str(rel.attrib.get("Target", "")).replace("\\\\", "/")
                if rid and tgt:
                    key = posixpath.normpath(tgt).lstrip("/") if tgt.startswith("/") else posixpath.normpath(posixpath.join("/xl", tgt)).lstrip("/")
                    rels[rid] = key
    sheet_entries = []
    wb_root = read_xml("xl/workbook.xml")
    seen_keys = set()
    if wb_root is not None:
        for sh in wb_root.iter():
            if sh.tag.split("}")[-1] == "sheet":
                sname = sh.attrib.get("name", "")
                rid = None
                for k, v in sh.attrib.items():
                    if k == "id" or k.endswith("}id") or k == "r:id":
                        rid = v
                        break
                key = rels.get(rid or "")
                if key and key in zf.namelist():
                    sheet_entries.append((sname or Path(key).stem, key))
                    seen_keys.add(key)
    for k in sorted(n for n in zf.namelist() if re.match(r"^xl/worksheets/[^/]+\\.xml$", n, re.I)):
        if k not in seen_keys:
            sheet_entries.append((Path(k).stem, k))
    sheets = []
    total_cells = 0
    for sname, key in sheet_entries:
        root = read_xml(key)
        if root is None:
            continue
        cells = {}
        rows_map = {}
        for row_el in root.iter():
            if row_el.tag.split("}")[-1] != "row":
                continue
            r_idx = int(row_el.attrib.get("r", len(rows_map) + 1))
            c_idx_auto = -1
            for c_el in row_el:
                if c_el.tag.split("}")[-1] != "c":
                    continue
                ref = str(c_el.attrib.get("r", "")).upper()
                if not ref:
                    c_idx_auto += 1
                    ref = f"{col_name(c_idx_auto)}{r_idx}"
                else:
                    m_col = re.match(r"^([A-Z]+)", ref)
                    c_idx_auto = col_index(m_col.group(1)) if m_col else c_idx_auto + 1
                ctype = c_el.attrib.get("t", "")
                f_el = None
                v_el = None
                is_el = None
                for ch in c_el:
                    ctag = ch.tag.split("}")[-1]
                    if ctag == "f":
                        f_el = ch
                    elif ctag == "v":
                        v_el = ch
                    elif ctag == "is":
                        is_el = ch
                formula = None
                if f_el is not None:
                    ftxt = (f_el.text or "").strip()
                    formula = ("=" + ftxt) if ftxt else "=[shared]"
                raw_v = v_el.text if v_el is not None else None
                cached = None
                if ctype == "s" and raw_v is not None:
                    try:
                        cached = shared[int(raw_v)]
                    except Exception:
                        cached = raw_v
                elif ctype == "inlineStr" and is_el is not None:
                    cached = "".join(el.text or "" for el in is_el.iter() if el.tag.split("}")[-1] == "t")
                elif ctype == "b" and raw_v is not None:
                    cached = (raw_v == "1")
                elif raw_v is not None:
                    num = parse_numeric(raw_v)
                    cached = num if (num is not None and ctype not in ("str", "e")) else raw_v
                if formula is None and cached is None:
                    continue
                total_cells += 1
                if total_cells > 400000:
                    raise ValueError("Workbook exceeds 400,000 populated cells")
                rec = {"ref": ref, "row": r_idx, "col": c_idx_auto, "formula": formula, "cached": cached, "type": ctype}
                cells[ref] = rec
                rows_map.setdefault(r_idx, []).append(rec)
        ordered_rows = [(r, sorted(cs, key=lambda x: x["col"])) for r, cs in sorted(rows_map.items())]
        sheets.append({"name": sname, "cells": cells, "rows": ordered_rows})
    return sheets

def _load_xlsx_sheets_openpyxl(path):
    import openpyxl
    wb_f = openpyxl.load_workbook(path, data_only=False)
    wb_v = openpyxl.load_workbook(path, data_only=True)
    sheets = []
    total_cells = 0
    for sname in wb_f.sheetnames:
        ws_f = wb_f[sname]
        ws_v = wb_v[sname]
        cells = {}
        rows_map = {}
        cell_dict = getattr(ws_f, "_cells", None)
        if isinstance(cell_dict, dict):
            iter_items = list(cell_dict.items())
        else:
            iter_items = []
            max_r = min(ws_f.max_row or 0, 50000)
            max_c = min(ws_f.max_column or 0, 200)
            for r in range(1, max_r + 1):
                for c in range(1, max_c + 1):
                    iter_items.append(((r, c), ws_f.cell(r, c)))
        for (r_idx, c_idx_1), cell_f in iter_items:
            val_f = cell_f.value
            if hasattr(val_f, "text") and isinstance(val_f.text, str):
                val_f = val_f.text
            coord = cell_f.coordinate.upper()
            cell_v = ws_v[coord]
            val_v = cell_v.value
            formula = None
            if isinstance(val_f, str) and val_f.startswith("=") and getattr(cell_f, "data_type", "f") != "s":
                formula = val_f
            cached = val_v if formula is not None else val_f
            if formula is None and cached is None:
                continue
            total_cells += 1
            if total_cells > 400000:
                raise ValueError("Workbook exceeds 400,000 populated cells")
            ctype = "e" if getattr(cell_v, "data_type", "") == "e" or getattr(cell_f, "data_type", "") == "e" else ""
            rec = {"ref": coord, "row": r_idx, "col": c_idx_1 - 1, "formula": formula, "cached": cached, "type": ctype}
            cells[coord] = rec
            rows_map.setdefault(r_idx, []).append(rec)
        ordered_rows = [(r, sorted(cs, key=lambda x: x["col"])) for r, cs in sorted(rows_map.items())]
        sheets.append({"name": sname, "cells": cells, "rows": ordered_rows})
    return sheets

def check_xlsx(path, file_label=None):
    file_label = file_label or path
    issues = []
    warnings = []
    evidence = []
    totals = []
    info = {}
    xlsx_data = {"sheets": {}, "sheet_order": [], "headers": [], "data_rows": 0}
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                issues.append(f"Corrupt XLSX zip entry: {bad}")
            _, dup_issues = check_zip_duplicates_and_safety(zf)
            issues.extend(dup_issues)
            issues.extend(check_ooxml_package(zf, "xl/workbook.xml"))
            sheets = None
            try:
                sheets = _load_xlsx_sheets_openpyxl(path)
            except ImportError:
                info["note"] = "openpyxl not installed; audited via XML workbook evaluator"
                sheets = _load_xlsx_sheets_xml(zf)
    except Exception as exc:
        issues.append(f"Failed to open xlsx: {exc}")
        return info, issues, warnings, evidence, totals, xlsx_data

    if not sheets:
        issues.append("XLSX has no worksheets")
        return info, issues, warnings, evidence, totals, xlsx_data

    info["sheets"] = [sh["name"] for sh in sheets]
    xlsx_data["sheet_order"] = [sh["name"] for sh in sheets]
    sheets_by_name = {sh["name"]: sh for sh in sheets}
    sheets_by_low = {sh["name"].lower(): sh for sh in sheets}
    xlsx_data["sheets"] = sheets_by_name
    xlsx_data["data_rows"] = max((max(0, len(sh["rows"]) - 1) for sh in sheets), default=0)

    if not any(sh["cells"] for sh in sheets):
        issues.append("XLSX has no populated worksheets")
        return info, issues, warnings, evidence, totals, xlsx_data

    ops = [500000]
    eval_cache = {}
    resolving = set()

    def get_sheet(sh_name):
        return sheets_by_name.get(sh_name) or sheets_by_low.get(str(sh_name or "").lower())

    def read_cell(sh_name, coord, in_agg=False):
        ops[0] -= 1
        if ops[0] < 0:
            raise _FormulaUnsupported("calculation budget reached")
        sh = get_sheet(sh_name)
        if sh is None:
            raise _FormulaUnsupported(f"unknown sheet {sh_name}")
        key = (sh["name"], coord.upper())
        cell = sh["cells"].get(coord.upper())
        if cell is None:
            return 0.0
        if not cell["formula"]:
            if cell["cached"] is None or str(cell["cached"]).strip() == "":
                return 0.0
            num = parse_numeric(cell["cached"])
            if num is None:
                if in_agg:
                    return None
                raise _FormulaUnsupported(f"non-numeric input {sh['name']}!{coord}")
            return num
        if key in eval_cache:
            return eval_cache[key]
        if key in resolving:
            raise _FormulaHardError("circular reference")
        if len(resolving) > 48:
            raise _FormulaUnsupported("formula depth limit")
        resolving.add(key)
        try:
            res = _eval_excel_formula(cell["formula"], sh["name"], read_cell, read_range)
            eval_cache[key] = res
            return res
        finally:
            resolving.discard(key)

    def read_range(sh_name, c1, r1, c2, r2):
        ci1, ci2 = col_index(c1), col_index(c2)
        if ci1 > ci2:
            ci1, ci2 = ci2, ci1
        if r1 > r2:
            r1, r2 = r2, r1
        if r1 < 1 or r2 > 1048576 or (ci2 - ci1 + 1) * (r2 - r1 + 1) > 20000:
            raise _FormulaUnsupported("range exceeds bounds")
        sh = get_sheet(sh_name)
        if sh is None:
            raise _FormulaUnsupported(f"unknown sheet {sh_name}")
        vals = []
        for r in range(r1, r2 + 1):
            for ci in range(ci1, ci2 + 1):
                coord = f"{col_name(ci)}{r}"
                cell = sh["cells"].get(coord)
                if cell is None:
                    continue
                if cell["formula"]:
                    v = read_cell(sh["name"], coord, in_agg=True)
                    if v is not None:
                        vals.append(v)
                else:
                    v = parse_numeric(cell["cached"])
                    if v is not None:
                        vals.append(v)
        return vals

    formula_cells = 0
    cached_missing = 0
    uncached_samples = []
    uncached_summary_hits = []
    stale_cache_hits = 0
    circular_hits = 0
    unverified_formulas = 0
    unverified_samples = []
    evaluated_ok = 0
    register_audits = []

    for sh in sheets:
        sname = sh["name"]
        is_summary_sheet = bool(SUMMARY_SHEET_RE.search(sname))
        if not sh["cells"]:
            warnings.append(f"{file_label}!{sname}: empty worksheet")
            continue

        # Classify summary rows cleanly (exclude header rows that have qty/price headers)
        summary_rows = set()
        for r_idx, row_cells in sh["rows"]:
            row_texts = [str(c["cached"]).strip() for c in row_cells if not c["formula"] and c["cached"] is not None]
            has_bom_hdr = (
                any(QTY_HEADER_RE.match(clean_header(t)) for t in row_texts)
                and any(PRICE_HEADER_RE.match(clean_header(t)) for t in row_texts)
            )
            if not has_bom_hdr and any(SUMMARY_LABEL_RE.match(t) for t in row_texts):
                summary_rows.add(r_idx)

        for r_idx, row_cells in sh["rows"]:
            for cell in row_cells:
                loc = f"{sname}!{cell['ref']}"
                val_f = cell["formula"]
                val_v = cell["cached"]
                err_tok = None
                for cand in (val_f, val_v):
                    if isinstance(cand, str):
                        em = EXCEL_ERR_RE.search(cand)
                        if em:
                            err_tok = em.group(0)
                            break
                if cell["type"] == "e" or err_tok:
                    issues.append(f"Excel error {err_tok or val_v!r} at {loc}")
                    evidence.append({
                        "kind": "excel_error",
                        "file": file_label,
                        "location": loc,
                        "expected": None,
                        "actual": val_v,
                        "pass": False,
                        "detail": f"Excel error {err_tok or val_v!r}",
                    })
                    continue

                if val_f:
                    formula_cells += 1
                    is_uncached = (val_v is None or (isinstance(val_v, str) and val_v.strip() == ""))
                    if is_uncached:
                        cached_missing += 1
                        if len(uncached_samples) < 8:
                            uncached_samples.append(loc)
                        in_summary = (r_idx in summary_rows) or (is_summary_sheet and bool(AGG_FORMULA_RE.search(val_f)))
                        if in_summary:
                            uncached_summary_hits.append(loc)
                            issues.append(
                                f"Uncached formula in totals/summary row at {loc} ({val_f}): cached value is None "
                                "(recalculate with LibreOffice so data_only=True readers do not get None)"
                            )
                            evidence.append({
                                "kind": "uncached_summary_formula",
                                "file": file_label,
                                "location": loc,
                                "expected": "cached evaluated numeric value",
                                "actual": None,
                                "pass": False,
                                "detail": f"Uncached summary formula {val_f}",
                            })
                    # Re-evaluate formula against cached <v> value
                    try:
                        eval_val = read_cell(sname, cell["ref"], in_agg=False)
                        cell["evaluated"] = eval_val
                        cached_num = parse_numeric(val_v) if not is_uncached else None
                        if cached_num is not None:
                            tol = max(1e-6, 1e-6 * max(abs(eval_val), abs(cached_num)))
                            ok_cache = near(eval_val, cached_num, tol)
                            if not ok_cache:
                                stale_cache_hits += 1
                                issues.append(
                                    f"Stale/mismatched Excel cache at {loc}: formula {val_f!r} evaluates to {eval_val:g}, cached {cached_num:g}"
                                )
                                evidence.append({
                                    "kind": "formula",
                                    "file": file_label,
                                    "location": loc,
                                    "expected": eval_val,
                                    "actual": cached_num,
                                    "pass": False,
                                    "detail": f"{val_f} -> {eval_val:g}, cached {cached_num:g}",
                                })
                            else:
                                evaluated_ok += 1
                        else:
                            evaluated_ok += 1
                    except _FormulaHardError as he:
                        msg = str(he)
                        if "circular" in msg:
                            circular_hits += 1
                        issues.append(f"Excel formula error at {loc} ({val_f}): {msg}")
                        evidence.append({
                            "kind": "formula",
                            "file": file_label,
                            "location": loc,
                            "expected": None,
                            "actual": None,
                            "pass": False,
                            "detail": f"{val_f} -> {msg}",
                        })
                    except _FormulaUnsupported as ue:
                        unverified_formulas += 1
                        if len(unverified_samples) < 6:
                            unverified_samples.append(f"{loc} ({ue})")

        # General BOM / Takeoff / Quote Row Arithmetic Audit
        cols = None
        running_sum = 0.0
        bom_items = 0
        summaries = 0
        tables = 0
        unresolved = False
        sh_headers = []
        for r_idx, row_cells in sh["rows"]:
            def find_col(rx):
                return [c for c in row_cells if not c["formula"] and rx.match(clean_header(c["cached"]))]

            qty_hits = find_col(QTY_HEADER_RE)
            price_hits = find_col(PRICE_HEADER_RE)
            total_hits = find_col(TOTAL_HEADER_RE)
            if qty_hits and price_hits and total_hits:
                tables += 1
                sh_headers.extend([str(c["cached"]).strip() for c in row_cells if c["cached"] is not None])
                has_adj = any(not c["formula"] and ADJUSTMENT_HEADER_RE.search(clean_header(c["cached"])) for c in row_cells)
                if has_adj or len(price_hits) > 1:
                    warnings.append(f"{file_label}!{sname}!R{r_idx}: adjustment/multiple price columns present; verify BOM/quote pricing basis manually")
                    cols = None
                else:
                    cols = {"qty": qty_hits[0]["col"], "price": price_hits[0]["col"], "total": total_hits[-1]["col"]}
                continue

            if cols is None:
                lbl = next((c for c in row_cells if not c["formula"] and GRAND_TOTAL_LABEL_RE.match(clean_header(c["cached"]))), None)
                if lbl is not None:
                    amt = next((c for c in row_cells if c["col"] > lbl["col"] and (c["formula"] or parse_numeric(c["cached"]) is not None)), None)
                    if amt is not None:
                        val = amt.get("evaluated")
                        if val is None:
                            val = parse_numeric(amt["cached"])
                        if val is not None:
                            totals.append({"file": file_label, "location": f"{sname}!{amt['ref']}", "value": val})
                continue

            q = next((c for c in row_cells if c["col"] == cols["qty"]), None)
            p = next((c for c in row_cells if c["col"] == cols["price"]), None)
            a = next((c for c in row_cells if c["col"] == cols["total"]), None)
            is_tot_row = any(not c["formula"] and ROW_TOTAL_LABEL_RE.match(clean_header(c["cached"])) for c in row_cells)
            if p is None and a is not None and is_tot_row:
                if tables != 1 or unresolved or bom_items == 0:
                    warnings.append(f"{file_label}!{sname}!{a['ref']}: multi-section or partial table total — verify manually")
                    cols = None
                    continue
                actual = a.get("evaluated")
                if actual is None:
                    actual = parse_numeric(a["cached"])
                if actual is None:
                    warnings.append(f"{file_label}!{sname}!{a['ref']}: cannot recalculate grand total")
                    cols = None
                    continue
                ok_tot = near_bom(running_sum, actual)
                if not ok_tot:
                    issues.append(f"BOM/quote grand total mismatch at {sname}!{a['ref']}: SUM(lines)={running_sum:g}, actual={actual:g}")
                evidence.append({
                    "kind": "quote_total",
                    "file": file_label,
                    "location": f"{sname}!{a['ref']}",
                    "expected": round(running_sum, 4),
                    "actual": round(actual, 4),
                    "pass": ok_tot,
                    "detail": f"SUM = {running_sum:g}, actual = {actual:g}",
                })
                totals.append({"file": file_label, "location": f"{sname}!{a['ref']}", "value": actual})
                summaries += 1
                cols = None
                continue

            if q is None and p is None:
                continue
            q_num = (q.get("evaluated") if q else None) if (q and q.get("evaluated") is not None) else (parse_numeric(q["cached"]) if q else None)
            p_num = (p.get("evaluated") if p else None) if (p and p.get("evaluated") is not None) else (parse_numeric(p["cached"]) if p else None)
            a_num = (a.get("evaluated") if a else None) if (a and a.get("evaluated") is not None) else (parse_numeric(a["cached"]) if a else None)
            if q_num is not None and p_num is not None:
                if a_num is None:
                    unresolved = True
                    warnings.append(f"{file_label}!{sname}!R{r_idx}: BOM line has qty={q_num:g} and unit_price={p_num:g} but missing/non-numeric line total")
                    continue
                exp_line = q_num * p_num
                ok_line = near_bom(exp_line, a_num)
                if not ok_line:
                    issues.append(f"BOM/quote arithmetic mismatch at {sname}!{a['ref']}: {q_num:g} * {p_num:g} = {exp_line:g}, actual {a_num:g}")
                if not ok_line or bom_items < 15:
                    evidence.append({
                        "kind": "quote_line",
                        "file": file_label,
                        "location": f"{sname}!{a['ref']}",
                        "expected": round(exp_line, 4),
                        "actual": round(a_num, 4),
                        "pass": ok_line,
                        "detail": f"{q_num:g} * {p_num:g} = {exp_line:g}, actual = {a_num:g}",
                    })
                running_sum += a_num
                bom_items += 1

        if bom_items > 0 and not unresolved and summaries == 0 and tables == 1:
            totals.append({"file": file_label, "location": f"{sname}!SUM", "value": running_sum})

        if sh_headers:
            xlsx_data["headers"].extend(sh_headers)
        elif sh["rows"]:
            xlsx_data["headers"].extend([str(c["cached"]).strip() for c in sh["rows"][0][1] if c["cached"] is not None])

        # Zero-token Compliance / Constraint Register Linter per worksheet
        if len(sh["rows"]) >= 2:
            # Find first row with >= 2 non-empty string headers within top 5 rows
            hdr_pos = 0
            for idx_r, (_, r_cells) in enumerate(sh["rows"][:5]):
                non_e = [c for c in r_cells if c["cached"] is not None and str(c["cached"]).strip()]
                if len(non_e) >= 2:
                    hdr_pos = idx_r
                    break
            max_c = max((c["col"] for _, r_cells in sh["rows"] for c in r_cells), default=0) + 1
            if max_c <= 80:
                def row_to_list(r_cells):
                    arr = [""] * max_c
                    for c in r_cells:
                        if 0 <= c["col"] < max_c:
                            v = c.get("evaluated") if (c["cached"] is None and c.get("evaluated") is not None) else c["cached"]
                            arr[c["col"]] = "" if v is None else str(v).strip()
                    return arr
                reg_hdr = row_to_list(sh["rows"][hdr_pos][1])
                reg_rows = [row_to_list(rc) for _, rc in sh["rows"][hdr_pos + 1:5001]]
                reg_info, reg_w, reg_ev = lint_register_table(reg_hdr, reg_rows, file_label, sheet_name=sname)
                if reg_info:
                    register_audits.append(reg_info)
                warnings.extend(reg_w)
                evidence.extend(reg_ev)

    info["formula_cells"] = formula_cells
    if evaluated_ok > 0:
        info["formulas_evaluated_ok"] = evaluated_ok
    if stale_cache_hits > 0:
        info["stale_cache_cells"] = stale_cache_hits
    if circular_hits > 0:
        info["circular_ref_cells"] = circular_hits
    if cached_missing > 0:
        info["uncached_formulas"] = cached_missing
        warnings.append(
            f"{file_label}: {cached_missing}/{formula_cells} Excel formula(s) lack cached evaluated values (samples: {', '.join(uncached_samples[:6])})"
        )
    if uncached_summary_hits:
        info["uncached_summary_formulas"] = uncached_summary_hits[:10]
    if formula_cells > 0 and cached_missing >= max(1, int(formula_cells * 0.5)):
        issues.append(
            f"{cached_missing}/{formula_cells} Excel formulas lack cached evaluated values "
            "(recalculate with LibreOffice or write evaluated numbers so graders reading data_only=True do not see None)"
        )
    if unverified_formulas > 0:
        info["unverified_formulas"] = unverified_formulas
        warnings.append(
            f"{file_label}: {unverified_formulas} formula(s) require independent verification (e.g. {', '.join(unverified_samples[:4])})"
        )
    if register_audits:
        info["register_audit"] = register_audits[:10]
    return info, issues, warnings, evidence, totals, xlsx_data

def check_docx(path, file_label=None):
    file_label = file_label or path
    issues = []
    warnings = []
    evidence = []
    totals = []
    info = {}
    extracted_text = ""
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                issues.append(f"Corrupt DOCX zip entry: {bad}")
            _, dup_issues = check_zip_duplicates_and_safety(zf)
            issues.extend(dup_issues)
            issues.extend(check_ooxml_package(zf, "word/document.xml"))
            if "word/document.xml" in zf.namelist():
                raw_xml = zf.read("word/document.xml").decode("utf-8", errors="replace")
                info["document_xml_bytes"] = len(raw_xml)
                if not re.search(r"<(?:\\w+:)?document\\b", raw_xml) or not re.search(r"<(?:\\w+:)?body\\b", raw_xml):
                    issues.append("DOCX missing word/document.xml document/body elements")
                has_drawing = bool(re.search(r"<(?:\\w+:)?(?:drawing|pict)\\b", raw_xml))
                txt = re.sub(r"</(?:\\w+:)?(?:p|tc|tr)>", "\\n", raw_xml)
                txt = html.unescape(re.sub(r"<[^>]+>", "", txt))
                extracted_text = txt
                non_ws_chars = len(re.sub(r"\\s+", "", txt))
                info["chars"] = non_ws_chars
                if non_ws_chars == 0 and not has_drawing:
                    issues.append("DOCX body is empty")
    except Exception as exc:
        issues.append(f"Corrupt DOCX archive: {exc}")
        return info, issues, warnings, evidence, totals

    try:
        import docx
        doc = docx.Document(path)
        paras = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        info["paragraphs"] = len(paras)
        info["tables"] = len(doc.tables)
        if info.get("chars", 0) < 50 and info["tables"] == 0:
            issues.append("DOCX appears nearly empty (<50 chars and 0 tables)")
    except ImportError:
        if info.get("chars", 0) < 50 and info.get("document_xml_bytes", 0) < 300:
            issues.append("DOCX word/document.xml suspiciously tiny")
    except Exception as exc:
        issues.append(f"Failed to open docx: {exc}")

    if extracted_text:
        totals = extract_monetary_totals_from_text(file_label, extracted_text, "word/document.xml")
        ref_info, ref_w, ref_ev = lint_document_references(extracted_text, file_label)
        if ref_info:
            info["reference_hygiene"] = ref_info
        warnings.extend(ref_w)
        evidence.extend(ref_ev)
    return info, issues, warnings, evidence, totals

def check_pptx(path, file_label=None):
    file_label = file_label or path
    issues = []
    warnings = []
    evidence = []
    totals = []
    info = {}
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                issues.append(f"Corrupt PPTX zip entry: {bad}")
            _, dup_issues = check_zip_duplicates_and_safety(zf)
            issues.extend(dup_issues)
            issues.extend(check_ooxml_package(zf, "ppt/presentation.xml"))
            slide_keys = sorted(
                (n for n in zf.namelist() if re.match(r"^ppt/slides/slide\\d+\\.xml$", n, re.I)),
                key=lambda s: int(re.search(r"(\\d+)", s).group(1)),
            )
            info["slides"] = len(slide_keys)
            if not slide_keys:
                issues.append("PPTX has no slides")
            total_chars = 0
            for skey in slide_keys:
                raw_xml = zf.read(skey).decode("utf-8", errors="replace")
                if not re.search(r"<(?:\\w+:)?sld\\b", raw_xml):
                    issues.append(f"Slide missing <sld> root: {skey}")
                    continue
                txt = re.sub(r"</(?:\\w+:)?(?:p|tc|tr)>", "\\n", raw_xml)
                txt = html.unescape(re.sub(r"<[^>]+>", "", txt))
                stripped = txt.strip()
                total_chars += len(re.sub(r"\\s+", "", stripped))
                has_visual = bool(re.search(r"<(?:\\w+:)?(?:pic|graphicFrame|cxnSp|sp|bg|blip)\\b", raw_xml))
                if not stripped and not has_visual:
                    issues.append(f"Slide missing or empty: {skey}")
                if stripped:
                    totals.extend(extract_monetary_totals_from_text(file_label, txt, skey))
            info["text_chars"] = total_chars
    except Exception as exc:
        issues.append(f"Invalid PPTX archive: {exc}")
    return info, issues, warnings, evidence, totals

def check_pdf(path):
    issues = []
    info = {}
    try:
        raw = Path(path).read_bytes()
        text = raw.decode("latin1")
        if not re.search(r"%PDF-(?:1\\.[0-7]|2\\.0)\\b", text[:1024]):
            issues.append("Invalid PDF header (missing %PDF-1.x/2.0)")
        tail = text[-2048:]
        if not re.search(r"%%EOF\\s*$", tail):
            issues.append("Missing PDF %%EOF trailer")
        if not re.search(r"\\b\\d+\\s+\\d+\\s+obj\\b", text) or not re.search(r"\\bendobj\\b", text):
            issues.append("PDF missing obj/endobj definitions")
        m_xref = re.search(r"startxref\\s+(\\d+)\\s+%%EOF\\s*$", tail)
        xref_ok = False
        if m_xref:
            off = int(m_xref.group(1))
            if 0 < off < len(raw):
                xref_slice = text[off:off + 8192]
                if (re.match(r"^\\s*xref\\b", xref_slice) and re.search(r"\\btrailer\\s*<<", text)) or (
                    re.match(r"^\\s*\\d+\\s+\\d+\\s+obj\\b", xref_slice) and re.search(r"/Type\\s*/XRef\\b", xref_slice)
                ):
                    xref_ok = True
        if not xref_ok:
            issues.append("Missing or invalid PDF startxref/xref table or stream")
        if not re.search(r"/Root\\s+\\d+\\s+\\d+\\s+R\\b", text):
            issues.append("Missing PDF /Root catalog reference")
        if not re.search(r"/Type\\s*/(?:Page|ObjStm)\\b", text):
            issues.append("Missing PDF /Page or /ObjStm objects")
        if not issues:
            info["pdf_markers"] = "ok"
        try:
            import pypdf
            reader = pypdf.PdfReader(path)
            info["pages"] = len(reader.pages)
            text_len = sum(len((p.extract_text() or "").strip()) for p in reader.pages[:20])
            info["sample_text_chars"] = text_len
            if info["pages"] == 0:
                issues.append("PDF has 0 pages")
        except ImportError:
            pass
        except Exception as exc:
            issues.append(f"Failed to parse PDF via pypdf: {exc}")
    except Exception as exc:
        issues.append(f"Failed to read PDF: {exc}")
    return info, issues

def check_dxf(path):
    issues = []
    info = {}
    try:
        raw = Path(path).read_bytes()
        text = raw.decode("utf-8", errors="ignore").strip()
        if not re.search(r"(?:^|\\n)\\s*0\\s*\\r?\\n\\s*SECTION\\s*\\r?\\n\\s*2\\s*\\r?\\n\\s*\\S+", text) or not re.search(r"\\bENDSEC\\s+0\\s+EOF$", text):
            issues.append("DXF missing SECTION/EOF markers")
        opens = len(re.findall(r"^\\s*SECTION\\s*$", text, re.M))
        closes = len(re.findall(r"^\\s*ENDSEC\\s*$", text, re.M))
        info["sections"] = opens
        if opens == 0 or opens != closes:
            issues.append(f"Unbalanced DXF SECTION/ENDSEC pairs ({opens} SECTION vs {closes} ENDSEC)")
        try:
            import ezdxf
            doc = ezdxf.readfile(path)
            info["dxf_version"] = doc.dxfversion
            info["layers"] = [l.dxf.name for l in doc.layers][:30]
            info["entities"] = len(doc.modelspace())
            if info["entities"] == 0:
                issues.append("DXF modelspace has 0 entities")
        except ImportError:
            info["note"] = "ezdxf not installed; ASCII structure checked"
    except Exception as exc:
        issues.append(f"Failed to inspect DXF: {exc}")
    return info, issues

def check_ifc(path):
    issues = []
    info = {}
    try:
        head = Path(path).read_bytes()[:4096].decode("utf-8", "ignore")
        if "ISO-10303-21" not in head:
            issues.append("IFC missing ISO-10303-21 STEP header")
        try:
            import ifcopenshell
            model = ifcopenshell.open(path)
            info["schema"] = model.schema
            info["entities"] = len(list(model))
            products = list(model.by_type("IfcProduct"))
            info["products"] = len(products)
            if info["entities"] < 5 or info["products"] == 0:
                issues.append(f"IFC model invalid or empty (entities={info['entities']}, IfcProduct={info['products']})")
            elif info["products"] <= 1500:
                # Zero-token C++ BVH 3D solid-collision audit via ifcopenshell.geom.tree (catches ALL solid overlaps including same-service T-junctions)
                try:
                    import ifcopenshell.geom
                    settings = ifcopenshell.geom.settings()
                    settings.set(settings.USE_WORLD_COORDS, True)
                    tree = ifcopenshell.geom.tree()
                    it = ifcopenshell.geom.iterator(settings, model)
                    geom_prods = []
                    if it.initialize():
                        while True:
                            sh = it.get()
                            tree.add_element(sh)
                            geom_prods.append(model.by_id(sh.id))
                            if not it.next():
                                break
                    info["bvh_products_checked"] = len(geom_prods)
                    if len(geom_prods) >= 2:
                        raw_clashes = tree.clash_collision_many(geom_prods, geom_prods, allow_touching=False)
                        seen_pairs = set()
                        hard_pairs = []
                        for c in raw_clashes:
                            a = model.by_id(c.a.get_argument(0))
                            b = model.by_id(c.b.get_argument(0))
                            if not a or not b or a.id() == b.id():
                                continue
                            key = tuple(sorted((a.id(), b.id())))
                            if key in seen_pairs:
                                continue
                            seen_pairs.add(key)
                            hard_pairs.append(f"{a.Name or a.is_a()} ({a.is_a()}) x {b.Name or b.is_a()} ({b.is_a()})")
                        info["bvh_hard_clashes"] = len(hard_pairs)
                        if hard_pairs:
                            info["bvh_hard_clash_sample"] = hard_pairs[:12]
                            issues.append(
                                f"IFC 3D BVH solid-collision audit found {len(hard_pairs)} hard mesh intersection(s) "
                                f"(including same-service overlaps — trim T-junction branches cleanly to outer face or use non-overlapping fittings): "
                                + "; ".join(hard_pairs[:8])
                            )
                        # Diagnostic warning for 0.000 mm flush contacts against walls (e.g., Wall x Slab/Equipment -> bvh:0)
                        walls = [p for p in geom_prods if p.is_a("IfcWall")]
                        non_walls = [p for p in geom_prods if not p.is_a("IfcWall") and not p.is_a("IfcOpeningElement")]
                        if walls and non_walls:
                            wall_touches = tree.clash_collision_many(walls, non_walls, allow_touching=True)
                            w_seen = set()
                            w_pairs = []
                            for c in wall_touches:
                                a = model.by_id(c.a.get_argument(0))
                                b = model.by_id(c.b.get_argument(0))
                                if not a or not b or a.id() == b.id():
                                    continue
                                key = tuple(sorted((a.id(), b.id())))
                                if key in seen_pairs or key in w_seen:
                                    continue
                                w_seen.add(key)
                                w_pairs.append(f"{a.Name or a.is_a()} x {b.Name or b.is_a()}")
                            if w_pairs:
                                info["bvh_wall_flush_touches"] = len(w_pairs)
                                info["bvh_wall_flush_sample"] = w_pairs[:10]
                except Exception as bvh_exc:
                    info["bvh_note"] = f"BVH audit skipped: {bvh_exc}"
        except ImportError:
            info["note"] = "ifcopenshell not installed; header checked only"
    except Exception as exc:
        issues.append(f"Failed to inspect IFC: {exc}")
    return info, issues

def check_py(path):
    issues = []
    info = {}
    try:
        py_compile.compile(path, doraise=True)
        src = Path(path).read_text(encoding="utf-8", errors="replace")
        tree = ast.parse(src, filename=path)
        defs = sum(1 for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)))
        stmts = len(tree.body)
        info["syntax"] = "ok"
        info["top_statements"] = stmts
        info["defs"] = defs
        if stmts == 0:
            issues.append("Python file has 0 executable statements")
        elif re.search(r"raise\\s+NotImplementedError\\b", src) and len(src) < 1200:
            issues.append("Python file contains unimplemented NotImplementedError stub")
    except Exception as exc:
        issues.append(f"Python syntax/AST error: {exc}")
    return info, issues

def check_text_formats(path, ext, raw_bytes, file_label=None):
    file_label = file_label or path
    issues = []
    warnings = []
    evidence = []
    totals = []
    info = {}
    text = raw_bytes.decode("utf-8", errors="replace")
    compact = re.sub(r"\\s+", "", text)
    if len(compact) < 60 and STUB_RE.search(text):
        issues.append("File appears to be a placeholder/TODO stub")
    if ext == ".json":
        try:
            parsed = json.loads(text.lstrip("\\ufeff"))
            info["json"] = "valid"
            if isinstance(parsed, dict):
                info["top_keys"] = list(parsed.keys())[:25]
        except Exception as exc:
            issues.append(f"Invalid .json file: {exc}")
    elif ext in (".yaml", ".yml"):
        try:
            import yaml
            yaml.safe_load(text)
            info["yaml"] = "valid"
        except ImportError:
            pass
        except Exception as exc:
            issues.append(f"Invalid {ext} file: {exc}")
    elif ext in (".csv", ".tsv"):
        raw_hdr, raw_rows = parse_csv_rows(text)
        header = [c for c in raw_hdr if c]
        data_rows = len(raw_rows)
        info["columns"] = header[:30]
        info["data_rows"] = data_rows
        if len(header) < 2 or data_rows < 1:
            issues.append(f"CSV/TSV structure invalid ({len(header)} cols, {data_rows} data rows)")
        else:
            reg_info, reg_w, reg_ev = lint_register_table(raw_hdr, raw_rows, file_label)
            if reg_info:
                info["register_audit"] = reg_info
            warnings.extend(reg_w)
            evidence.extend(reg_ev)
    elif ext == ".md":
        has_heading = bool(re.search(r"^#{1,6}\\s+\\S", text, re.M))
        info["has_headings"] = has_heading
        if len(compact) < 20:
            issues.append("Markdown file is empty or stub (<20 non-whitespace chars)")
    elif ext in (".html", ".htm"):
        has_doc = bool(re.search(r"<html|<body|<div|<script", text, re.I))
        info["has_html_structure"] = has_doc
        if not has_doc:
            issues.append("HTML file missing basic document tags")
    if ext in (".md", ".txt"):
        ref_info, ref_w, ref_ev = lint_document_references(text, file_label)
        if ref_info:
            info["reference_hygiene"] = ref_info
        warnings.extend(ref_w)
        evidence.extend(ref_ev)
    if ext in (".md", ".txt", ".json", ".csv", ".tsv", ".html", ".htm"):
        scan_text = re.sub(r"<[^>]{1,255}>", " ", text) if ext in (".html", ".htm") else text
        totals = extract_monetary_totals_from_text(file_label, scan_text)
    return info, issues, warnings, evidence, totals, text

def match_check_target(abs_p, target):
    if not target:
        return True
    t_norm = target if os.path.isabs(target) else os.path.normpath(os.path.join(workdir, target))
    p_low = abs_p.replace("\\\\", "/").lower()
    t_low = t_norm.replace("\\\\", "/").lower()
    t_rel = target.replace("\\\\", "/").lstrip("/").lower()
    return p_low == t_low or p_low.endswith("/" + t_rel)

def apply_compiled_checks(abs_p, ext, text_content, zip_names, xlsx_data=None):
    issues = []
    passed = []
    evidence = []
    for chk in compiled_checks:
        kind = chk.get("kind")
        if kind == "cross_file_total":
            continue
        if not match_check_target(abs_p, chk.get("deliverable", "")):
            continue
        if kind == "required_headings" and text_content is not None:
            hl = "\\n".join(re.findall(r"^#{1,6}\\s+.+$", text_content, re.M)).lower()
            missing = [h for h in chk.get("items", []) if h.lower() not in hl]
            if missing:
                issues.append(f"Missing required headings: {', '.join(missing)}")
            else:
                passed.append("required_headings")
        elif kind == "required_columns" and (text_content is not None or xlsx_data):
            if ext == ".xlsx" and xlsx_data:
                cols = [c.lower() for c in xlsx_data.get("headers", [])]
            elif text_content is not None:
                cols = [c.lower() for c in (extract_md_table_headers(text_content) if ext == ".md" else parse_csv_header_and_rows(text_content)[0])]
            else:
                cols = []
            missing = [c for c in chk.get("items", []) if not any(c.lower() in h for h in cols)]
            if missing:
                issues.append(f"Missing required table columns: {', '.join(missing)}")
            else:
                passed.append("required_columns")
        elif kind == "min_rows" and ((ext in (".csv", ".tsv") and text_content is not None) or (ext == ".xlsx" and xlsx_data)):
            data_rows = xlsx_data.get("data_rows", 0) if ext == ".xlsx" else parse_csv_header_and_rows(text_content)[1]
            need = int(chk.get("minRows", 1))
            if data_rows < need:
                issues.append(f"Row count {data_rows} < required min_rows {need}")
            else:
                passed.append(f"min_rows>={need}")
        elif kind == "required_keys" and ext == ".json" and text_content is not None:
            try:
                obj = json.loads(text_content.lstrip("\\ufeff"))
                missing = [k for k in chk.get("items", []) if not (isinstance(obj, dict) and k in obj)]
                if missing:
                    issues.append(f"Missing required JSON keys: {', '.join(missing)}")
                else:
                    passed.append("required_keys")
            except Exception as exc:
                issues.append(f"Cannot verify required_keys (invalid JSON): {exc}")
        elif kind == "required_zip_entries" and ext == ".zip":
            low_names = [norm_zip_member(n).lower() for n in zip_names]
            missing = []
            for e in chk.get("items", []):
                req = norm_zip_member(e).lstrip("/").strip().lower()
                if not any(n == req or n.endswith("/" + req) for n in low_names):
                    missing.append(e)
            if missing:
                issues.append(f"ZIP missing required entries: {', '.join(missing)}")
            else:
                passed.append("required_zip_entries")
        elif kind == "xlsx_cell" and ext == ".xlsx" and xlsx_data:
            sh_req = str(chk.get("sheet", "") or "").strip()
            ref = str(chk.get("cell", "") or "").strip().upper()
            sh_map = xlsx_data.get("sheets", {})
            order = xlsx_data.get("sheet_order", [])
            sh = None
            if sh_req:
                sh = sh_map.get(sh_req) or next((v for k, v in sh_map.items() if k.lower() == sh_req.lower()), None)
            elif order:
                sh = sh_map.get(order[0])
            cell = sh["cells"].get(ref) if sh else None
            loc = f"{(sh['name'] if sh else (sh_req or '?'))}!{ref}"
            actual = None
            if cell is not None:
                actual = cell["cached"] if cell["cached"] is not None else cell.get("evaluated")
            expected = chk.get("expected", None)
            tol = float(chk.get("tolerance", 0.005))
            if expected is not None:
                exp_num = parse_numeric(expected) if isinstance(expected, (int, float)) else None
                act_num = parse_numeric(actual)
                if exp_num is not None:
                    ok = near(exp_num, act_num, tol)
                else:
                    ok = (actual is not None and str(actual).strip() == str(expected).strip())
                detail = f"expected {expected!r}, actual {actual!r}"
            else:
                ok = (actual is not None and str(actual).strip() != "")
                detail = f"expected non_empty, actual {actual!r}"
            evidence.append({
                "kind": "xlsx_cell",
                "file": abs_p,
                "location": loc,
                "expected": expected if expected is not None else "non_empty",
                "actual": actual,
                "pass": ok,
                "detail": detail,
            })
            if ok:
                passed.append(f"xlsx_cell:{loc}")
            else:
                issues.append(f"xlsx_cell check failed at {loc}: {detail}")
    return passed, issues, evidence

def audit_delivery_set(file_totals_map, all_files, explicit_total_checks=None, scope_label=""):
    issues = []
    warnings = []
    evidence = []
    specs = list(explicit_total_checks or [])
    if len(all_files) > 1:
        for f in all_files:
            if f.lower().endswith(".pdf") and any(file_totals_map.get(other) for other in all_files if other != f):
                warnings.append(f"{f}: PDF amounts require visual/text verification against cross-file totals")

    contracts = specs if specs else [{"files": all_files, "_auto": True}]
    for contract in contracts:
        is_auto = bool(contract.get("_auto"))
        targets = contract.get("files") or all_files
        resolved_targets = []
        if is_auto:
            resolved_targets = list(targets)
        else:
            for t in targets:
                matched = [f for f in all_files if match_check_target(f, t)]
                resolved_targets.extend(matched if matched else [t])
        relevant = []
        for f in resolved_targets:
            vals = file_totals_map.get(f) or []
            if not vals:
                if not is_auto:
                    msg = f"cross_file_total: no identifiable monetary/quantity total in {f}"
                    issues.append(msg)
                    evidence.append({
                        "kind": "cross_file_total",
                        "file": f,
                        "location": f,
                        "expected": contract.get("expected"),
                        "actual": None,
                        "pass": False,
                        "detail": msg,
                    })
                continue
            uniq = {round(t["value"], 2) for t in vals}
            if is_auto and len(uniq) > 1:
                warnings.append(f"{f}: multiple labelled totals found ({len(uniq)} distinct values); confirm cross-file totals manually")
                continue
            # Deduplicate identical repeated mentions within the same file for concise reporting
            relevant.append(vals[0])
        distinct_files = {t["file"] for t in relevant}
        if is_auto and len(distinct_files) < 2:
            continue
        exp = parse_numeric(contract.get("expected"))
        if exp is None:
            xlsx_t = next((t for t in relevant if t["file"].lower().endswith(".xlsx")), None)
            exp = xlsx_t["value"] if xlsx_t else (relevant[0]["value"] if relevant else None)
        if exp is None:
            continue
        explicit_tol = contract.get("tolerance")
        for t in relevant:
            val = t["value"]
            if explicit_tol is not None:
                ok = near(exp, val, float(explicit_tol))
            elif is_auto:
                ok = near_bom(exp, val)
            else:
                ok = near(exp, val, 0.005)
            detail = f"{t['file']} ({t['location']}) = {val:g} {'==' if ok else '!='} expected {exp:g}"
            if scope_label:
                detail = f"{scope_label} {detail}"
            evidence.append({
                "kind": "cross_file_total",
                "file": t["file"],
                "location": t["location"],
                "expected": round(exp, 4),
                "actual": round(val, 4),
                "pass": ok,
                "detail": detail,
            })
            if not ok:
                if is_auto:
                    warnings.append(f"Cross-file total mismatch: {detail}")
                else:
                    issues.append(f"Cross-file total mismatch: {detail}")
    return issues, warnings, evidence

def check_zip(path, depth=0, budget=None, prefix_label=""):
    if budget is None:
        budget = {"entries": 120, "bytes": 64 * 1024 * 1024, "skipped": 0}
    issues = []
    warnings = []
    evidence = []
    info = {}
    names = []
    inner_summary = []
    inner_totals = {}
    inner_files_all = []
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                issues.append(f"Corrupt zip entry: {bad}")
            members, dup_issues = check_zip_duplicates_and_safety(zf)
            issues.extend(dup_issues)
            names = [norm for _, _, norm in members]
            info["entry_count"] = len(names)
            info["entries_preview"] = names[:30]
            if len(names) == 0 and not issues:
                issues.append("ZIP archive is empty")
            elif names:
                with tempfile.TemporaryDirectory(prefix="dsh_zip_audit_") as tmpdir:
                    for zi, raw_member, norm_member in members:
                        if budget["entries"] <= 0:
                            budget["skipped"] += 1
                            continue
                        if zi.file_size > 20 * 1024 * 1024 or zi.file_size > budget["bytes"]:
                            budget["skipped"] += 1
                            continue
                        budget["entries"] -= 1
                        safe_name = os.path.normpath(norm_member).lstrip("/\\\\")
                        if safe_name.startswith("..") or "/../" in safe_name or "\\\\..\\\\" in safe_name:
                            issues.append(f"Unsafe path traversal entry inside ZIP: {raw_member}")
                            continue
                        dst = os.path.join(tmpdir, safe_name)
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        with zf.open(zi, "r") as src_f, open(dst, "wb") as dst_f:
                            data = src_f.read()
                            dst_f.write(data)
                        budget["bytes"] -= len(data)
                        ext = Path(safe_name).suffix.lower()
                        in_issues = []
                        in_warnings = []
                        in_evidence = []
                        in_totals = []
                        in_info = {}
                        in_text = None
                        in_xlsx = None
                        in_zip_names = []
                        inner_label = f"{prefix_label}{norm_member}"
                        inner_files_all.append(inner_label)
                        if len(data) == 0:
                            in_issues.append("0 bytes (empty)")
                        elif ext == ".zip":
                            if depth >= 5:
                                in_issues.append("Nested ZIP exceeds inspection depth (max 5)")
                            else:
                                in_info, in_issues, in_warnings, in_evidence, in_zip_names = check_zip(
                                    dst, depth=depth + 1, budget=budget, prefix_label=f"{inner_label}!"
                                )
                        elif ext == ".xlsx":
                            in_info, in_issues, in_warnings, in_evidence, in_totals, in_xlsx = check_xlsx(dst, file_label=inner_label)
                        elif ext == ".docx":
                            in_info, in_issues, in_warnings, in_evidence, in_totals = check_docx(dst, file_label=inner_label)
                        elif ext == ".pptx":
                            in_info, in_issues, in_warnings, in_evidence, in_totals = check_pptx(dst, file_label=inner_label)
                        elif ext == ".pdf":
                            in_info, in_issues = check_pdf(dst)
                        elif ext == ".ifc":
                            in_info, in_issues = check_ifc(dst)
                        elif ext == ".dxf":
                            in_info, in_issues = check_dxf(dst)
                        elif ext == ".py":
                            in_info, in_issues = check_py(dst)
                        elif ext in (".json", ".yaml", ".yml", ".csv", ".tsv", ".md", ".html", ".htm", ".txt"):
                            if b"\\x00" not in data[:4096]:
                                in_info, in_issues, in_warnings, in_evidence, in_totals, in_text = check_text_formats(
                                    dst, ext, data, file_label=inner_label
                                )
                        _, cc_issues, cc_ev = apply_compiled_checks("/" + norm_member, ext, in_text, in_zip_names, in_xlsx)
                        in_issues.extend(cc_issues)
                        in_evidence.extend(cc_ev)
                        if in_totals:
                            inner_totals[inner_label] = in_totals
                        for iss in in_issues[:10]:
                            issues.append(f"ZIP[{norm_member}]: {iss}")
                        for w in in_warnings[:8]:
                            warnings.append(f"ZIP[{norm_member}]: {w}" if not w.startswith(inner_label) else f"ZIP[{w}]")
                        evidence.extend(in_evidence[:30])
                        inner_summary.append({
                            "entry": norm_member,
                            "bytes": len(data),
                            "ok": len(in_issues) == 0,
                            **({"info": in_info} if in_info else {}),
                        })
                if inner_summary:
                    info["inner_audited"] = inner_summary[:30]
                if len(inner_files_all) >= 2 and inner_totals:
                    cf_iss, cf_warn, cf_ev = audit_delivery_set(inner_totals, inner_files_all, [], scope_label=f"ZIP({os.path.basename(path)})")
                    issues.extend(cf_iss)
                    warnings.extend(cf_warn)
                    evidence.extend(cf_ev)
                if depth == 0 and budget["skipped"] > 0:
                    warnings.append(f"{path}: {budget['skipped']} inner ZIP entry(ies) skipped due to 120-entry / 64 MB deep-audit budget")
    except Exception as exc:
        issues.append(f"Invalid ZIP archive: {exc}")
    return info, issues, warnings, evidence, names

def inspect_file(p):
    rec = {"path": p, "exists": os.path.exists(p)}
    file_warnings = []
    file_evidence = []
    file_totals = []
    if not rec["exists"]:
        ext = Path(p).suffix.lower()
        if ext in (".zip", ".ifc", ".xlsx", ".docx", ".pptx", ".pdf", ".py", ".dxf", ".csv", ".tsv", ".md", ".json", ".html", ".htm"):
            rec["issues"] = ["Expected deliverable file does not exist on disk"]
        return rec, file_warnings, file_evidence, file_totals
    if os.path.islink(p):
        rec["issues"] = ["Deliverable is a symlink (graders require regular files)"]
    if os.path.isdir(p):
        entries = sorted(os.listdir(p))[:40]
        rec["kind"] = "dir"
        rec["entries"] = entries
        rec["count"] = len(os.listdir(p))
        return rec, file_warnings, file_evidence, file_totals
    st = os.stat(p)
    rec["kind"] = "file"
    rec["size_bytes"] = st.st_size
    rec["sha256"] = sha256_file(p)
    issues = list(rec.get("issues", []))
    info = {}
    text_content = None
    zip_names = []
    xlsx_data = None
    if st.st_size == 0:
        issues.append("File is 0 bytes (empty)")
    else:
        ext = Path(p).suffix.lower()
        if ext == ".xlsx":
            info, more, fw, fev, file_totals, xlsx_data = check_xlsx(p)
            issues.extend(more)
            file_warnings.extend(fw)
            file_evidence.extend(fev)
        elif ext == ".docx":
            info, more, fw, fev, file_totals = check_docx(p)
            issues.extend(more)
            file_warnings.extend(fw)
            file_evidence.extend(fev)
        elif ext == ".pptx":
            info, more, fw, fev, file_totals = check_pptx(p)
            issues.extend(more)
            file_warnings.extend(fw)
            file_evidence.extend(fev)
        elif ext == ".pdf":
            info, more = check_pdf(p)
            issues.extend(more)
        elif ext == ".zip":
            info, more, fw, fev, zip_names = check_zip(p)
            issues.extend(more)
            file_warnings.extend(fw)
            file_evidence.extend(fev)
        elif ext == ".ifc":
            info, more = check_ifc(p)
            issues.extend(more)
        elif ext == ".dxf":
            info, more = check_dxf(p)
            issues.extend(more)
        elif ext == ".py":
            info, more = check_py(p)
            issues.extend(more)
        elif ext in (".json", ".yaml", ".yml", ".csv", ".tsv", ".md", ".html", ".htm", ".txt"):
            raw = Path(p).read_bytes()
            if b"\\x00" not in raw[:4096]:
                info, more, fw, fev, file_totals, text_content = check_text_formats(p, ext, raw)
                issues.extend(more)
                file_warnings.extend(fw)
                file_evidence.extend(fev)
        passed_cc, cc_issues, cc_ev = apply_compiled_checks(p, ext, text_content, zip_names, xlsx_data)
        if passed_cc:
            info["compiled_checks_passed"] = passed_cc
        issues.extend(cc_issues)
        file_evidence.extend(cc_ev)
    if info:
        rec["info"] = info
    if issues:
        rec["issues"] = issues[:25]
    return rec, file_warnings, file_evidence, file_totals

# Zero-Token Workspace Source-Mutation & Newly Created Deliverable Diff against Stage 0.5 baseline
new_files = []
modified_inputs = []
deleted_inputs = []
base_map = {}
for b in baseline_files:
    if isinstance(b, list) and len(b) >= 1 and b[0]:
        base_map[b[0]] = {"abs": b[0], "bytes": b[1] if len(b) > 1 else None, "mtime_ns": b[2] if len(b) > 2 else None}
    elif isinstance(b, dict) and b.get("abs"):
        base_map[b["abs"]] = b
spill_inv_path = "/tmp/.dsh-office/tool-cache/source-inventory.json"
if base_map and os.path.isfile(spill_inv_path):
    try:
        sp = json.loads(Path(spill_inv_path).read_text(encoding="utf-8", errors="replace"))
        if sp.get("workdir") == workdir and isinstance(sp.get("files"), list):
            for sf in sp["files"]:
                if isinstance(sf, dict) and sf.get("abs") and sf["abs"] not in base_map:
                    base_map[sf["abs"]] = {"abs": sf["abs"], "bytes": sf.get("bytes"), "mtime_ns": sf.get("mtime_ns")}
    except Exception:
        pass
if base_map:
    skip_dirs = {".git", "node_modules", "__pycache__", ".venv", "venv", ".pytest_cache"}
    seen_now = set()
    scan_roots = [workdir]
    if os.path.isdir("/app/output") and os.path.abspath("/app/output") != os.path.abspath(workdir):
        scan_roots.append("/app/output")
    for sroot in scan_roots:
        if not os.path.isdir(sroot):
            continue
        for dirpath, dirnames, filenames in os.walk(sroot):
            dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)
            for fn in sorted(filenames):
                full = os.path.join(dirpath, fn)
                if os.path.islink(full):
                    continue
                seen_now.add(full)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                if full in base_map:
                    b = base_map[full]
                    if (b.get("bytes") is not None and st.st_size != b.get("bytes")) or (b.get("mtime_ns") is not None and st.st_mtime_ns != b.get("mtime_ns")):
                        modified_inputs.append({"path": full, "old_bytes": b.get("bytes"), "new_bytes": st.st_size})
                else:
                    new_files.append(full)
    for b_abs in sorted(base_map.keys()):
        if b_abs not in seen_now and not os.path.exists(b_abs):
            deleted_inputs.append(b_abs)

# Auto-include up to 12 newly created workspace deliverable files in audit even if filename differed from Architect guess
all_candidates = list(candidates)
seen_c = {os.path.normpath(p if os.path.isabs(p) else os.path.join(workdir, p)) for p in all_candidates}
for nf in new_files[:12]:
    norm_nf = os.path.normpath(nf)
    if norm_nf not in seen_c:
        seen_c.add(norm_nf)
        all_candidates.append(norm_nf)

report = {
    "workdir": workdir,
    "audited": [],
    "hard_failures": [],
    "warnings": [],
    "evidence": [],
    "new_files": new_files[:30],
    "modified_inputs": modified_inputs[:30],
    "deleted_inputs": deleted_inputs[:30],
}
top_totals_map = {}
existing_file_paths = []
all_warnings = []
all_evidence = []

for p in all_candidates:
    abs_p = p if os.path.isabs(p) else os.path.normpath(os.path.join(workdir, p))
    r, fw, fev, ftot = inspect_file(abs_p)
    report["audited"].append(r)
    if r.get("exists") and r.get("kind") == "file":
        existing_file_paths.append(abs_p)
    if ftot:
        top_totals_map[abs_p] = ftot
    all_warnings.extend(fw)
    all_evidence.extend(fev)
    if r.get("issues"):
        for iss in r["issues"]:
            report["hard_failures"].append(f"{abs_p}: {iss}")

# Cross-file labelled monetary/quantity total consistency audit across top-level deliverables
explicit_total_checks = [c for c in compiled_checks if c.get("kind") == "cross_file_total"]
if existing_file_paths or explicit_total_checks:
    cf_issues, cf_warnings, cf_evidence = audit_delivery_set(top_totals_map, existing_file_paths, explicit_total_checks)
    report["hard_failures"].extend(cf_issues)
    all_warnings.extend(cf_warnings)
    all_evidence.extend(cf_evidence)

# Deduplicate warnings and prioritize failing/high-signal evidence within compact JSON budget
dedup_warnings = []
seen_w = set()
for w in all_warnings:
    if w not in seen_w:
        seen_w.add(w)
        dedup_warnings.append(w)
report["warnings"] = dedup_warnings[:80]

failed_ev = [e for e in all_evidence if not e.get("pass")]
passed_ev = [e for e in all_evidence if e.get("pass")]
report["evidence"] = (failed_ev[:100] + passed_ev[:100])[:180]

print(json.dumps(report, ensure_ascii=False, indent=2))
__DSH_AUDIT_EOF__`;
}

/**
 * Run the zero-LLM-token Machine Preflight Audit inside the task container via `session.exec()`.
 * Never throws (falls back cleanly if python3 is unavailable or exec fails).
 */
export async function runMachineDeliverableAudit(
  session,
  {
    touchedFiles = [],
    contractText = "",
    contractDeliverables = [],
    compiledChecks = [],
    workerSummary = "",
    excludeInputPaths = [],
    baselineFiles = [],
  },
) {
  const candidates = collectCandidatePaths({
    touchedFiles,
    contractText,
    contractDeliverables,
    workerSummary,
    excludeInputPaths,
  });
  if (candidates.length === 0 && (!Array.isArray(baselineFiles) || baselineFiles.length === 0)) {
    return {
      ran: false,
      candidateCount: 0,
      hardFailures: [],
      warnings: [],
      evidence: [],
      existingFiles: [],
      newFiles: [],
      modifiedInputs: [],
      deletedInputs: [],
      parsed: null,
      reportText: "(No explicit file paths extracted for machine preflight; PMD Verifier must discover deliverables via bash.)",
    };
  }

  try {
    const cmd = buildMachineAuditPython(candidates, session.workdir, compiledChecks, baselineFiles);
    const res = await session.exec(cmd, 60);
    if (res.exit_code !== 0) {
      return {
        ran: false,
        candidateCount: candidates.length,
        hardFailures: [],
        warnings: [],
        evidence: [],
        existingFiles: [],
        newFiles: [],
        modifiedInputs: [],
        deletedInputs: [],
        parsed: null,
        reportText: `(Machine preflight exited ${res.exit_code}: ${String(res.output || "").slice(0, 400)})`,
      };
    }
    let parsed = null;
    const rawOut = String(res.output || "").trim();
    try {
      parsed = JSON.parse(rawOut);
    } catch {
      // Tolerate harmless Python warnings printed ahead of the final JSON report line
      const lastJsonLine = rawOut.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{") && l.trim().endsWith("}"));
      if (lastJsonLine) {
        try {
          parsed = JSON.parse(lastJsonLine.trim());
        } catch {
          parsed = null;
        }
      }
    }
    if (!parsed || typeof parsed !== "object") {
      return {
        ran: false,
        candidateCount: candidates.length,
        hardFailures: [],
        warnings: [],
        evidence: [],
        existingFiles: [],
        newFiles: [],
        modifiedInputs: [],
        deletedInputs: [],
        parsed: null,
        reportText: rawOut.slice(0, 6000),
      };
    }
    const hardFailures = Array.isArray(parsed.hard_failures) ? parsed.hard_failures : [];
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
    const evidence = Array.isArray(parsed.evidence) ? parsed.evidence : [];
    const newFiles = Array.isArray(parsed.new_files) ? parsed.new_files : [];
    const modifiedInputs = Array.isArray(parsed.modified_inputs) ? parsed.modified_inputs : [];
    const deletedInputs = Array.isArray(parsed.deleted_inputs) ? parsed.deleted_inputs : [];
    const existingFiles = (parsed.audited || [])
      .filter((a) => a.exists && a.kind === "file")
      .map((a) => ({ path: a.path, sizeBytes: a.size_bytes || 0, sha256: a.sha256 || null, issues: a.issues || [] }));

    const lines = [
      `Audited ${(parsed.audited || []).length} path(s) (${candidates.length} named + ${newFiles.length} newly created); existing files: ${existingFiles.length}; machine hard-failure count: ${hardFailures.length}; warnings: ${warnings.length}.`,
    ];
    if (hardFailures.length > 0) {
      lines.push("MACHINE HARD FAILURES (MUST RESOLVE):");
      for (const f of hardFailures.slice(0, 25)) lines.push(`- ${f}`);
    }
    if (warnings.length > 0) {
      lines.push("MACHINE WARNINGS (VERIFY INDEPENDENTLY):");
      for (const w of warnings.slice(0, 20)) lines.push(`- ${w}`);
    }
    if (modifiedInputs.length > 0 || deletedInputs.length > 0) {
      lines.push("PRE-EXISTING SOURCE FILE MUTATIONS (verify whether each edit/deletion was explicitly authorized by the task!):");
      for (const m of modifiedInputs.slice(0, 20)) {
        lines.push(`- [MODIFIED INPUT] ${m.path} (${m.old_bytes}B -> ${m.new_bytes}B)`);
      }
      for (const d of deletedInputs.slice(0, 20)) {
        lines.push(`- [DELETED INPUT] ${d}`);
      }
    }
    if (newFiles.length > 0) {
      lines.push(`Newly Created Workspace Files (${newFiles.length}): ${newFiles.slice(0, 15).join(", ")}`);
    }
    if (evidence.length > 0) {
      const keyEv = [
        ...evidence.filter((e) => !e.pass),
        ...evidence.filter((e) => e.pass && e.kind !== "quote_line"),
      ].slice(0, 25);
      if (keyEv.length > 0) {
        lines.push("Structured Verification Evidence:");
        for (const e of keyEv) {
          lines.push(`- [${e.pass ? "PASS" : "FAIL"}] (${e.kind}) ${e.location || e.file}: ${e.detail}`);
        }
      }
    }
    lines.push("Detailed File Audit:");
    for (const item of parsed.audited || []) {
      if (!item.exists) {
        lines.push(`- [MISSING] ${item.path}`);
      } else if (item.kind === "dir") {
        lines.push(`- [DIR] ${item.path} (${item.count} entries: ${(item.entries || []).slice(0, 10).join(", ")})`);
      } else {
        const sha = item.sha256 ? ` sha256:${item.sha256.slice(0, 10)}` : "";
        const meta = item.info ? ` | ${JSON.stringify(item.info)}` : "";
        const bad = item.issues?.length ? ` | ISSUES: ${item.issues.join("; ")}` : " | OK";
        lines.push(`- [FILE] ${item.path} (${item.size_bytes} bytes${sha}${meta}${bad})`);
      }
    }
    return {
      ran: true,
      candidateCount: (parsed.audited || []).length,
      hardFailures,
      warnings,
      evidence,
      existingFiles,
      newFiles,
      modifiedInputs,
      deletedInputs,
      parsed,
      reportText: lines.join("\n").slice(0, 10_000),
    };
  } catch (err) {
    return {
      ran: false,
      candidateCount: candidates.length,
      hardFailures: [],
      warnings: [],
      evidence: [],
      existingFiles: [],
      newFiles: [],
      modifiedInputs: [],
      deletedInputs: [],
      parsed: null,
      reportText: `(Machine preflight skipped: ${err?.message || String(err)})`,
    };
  }
}

/**
 * Programmatic-First Fast Review Gate (ported from DSH Office governance.cjs runProgrammaticFastReview).
 * - Fast-REJECTS immediately at 0 LLM review tokens when objective machine hard failures exist (missing file, 0B, syntax error, Excel #REF!, corrupt ZIP, missing compiled headings/columns/keys).
 * - Fast-PASSES ONLY when `allowFastPass: true` (e.g. intermediate helper node) AND all objective checks pass with employee done.
 *   For final PLE deliverables, `allowFastPass` stays false so the PMD Blind Verifier always checks physics & code constraints.
 */
export function runProgrammaticFastReview({
  machineAudit,
  expectedDeliverables = [],
  employeeOk = true,
  employeeStatus = "done",
  allowFastPass = false,
  fastReject = true,
} = {}) {
  const hardFailures = [...(machineAudit?.hardFailures || [])];

  if (machineAudit?.ran && machineAudit?.parsed && Array.isArray(expectedDeliverables) && expectedDeliverables.length > 0) {
    const existingSet = new Set((machineAudit.existingFiles || []).map((f) => path.posix.normalize(f.path).toLowerCase()));
    for (const exp of expectedDeliverables) {
      const norm = path.posix.normalize(String(exp || "").trim()).toLowerCase();
      if (!norm) continue;
      const found = [...existingSet].some((p) => p === norm || p.endsWith(`/${norm.replace(/^\/+/, "")}`));
      if (!found) {
        const msg = `${exp}: Expected deliverable file is missing on disk`;
        if (!hardFailures.some((f) => f.toLowerCase().includes(norm))) {
          hardFailures.push(msg);
        }
      }
    }
  }

  if (fastReject && hardFailures.length > 0) {
    return {
      fastDecided: true,
      fastPassed: false,
      verdict: {
        closure: "unclosed",
        status: "REWORK",
        undecidableReason: null,
        hardBlocked: true,
        fastReview: true,
        openIssues: hardFailures,
        evidence: `Zero-token machine preflight (${machineAudit?.candidateCount || 0} path(s), ${hardFailures.length} hard failure(s))`,
        comment: `Programmatic QA fast-rejected (${hardFailures.length} hard failure(s), 0 LLM review tokens): ${hardFailures.slice(0, 3).join("; ")}`,
        gaps: [
          "VERDICT: REWORK (fast-rejected by DSH Programmatic QA at 0 LLM review tokens)",
          ...hardFailures.map((f, idx) => `${idx + 1}. [FORMAT/MISSING] ${f}`),
        ].join("\n"),
      },
    };
  }

  if (
    allowFastPass
    && machineAudit?.ran
    && hardFailures.length === 0
    && (machineAudit.existingFiles || []).length > 0
    && employeeOk
    && employeeStatus === "done"
  ) {
    const primary = machineAudit.existingFiles[0];
    return {
      fastDecided: true,
      fastPassed: true,
      verdict: {
        closure: "closed",
        status: "PASS",
        undecidableReason: null,
        hardBlocked: false,
        fastReview: true,
        openIssues: [],
        evidence: `Verified ${primary.path} (${primary.sizeBytes}B${primary.sha256 ? `, sha256:${primary.sha256.slice(0, 10)}` : ""})`,
        comment: `Programmatic QA passed (${machineAudit.existingFiles.length} verified file(s), 0 hard failures, 0 LLM review tokens).`,
        gaps: "",
      },
    };
  }

  return { fastDecided: false, fastPassed: false, verdict: null };
}

const SOURCE_INVENTORY_SPILL_PATH = "/tmp/.dsh-office/tool-cache/source-inventory.json";

/**
 * Stage 0.5 Zero-Token Spill-Backed Workspace Corpus Inventory Pre-Scan (DSH Office v1.9.3 parity).
 * Enumerates up to 50,000 files inside `session.workdir` within a safe 5s budget BEFORE Turn 1.
 * When > 160 files or > 10 KB inline, spills the COMPLETE JSON inventory to
 * `/tmp/.dsh-office/tool-cache/source-inventory.json` inside the container so Architect and PMD
 * never lose sight of buried addenda, revision sheets, drawings, IFC models, or templates.
 */
export function buildWorkspaceInventoryPython(
  workdir = "/app",
  maxFiles = 50000,
  spillPath = SOURCE_INVENTORY_SPILL_PATH,
) {
  return `python3 - <<'__DSH_INV_EOF__'
import json, os, time
from collections import Counter

root = ${JSON.stringify(workdir)}
max_files = ${Math.max(1, Number(maxFiles) || 50000)}
spill_path = ${JSON.stringify(spillPath)}
deadline = time.monotonic() + 5.0
skip_dirs = {".git", "node_modules", "__pycache__", ".venv", "venv", ".pytest_cache"}
files = []
ext_counts = Counter()
truncated = False
budget_exceeded = False

if os.path.isdir(root):
    stop_walk = False
    for dirpath, dirnames, filenames in os.walk(root):
        if time.monotonic() >= deadline:
            truncated = True
            budget_exceeded = True
            break
        dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)
        for fn in sorted(filenames):
            if (len(files) & 255) == 0 and time.monotonic() >= deadline:
                truncated = True
                budget_exceeded = True
                stop_walk = True
                break
            full = os.path.join(dirpath, fn)
            if os.path.islink(full):
                continue
            rel = os.path.relpath(full, root)
            ext = os.path.splitext(fn)[1].lower() or "(noext)"
            ext_counts[ext] += 1
            if len(files) < max_files:
                try:
                    st = os.stat(full)
                    sz = st.st_size
                    mtime_ns = st.st_mtime_ns
                except OSError:
                    sz = -1
                    mtime_ns = None
                files.append({"rel": rel, "abs": full, "bytes": sz, "mtime_ns": mtime_ns, "ext": ext})
            else:
                truncated = True
        if stop_walk:
            break

total_files = sum(ext_counts.values())
inline_chars = sum(len(f"- \`{f['abs']}\` ({f['bytes']} B)\\n") for f in files)
spilled_to = None
if len(files) > 160 or inline_chars > 10000:
    try:
        os.makedirs(os.path.dirname(spill_path), exist_ok=True)
        tmp_spill = f"{spill_path}.{os.getpid()}.tmp"
        with open(tmp_spill, "w", encoding="utf-8") as sf:
            json.dump({
                "workdir": root,
                "total_files": total_files,
                "truncated": truncated,
                "budget_exceeded": budget_exceeded,
                "ext_counts": dict(ext_counts.most_common(40)),
                "files": files,
            }, sf, ensure_ascii=False)
        os.replace(tmp_spill, spill_path)
        spilled_to = spill_path
    except Exception:
        spilled_to = None

print(json.dumps({
    "workdir": root,
    "total_files": total_files,
    "truncated": truncated,
    "budget_exceeded": budget_exceeded,
    "spilled_to": spilled_to,
    "ext_counts": dict(ext_counts.most_common(25)),
    "files": files[:400],
}, ensure_ascii=False))
__DSH_INV_EOF__`;
}

export async function runWorkspaceInventoryScan(session) {
  const empty = {
    ran: false,
    totalFiles: 0,
    hasVisualAssets: false,
    hasSpreadsheets: false,
    files: [],
    spilledTo: null,
    reportText: "",
  };
  if (!session) return empty;
  try {
    const res = await session.exec(buildWorkspaceInventoryPython(session.workdir, 50000, SOURCE_INVENTORY_SPILL_PATH), 20);
    if (res.exit_code !== 0) return empty;
    const rawInv = String(res.output || "").trim();
    let parsed = null;
    try {
      parsed = JSON.parse(rawInv);
    } catch {
      const lastJson = rawInv.split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{") && l.trim().endsWith("}"));
      if (lastJson) parsed = JSON.parse(lastJson.trim());
    }
    if (!parsed) return empty;
    const files = Array.isArray(parsed?.files) ? parsed.files : [];
    const exts = parsed?.ext_counts || {};
    const totalFiles = Number(parsed.total_files) || files.length;
    const spilledTo = parsed?.spilled_to || null;
    const visualExts = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".dxf", ".ifc", ".svg", ".fcstd"];
    const sheetExts = [".xlsx", ".xls", ".csv", ".tsv"];
    const hasVisualAssets = visualExts.some((e) => Number(exts[e]) > 0);
    const hasSpreadsheets = sheetExts.some((e) => Number(exts[e]) > 0);

    const truncNote = parsed.budget_exceeded
      ? " (5s scan budget reached)"
      : parsed.truncated
        ? " (50,000-file scan cap reached)"
        : "";
    const headerLines = [
      `Workspace root: \`${parsed.workdir}\` — **${totalFiles} file(s)** discovered${truncNote}.`,
      `File types: ${Object.entries(exts).map(([k, v]) => `${k}(${v})`).join(", ") || "(none)"}`,
    ];

    const maxInlineChars = 9_400;
    let chars = headerLines.join("\n").length;
    const displayed = [];
    for (const f of files.slice(0, 160)) {
      const bullet = `- \`${f.abs}\` (${f.bytes} B)`;
      if (chars + bullet.length + 1 > maxInlineChars) break;
      displayed.push(bullet);
      chars += bullet.length + 1;
    }

    const lines = [...headerLines, ...displayed];
    const omittedCount = Math.max(0, totalFiles - displayed.length);
    if (spilledTo || omittedCount > 0) {
      const pointerPath = spilledTo || SOURCE_INVENTORY_SPILL_PATH;
      lines.push(
        spilledTo
          ? `... (${omittedCount} additional file(s) omitted inline — COMPLETE ${totalFiles}-file JSON inventory spilled to \`${pointerPath}\`; inspect it with \`read_file\` or Python so zero source files are missed!)`
          : `... (${omittedCount} additional file(s) omitted inline; inspect \`${parsed.workdir}\` directly or check \`${pointerPath}\` so zero source files are missed!)`,
      );
    }

    return {
      ran: true,
      totalFiles,
      hasVisualAssets,
      hasSpreadsheets,
      extCounts: exts,
      files,
      spilledTo,
      reportText: lines.join("\n").slice(0, 10_000),
    };
  } catch {
    return empty;
  }
}

/**
 * Discipline-agnostic Physical Engineering Quality Checklist embedded into Worker & PMD Verifier prompts
 * (covers Structural, Civil, Electrical, and Mechanical universal failure modes without task-specific branching).
 */
export const PHYSICAL_ENGINEERING_CHECKLIST = `Universal Physical-Engineering Hard-Gate Checklist (apply whichever disciplines match the task):
- **Asymmetric Safety-Margin Policy (G=1 Cliff Protection)**: Under $s = 0.4\\,p + 0.6\\,G\\,O'$, violating even ONE hard constraint forfeits 60% of the score instantly, whereas leaving an 8–12% margin costs at most 1–2% in $O'$. Target **D/C <= 0.88–0.90** (or >= 10% safety buffer) on EVERY strength, overturning stability, uplift, tie-down, deflection, drift, spacing, voltage drop, ampacity, settlement, pressure drop, and clearance limit rather than riding 0.94–0.99 where minor formulation/opening-weight differences flip G=0.
- **Geometric Outward-Normal & Sign-Convention Proof**: Whenever applying wind, seismic, earth-pressure, thermal flux, or hydraulic loads onto boundary faces (especially re-entrant corners, notches, courtyards, cutouts, or irregular polygons), NEVER guess face orientation from drawing elevation titles or extrusion offsets alone. Verify mathematically in Python that \`centroid + eps * n_out\` lies OUTSIDE the building/solid domain and \`centroid - eps * n_out\` lies INSIDE the domain; confirm positive pressure pushes INWARD (\`-n_out\`), suction pulls OUTWARD (\`+n_out\`), and the global applied resultant force vector matches the true physical load direction.
- **Units & Conversions**: Explicitly track units in every Python variable (ft vs in, kips vs lbf, psf vs plf, kPa vs MPa, kV vs V, GPM vs L/s, BTU/h vs kW, °F vs °C). Verify every formula dimensionally before writing deliverables.
- **Structural**: Check BOTH gravity and lateral load paths, ASD vs LRFD load combinations, diaphragm shear / chord / collector forces, member/deck capacity ratios, discrete fastener/embed/anchor **fencepost spacing** (for max center-to-center spacing $s_{\\max}$ along length $L$, minimum count is ALWAYS $\\lceil L / s_{\\max} \\rceil + 1$ so $L / (n - 1) \\le s_{\\max}$, e.g. 12 ft at 8 ft o.c. requires 3 points, NEVER 2!), overturning/uplift (verify net vs gross dead weight when openings exist!), deflection/drift limits, and drawing revision traceability.
- **Civil / Geotechnical**: Verify soil stratigraphy & groundwater elevations against boring logs, bearing capacity and total/differential settlement limits, setbacks/easements/grading/stormwater/spillway hydraulic capacity, shoring stability, and bid/estimate quantity cross-checks.
- **Electrical**: Check system voltage (line-to-line vs line-to-neutral, √3 factors), load diversity/demand factors, voltage drop limits (feeder + branch), duct-bank/ambient/grouping ampacity derating, short-circuit/protection coordination, interconnection/witness-test/PTO/backfeed gating criteria, and takeoff BOM completeness.
- **Mechanical / MEP / Fire**: Verify 3D geometric clearances and zero clashes (cable tray, busway, chilled-water piping, ductwork, structural steel, sprinkler heads, offset grids), flow/pressure-drop/heat-rejection sizing, life-cycle cost NPV discount assumptions, and simulation convergence/mesh/validation criteria.
- **Requirement Traceability & Cross-Consistency**: Exhaustively enumerate EVERY governing code clause, addendum, revision note, BIM/IFC property, and specification criterion across ALL workspace files before designing (never drop a governing requirement). Before finishing, run a dedicated self-audit script re-opening every final deliverable on disk to assert exact numerical agreement between solver outputs, spreadsheets, registers, CAD/DXF labels, and memos.
- **Bidirectional Requirement-Register Coverage**: Whenever a compliance, constraint, or requirement register is part of the deliverables, audit coverage **bidirectionally**: (1) EVERY governing calculation check, design limit, code clause, and derived parameter enforced in your solver or specifications MUST have at least one explicit, atomic, verified row with a non-empty source citation in the register (never leave governing checks only in code or prose), and (2) purge any phantom or superseded-revision rows.
- **Epistemic Withholding & Statutory Boundary Discipline**: Whenever an authoritative test, study, engineering determination, or regulatory approval for the *actual* subject, material, or current system state is absent or superseded, NEVER substitute proxy, netted, or provisional figures as governing/actionable and NEVER issue provisional passes. Explicitly state an **Undetermined / Withheld / Rejected** disposition, place obtaining the missing governing authority/test as **Step 1**, and evaluate every statutory building/special-inspection code trigger and off-site legal/ROW/easement boundary against the exact subject requested.
- **Multi-Stage Phase-Transition & Carryover Verification**: For any multi-stage engineering procedure (commissioning, flushing, construction staging, load-path transfer, or phased operation), verify active flow/load topology (including bypassed vs. in-line equipment at turnover), equipment exposure limits, and effluent/contaminant/mass carryover across **every** operational stage transition—never check only steady-state operation.
- **Minimax Dual-Interpretation Robustness**: Whenever a specification or dataset presents two plausible interpretations (e.g., gross vs. net section/weight, boundary sign convention, or nominal vs. conservative assumption), check in Python whether a low-cost design satisfies **BOTH** interpretations with \`G = 1\` simultaneously before settling on a brittle single-interpretation optimum.
- **3D Spatial Clash, BVH Mesh Hygiene & Clearance Proof**: For 3D CAD/BIM/IFC/MEP routing or site-layout models, ALWAYS run a standalone Python 3D BVH mesh clash verifier (e.g., \`ifcopenshell.geom.tree().clash_collision_many(prods, prods, allow_touching=False)\` across **ALL** physical products — **NEVER skip same-service segment pairs**!) proving ZERO solid overlaps AND ZERO unintended \`0.000 mm\` flush horizontal wall touches (leave a nominal \`2–5 mm\` physical clearance between slabs/equipment and perimeter walls, and trim T-junction/branch segments cleanly to the outer face of the main run with a tiny gap well within joint tolerance so solids never interpenetrate!). Verify minimum clear-height / headroom rules on **EVERY** overhead element (including sprinklers/fixtures/containment, not just primary mains!) and verify stacked-run access/headroom clearances between **ALL** pairs of stacked overhead disciplines (not only one pair!), plus multi-view orthogonal renders (plan + X/Y cross-sections).
- **Evidence Provenance Honesty & Non-Overclaiming**: NEVER fabricate or substitute a missing run ID, test record, setup input file, calibration certificate, or sign-off from a filename or unrelated file. When a governing SOP/procedure requires a record, identifier, or setup input that is genuinely ABSENT from the file server or MCP apps, explicitly document its exact absence and resulting compliance/closure limitation; NEVER claim a review/checklist item is closed when a prerequisite is missing. When stating a restriction or negative disposition, explicitly state BOTH (a) the complete scope of all prior/current/planned results covered by the restriction, AND (b) what existing certifications/baselines remain unaffected (plus what an inter-metric comparison leaves undetermined).
- **Deliverable Craftsmanship & Visual Audit**: Prefer regular files (no symlinks), ensure Excel workbooks (including those packed inside .zip archives) have zero #REF!/#VALUE!/#NAME?/#DIV/0! errors and evaluated cached values, verify ZIP internal layout exactly matches specification, execute any submitted generator script end-to-end, never silently alter pre-existing read-only source files unless explicitly requested, and when producing PDFs/DXFs/plots render key pages to PNG and inspect them visually with \`view_image\`.`;
