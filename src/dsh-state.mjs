// DSH Office v1.9.3 Headless State Engine for PLE (adapted from app/governance.cjs, app/file-broker.cjs & app/isolated-workspace.cjs).
// Runs inside the read-only PLE `serve` container and persists governance artifacts strictly under
// `/tmp/.dsh-office/` inside the `task` container over PLE WebSocket RPC so workspace deliverables are never polluted.
//
// Ported DSH Office mechanisms:
//   1. Unified File Broker & Role/Path Write Sovereignty (read-only gates, internal state protection, locked upstream deliverables, audit.jsonl)
//   2. Pre-Write WAL + Content-Addressed Storage (CAS) snapshots + Guarded Per-Path & Best-Verified G=1 Regression Rollback
//   3. Externalized Tool-Output Spill Cache (`/tmp/.dsh-office/tool-cache/step-NNN-hash8.txt`) for lossless 4-tier compaction
//   4. Persistent Checkpoint Ledger (`ledger.json`), Human/Agent Handoff (`handoff.md`), Shared Blackboard (`blackboard.md`)
//   5. Three-Segment Handoff (Process / Tri-State Status / Verifiable Result) & Disk-Truth Context Anchor
//   6. Disagreement Log (Employee Self-Report vs Objective Audit), Per-Node & Rework Token Cost Accounting, & TTL Node Leases

import { createHash, randomBytes } from "node:crypto";
import path from "node:path";

export const DSH_OFFICE_DIR = "/tmp/.dsh-office";
export const DSH_LEDGER_PATH = `${DSH_OFFICE_DIR}/ledger.json`;
export const DSH_HANDOFF_PATH = `${DSH_OFFICE_DIR}/handoff.md`;
export const DSH_BLACKBOARD_PATH = `${DSH_OFFICE_DIR}/blackboard.md`;
export const DSH_WAL_PATH = `${DSH_OFFICE_DIR}/wal.jsonl`;
export const DSH_AUDIT_PATH = `${DSH_OFFICE_DIR}/audit.jsonl`;
export const DSH_LEASES_PATH = `${DSH_OFFICE_DIR}/leases.json`;
export const DSH_CAS_DIR = `${DSH_OFFICE_DIR}/cas`;
export const DSH_TOOL_CACHE_DIR = `${DSH_OFFICE_DIR}/tool-cache`;

export const MAX_CAS_BYTES = 10 * 1024 * 1024;       // 10 MiB inline broker CAS blob cap
export const MAX_SNAP_BYTES = 32 * 1024 * 1024;      // 32 MiB task-side Python CAS snapshot cap
export const DEFAULT_LEASE_TTL_MS = 10 * 60 * 1000;  // 10 minutes per specialist node lease

export const CREDENTIAL_RE =
  /(^|[\\/])(?:vault[^\\/]*\.json|\.credentials[^\\/]*|\.env[^\\/]*|local\.env|auth\.json|wechat-openclaw\.json|im-channels\.json|\.ssh|\.aws|\.gnupg|\.npmrc|\.netrc|\.git-credentials|id_rsa|id_ed25519|[^\\/]+\.(?:pem|p12|pfx|key))(?:[\\/]|$)/i;

export function sha256Buf(buf) {
  return createHash("sha256").update(Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf ?? ""), "utf8")).digest("hex");
}

/** Normalize a task-container path to canonical POSIX form (resolving relative paths against workdir). */
export function normalizeContainerPath(rawPath, workdir = "/app") {
  const s = String(rawPath || "").replace(/\\/g, "/").trim();
  if (!s || s.includes("\0")) return "";
  if (s.startsWith("/")) return path.posix.normalize(s);
  const base = String(workdir || "/app").replace(/\\/g, "/").trim() || "/app";
  return path.posix.normalize(path.posix.join(base, s));
}

export function isReadableOfficePath(canonPath) {
  const lower = String(canonPath || "").toLowerCase();
  if (lower === DSH_BLACKBOARD_PATH) return true;
  if (lower === DSH_HANDOFF_PATH) return true;
  if (lower.startsWith(`${DSH_TOOL_CACHE_DIR}/`)) return true;
  return false;
}

export function isWritableOfficePath(canonPath) {
  return String(canonPath || "").toLowerCase() === DSH_BLACKBOARD_PATH;
}

export function isInternalOfficePath(canonPath) {
  const lower = String(canonPath || "").toLowerCase();
  return lower === DSH_OFFICE_DIR || lower.startsWith(`${DSH_OFFICE_DIR}/`);
}

export function isWorkspaceDeliverablePath(canonPath) {
  if (!canonPath) return false;
  if (canonPath.startsWith("/tmp/")) return false;
  return true;
}

export class DshOfficeState {
  constructor(session, opts = {}) {
    this.session = session;
    this.workdir = session?.workdir || opts.workdir || "/app";
    this.persistToTask = opts.persistToTask !== false;

    // In-memory mirrors (authoritative fast path; mirrored best-effort to /tmp/.dsh-office/ inside task container)
    this.ledger = null;
    this.wal = [];
    this.audit = [];
    this.leases = { version: 1, updatedAt: 0, leases: {} };
    this.memCas = new Map();       // sha256 -> Buffer (small files / mock fallback, bounded)
    this.memCasBytes = 0;
    this.spilledFiles = [];
    this.bestSnapshots = new Map(); // nodeId -> { tag, round, hardFailures, closed, files: [{ path, sha256, bytes }] }
  }

  // ---- Best-effort persistence helpers inside task container (/tmp/.dsh-office/) ----

  async _writeInternal(filePath, content, append = false) {
    if (!this.persistToTask || !this.session || this.session.abort?.signal?.aborted) return false;
    try {
      await this.session.writeFile(filePath, content, append, { internal: true });
      return true;
    } catch {
      return false;
    }
  }

  _rememberMemCas(hash, buf) {
    if (!Buffer.isBuffer(buf) || buf.length > 2 * 1024 * 1024) return;
    if (this.memCas.has(hash)) return;
    // Cap in-memory fallback CAS at 16 MiB so the 4 GB serve container stays lean
    if (this.memCasBytes + buf.length > 16 * 1024 * 1024) return;
    this.memCas.set(hash, Buffer.from(buf));
    this.memCasBytes += buf.length;
  }

