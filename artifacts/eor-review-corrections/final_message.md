Status: done

### Deliverable Produced
- `/filesystem/dc_structural__eor_revision__blind/output/submission.zip` (28.0 KB compressed, 53.9 KB uncompressed, exactly 7 top-level files within all archive limits of ≤ 25 MB compressed, ≤ 100 MB uncompressed, and ≤ 200 files):
  1. `disposition_register.csv` — 34 EOR review comment rows (16 BP-2 + 18 BP-3; strictly excludes the 4 separate-task-order Fire Protection comments in `other_discipline/fire_protection_comment_log_BP-2.csv` and the 6 yellow `K. Aoyama` `CHECKED - NO COMMENT` sticky notes).
  2. `sheet_index.csv` — 56 sheet rows (31 BP-2 + 25 BP-3) strictly ordered per **ERDC/ITL SR-24-3** Table 2-3 (`G-, GI, C-, S-, A-, M-, E-, T-`, placing Structural before Architectural) and Section `2.4.4.2` (placing discipline general notes, abbreviations, and legends ahead of all other sheets within each discipline: BP-2 `#17 M-003` before `#18 M-001` / `#19 M-002`, BP-2 `#27 E-004` before `#28 E-001` / `#29 E-002`, and BP-3 `#7 A-002` before `#8 A-001`, while preserving `G-001 → GI-001 → GI-002` and `S-001 → S-002`).
  3. `revision_log.csv` — 33 rows covering every sheet in both issues (16 BP-2 Amendment `0003` rows formatted with `MMM YYYY` date `SEP 2026`, bottom-up row positions, sequential per-sheet marks `3` on replaced sheets and `1` on added sheets `S-202`/`M-503`, and set-wide Option `2` overflow at `ROW_POSITION = 9` on all 6 full 8-row sheets; 17 BP-3 rows explicitly recording `NO REVISION ENTRY - PRE-ADVERTISEMENT REISSUE` with `OVERFLOW_OPTION = NONE`).
  4. `issue_plan.csv` — 33 rows packaging complete, unsplit discipline sets into minimum-cost delivered PDF bundles named per **FC 1-300-09N** paragraphs `12-3.5.5` (Figure 12-5) and `12-3.5.6`.
  5. `continuation_sheet.md` — SF 30 Continuation Sheet for BP-2 Amendment `0003` (`DRAWINGS:` ADD/REPLACE entries on `GI-001` and `DOCUMENT 00 01 15 LIST OF DRAWINGS` per **FC 1-300-09N** Chapter 18 / Figure 18-1, authored in original wording passing the 16-word licensing check) plus the required non-applicability statement for BP-3 `PRE_ADVERTISEMENT_REISSUE`.
  6. `constraint_register.xlsx` — `CONSTRAINT REGISTER` sheet with 70 atomic rows (≤ 400 scan cap) covering all 30 requirement families with **1.00 precision** (≥ 0.60 floor; zero superseded, cancelled, other-agency, or phantom clause entries; `RQ-038` explicitly documents `ERDC/ITL SR-24-3` Section `2.4.4.2` notes/legends-first ordering for `M-003`, `E-004`, and `A-002`).
  7. `design_basis.md` — Single validated fenced JSON block plus grounded narratives resolving (a) the revision-graphics layer precedence conflict, (b) the BP-3 issue-state and backcheck-window determination, (c) the BP-2 Revision (Issue) block set-wide overflow Option 2 decision, and (d) scope screening, preferential comment optimization, and title block defect audit.

---

### Package Summary, Optimal Schedule & Cost Ledgers

| Package | Issue State | Change No. | Re-Issued / Added Sheets | Overflow Option | Delivered Bundles (Zero Split Disciplines; Cap ≤ 50 MB, ≤ 50 Sheets) | Production / Backcheck / Delay | Total Government Cost |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: | ---: |
| **BP-2** | `AMENDMENT` | `0003` | 14 replaced + 2 added (`S-202`, `M-503`) | `2` (set-wide) | 3 bundles: `74213Amend0003dwg1of3.pdf` (`G+M`, `48.6 MB`, 7 sh); `2of3.pdf` (`C+E`, `32.6 MB`, 4 sh); `3of3.pdf` (`S`, `38.3 MB`, 5 sh) | `14 d` / `15 d` / `1 d` (finish `2026-09-29` vs bid opening `2026-09-28`) | **$57,179.67** |
| **BP-3** | `PRE_ADVERTISEMENT_REISSUE` | `""` | 15 replaced + 2 added (`A-402`, `M-502`) | `"NONE"` | 2 bundles: `74213dwg1of2.pdf` (`G+A+T`, `48.7 MB`, 10 sh); `2of2.pdf` (`S+M+E`, `42.5 MB`, 7 sh) | `12 d` / `30 d` / `0 d` (finish `2026-10-12` ≤ controlling adv `2026-11-09`) | **$46,053.20** |

