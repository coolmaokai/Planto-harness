Status: done

### Deliverable Summary
- **Supplemental Review Memo of Record (Rev v2):** `/filesystem/Bramwick_Commons_Screen_Memo.docx` (`165,150` bytes, 7 pages, Doc no. `IS-BRAM-2025-07-14`, dated `07/14/2025`, superseding `IS-BRAM-2025-06-25`, Rev `v1`, `06/25/2025`).
- **Source Integrity Preserved:** All pre-existing files in `/filesystem/` remain untouched; `/filesystem/Studies/Bramwick_Commons_Screening_Memo_v1.docx` SHA-256 verified unchanged (`927dec04f239e8375a33fd55a02f6c68a2ee0b749d5763461e86105e68e15b35`). No MCP records or external systems were mutated.

---

### Key Engineering Determinations (As of `07/14/2025`)

1. **Prior Memo Status (`IS-BRAM-2025-06-25`, Rev `v1`, `06/25/2025`):** **DOES NOT STAND — SUPERSEDED** under **SRP-3 Rev 3 §4 & §6** and **RA-2025-07-01 §3.9**. Seven specific defects in `v1` are documented and corrected:
   - Applied the prohibited overnight minimum load (`1.1 MW` = `1,100 kW` on `03/23/2025 at 03:45`, Excel Row `25460`, isolated overnight excursion `3,882 → 1,100 → 3,568 kW`) in direct violation of `SRP-3 Rev 3 §4`.
   - Misstated AMI interval cadence as `Sixty (60) minutes` (consistent with stale/non-authoritative Wiki.js page `#51` summary `60 min / 8,760 records`) rather than the actual `15-minute` cadence of `ALN-214_AMI_Interval_Load_Export.xlsx` (`35,040` intervals, `0` gaps).
   - Cited an invalid data window (`06/24/2024 – 06/24/2025`) instead of the most recent complete 12 calendar months on file (`07/01/2024 00:00 – 06/30/2025 23:45`).
   - Omitted mandatory evaluated interval count (`SRP-3 §6(c)`), omitted PXA application ID reconciliation (`SRP-3 §6(a)`), omitted Screens A, B, C, and E (`SRP-3 §3`, `§6(b)`), and erroneously flagged Screen D as `FAILED`.
   - **Mandatory SRP-3 §6 Filing Controls:** File `IS-BRAM-2025-07-14` (Rev `v2`) within **5 business days** — by **Monday, `07/21/2025`** (Tariff §12.4 business-day convention, zero intervening federal holidays); retain `v1` unaltered, flag it as `SUPERSEDED` with a cover cross-reference to `IS-BRAM-2025-07-14`, and clear `v1`'s erroneous Screen-D failed-screen flag.

2. **Ordered Five-Screen Results (`SRP-3 Rev 3 §3` & `§6(b)`):**
   - **Screen A (Aggregate DER Penetration on ALN-214):** **INCONCLUSIVE** — Active Queue (`380` rows) and SIS Backlog show `0` entries on `ALN-214` (Bramwick absent); On-Hold Queue (`140` rows) and Existing DER Register (`21` ≥500 kW rows) lack `Feeder` columns (and Existing DER Register excludes sub-500 kW systems; Row 23 `950 Larkspur Avenue / 550 kW` is an unverified street-name match only); `DIS-01 Rev 4` states no numerical penetration threshold; Bramwick's application package and `CEL-2025-Q2` verification are absent; `HCM-2024-Q2` (`4.9 MW`, `05/15/2024`) is overdue for quarterly refresh and non-substitutable.
   - **Screen B (Voltage Regulation & Flicker):** **INCONCLUSIVE** — `HCM-2024-Q2` Row 29 references a `12/2023` planning study for `ALN-214` (within 24 months), but the study file and ALN-214 conductor/transformer impedances are absent from `/filesystem/Planning/`.
   - **Screen C (Short-Circuit Contribution — 87.5% Interrupting / DPS-07 Coordination):** **INCONCLUSIVE** — Bramwick's application, SLD, inverter fault datasheets, and `CEL-2025-Q2` listing check (`§5(d)–(e)`) and ALN-214 protective device interrupting ratings / `DPS-07 Rev 2 §5` coordination settings (`§5(b)`) are absent.
   - **Screen D (100%-of-Minimum-Load Screen for Solar — `SRP-3 §4`):** **PASS** (reverses `v1`).
     - Authoritative source: `/filesystem/Studies/ALN-214_AMI_Interval_Load_Export.xlsx` (`35,040` continuous 15-min intervals, `2024-07-01 00:00` to `2025-06-30 23:45`, `0` gaps, `0` non-numeric values).
     - Primary daytime window `[10:00, 16:00)`: **`8,760` intervals** evaluated (`365 × 24`), **`0` intervals excluded** (no ALN-214 outage/switching log on file). Inclusive boundary sensitivity `[10:00, 16:00]`: **`9,125` intervals** (`365 × 25`), identical minimum.
     - Governing daytime minimum: **`2,400 kW` (`2.400 MW`)** on **`02/12/2025 at 11:30`** (Row `21747`; single-interval excursion `3,575 → 2,400 → 3,689 kW`, conservatively retained unexcluded).
     - Screen D comparison: **`1,800 kW` (`1.800 MW`) ≤ `2,400 kW` (`2.400 MW`)** → **`75.00%`** utilization (**`+600 kW` / `+0.600 MW`** headroom) → **PASS**.
     - Outlier-exclusion sensitivity: If `02/12/2025 11:30` is later verified by Distribution Operations as a switching/outage event, next-lowest daytime load is **`2,418 kW` (`2.418 MW`)** on **`01/25/2025 at 10:00`** (Row `20013`), followed by `2,433 kW` on `01/26/2025 at 10:00` (Row `20109`) → **`74.44%`** utilization (**`+618 kW`** headroom) → **PASS**.
   - **Screen E (Reverse Power Flow at Larkspur Ridge Substation):** **INCONCLUSIVE** — No Larkspur Ridge Substation transformer certified reverse-power capability rating, no verification of installed reverse-power protective settings, and unverified aggregate existing DER on `ALN-214`.