  async storeCasBlob(buf) {
    if (!Buffer.isBuffer(buf) || buf.length > MAX_CAS_BYTES) return null;
    const hash = sha256Buf(buf);
    this._rememberMemCas(hash, buf);
    await this._writeInternal(`${DSH_CAS_DIR}/${hash}`, buf, false);
    return hash;
  }

  async readCasBlob(hash) {
    if (!/^[0-9a-f]{64}$/i.test(String(hash || ""))) return null;
    if (this.memCas.has(hash)) return this.memCas.get(hash);
    if (!this.persistToTask || !this.session) return null;
    try {
      const r = await this.session.readFile(`${DSH_CAS_DIR}/${hash}`);
      return r.bytes;
    } catch {
      return null;
    }
  }

  // ---- Audit Trail (file-broker.cjs appendAudit) ----

  async appendAudit(entry) {
    const record = {
      id: `aud-${Date.now()}-${randomBytes(3).toString("hex")}`,
      ts: Date.now(),
      ...entry,
    };
    this.audit.push(record);
    if (this.audit.length > 500) this.audit = this.audit.slice(-500);
    await this._writeInternal(DSH_AUDIT_PATH, `${JSON.stringify(record)}\n`, true);
    return record;
  }

  // ---- Unified File Broker Permission Gate (file-broker.cjs checkPermission) ----

  checkPermission({ filePath, op = "write", agentId = "worker", agentRole = "employee", readOnly = false } = {}) {
    const canon = normalizeContainerPath(filePath, this.workdir);
    const lower = canon.toLowerCase();
    const role = String(agentRole || "employee").toLowerCase();

    if (!canon) {
      return { allowed: false, code: "INVALID_PATH", reason: "[File Broker] Rejected empty or invalid file path." };
    }
    if (CREDENTIAL_RE.test(canon)) {
      return {
        allowed: false,
        code: "CREDENTIAL_DENIED",
        reason: `[File Broker] Access to credential/vault file "${canon}" is strictly denied.`,
      };
    }
    if (readOnly && op !== "read") {
      return {
        allowed: false,
        code: "READ_ONLY_SESSION",
        reason: `[File Broker] Current stage is read-only; "${op}" on "${canon}" is forbidden.`,
      };
    }
    if (isInternalOfficePath(canon)) {
      if (op === "read") {
        if (isReadableOfficePath(canon) || role === "system" || role === "ceo") {
          return { allowed: true, requiresAudit: false, canon };
        }
        return {
          allowed: false,
          code: "STATE_METADATA_PROTECTED",
          reason: `[File Broker] Internal governance state "${canon}" cannot be read directly by agent tools.`,
        };
      }
      if (op === "write" && isWritableOfficePath(canon) && role !== "pmd" && role !== "hr") {
        return { allowed: true, requiresAudit: false, canon };
      }
      return {
        allowed: false,
        code: "STATE_METADATA_PROTECTED",
        reason: `[File Broker] Internal governance path "${canon}" is write/delete-protected (only ${DSH_BLACKBOARD_PATH} is writable).`,
      };
    }

    if (op === "read") return { allowed: true, requiresAudit: false, canon };

    if (role === "pmd" || role === "hr" || role === "architect") {
      return {
        allowed: false,
        code: "PMD_READ_ONLY",
        reason: `[File Broker] Role "${role}" is strictly read-only and cannot ${op} "${canon}".`,
      };
    }

    // State Sovereignty: block downstream specialists from overwriting an upstream verified locked deliverable
    const locks = this.getLockedFiles();
    const hit = locks[canon] || Object.values(locks).find((x) => String(x.path || "").toLowerCase() === lower);
    if (hit) {
      if (role === "ceo" || role === "system") {
        return { allowed: true, requiresAudit: true, lockHit: hit, auditKind: "ceo_locked_override", canon };
      }
      if (agentId && hit.ownerId && String(agentId) === String(hit.ownerId)) {
        return { allowed: true, requiresAudit: false, canon };
      }
      return {
        allowed: false,
        code: "UPSTREAM_LOCKED",
        ownerId: hit.ownerId,
        ownerName: hit.ownerName,
        reason: `[File Broker / State Sovereignty] "${canon}" is a verified closed deliverable locked by upstream specialist "${hit.ownerName}". Do not overwrite it — write your output to your own deliverable path instead.`,
      };
    }

    return { allowed: true, requiresAudit: false, canon };
  }

  // ---- Pre-Write WAL + Brokered File Operations (file-broker.cjs + governance.cjs P1-1) ----

  async beginWriteWal({ canon, agentId = "worker", agentName = "Worker", round = 0, action = "write" }) {
    let existedBefore = false;
    let oldHash = null;
    let oldBytes = 0;
    if (isWorkspaceDeliverablePath(canon) && this.session) {
      try {
        const prev = await this.session.readFile(canon);
        if (!prev.truncated && prev.bytes.length <= MAX_CAS_BYTES) {
          existedBefore = true;
          oldBytes = prev.bytes.length;
          oldHash = await this.storeCasBlob(prev.bytes);
        } else {
          existedBefore = true;
          oldBytes = prev.size;
        }
      } catch {
        // File did not exist before write
      }
    }
    return {
      id: `wal-${Date.now()}-${randomBytes(3).toString("hex")}`,
      ts: Date.now(),
      agentId: String(agentId || "worker"),
      agentName: String(agentName || agentId || "Worker"),
      round: Number(round) || 0,
      action: String(action || "write"),
      path: canon,
      existedBefore,
      oldHash,
      oldBytes,
    };
  }

  async commitWriteWal(preEntry, newBuf) {
    if (!preEntry) return null;
    let newHash = null;
    let newBytes = 0;
    if (Buffer.isBuffer(newBuf)) {
      newBytes = newBuf.length;
      newHash = await this.storeCasBlob(newBuf);
    }
    const entry = {
      ...preEntry,
      newHash,
      newBytes,
      committedAt: Date.now(),
    };
    this.wal.push(entry);
    if (this.wal.length > 500) this.wal = this.wal.slice(-500);
    await this._writeInternal(DSH_WAL_PATH, `${JSON.stringify(entry)}\n`, true);
    return entry;
  }

  async brokerReadFile({ filePath, agentId = "worker", agentName = "Worker", agentRole = "employee" }) {
    const perm = this.checkPermission({ filePath, op: "read", agentId, agentRole });
    if (!perm.allowed) {
      await this.appendAudit({ kind: "permission_denied", op: "read", path: filePath, code: perm.code, agentId, agentName, agentRole });
      return { ok: false, code: perm.code, reason: perm.reason };
    }
    const r = await this.session.readFile(filePath);
    return { ok: true, ...r, canon: perm.canon };
  }