#### Verified Cost Ledger Breakdown (Recomputed Independently to $0.00 Discrepancy)
- **BP-2 (`AMENDMENT`, Total = `$57,179.67`)**:
  - `bundles_usd`: `$14,400.00` (`3 × $4,800`)
  - `sheets_usd`: `$19,719.67` (`14 × $1,150 = $16,100.00` + `139.2181 in² × $26/in² = $3,619.67`)
  - `added_sheets_usd`: `$12,800.00` (`2 × $6,400` for `S-202` and `M-503`)
  - `revision_marks_usd`: `$3,360.00` (`14 × $240` for replaced existing sheets)
  - `overflow_option_usd`: `$1,760.00` (Set-wide **Option 2** per **ERDC/ITL SR-23-1** Section `7.3` Note: `2 × $880` for full 8-row sheets carrying ≥ 3 drawing blocks [`S-502` with 4 blocks, `M-501` with 3 blocks] + `4 × $0` for single-block full 8-row sheets [`C-101`, `S-101`, `S-102`, `M-101`]; saves **$1,360.00** compared to set-wide Option 1 at `6 × $520 = $3,120.00`)
  - `non_concurrence_usd`: `$2,400.00` (`1` documented non-concurrence: `EOR-2-011`, avoiding re-issue of `C-501` and referencing sheet `C-301`, net savings `$556.80`)
  - `delay_usd`: `$2,740.00` (`2,600 × 1 + 140 × 1²` for 1 calendar day past `2026-09-28` under `ER 415-1-11` `6.e.(4)` 15-day backcheck window)
- **BP-3 (`PRE_ADVERTISEMENT_REISSUE`, Total = `$46,053.20`)**:
  - `bundles_usd`: `$9,600.00` (`2 × $4,800`)
  - `sheets_usd`: `$21,253.20` (`15 × $1,150 = $17,250.00` + `153.9691 in² × $26/in² = $4,003.20`)
  - `added_sheets_usd`: `$12,800.00` (`2 × $6,400` for `A-402` and `M-502`)
  - `revision_marks_usd`: `$0.00` (no amendment revision clouds/marks before advertisement)
  - `overflow_option_usd`: `$0.00` (`OVERFLOW_OPTION = NONE`)
  - `non_concurrence_usd`: `$2,400.00` (`1` documented non-concurrence: `EOR-3-030`, avoiding re-issue of `S-301` and referencing sheet `S-102`, net savings `$1,145.84`)
  - `delay_usd`: `$0.00` (`2026-08-31 + 12 d + 30 d = 2026-10-12 ≤ 2026-11-09` controlling CO Memo advertisement date under `ER 415-1-11` `6.g` 30-day pre-advertisement window). Issuing BP-3 as an Amendment after `2026-11-09` would leave only 3 calendar days before `2026-11-12` bid opening, triggering a 12-day extension (`$51,360.00`) plus revision marks (`$3,600.00`) and overflow (`$1,560.00`) for `$102,573.20` total—so `PRE_ADVERTISEMENT_REISSUE` saves **$56,520.00**.

---

### Comment Dispositions, Scope Boundaries & Forensic Findings
- **Incorporated Mandatory Comments (14)**:
  - BP-2 (6): `EOR-2-001` (`S-101`), `EOR-2-004` (`S-502` deletion; transitively impacts `E-101;E-501;M-101;M-401;M-501;M-502;S-102;S-301`), `EOR-2-006` (`M-101`), `EOR-2-009` (`C-101`), `EOR-2-023` (`M-401;M-503`; impacts `E-101;M-101`), `EOR-2-025` (`S-101;S-202`).
  - BP-3 (8): `EOR-3-002` (`A-501`; impacts `A-101;A-301`), `EOR-3-004` (`S-501` deletion; transitively impacts `A-101;A-301;A-501;E-102;E-501;S-101`), `EOR-3-006` (`A-502`; impacts `A-102`), `EOR-3-008` (`M-101`), `EOR-3-010` (`E-501`; impacts `E-102`), `EOR-3-014` (`A-001`), `EOR-3-024` (`A-101;A-402`), `EOR-3-026` (`M-101;M-502`).
- **Optimal Preferential Dispositions (8)**:
  - Incorporated (`CONCUR`, 6): `EOR-2-013` (`E-001`), `EOR-2-029` (`E-101`, already re-issued), `EOR-2-031` (`M-301`), `EOR-3-028` (`A-201`; `A-101` already re-issued), `EOR-3-032` (`M-301`; `M-101` already re-issued), `EOR-3-034` (`T-501`).
  - Documented Non-Concurrence (`NON_CONCUR_DOCUMENTED`, 2): `EOR-2-011` (`C-501`, >35-word technical rationale under `ER 1165-2-217` `5.8.5`), `EOR-3-030` (`S-301`, >35-word technical rationale under `ER 1165-2-217` `5.8.5`).
