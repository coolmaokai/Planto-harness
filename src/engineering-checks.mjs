// DSH Office v1.9.0 Zero-Token Compiled Machine Verification & Programmatic Fast-Review Gate
// (ported from DSH Office app/governance.cjs compileMachineChecks / runMachineChecks / runProgrammaticFastReview).
// Runs ONE read-only Python preflight probe inside the task container BEFORE invoking the LLM PMD Blind Verifier:
//   - Existence, regular file (no symlink), non-empty (>=20 chars / >=32B), SHA-256 fingerprint, stub/placeholder guard
//   - Format integrity: .xlsx (errors + cached values), .docx, .pdf, .zip (+ required entries), .ifc, .py, .json, .yaml, .csv/.tsv, .md, .html
//   - Contract-compiled checks: required_headings, required_columns, required_keys, min_rows, required_zip_entries
//   - Programmatic Fast-Reject: immediately bounces obvious mechanical failures at 0 LLM review tokens!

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
  const baselineJson = JSON.stringify(
    (Array.isArray(baselineFiles) ? baselineFiles : []).slice(0, 400).map((f) => ({
      abs: f.abs,
      bytes: f.bytes,
      mtime_ns: f.mtime_ns ?? null,
    })),
  );

  return `python3 - <<'__DSH_AUDIT_EOF__'
import ast, csv, hashlib, io, json, os, py_compile, re, sys, tempfile, zipfile
from pathlib import Path

candidates = ${pathsJson}
workdir = ${workdirJson}
compiled_checks = ${checksJson}
baseline_files = ${baselineJson}

STUB_RE = re.compile(r"(todo|tbd|placeholder|coming soon|待补充|占位|敬请期待)", re.I)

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

def parse_csv_header_and_rows(text):
    clean = text.lstrip("\\ufeff")
    lines = [l for l in clean.splitlines() if l.strip()]
    if not lines:
        return [], 0
    delim = "\\t" if ("\\t" in lines[0] and "," not in lines[0]) else ","
    try:
        reader = csv.reader(io.StringIO(clean), delimiter=delim)
        rows = [r for r in reader if any(str(c).strip() for c in r)]
        if not rows:
            return [], 0
        header = [str(c).strip() for c in rows[0] if str(c).strip()]
        return header, max(0, len(rows) - 1)
    except Exception:
        header = [c.strip() for c in lines[0].split(delim) if c.strip()]
        return header, max(0, len(lines) - 1)

def extract_md_table_headers(text):
    lines = text.splitlines()
    headers = []
    for i in range(len(lines) - 1):
        if "|" in lines[i] and re.match(r"^\\s*\\|?[\\s:-]+\\|[\\s|:-]*$", lines[i + 1]):
            cols = [c.strip() for c in lines[i].split("|") if c.strip()]
            headers.extend(cols)
    return headers

def check_xlsx(path):
    issues = []
    info = {}
    try:
        import openpyxl
        wb_f = openpyxl.load_workbook(path, data_only=False)
        wb_v = openpyxl.load_workbook(path, data_only=True)
        info["sheets"] = wb_f.sheetnames
        err_tokens = ("#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!")
        formula_cells = 0
        cached_missing = 0
        for name in wb_f.sheetnames:
            ws_f = wb_f[name]
            ws_v = wb_v[name]
            for row in ws_f.iter_rows():
                for cell in row:
                    val_f = cell.value
                    val_v = ws_v[cell.coordinate].value
                    if isinstance(val_f, str) and val_f.startswith("="):
                        formula_cells += 1
                        if val_v is None:
                            cached_missing += 1
                    for v in (val_f, val_v):
                        if isinstance(v, str) and any(tok in v for tok in err_tokens):
                            issues.append(f"Excel error {v!r} at {name}!{cell.coordinate}")
        info["formula_cells"] = formula_cells
        if cached_missing > 0:
            info["uncached_formulas"] = cached_missing
        if formula_cells > 0 and cached_missing >= max(1, int(formula_cells * 0.5)):
            issues.append(f"{cached_missing}/{formula_cells} Excel formulas lack cached evaluated values (recalculate with LibreOffice or write evaluated numbers so graders reading data_only=True do not see None)")
    except ImportError:
        info["note"] = "openpyxl not installed; skipped deep xlsx scan"
    except Exception as exc:
        issues.append(f"Failed to open xlsx: {exc}")
    return info, issues

def check_docx(path):
    issues = []
    info = {}
    try:
        import docx
        doc = docx.Document(path)
        paras = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        info["paragraphs"] = len(paras)
        info["tables"] = len(doc.tables)
        info["chars"] = sum(len(p) for p in paras)
        if info["chars"] < 50 and info["tables"] == 0:
            issues.append("DOCX appears nearly empty (<50 chars and 0 tables)")
    except ImportError:
        try:
            with zipfile.ZipFile(path) as zf:
                if "word/document.xml" not in zf.namelist():
                    issues.append("DOCX missing word/document.xml")
                else:
                    xml_len = len(zf.read("word/document.xml"))
                    info["document_xml_bytes"] = xml_len
                    if xml_len < 300:
                        issues.append("DOCX word/document.xml suspiciously tiny")
        except Exception as exc:
            issues.append(f"Corrupt DOCX archive: {exc}")
    except Exception as exc:
        issues.append(f"Failed to open docx: {exc}")
    return info, issues

def check_pdf(path):
    issues = []
    info = {}
    try:
        import pypdf
        reader = pypdf.PdfReader(path)
        info["pages"] = len(reader.pages)
        text_len = sum(len((p.extract_text() or "").strip()) for p in reader.pages[:20])
        info["sample_text_chars"] = text_len
        if info["pages"] == 0:
            issues.append("PDF has 0 pages")
    except ImportError:
        raw = Path(path).read_bytes()[:16]
        if not raw.startswith(b"%PDF-"):
            issues.append("File does not start with %PDF- magic header")
    except Exception as exc:
        issues.append(f"Failed to read PDF: {exc}")
    return info, issues

def check_dxf(path):
    issues = []
    info = {}
    try:
        raw = Path(path).read_bytes()
        text = raw.decode("utf-8", errors="ignore")
        if "SECTION" not in text[:8192] or "EOF" not in text[-4096:]:
            issues.append("DXF missing SECTION/EOF markers")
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

def check_zip(path):
    issues = []
    info = {}
    names = []
    inner_summary = []
    try:
        with zipfile.ZipFile(path) as zf:
            bad = zf.testzip()
            if bad is not None:
                issues.append(f"Corrupt zip entry: {bad}")
            names = [n for n in zf.namelist() if not n.endswith("/")]
            info["entry_count"] = len(names)
            info["entries_preview"] = names[:30]
            if len(names) == 0:
                issues.append("ZIP archive is empty")
            else:
                # Deep recursive audit of inner files inside the ZIP archive (zero LLM tokens)
                total_extracted = 0
                with tempfile.TemporaryDirectory(prefix="dsh_zip_audit_") as tmpdir:
                    for member in names[:25]:
                        zi = zf.getinfo(member)
                        if zi.file_size > 20 * 1024 * 1024 or total_extracted + zi.file_size > 64 * 1024 * 1024:
                            continue
                        safe_name = os.path.normpath(member).lstrip("/\\\\")
                        if safe_name.startswith("..") or "/../" in safe_name or "\\\\..\\\\" in safe_name:
                            issues.append(f"Unsafe path traversal entry inside ZIP: {member}")
                            continue
                        dst = os.path.join(tmpdir, safe_name)
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        with zf.open(zi, "r") as src_f, open(dst, "wb") as dst_f:
                            data = src_f.read()
                            dst_f.write(data)
                        total_extracted += len(data)
                        ext = Path(safe_name).suffix.lower()
                        in_issues = []
                        in_info = {}
                        in_text = None
                        if len(data) == 0:
                            in_issues.append("0 bytes (empty)")
                        elif ext == ".xlsx":
                            in_info, in_issues = check_xlsx(dst)
                        elif ext == ".docx":
                            in_info, in_issues = check_docx(dst)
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
                                in_info, in_issues, in_text = check_text_formats(dst, ext, data)
                        _, cc_issues = apply_compiled_checks("/" + safe_name, ext, in_text, [])
                        in_issues.extend(cc_issues)
                        for iss in in_issues[:10]:
                            issues.append(f"ZIP[{member}]: {iss}")
                        inner_summary.append({"entry": member, "bytes": len(data), "ok": len(in_issues) == 0, **({"info": in_info} if in_info else {})})
                if inner_summary:
                    info["inner_audited"] = inner_summary[:20]
    except Exception as exc:
        issues.append(f"Invalid ZIP archive: {exc}")
    return info, issues, names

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

def check_text_formats(path, ext, raw_bytes):
    issues = []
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
        header, data_rows = parse_csv_header_and_rows(text)
        info["columns"] = header[:30]
        info["data_rows"] = data_rows
        if len(header) < 2 or data_rows < 1:
            issues.append(f"CSV/TSV structure invalid ({len(header)} cols, {data_rows} data rows)")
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
    return info, issues, text

def match_check_target(abs_p, target):
    if not target:
        return True
    t_norm = target if os.path.isabs(target) else os.path.normpath(os.path.join(workdir, target))
    return abs_p.lower() == t_norm.lower() or abs_p.lower().endswith("/" + target.lstrip("/").lower())

def apply_compiled_checks(abs_p, ext, text_content, zip_names):
    issues = []
    passed = []
    for chk in compiled_checks:
        if not match_check_target(abs_p, chk.get("deliverable", "")):
            continue
        kind = chk.get("kind")
        if kind == "required_headings" and text_content is not None:
            hl = "\\n".join(re.findall(r"^#{1,6}\\s+.+$", text_content, re.M)).lower()
            missing = [h for h in chk.get("items", []) if h.lower() not in hl]
            if missing:
                issues.append(f"Missing required headings: {', '.join(missing)}")
            else:
                passed.append("required_headings")
        elif kind == "required_columns" and text_content is not None:
            cols = [c.lower() for c in (extract_md_table_headers(text_content) if ext == ".md" else parse_csv_header_and_rows(text_content)[0])]
            missing = [c for c in chk.get("items", []) if not any(c.lower() in h for h in cols)]
            if missing:
                issues.append(f"Missing required table columns: {', '.join(missing)}")
            else:
                passed.append("required_columns")
        elif kind == "min_rows" and ext in (".csv", ".tsv") and text_content is not None:
            _, data_rows = parse_csv_header_and_rows(text_content)
            need = int(chk.get("minRows", 1))
            if data_rows < need:
                issues.append(f"CSV row count {data_rows} < required min_rows {need}")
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
            low_names = [n.lower() for n in zip_names]
            missing = [e for e in chk.get("items", []) if not any(e.lower() in n for n in low_names)]
            if missing:
                issues.append(f"ZIP missing required entries: {', '.join(missing)}")
            else:
                passed.append("required_zip_entries")
    return passed, issues

def inspect_file(p):
    rec = {"path": p, "exists": os.path.exists(p)}
    if not rec["exists"]:
        ext = Path(p).suffix.lower()
        if ext in (".zip", ".ifc", ".xlsx", ".docx", ".pdf", ".py", ".dxf", ".csv", ".tsv", ".md", ".json", ".html", ".htm"):
            rec["issues"] = ["Expected deliverable file does not exist on disk"]
        return rec
    if os.path.islink(p):
        rec["issues"] = ["Deliverable is a symlink (graders require regular files)"]
    if os.path.isdir(p):
        entries = sorted(os.listdir(p))[:40]
        rec["kind"] = "dir"
        rec["entries"] = entries
        rec["count"] = len(os.listdir(p))
        return rec
    st = os.stat(p)
    rec["kind"] = "file"
    rec["size_bytes"] = st.st_size
    rec["sha256"] = sha256_file(p)
    issues = list(rec.get("issues", []))
    info = {}
    text_content = None
    zip_names = []
    if st.st_size == 0:
        issues.append("File is 0 bytes (empty)")
    else:
        ext = Path(p).suffix.lower()
        if ext == ".xlsx":
            info, more = check_xlsx(p)
            issues.extend(more)
        elif ext == ".docx":
            info, more = check_docx(p)
            issues.extend(more)
        elif ext == ".pdf":
            info, more = check_pdf(p)
            issues.extend(more)
        elif ext == ".zip":
            info, more, zip_names = check_zip(p)
            issues.extend(more)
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
                info, more, text_content = check_text_formats(p, ext, raw)
                issues.extend(more)
        passed_cc, cc_issues = apply_compiled_checks(p, ext, text_content, zip_names)
        if passed_cc:
            info["compiled_checks_passed"] = passed_cc
        issues.extend(cc_issues)
    if info:
        rec["info"] = info
    if issues:
        rec["issues"] = issues[:20]
    return rec

# Zero-Token Workspace Source-Mutation & Newly Created Deliverable Diff against Stage 0.5 baseline
new_files = []
modified_inputs = []
deleted_inputs = []
if baseline_files:
    base_map = {b["abs"]: b for b in baseline_files if b.get("abs")}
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
    "new_files": new_files[:30],
    "modified_inputs": modified_inputs[:30],
    "deleted_inputs": deleted_inputs[:30],
}
for p in all_candidates:
    abs_p = p if os.path.isabs(p) else os.path.normpath(os.path.join(workdir, p))
    r = inspect_file(abs_p)
    report["audited"].append(r)
    if r.get("issues"):
        for iss in r["issues"]:
            report["hard_failures"].append(f"{abs_p}: {iss}")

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
        existingFiles: [],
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
        existingFiles: [],
        parsed: null,
        reportText: rawOut.slice(0, 6000),
      };
    }
    const hardFailures = Array.isArray(parsed.hard_failures) ? parsed.hard_failures : [];
    const newFiles = Array.isArray(parsed.new_files) ? parsed.new_files : [];
    const modifiedInputs = Array.isArray(parsed.modified_inputs) ? parsed.modified_inputs : [];
    const deletedInputs = Array.isArray(parsed.deleted_inputs) ? parsed.deleted_inputs : [];
    const existingFiles = (parsed.audited || [])
      .filter((a) => a.exists && a.kind === "file")
      .map((a) => ({ path: a.path, sizeBytes: a.size_bytes || 0, sha256: a.sha256 || null, issues: a.issues || [] }));

    const lines = [
      `Audited ${(parsed.audited || []).length} path(s) (${candidates.length} named + ${newFiles.length} newly created); existing files: ${existingFiles.length}; machine hard-failure count: ${hardFailures.length}.`,
    ];
    if (hardFailures.length > 0) {
      lines.push("MACHINE HARD FAILURES (MUST RESOLVE):");
      for (const f of hardFailures.slice(0, 25)) lines.push(`- ${f}`);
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
      existingFiles,
      newFiles,
      modifiedInputs,
      deletedInputs,
      parsed,
      reportText: lines.join("\n").slice(0, 9000),
    };
  } catch (err) {
    return {
      ran: false,
      candidateCount: candidates.length,
      hardFailures: [],
      existingFiles: [],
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

/**
 * Stage 0.5 Zero-Token Workspace Corpus Inventory Pre-Scan.
 * Enumerates EVERY file inside `session.workdir` (path, extension, byte size) BEFORE Turn 1 so the Architect
 * and PMD Verifier never overlook buried addenda, revision sheets, IFC models, or templates.
 */
export function buildWorkspaceInventoryPython(workdir = "/app", maxFiles = 160) {
  return `python3 - <<'__DSH_INV_EOF__'