  async brokerWriteFile({ filePath, content, expectedHash, agentId = "worker", agentName = "Worker", agentRole = "employee", round = 0, readOnly = false }) {
    const perm = this.checkPermission({ filePath, op: "write", agentId, agentRole, readOnly });
    if (!perm.allowed) {
      await this.appendAudit({ kind: "permission_denied", op: "write", path: filePath, code: perm.code, agentId, agentName, agentRole, round });
      return { ok: false, code: perm.code, reason: perm.reason };
    }
    const isInternal = isInternalOfficePath(perm.canon);
    const trackWal = !isInternal && isWorkspaceDeliverablePath(perm.canon);
    const preWal = trackWal
      ? await this.beginWriteWal({ canon: perm.canon, agentId, agentName, round, action: "write" })
      : null;

    // Optional optimistic-lock check (ported from DSH Office file-broker.cjs expectedHash / ESTALE)
    if (expectedHash !== undefined) {
      let currentHash = null;
      if (preWal && (!preWal.existedBefore || preWal.oldHash !== null)) {
        currentHash = preWal.oldHash;
      } else if (this.session) {
        try {
          const prev = await this.session.readFile(perm.canon);
          if (!prev.truncated) currentHash = sha256Buf(prev.bytes);
        } catch {
          currentHash = null;
        }
      }
      if (currentHash !== expectedHash) {
        await this.appendAudit({
          kind: "stale_write_rejected",
          op: "write",
          path: perm.canon,
          code: "ESTALE",
          agentId,
          agentName,
          agentRole,
          round,
          expectedHash,
          actualHash: currentHash,
        });
        return {
          ok: false,
          code: "ESTALE",
          expectedHash,
          actualHash: currentHash,
          reason: `[File Broker] Stale revision (ESTALE) for "${perm.canon}": expected sha256=${expectedHash ?? "null"}, actual=${currentHash ?? "null"}; re-read file before writing.`,
        };
      }
    }

    const size = await this.session.writeFile(filePath, content, false, { internal: isInternal });
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content ?? ""), "utf8");
    const newHash = sha256Buf(dataBuf);
    const walEntry = preWal ? await this.commitWriteWal(preWal, dataBuf) : null;

    if (perm.requiresAudit) {
      await this.appendAudit({
        kind: perm.auditKind || "locked_override",
        op: "write",
        path: perm.canon,
        agentId,
        agentName,
        agentRole,
        round,
        originalOwnerId: perm.lockHit?.ownerId || null,
        oldHash: walEntry?.oldHash || null,
        newHash: walEntry?.newHash || newHash,
      });
    }
    return { ok: true, size, canon: perm.canon, sha256: walEntry?.newHash || newHash, walEntry };
  }

  async brokerEditFile({ filePath, oldText, newText, replaceAll = false, agentId = "worker", agentName = "Worker", agentRole = "employee", round = 0, readOnly = false }) {
    const perm = this.checkPermission({ filePath, op: "write", agentId, agentRole, readOnly });
    if (!perm.allowed) {
      await this.appendAudit({ kind: "permission_denied", op: "edit", path: filePath, code: perm.code, agentId, agentName, agentRole, round });
      return { ok: false, code: perm.code, reason: perm.reason };
    }
    const isInternal = isInternalOfficePath(perm.canon);
    const trackWal = !isInternal && isWorkspaceDeliverablePath(perm.canon);
    const preWal = trackWal
      ? await this.beginWriteWal({ canon: perm.canon, agentId, agentName, round, action: "edit" })
      : null;

    const res = await this.session.editFile(filePath, oldText, newText, replaceAll);
    let newBuf = null;
    if (trackWal) {
      try {
        const after = await this.session.readFile(filePath);
        if (!after.truncated) newBuf = after.bytes;
      } catch {
        // ignore readback failure
      }
    }
    const walEntry = preWal ? await this.commitWriteWal(preWal, newBuf) : null;
    if (perm.requiresAudit) {
      await this.appendAudit({
        kind: perm.auditKind || "locked_override",
        op: "edit",
        path: perm.canon,
        agentId,
        agentName,
        agentRole,
        round,
        oldHash: walEntry?.oldHash || null,
        newHash: walEntry?.newHash || null,
      });
    }
    return { ok: true, ...res, canon: perm.canon, walEntry };
  }

  /**
   * Guarded per-path or per-group WAL rollback (ported from governance.cjs rollbackWalScope).
   * Verifies current disk hash matches `entry.newHash` unless `force: true`, preventing accidental clobbering.
   */
  async rollbackWalScope({ entryId = "", groupKey = "", force = false } = {}) {
    const entries = this.wal.filter((e) => e.action !== "rollback");
    let targets = [];
    if (entryId) {
      const found = entries.find((e) => e.id === entryId);
      if (!found) throw new Error(`WAL entry not found: ${entryId}`);
      targets = [{ ...found, sourceIds: [found.id] }];
    } else if (groupKey) {
      const matched = entries.filter((e) => `${e.agentId}|r${e.round || 0}` === groupKey);
      if (!matched.length) throw new Error(`WAL group not found: ${groupKey}`);
      const byPath = new Map();
      for (const e of matched) {
        const existing = byPath.get(e.path);
        if (!existing) {
          byPath.set(e.path, { ...e, sourceIds: [e.id] });
        } else {
          existing.newHash = e.newHash;
          existing.sourceIds.push(e.id);
        }
      }
      targets = [...byPath.values()].reverse();
    } else {
      throw new Error("rollbackWalScope requires entryId or groupKey");
    }

    let restored = 0;
    let deleted = 0;
    let conflicts = 0;
    let skipped = 0;
    const results = [];

    for (const t of targets) {
      if (isInternalOfficePath(t.path)) {
        skipped += 1;
        results.push({ path: t.path, status: "skipped", reason: "Protected internal path" });
        continue;
      }
      let curExists = false;
      let curHash = null;
      try {
        const r = await this.session.readFile(t.path);
        curExists = true;
        curHash = sha256Buf(r.bytes);
      } catch {
        curExists = false;
      }

      if ((t.existedBefore && curHash === t.oldHash) || (!t.existedBefore && !curExists)) {
        skipped += 1;
        results.push({ path: t.path, status: "already_reverted" });
        continue;
      }
      if (curHash !== t.newHash && !force) {
        conflicts += 1;
        results.push({ path: t.path, status: "conflict", reason: "File was modified after this WAL write; skipped to avoid clobbering" });
        continue;
      }

      if (t.existedBefore) {
        const oldBuf = await this.readCasBlob(t.oldHash);
        if (!oldBuf) {
          conflicts += 1;
          results.push({ path: t.path, status: "missing_cas", reason: "Historical CAS blob unavailable" });
          continue;
        }
        await this.session.writeFile(t.path, oldBuf, false, { internal: true });
        restored += 1;
        results.push({ path: t.path, status: "restored", bytes: oldBuf.length });
      } else {
        if (curExists) {
          try {
            await this.session.exec(`rm -f -- ${JSON.stringify(t.path)}`, 15);
          } catch {
            // fallback: leave note
          }
        }
        deleted += 1;
        results.push({ path: t.path, status: "deleted" });
      }

      const auditRec = {
        id: `wal-rb-${Date.now()}-${randomBytes(2).toString("hex")}`,
        ts: Date.now(),
        committedAt: Date.now(),
        agentId: "system-rollback",
        agentName: "DSH Guarded Rollback",
        round: 0,
        action: "rollback",
        path: t.path,
        existedBefore: true,
        oldHash: curHash,
        newHash: t.existedBefore ? t.oldHash : null,
        revertedSourceIds: t.sourceIds,
        forced: Boolean(force),
      };
      this.wal.push(auditRec);
      await this._writeInternal(DSH_WAL_PATH, `${JSON.stringify(auditRec)}\n`, true);
    }

    return { restored, deleted, conflicts, skipped, total: targets.length, results };
  }

  // ---- Bulk Binary-Safe Task-Side CAS Snapshot & G=1 Regression Rollback ----

  /**
   * Snapshot a set of workspace deliverables (including binary .zip/.xlsx/.docx/.pdf/.ifc created by Python scripts)
   * directly into `/tmp/.dsh-office/cas/<sha256>` inside the task container.
   */
  async captureDeliverableSnapshot(nodeId, candidatePaths = [], { round = 0, hardFailureCount = 0, closed = false, tag = "" } = {}) {
    const cleanPaths = [...new Set(
      (candidatePaths || [])
        .map((p) => normalizeContainerPath(p, this.workdir))
        .filter((p) => p && isWorkspaceDeliverablePath(p)),
    )].slice(0, 40);
    if (!cleanPaths.length || !this.session) return null;

    let files = [];
    // Try single-shot binary-safe Python snapshotter inside task container (supports up to 32 MiB binary deliverables)
    const pyCmd = `python3 - <<'__DSH_SNAP_EOF__'
import hashlib, json, os, shutil
cas_dir = ${JSON.stringify(DSH_CAS_DIR)}
max_bytes = ${MAX_SNAP_BYTES}
paths = ${JSON.stringify(cleanPaths)}
os.makedirs(cas_dir, exist_ok=True)
out = []
for p in paths:
    if not os.path.isfile(p) or os.path.islink(p):
        continue
    sz = os.path.getsize(p)
    if sz <= 0 or sz > max_bytes:
        continue
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    digest = h.hexdigest()
    dst = os.path.join(cas_dir, digest)
    if not os.path.exists(dst):
        tmp = dst + ".tmp"
        shutil.copy2(p, tmp)
        os.replace(tmp, dst)
    out.append({"path": p, "sha256": digest, "bytes": sz})
print(json.dumps({"ok": True, "files": out}))
__DSH_SNAP_EOF__`;

    let pyWorked = false;
    try {
      const r = await this.session.exec(pyCmd, 30);
      if (r.exit_code === 0) {
        const parsed = JSON.parse(String(r.output || "").trim());
        if (parsed?.ok && Array.isArray(parsed.files)) {
          files = parsed.files;
          pyWorked = true;
        }
      }
    } catch {
      pyWorked = false;
    }

    // Fallback (e.g., unit/mock container without real python3): snapshot via protocol readFile + storeCasBlob
    if (!pyWorked) {
      for (const p of cleanPaths) {
        try {
          const rf = await this.session.readFile(p);
          if (!rf.truncated && rf.bytes.length > 0 && rf.bytes.length <= MAX_CAS_BYTES) {
            const hash = await this.storeCasBlob(rf.bytes);
            if (hash) files.push({ path: p, sha256: hash, bytes: rf.bytes.length });
          }
        } catch {
          // skip missing paths
        }
      }
    }

    if (!files.length) return null;

    const snap = {
      id: `snap-${Date.now()}-${randomBytes(2).toString("hex")}`,
      nodeId: String(nodeId || "worker"),
      tag: tag || `r${round}`,
      round,
      hardFailureCount,
      closed: Boolean(closed),
      capturedAt: Date.now(),
      files,
    };

    const prev = this.bestSnapshots.get(snap.nodeId);
    const isBetter = !prev
      || (snap.closed && !prev.closed)
      || (snap.closed === prev.closed && snap.hardFailureCount < prev.hardFailureCount)
      || (snap.closed === prev.closed && snap.hardFailureCount === prev.hardFailureCount && snap.files.length >= prev.files.length);

    if (isBetter) {
      this.bestSnapshots.set(snap.nodeId, snap);
      if (this.ledger) {
        this.ledger.bestSnapshots ||= {};
        this.ledger.bestSnapshots[snap.nodeId] = snap;
        await this._syncLedgerAndHandoff();
      }
    }
    return snap;
  }

  /**
   * Automatically restore the best verified G=1 CAS snapshot if a later rework/optimization round regressed.
   */
  async restoreBestSnapshot(nodeId, reason = "Regression detected after rework/optimization") {
    const snap = this.bestSnapshots.get(String(nodeId || "worker"));
    if (!snap || !snap.files?.length || !this.session) {
      return { restored: 0, files: [], reason: "No verified CAS snapshot available" };
    }

    const pyCmd = `python3 - <<'__DSH_RESTORE_EOF__'
import json, os, shutil
cas_dir = ${JSON.stringify(DSH_CAS_DIR)}
files = ${JSON.stringify(snap.files)}
restored = []
missing = []
for item in files:
    src = os.path.join(cas_dir, item["sha256"])
    dst = item["path"]
    if not os.path.isfile(src):
        missing.append(dst)
        continue
    parent = os.path.dirname(dst)
    if parent:
        os.makedirs(parent, exist_ok=True)
    tmp = dst + ".dsh_restore_tmp"
    shutil.copy2(src, tmp)
    os.replace(tmp, dst)
    restored.append({"path": dst, "sha256": item["sha256"], "bytes": item["bytes"]})
print(json.dumps({"ok": True, "restored": restored, "missing": missing}))
__DSH_RESTORE_EOF__`;

    let restoredFiles = [];
    let pyWorked = false;
    try {
      const r = await this.session.exec(pyCmd, 30);
      if (r.exit_code === 0) {
        const parsed = JSON.parse(String(r.output || "").trim());
        if (parsed?.ok && Array.isArray(parsed.restored)) {
          restoredFiles = parsed.restored;
          pyWorked = true;
        }
      }
    } catch {
      pyWorked = false;
    }

    if (!pyWorked) {
      for (const item of snap.files) {
        const buf = await this.readCasBlob(item.sha256);
        if (!buf) continue;
        await this.session.writeFile(item.path, buf, false, { internal: true });
        restoredFiles.push(item);
      }
    }

    await this.appendAudit({
      kind: "cas_regression_rollback",
      nodeId: snap.nodeId,
      snapshotId: snap.id,
      reason,
      restoredCount: restoredFiles.length,
      files: restoredFiles.map((f) => f.path),
    });

    if (this.ledger) {
      this.ledger.decisions ||= [];
      this.ledger.decisions.push({
        at: Date.now(),
        stage: `rollback:${snap.nodeId}`,
        summary: `Restored ${restoredFiles.length} verified CAS deliverable(s) from ${snap.tag} (hardFailures=${snap.hardFailureCount}) — ${reason}`,
      });
      await this._syncLedgerAndHandoff();
    }

    return { restored: restoredFiles.length, snapshot: snap, files: restoredFiles };
  }

  // ---- Externalized Tool-Output Spill Cache (governance.cjs spillToolOutput) ----

  async spillToolOutput(stepIdx, content) {
    const text = String(content ?? "");
    if (!text) return null;
    const hash8 = sha256Buf(Buffer.from(text, "utf8")).slice(0, 8);
    const fileName = `step-${String(stepIdx).padStart(3, "0")}-${hash8}.txt`;
    const fullPath = `${DSH_TOOL_CACHE_DIR}/${fileName}`;
    const ok = await this._writeInternal(fullPath, text, false);
    if (!ok) return null;
    if (!this.spilledFiles.includes(fullPath)) {
      this.spilledFiles.push(fullPath);
      if (this.spilledFiles.length > 100) this.spilledFiles = this.spilledFiles.slice(-100);
    }
    return fullPath;
  }

  // ---- Persistent Checkpoint Ledger + Blackboard + Handoff (governance.cjs P0-2 & P2-2/P2-4) ----

  getLockedFiles() {
    return (this.ledger?.lockedFiles && typeof this.ledger.lockedFiles === "object")
      ? this.ledger.lockedFiles
      : {};
  }

  async lockDeliverable({ filePath, ownerId, ownerName, sha256 }) {
    if (!this.ledger) return null;
    const canon = normalizeContainerPath(filePath, this.workdir);
    if (!canon || !isWorkspaceDeliverablePath(canon)) return null;
    this.ledger.lockedFiles ||= {};
    this.ledger.lockedFiles[canon] = {
      path: canon,
      ownerId: String(ownerId || ""),
      ownerName: String(ownerName || ""),
      sha256: sha256 || null,
      lockedAt: Date.now(),
    };
    this.ledger.updatedAt = Date.now();
    await this._syncLedgerAndHandoff();
    return this.ledger.lockedFiles[canon];
  }

  async initProjectLedger({ title = "", goal = "", contract = null, specialists = [] } = {}) {
    const now = Date.now();
    this.ledger = {
      version: 1,
      sessionId: this.session?.id || "session",
      title: String(title || "PLE Engineering Task"),
      createdAt: now,
      updatedAt: now,
      goal: String(goal || "").slice(0, 2000),
      contract: contract ? {
        sha256: contract.sha256,
        frozenAt: contract.frozenAt,
        deliverables: contract.deliverables || [],
        checksCount: (contract.compiledChecks || []).length,
      } : null,
      specialists: specialists.map((s) => ({
        id: s.id,
        name: s.name,
        title: s.title,
        deliverable: s.deliverable || "",
        deliverables: Array.isArray(s.deliverables) ? s.deliverables : (s.deliverable ? [s.deliverable] : []),
        deps: Array.isArray(s.deps) ? [...s.deps] : [],
        task: s.task || "",
      })),
      nodes: {},
      lockedFiles: {},
      bestSnapshots: {},
      decisions: [
        {
          at: now,
          stage: "architect",
          summary: `Contract frozen (sha256:${contract?.sha256 || "none"}, ${specialists.length} specialist node(s))`,
        },
      ],
      disagreements: [],
      nodeUsage: {},
    };

    const blackboard = [
      `# Shared Engineering Blackboard (${this.ledger.sessionId})`,
      "",
      `- **Frozen Contract**: \`sha256:${contract?.sha256 || "none"}\``,
      `- **Specialists**: ${specialists.map((s) => `${s.name} (${s.title}) -> ${s.deliverable || "workspace deliverables"}${s.deps?.length ? ` [after ${s.deps.join(", ")}]` : ""}`).join("; ")}`,
      "- **Alignment Rule**: Append verified shared physical constants, governing code parameters, unit conversions, and intermediate file paths below so downstream specialists and rework passes stay 100% consistent.",
      "",
      "## Shared Verified Parameters",
      "",
    ].join("\n");

    await this._writeInternal(DSH_BLACKBOARD_PATH, blackboard, false);
    await this._syncLedgerAndHandoff();
    return this.ledger;
  }

  async recordNodeCheckpoint(node) {
    if (!this.ledger) return null;
    const now = Date.now();
    const normDeliv = node.deliverable ? normalizeContainerPath(node.deliverable, this.workdir) : "";

    // Anti-stale SHA-256 superseded tracking (ported from DSH Office v1.9.3 governance.cjs recordNodeCheckpoint)
    const expectedSha = node.deliverableSha256 || null;
    let actualSha = node.currentSha256 !== undefined
      ? (node.currentSha256 || null)
      : (node.postReviewSha256 !== undefined ? (node.postReviewSha256 || null) : undefined);

    if (actualSha === undefined && node.verifyDiskHash === true && normDeliv && this.session) {
      try {
        const rf = await this.session.readFile(normDeliv);
        actualSha = rf.truncated ? null : sha256Buf(rf.bytes);
      } catch {
        actualSha = null;
      }
    }

    let superseded = Boolean(node.superseded);
    if (!superseded && expectedSha && actualSha !== undefined && actualSha !== expectedSha) {
      superseded = true;
    }
    if (!superseded && expectedSha && normDeliv && Number(node.reviewStartedAt) > 0) {
      const newerWal = this.wal.find(
        (w) => w.path === normDeliv
          && w.action !== "rollback"
          && Number(w.committedAt || w.ts) > Number(node.reviewStartedAt)
          && w.newHash
          && w.newHash !== expectedSha,
      );
      if (newerWal) {
        superseded = true;
        actualSha = newerWal.newHash;
      }
    }

    const rawClosure = ["closed", "unclosed", "undecidable"].includes(node.closure)
      ? node.closure
      : (node.approved ? "closed" : "unclosed");
    const closure = superseded ? "unclosed" : rawClosure;
    const approved = Boolean(node.approved) && !superseded && closure === "closed";

    const baseIssues = Array.isArray(node.openIssues) ? node.openIssues.map(String) : [];
    const openIssues = superseded
      ? ["File changed during review (superseded SHA-256)", ...baseIssues.filter((x) => !/superseded|changed during review/i.test(x))]
      : baseIssues;
    const finalSha = actualSha !== undefined ? actualSha : expectedSha;

    const record = {
      id: node.id,
      name: node.name,
      title: node.title,
      deliverable: normDeliv,
      deliverables: (node.deliverables || (normDeliv ? [normDeliv] : [])).map((d) => normalizeContainerPath(d, this.workdir)).filter(Boolean),
      process: {
        round: Number(node.round) || 0,
        updatedAt: now,
        status: node.status || (closure === "closed" ? "done" : "partial"),
      },
      state: {
        closure,
        undecidableReason: superseded ? null : (node.undecidableReason || null),
        approved,
        superseded,
        openIssues,
        escalated: Boolean(node.escalated),
        fastReview: Boolean(node.fastReview),
      },
      result: {
        deliverable: normDeliv,
        sha256: finalSha,
        ...(superseded ? { expectedSha256: expectedSha, superseded: true } : {}),
        bytes: Number(node.deliverableBytes) || 0,
        reviewComment: String(
          node.reviewComment || (superseded ? "Deliverable SHA-256 changed during review; marked unclosed (superseded)." : ""),
        ).slice(0, 1200),
        reviewEvidence: String(node.reviewEvidence || "").slice(0, 600),
        machineSummary: String(node.machineSummary || "").slice(0, 400),
        report: String(node.report || "").slice(0, 4000),
      },
    };

    this.ledger.nodes[node.id] = record;
    this.ledger.updatedAt = now;

    // Lock verified closed deliverables as read-only for downstream specialists (State Sovereignty)
    if (closure === "closed" && record.state.approved) {
      const toLock = record.deliverables.length ? record.deliverables : (normDeliv ? [normDeliv] : []);
      for (const rel of toLock) {
        if (isWorkspaceDeliverablePath(rel)) {
          this.ledger.lockedFiles[rel] = {
            path: rel,
            ownerId: node.id,
            ownerName: node.name,
            sha256: finalSha,
            lockedAt: now,
          };
        }
      }
    }

    this.ledger.decisions.push({
      at: now,
      stage: `review:${node.name}`,
      summary: `${node.name} round ${record.process.round} -> ${closure}${superseded ? " [SUPERSEDED]" : ""}${record.state.fastReview ? " (fast-review 0-tok)" : ""}${record.result.reviewComment ? `: ${record.result.reviewComment.slice(0, 120)}` : ""}`,
    });
    if (this.ledger.decisions.length > 60) this.ledger.decisions = this.ledger.decisions.slice(-60);

    await this._syncLedgerAndHandoff();
    return record;
  }

  async recordDisagreement({
    nodeId,
    agentName,
    deliverable = "",
    round = 0,
    agentClaimStatus = "done",
    verdictClosure = "unclosed",
    undecidableReason = null,
    hardBlocked = false,
    machineSummary = "",
    reviewComment = "",
  }) {
    if (!this.ledger) return null;
    const entry = {
      id: `dis-${Date.now()}-${randomBytes(2).toString("hex")}`,
      at: Date.now(),
      nodeId: String(nodeId || "worker"),
      agentName: String(agentName || nodeId || "Specialist"),
      deliverable: deliverable ? normalizeContainerPath(deliverable, this.workdir) : "",
      round: Number(round) || 0,
      agentClaimStatus: String(agentClaimStatus || "done"),
      verdictClosure: String(verdictClosure || "unclosed"),
      undecidableReason: undecidableReason || null,
      hardBlocked: Boolean(hardBlocked),
      machineSummary: String(machineSummary || "").slice(0, 240),
      reviewComment: String(reviewComment || "").slice(0, 300),
    };
    this.ledger.disagreements.push(entry);
    if (this.ledger.disagreements.length > 60) this.ledger.disagreements = this.ledger.disagreements.slice(-60);
    this.ledger.updatedAt = Date.now();
    await this._syncLedgerAndHandoff();
    return entry;
  }

  recordNodeTokenUsage({
    nodeId,
    agentName = "",
    stageKind = "initial", // "initial" | "rework" | "review"
    round = 0,
    inputTokens = 0,
    outputTokens = 0,
    cacheReadTokens = 0,
  }) {
    if (!this.ledger || !nodeId) return null;
    const tot = (Number(inputTokens) || 0) + (Number(outputTokens) || 0);
    if (!tot) return null;
    const key = String(nodeId);
    const u = this.ledger.nodeUsage[key] || {
      nodeId: key,
      agentName: String(agentName || key),
      initialTokens: 0,
      reworkTokens: 0,
      reviewTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      reworkRounds: 0,
      calls: 0,
      roundsSeen: [],
    };
    if (agentName) u.agentName = String(agentName);
    if (stageKind === "review") u.reviewTokens += tot;
    else if (stageKind === "rework") u.reworkTokens += tot;
    else u.initialTokens += tot;
    u.cachedTokens += Number(cacheReadTokens) || 0;
    u.totalTokens += tot;
    u.calls += 1;
    if (stageKind === "rework" && Number(round) > 0 && !u.roundsSeen.includes(Number(round))) {
      u.roundsSeen.push(Number(round));
      u.reworkRounds = u.roundsSeen.length;
    }
    this.ledger.nodeUsage[key] = u;
    this.ledger.updatedAt = Date.now();
    return u;
  }

  summarizeReworkCost() {
    const raw = this.ledger?.nodeUsage ? Object.values(this.ledger.nodeUsage) : [];
    let totalTokens = 0;
    let initialTokens = 0;
    let reworkTokens = 0;
    let reviewTokens = 0;
    let totalReworkRounds = 0;
    for (const u of raw) {
      totalTokens += Number(u.totalTokens) || 0;
      initialTokens += Number(u.initialTokens) || 0;
      reworkTokens += Number(u.reworkTokens) || 0;
      reviewTokens += Number(u.reviewTokens) || 0;
      totalReworkRounds += Number(u.reworkRounds) || 0;
    }
    const nodes = [...raw].sort((a, b) => (b.reworkTokens - a.reworkTokens) || (b.totalTokens - a.totalTokens));
    return {
      totalTokens,
      initialTokens,
      reworkTokens,
      reviewTokens,
      totalReworkRounds,
      reworkPct: totalTokens > 0 ? Number(((reworkTokens / totalTokens) * 100).toFixed(1)) : 0,
      nodes,
    };
  }

  renderHandoffMarkdown() {
    if (!this.ledger) return "";
    const specs = this.ledger.specialists || [];
    const closedNodes = [];
    const openNodes = [];
    for (const s of specs) {
      const n = this.ledger.nodes?.[s.id];
      if (n?.state?.closure === "closed" && n?.state?.approved) closedNodes.push({ s, n });
      else openNodes.push({ s, n });
    }
    const cost = this.summarizeReworkCost();
    const lines = [
      `# DSH Checkpoint Handoff Ledger (${this.ledger.sessionId})`,
      "",
      `> Updated: ${new Date(this.ledger.updatedAt).toISOString()} | Progress: ${closedNodes.length}/${specs.length} closed | Frozen Contract: \`${this.ledger.contract?.sha256 || "none"}\``,
      "",
      "## 1. Specialist Progress (Process)",
      ...specs.map((s, i) => {
        const n = this.ledger.nodes?.[s.id];
        const rsn = n?.state?.undecidableReason ? ` [${n.state.undecidableReason}]` : "";
        const sup = n?.state?.superseded ? " [SUPERSEDED]" : "";
        const st = n ? `${n.state.closure}${rsn}${sup}${n.state.approved ? " [LOCKED]" : ""}` : "pending";
        const sha = n?.result?.sha256 ? ` (sha256:${n.result.sha256.slice(0, 10)})` : "";
        return `${i + 1}. **${s.name} (${s.title})** -> \`${s.deliverable || "(workspace)"}\` — Status: **${st}**${sha}`;
      }),
      "",
      "## 2. Key Decisions & Blind Audit Evidence",
      ...(this.ledger.decisions || []).slice(-12).map((d) => `- [${d.stage}] ${d.summary}`),
    ];

    if (this.ledger.disagreements?.length) {
      lines.push(
        "",
        "## 2b. Disagreement Log (Employee Claim vs Objective Verification — Never Smoothed Over)",
        ...this.ledger.disagreements.slice(-10).map(
          (d) => `- **${d.agentName}** (\`${d.deliverable || "workspace"}\`, round ${d.round}): claimed \`${d.agentClaimStatus}\` vs ruled \`${d.verdictClosure}\`${d.hardBlocked ? " [HARD-BLOCKED]" : ""} — ${d.reviewComment || d.machineSummary}`,
        ),
      );
    }

    if (cost.totalTokens > 0) {
      lines.push(
        "",
        `## 2c. Per-Node & Rework Token Cost (Total: ${cost.totalTokens.toLocaleString()} | Rework: ${cost.reworkTokens.toLocaleString()} / ${cost.reworkPct}%)`,
        ...cost.nodes.map(
          (u) => `- **${u.agentName}**: initial ${u.initialTokens.toLocaleString()} tok, rework ${u.reworkTokens.toLocaleString()} tok (${u.reworkRounds} rework round(s)), review ${u.reviewTokens.toLocaleString()} tok`,
        ),
      );
    }

    lines.push(
      "",
      "## 3. Closed (Locked) vs Open Deliverables",
      `- **Closed (read-only protected)**: ${closedNodes.map((x) => `${x.s.name} -> \`${x.s.deliverable}\``).join(", ") || "(none yet)"}`,
      `- **Pending / Unclosed**: ${openNodes.map((x) => {
        const iss = x.n?.state?.openIssues?.length ? ` (issues: ${x.n.state.openIssues.slice(0, 3).join("; ")})` : "";
        return `${x.s.name} -> \`${x.s.deliverable || "workspace"}\`${iss}`;
      }).join("; ") || "(all closed)"}`,
      "",
    );
    return lines.join("\n");
  }

  async _syncLedgerAndHandoff() {
    if (!this.ledger) return;
    await this._writeInternal(DSH_LEDGER_PATH, JSON.stringify(this.ledger, null, 2), false);
    await this._writeInternal(DSH_HANDOFF_PATH, this.renderHandoffMarkdown(), false);
  }

  /** Format DSH Three-Segment Handoff (Process / Tri-State Status / Verifiable Result) for downstream specialists. */
  formatThreeSegmentHandoff(upstreamRecords = []) {
    if (!upstreamRecords.length) return "";
    const blocks = upstreamRecords.map((r) => {
      const cl = r.state?.closure || r.closure || "unclosed";
      const issues = r.state?.openIssues?.length ? `\n- Open issues: ${r.state.openIssues.join("; ")}` : "";
      const sha = r.result?.sha256 ? ` (sha256:${r.result.sha256.slice(0, 10)})` : "";
      const ev = r.result?.reviewEvidence ? `\n- Verification evidence: ${r.result.reviewEvidence}` : "";
      return [
        `### ${r.name} (${r.title}) -> ${r.deliverable || "(workspace)"}${sha}`,
        `- [Process] Round ${r.process?.round ?? 1}, self-status: ${r.process?.status || "done"}`,
        `- [Tri-State Status] **${String(cl).toUpperCase()}**${issues}`,
        `- [Verifiable Result] Deliverable(s): ${(r.deliverables || [r.deliverable]).filter(Boolean).map((d) => `\`${d}\``).join(", ") || "(see workspace)"}${ev}`,
        r.result?.reviewComment ? `- [Blind Review Note] ${r.result.reviewComment}` : "",
        r.result?.report ? `- [Summary Excerpt]\n${String(r.result.report).slice(0, 1200)}` : "",
      ].filter(Boolean).join("\n");
    });
    return `\n\n## Upstream Three-Segment Handoff (Process / Tri-State Status / Verifiable Result)\n${blocks.join("\n\n")}\n\nRead upstream deliverables directly from disk and consult \`${DSH_BLACKBOARD_PATH}\` before writing. Approved closed upstream deliverables are read-only protected by DSH State Sovereignty.`;
  }

  /** Build Disk-Truth Context Anchor (governance.cjs buildLedgerContextAnchor). */
  buildLedgerContextAnchor({ currentGoal = "", deliverable = "", nodeId = "" } = {}) {
    const locked = Object.values(this.getLockedFiles());
    const snap = nodeId ? this.bestSnapshots.get(String(nodeId)) : null;
    return [
      "## Disk-Truth Context Anchor (Ledger, Blackboard & Artifacts Are Source of Truth)",
      ...(currentGoal ? [`- Current engineering goal: ${currentGoal.slice(0, 300)}`] : []),
      ...(deliverable ? [`- Your target deliverable: \`${deliverable}\``] : []),
      `- Checkpoint handoff ledger (read-only): \`${DSH_HANDOFF_PATH}\``,
      `- Shared parameter blackboard (read/append): \`${DSH_BLACKBOARD_PATH}\``,
      ...(locked.length ? [`- Locked verified upstream artifacts (read-only): ${locked.map((l) => `\`${l.path}\`${l.sha256 ? ` (sha256:${l.sha256.slice(0, 10)})` : ""}`).join(", ")}`] : []),
      ...(snap ? [`- Protected best CAS backup: \`${snap.tag}\` (${snap.files.length} file(s), hard_failures=${snap.hardFailureCount}) — auto-restored if optimization regresses`] : []),
      ...(this.spilledFiles.length ? [`- Externalized tool-output spill cache: \`${DSH_TOOL_CACHE_DIR}/\` (${this.spilledFiles.length} file(s) readable via read_file)`] : []),
    ].join("\n");
  }

  // ---- Lease-Based Node Scheduler (governance.cjs P2-3) ----

  reapExpiredLeases(now = Date.now()) {
    const expired = [];
    for (const [nodeId, l] of Object.entries(this.leases.leases || {})) {
      if (l && l.status === "active" && Number(l.expiresAt) <= now) {
        l.status = "expired";
        l.expiredAt = now;
        expired.push({ nodeId, leaseId: l.leaseId, attempt: l.attempt });
      }
    }
    if (expired.length) {
      this.leases.updatedAt = now;
      this._writeInternal(DSH_LEASES_PATH, JSON.stringify(this.leases, null, 2), false);
    }
    return expired;
  }

  async acquireNodeLease(nodeId, { workerId = "planto", ttlMs = DEFAULT_LEASE_TTL_MS, now = Date.now(), maxAttempts = 3 } = {}) {
    this.reapExpiredLeases(now);
    const key = String(nodeId);
    const prev = this.leases.leases[key];
    if (prev && prev.status === "active" && Number(prev.expiresAt) > now) {
      return { acquired: false, reason: "already_leased", holder: prev };
    }
    const prevAttempts = Number(prev?.attempt) || 0;
    if (prev && prev.status === "expired" && prevAttempts >= maxAttempts) {
      return { acquired: false, reason: "max_lease_retries_exceeded", attempts: prevAttempts, holder: prev };
    }
    const span = Math.max(1000, Number(ttlMs) || DEFAULT_LEASE_TTL_MS);
    const lease = {
      nodeId: key,
      leaseId: `lease-${now}-${randomBytes(3).toString("hex")}`,
      workerId: String(workerId),
      attempt: prevAttempts + 1,
      ttlMs: span,
      acquiredAt: now,
      heartbeatAt: now,
      expiresAt: now + span,
      status: "active",
    };
    this.leases.leases[key] = lease;
    this.leases.updatedAt = now;
    await this._writeInternal(DSH_LEASES_PATH, JSON.stringify(this.leases, null, 2), false);
    return { acquired: true, lease };
  }

  async renewNodeLease(nodeId, leaseId, { ttlMs, now = Date.now() } = {}) {
    const cur = this.leases.leases[String(nodeId)];
    if (!cur || cur.status !== "active" || cur.leaseId !== leaseId) {
      return { renewed: false, reason: "lease_lost" };
    }
    if (Number(cur.expiresAt) <= now) {
      cur.status = "expired";
      cur.expiredAt = now;
      this.leases.updatedAt = now;
      await this._writeInternal(DSH_LEASES_PATH, JSON.stringify(this.leases, null, 2), false);
      return { renewed: false, reason: "lease_expired" };
    }
    const span = Math.max(1000, Number(ttlMs) || cur.ttlMs || DEFAULT_LEASE_TTL_MS);
    cur.heartbeatAt = now;
    cur.expiresAt = now + span;
    this.leases.updatedAt = now;
    // Throttle redundant RPC disk writes when lease TTL is long (e.g., 15 min) while always persisting immediately for short test TTLs.
    const persistIntervalMs = Math.min(180_000, Math.floor(span * 0.4));
    if (!cur._persistedAt || now - cur._persistedAt >= persistIntervalMs) {
      cur._persistedAt = now;
      await this._writeInternal(DSH_LEASES_PATH, JSON.stringify(this.leases, null, 2), false);
    }
    return { renewed: true, lease: cur };
  }

  async releaseNodeLease(nodeId, leaseId, { status = "completed", reason = "", now = Date.now() } = {}) {
    const cur = this.leases.leases[String(nodeId)];
    if (!cur || (leaseId && cur.leaseId !== leaseId)) return { released: false };
    cur.status = status;
    cur.releasedAt = now;
    if (reason) cur.reason = String(reason);
    this.leases.updatedAt = now;
    await this._writeInternal(DSH_LEASES_PATH, JSON.stringify(this.leases, null, 2), false);
    return { released: true, lease: cur };
  }
}