3. **Procedural Disposition Call (`SRP-3 Rev 3 §2`, `§3`, `§6(d)`):**
   - **Explicit Call:** **`ADVANCE TO STUDY AGREEMENT`** — strictly under **`SRP-3 Rev 3 §2`** (mandatory inconclusive-record rule) and **`DIR-2025-0627` / `RA-2025-07-01 §5`** (tariff-defensible paper record rule) because Screens A, B, C, and E are INCONCLUSIVE — and **explicitly NOT** because of Screen D (which PASSED and is excluded from Study Agreement technical scope).
   - **Alternatives Explicitly Addressed:** `Advance without study agreement` is **rejected** (`SRP-3 §2` & `§3` require passing all five screens on paper); `Return to applicant with specified deficiency` is **not** the primary disposition because the predominant gaps are utility-side records (with an explicit `Tariff §12.3` caveat if Step 1 reveals applicant-side non-submission).
   - **Mandatory Step 1 Pre-Transmittal Gate:** Hold outward transmittal until Interconnection Studies files `IS-BRAM-2025-07-14` / flags `v1` as superseded (by `07/21/2025`), reconciles Bramwick's missing PXA ID and ICQ queue entry (`G-1`), and retrieves the remaining missing `SRP-3 §5(b)–(e)` records (`G-2` through `G-6`). If and only if all four remaining screens (A, B, C, E) are subsequently documented as PASS on paper, a further superseding memo (`Rev v3`) may re-disposition to `Advance without study agreement`.

4. **Downstream Category 3 Requirements (`DIS-01 Rev 4`, `DPS-07 Rev 2`, `TCS-02`):**
   - At `1.8 MW` (`Medium-scale 1–5 MW`, **Category 3**, Pure Generation feeder `ALN-214`), both `DIS-01 Rev 4 Table 5-1` and `DPS-07 Rev 2 §4.2` require a utility-owned **POI recloser** (**no standards conflict**; no `ERP-9` Form `ER-11` referral needed), dedicated protection and anti-islanding relay scheme, lockable visible-break disconnect, bidirectional revenue meter, and `TCS-02` utility-owned **RTU + live SCADA telemetry to SOC** as a condition precedent to PTO (noting ~8-month approved-supplier lead time per `SCADA-EQP-2025-06`).

---

### Verification Performed
- **Automated Consistency & Non-Fabrication Audit (`/tmp/self_audit_consistency.py`):** Passed 100% (`0` errors) — independently recomputed all 35,040 AMI rows and all 12 monthly statistics directly from `ALN-214_AMI_Interval_Load_Export.xlsx`, verified exact match of every numerical figure in `/filesystem/Bramwick_Commons_Screen_Memo.docx`, confirmed zero fabricated PXA identifiers (`[]`), confirmed zero active reliance on superseded standards (`SRP-3 Rev 2`, `DIS-01 Rev 3`, `DPS-07 Rev 1`, `CEL-2024-Q4`), confirmed strict Screen A→E ordering, and verified `v1` file SHA-256 unchanged.
- **Visual Ground-Truthing (`LibreOffice` → `pdftoppm` 150 DPI → `view_image`):** Inspected all 7 rendered pages of `/filesystem/Bramwick_Commons_Screen_Memo.docx` (and embedded Figure 4-1 chart) confirming crisp Alleniom Utilities typography, zero clipped/wrapped status cells, zero overlapping chart labels, zero orphan headings, and an intact atomic signature/filing block on Page 7.