import json, os
from collections import Counter

root = ${JSON.stringify(workdir)}
max_files = ${Number(maxFiles) || 160}
skip_dirs = {".git", "node_modules", "__pycache__", ".venv", "venv", ".pytest_cache"}
files = []
ext_counts = Counter()
truncated = False

if os.path.isdir(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)
        for fn in sorted(filenames):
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

print(json.dumps({
    "workdir": root,
    "total_files": sum(ext_counts.values()),
    "truncated": truncated,
    "ext_counts": dict(ext_counts.most_common(25)),
    "files": files,
}, ensure_ascii=False))
__DSH_INV_EOF__`;
}

export async function runWorkspaceInventoryScan(session) {
  const empty = { ran: false, totalFiles: 0, hasVisualAssets: false, hasSpreadsheets: false, files: [], reportText: "" };
  if (!session) return empty;
  try {
    const res = await session.exec(buildWorkspaceInventoryPython(session.workdir, 300), 20);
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
    const visualExts = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".dxf", ".ifc", ".svg", ".fcstd"];
    const sheetExts = [".xlsx", ".xls", ".csv", ".tsv"];
    const hasVisualAssets = visualExts.some((e) => Number(exts[e]) > 0);
    const hasSpreadsheets = sheetExts.some((e) => Number(exts[e]) > 0);

    const lines = [
      `Workspace root: \`${parsed.workdir}\` — **${parsed.total_files} file(s)** discovered${parsed.truncated ? " (showing first 300)" : ""}.`,
      `File types: ${Object.entries(exts).map(([k, v]) => `${k}(${v})`).join(", ") || "(none)"}`,
      ...files.slice(0, 160).map((f) => `- \`${f.abs}\` (${f.bytes} B)`),
    ];
    return {
      ran: true,
      totalFiles: Number(parsed.total_files) || files.length,
      hasVisualAssets,
      hasSpreadsheets,
      extCounts: exts,
      files,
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
- **Minimax Dual-Interpretation Robustness**: Whenever a specification or dataset presents two plausible interpretations (e.g., gross vs. net section/weight, boundary sign convention, or nominal vs. conservative assumption), check in Python whether a low-cost design satisfies **BOTH** interpretations with \`G = 1\` simultaneously before settling on a brittle single-interpretation optimum.
- **3D Spatial Clash, BVH Mesh Hygiene & Clearance Proof**: For 3D CAD/BIM/IFC/MEP routing or site-layout models, ALWAYS run a standalone Python 3D BVH mesh clash verifier (e.g., \`ifcopenshell.geom.tree().clash_collision_many(prods, prods, allow_touching=False)\` across **ALL** physical products — **NEVER skip same-service segment pairs**!) proving ZERO solid overlaps AND ZERO unintended \`0.000 mm\` flush horizontal wall touches (leave a nominal \`2–5 mm\` physical clearance between slabs/equipment and perimeter walls, and trim T-junction/branch segments cleanly to the outer face of the main run with a tiny gap well within joint tolerance so solids never interpenetrate!). Verify minimum clear-height / headroom rules on **EVERY** overhead element (including sprinklers/fixtures/containment, not just primary mains!) and verify stacked-run access/headroom clearances between **ALL** pairs of stacked overhead disciplines (not only one pair!), plus multi-view orthogonal renders (plan + X/Y cross-sections).
- **Evidence Provenance Honesty & Non-Overclaiming**: NEVER fabricate or substitute a missing run ID, test record, setup input file, calibration certificate, or sign-off from a filename or unrelated file. When a governing SOP/procedure requires a record, identifier, or setup input that is genuinely ABSENT from the file server or MCP apps, explicitly document its exact absence and resulting compliance/closure limitation; NEVER claim a review/checklist item is closed when a prerequisite is missing. When stating a restriction or negative disposition, explicitly state BOTH (a) the complete scope of all prior/current/planned results covered by the restriction, AND (b) what existing certifications/baselines remain unaffected (plus what an inter-metric comparison leaves undetermined).
- **Deliverable Craftsmanship & Visual Audit**: Prefer regular files (no symlinks), ensure Excel workbooks (including those packed inside .zip archives) have zero #REF!/#VALUE!/#NAME?/#DIV/0! errors and evaluated cached values, verify ZIP internal layout exactly matches specification, execute any submitted generator script end-to-end, never silently alter pre-existing read-only source files unless explicitly requested, and when producing PDFs/DXFs/plots render key pages to PNG and inspect them visually with \`view_image\`.`;