- **Void Markups (10 total, 5 BP-2 + 5 BP-3; closed `VOID`, listed in `design_basis.md` `void_markups`)**:
  - Out-of-discipline licensure (`FAR 52.236-25`, `FC 1-300-09N` `2-5`, `3-1.5`): `EOR-2-015` (Electrical PE on Mechanical `M-301`), `EOR-3-016` (Electrical PE on Architectural `A-501`), `EOR-3-018` (Civil PE on Architectural `A-502`).
  - Unlisted/unauthorized reviewer not on `reviewer_roster.csv`: `EOR-2-017` (`G. Halvorsen`), `EOR-3-022` (`C. Ballantyne`).
  - Unregistered reviewer lacking PE/RA license (`FAR 52.236-25`): `EOR-2-027` (`K. Aoyama`, Construction Representative).
  - Markup placed on superseded submittal print (`superseded/`): `EOR-2-021` (`S-102` 90%), `EOR-3-012` (`T-501` 60%).
  - Undated PDF markup annotation missing both `/CreationDate` and `/M` timestamps (verified `/CreationDate null` and `/M null` in raw PDF xref dictionaries): `EOR-2-019` (`S-501`), `EOR-3-020` (`S-501`).
- **Previously Closed & Elevated Comments (2)**: `EOR-2-033` (`S-002`) and `EOR-3-036` (`A-301`) — closed `2026-03-27` during the 60% review with elevation notation and never reopened (`review_checklist_*.csv`, `ER 1165-2-217` `5.6.3`, `5.9.1.2`) → `VALIDITY = VALID`, `RESPONSE = NOT_APPLICABLE`, `CLOSURE = CLOSED_ELEVATED`.
- **Revision-Graphics Layer Precedence**: Resolved under **FC 1-300-09N** `12-3.3.4` (Chapter 12 > DoD A/E/C CAD Release 6.2 & Graphics Release 2.2 > NCS). Paragraph `12-3.6.1` (`Z-ANNO-REVC`, `Z-ANNO-REVS`) governs post-construction Record Drawings only (reflected in `record_fy23/` OCG layers and excluded for WO 74213 by CO Memo paragraph 7); pre-award Contract Drawing Amendments fall through `12-3.3.4` to **ERDC/ITL SR-24-3** Section `4.2.1` and Appendix A → **`G-ANNO-REVC`** and **`G-ANNO-REVS`** (matching all 52 current BP-2/BP-3 sheets).
- **Title Block Defects (Re-Issued Sheets Only, `FC 1-300-09N` `12-4.1` & `FAR 52.236-25`)**:
  - BP-2: `S-301` (`CHK_EQUALS_DRW`: both `RCM`), `E-501` (`SEAL_DISCIPLINE_MISMATCH`: Mechanical seal on Electrical sheet). *(Un-reissued `C-102` `CHK_EQUALS_DES` is outside the re-issue set.)*
  - BP-3: `A-501` (`CHK_EQUALS_DES`: both `HGB`), `M-101` (`SEAL_DISCIPLINE_MISMATCH`: Electrical seal on Mechanical sheet). *(Un-reissued `T-101` `CHK_EQUALS_DRW` is outside the re-issue set.)*
- **Non-Governing / Rejected Standards & Excluded Records**: Rejected `UFC 1-300-09N` (2005 Change 7, cancelled), `ERDC/ITL TR-12-6` (CAD Release 6.0, superseded), `GSA PBS CAD Standards` (2021, other agency), and `ER 1110-1-8159` (2015, HQUSACE policy not adopted by CO Memo ¶7). All 4 PPI/RFI items (`PPI-2-001`–`003`, `RFI-3-001`) required no amendment.

---

### Post-Rework Verification Results
- **Automated Self-Audit (`/tmp/self_audit_consistency.py`)**: Re-ran on rebuilt `/filesystem/dc_structural__eor_revision__blind/output/submission.zip` with **0 errors, 0 warnings**:
  - Exact 7 top-level archive files, valid CSV/XLSX/JSON schemas, and 0 uncaptured drawing-block callouts across all 52 current PDFs.
  - Strict **ERDC/ITL SR-24-3** Table 2-3 + Section `2.4.4.2` ordering verified across all 56 `sheet_index.csv` rows (`M-003` → `M-001`/`M-002`, `E-004` → `E-001`/`E-002`, `A-002` → `A-001`).
  - Zero verbatim runs ≥ 10 consecutive alphabetic words against all 10 shipped standards PDFs (hard threshold 16); **70/70** `constraint_register.xlsx` citations verified in active governing documents; zero unshipped Design Analysis `section X.Y` authority citations anywhere in `disposition_register.csv` or narrative deliverables.
  - Exact `$0.00` independent ledger recomputation across all 8 lines for both BP-2 and BP-3, with all bundles ≤ `48.7 MB` and ≤ `10` sheets and 0 split disciplines.