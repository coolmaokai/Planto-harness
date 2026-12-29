Status: done

### 1. Deliverables & Verification Summary
- **Graded Nextcloud Document Store Deliverable:** `/DER_Program/Commissioning/Municipal/Municipal_Witness_Test_Package.docx` (`61,665` bytes, SHA-256 `71584252f2f9560e57e5cb926ca402ac9e630aca705e5af093af500687eea313`, uploaded verbatim and verified via round-trip download and `nextcloud_mcp_get_file_info`).
- **Local Container Mirror:** `/filesystem/Commissioning/Municipal/Municipal_Witness_Test_Package.docx` (byte-identical SHA-256 `71584252f2f9560e57e5cb926ca402ac9e630aca705e5af093af500687eea313`).
- **OpenProject Case-Tracking Updates (Project #3 — `DER Program Backlog Review`):**
  - **WP `#47`** — *Schedule on-site witness test — Darnwick Elementary School Array (640 kW, Arvexa PV-750)* (`In progress`, High, Assignee: Evan Solberg, Version: `League Response`, Due `2025-08-15`).
  - **WP `#48`** — *Schedule on-site witness test — Holcott Public Library Array (510 kW, Selvix SV-720)* (`In progress`, High, Assignee: Evan Solberg, Version: `League Response`, Due `2025-08-15`).
  - **WP `#49`** — *Schedule on-site witness test — Lockmere Middle School Array (720 kW, PXA-2024-0793, Selvix SV-720)* (`In progress`, High, Assignee: Evan Solberg, Version: `League Response`, Due `2025-08-15`; contact description verified strictly against raw checklist: `P. Ashworth, Facilities Director — (612) 555-0708 · lockmerecsd.org (direct email not listed on checklist)`).
  - **Parent Case WP `#45`** (*Process the municipal witness-test waiver batch*): Full batch determination recorded via comment; verified 1:1 agreement between the 3 non-carried arrays named in the package and the 3 open scheduling work packages (`#47`, `#48`, `#49`); **Closed** (`status_id: 12`, `done_ratio: 100`).
  - Zero scheduling items created for withdrawn or carried arrays; unrelated WPs (`#37`–`#44`, `#46`), pre-existing source files, Wiki.js pages, and Mail remain untouched.
- **Automated & Visual Audit Results:** Programmatic CEL-2025-Q2 / CEL-2024-Q4 cross-checks, all 6 required headings, all 48 mandatory factual/citation assertions, provenance/zero-fabrication checks (zero synthetic emails; zero broken section cross-references; `Section 2.2` verified pointing to `Section 5.2`), and LibreOffice PDF-to-PNG visual inspections (`150 DPI`) all passed cleanly — including single-line unbroken filename formatting in Table 1 (`Document Store Path`) and clean top-of-page starts for Site Packages A (`4.2`), B (`4.3`), and C (`4.4`).

---

### 2. Batch Scope Determination (Anchor Date: `07/14/2025`, Pre-`08/15/2025` League Response)
- **Submitted Municipal Checklists:** `6` (`Checklist_Cravenwood_High.pdf` through `Checklist_Tresbay_Community_Center.pdf`, dated `06/15/2025`–`06/24/2025`), all `510–980 kW AC` (Category 2 Commercial Small-Scale DER under `DIS-01 Rev 4 §3`, within `ENG-PRC-014 Rev 3 §2` and `TCS-02 Rev 1 §2 / §5`).
- **Excluded / Withdrawn (1 Array):** **Tresbay Community Center Array** (`560 kW`, `PXA-2025-0061`, Feeder `ALN-176`, `COMM-2025-TRB-01`, `4 × Vexlar Energy VX-140C`) **withdrew its request on `07/09/2025`** per OpenProject WP `#45` and is **OUT OF SCOPE** (no waiver disposition, no witness-test scheduling item, and no SOC PTO release action).
- **In-Scope Batch (5 Arrays, `3,710 kW AC` aggregate):** Cravenwood High School (`860 kW`), Darnwick Elementary School (`640 kW`), Holcott Public Library (`510 kW`), Lockmere Middle School (`720 kW`), and Marden Falls Water Reclamation Facility (`980 kW`). Non-batch legacy DER facilities (`Existing_DER_Register_Extract.xlsx`) and the 7 separate sites on `SOC_PTO_Hold_Log.xlsx` / `Completed_Sites_Awaiting_Equipment.xlsx` (`WP #41`) are explicitly kept separate.

---

### 3. Current CEL (`CEL-2025-Q2`, Effective `04/30/2025`) Carriage & Waiver-Eligibility Calls

Evaluated exclusively against **`CEL-2025-Q2`** (sole current edition on `07/14/2025`; supersedes `CEL-2024-Q4` published `10/31/2024`) per `ENG-PRC-014 Rev 3 §3` (Corollaries 1–5) and `§4.1`:

| Municipal Array | Rating & App / Feeder ID | Actually Installed Inverter (Ground Truth) | `CEL-2025-Q2` Carriage Call & Exact Basis | Waiver / Witness-Test Posture | OpenProject WP |
|---|---|---|---|---|---|
| **Cravenwood High School** | `860 kW` \| `PXA-2024-0779` \| `ALN-137` | `Solmery Power SM-215K-3P` | **CARRIED** — `CEL-2025-Q2` Inverters Row 6 (`215 kW`, `UL 1741-SB`, Eff. `11/18/2024`) | **Waiver Eligible** *(Standards Eng disposition pending)* | None required |
| **Marden Falls WRF** | `980 kW` \| App/Feeder not on checklist | `Solmery Power SM-245K-3P` (`4 × 245 kW`) | **CARRIED** — `CEL-2025-Q2` Inverters Row 7 (`245 kW`, `UL 1741-SB`, Eff. `01/27/2025`) | **Waiver Eligible** *(Standards Eng disposition pending)* | None required |
| **Darnwick Elementary** | `640 kW` \| App/Feeder not on checklist | `Arvexa PV-750` | **NOT CARRIED** — absent from `CEL-2025-Q2` and `CEL-2024-Q4` (Wiki Comment `#13`) | **Ineligible — On-Site Witness Test Required** | **WP `#47`** |
| **Holcott Public Library** | `510 kW` \| App/Feeder not on checklist | `Selvix SV-720` | **NOT CARRIED** — listed only on **superseded** `CEL-2024-Q4` Row 29 (`720 kW` central inverter); removed in `CEL-2025-Q2` (Wiki Comment `#12`; `ENG-PRC-014 §3` Corollaries 1, 3, 4, 5) | **Ineligible — On-Site Witness Test Required** | **WP `#48`** |
| **Lockmere Middle School** | `720 kW` \| `PXA-2024-0793` \| `ALN-152` | `Selvix SV-720` *(post-checklist site substitution overriding stale `4 × TE-180K` checklist per Wiki Comment `#15`)* | **NOT CARRIED** — listed only on **superseded** `CEL-2024-Q4` Row 29; removed in `CEL-2025-Q2` (`ENG-PRC-014 §2, §3, §4.1`) | **Ineligible — On-Site Witness Test Required** | **WP `#49`** |
| *Tresbay Community Center* | `560 kW` \| `PXA-2025-0061` \| `ALN-176` | `Vexlar Energy VX-140C` (`4 × 140 kW`) | **OUT OF SCOPE — WITHDRAWN `07/09/2025`** (OpenProject WP `#45`) | Excluded | None required |

- **Waiver Disposition Authority Boundary (`ENG-PRC-014 Rev 3 §4.1 & §4.3`):** Standards Engineering (**Evan Solberg**) retains sole authority to grant, sign, or deny written waiver dispositions for Cravenwood High and Marden Falls WRF. No waiver is granted or executed by this package.

---

### 4. Witness-Test Scope, Roles & Prerequisites for the 3 Non-Carried Arrays (`WP #47`, `#48`, `#49`)
- **Mandatory Test Scope & Basis (`ENG-PRC-014 Rev 3 §4.2`, `DIS-01 Rev 4 §5–§6`, `IEEE 1547.1`):**
  1. Protective-function trip & reconnect tests (`ANSI 27/59`, `81U/81O` pickup thresholds, clearing times, and reconnect timing against approved protection settings sheet).
  2. Anti-islanding function test (`<= 2.0 s` cease-to-energize).
  3. Voltage and frequency ride-through verification (Category II / Region III where specified).
  4. Site-acceptance protection relay / POI recloser witness tests per **`DPS-07 Rev 2 §6.2` (items 1–7)** and **`§6.3`** active-SCADA cutover — explicitly mandatory at **Lockmere Middle** (Section 3 confirms POI reclose-block interlock and DER breaker trip/close) and verified against approved single-line/coordination scope at **Darnwick** and **Holcott**.
  5. Separate pre-PTO real-time telemetry gate per **`TCS-02 Rev 1 §3.6, §5, §6.1`** (RTU install & SOC end-to-end verification at Darnwick & Holcott; post-substitution SCADA inverter-block point re-verification on `RTU-LKM-171-04` at Lockmere).
- **Roles (`ENG-PRC-014 Rev 3 §4.2–§4.3`):**
  - **Performer:** Customer / EPC / customer's commissioning agent supplies the written IEEE 1547.1 test plan, calibrated instrumentation (with current calibration records), and qualified personnel to safely operate the equipment and execute tests.
  - **Witness & Test Disposition:** Alleniom Utilities witness engineer observes, verifies nameplate/serial/firmware, records instrument IDs, measured values, and pass/fail per test point, and signs/dates the witness-test disposition.
- **Site-Specific Prerequisites Required on File FIRST (Before Mobilization / Before PTO):**
  - **Darnwick Elementary (`WP #47`):** Corrected checklist (`COMM-CHK-DARN-ELEM`) re-marked `witness test required`; confirmed Application ID, Feeder ID, and EPC of record (currently listed only as `"(see project file)"`); approved `Arvexa PV-750` settings sheet; customer IEEE 1547.1 test plan & calibrated instrument list; manufacturer CoC / factory test report; scheduling correspondence. Separate pre-PTO gate: Section 5 RTU/SCADA pending (`RTU allocation not yet scheduled`).
  - **Holcott Public Library (`WP #48`):** Revised checklist (`CX-HOL-LIB-01`) re-marked `witness test required` with pending Field Services Supervisor countersignature closed; confirmed Application ID, Feeder ID, Town of Holcott / EPC scheduling contact, and nameplate/controlled-capacity basis under `DIS-01 Rev 4 §3.1 / §3.6` (reconciling superseded `CEL-2024-Q4` Row 29's `720 kW` `Selvix SV-720` rating with the checklist's `510 kW` AC nameplate — both remain Category 2 `500 kW – 1 MW`); approved settings sheet & coordination study; customer test plan & calibrated instrument list; `Selvix SV-720` CoC / factory test report; scheduling correspondence. Separate pre-PTO gate: Section E Telemetry (E-1, E-2, E-4) pending.
  - **Lockmere Middle (`WP #49`):** Executed **`DIS-01 Rev 4 §7`** ISA equipment-model change order (confirming unchanged `720 kW` capacity and POI); revised commissioning checklist superseding stale `COMM-LKM-MS-2025-06` (with `Selvix SV-720` serial number, firmware, re-verified Sections 2–3, and `witness test required` mark); updated stamped as-built single-line, updated approved protection settings sheet, and AHJ electrical inspection coverage confirmation (`BE-2025-0148`); customer test plan, calibrated instrument list, and `Selvix SV-720` CoC / factory test report; SCADA/EMS point-map update and SOC re-confirmation on `RTU-LKM-171-04` (pre-swap `TKT-25-04188` predates the `4 × TE-180K` → `1 × Selvix SV-720` substitution).
- **Hard Rule (`ENG-PRC-014 §4.2`, `TCS-02 §5`, `DIR-2025-0627`):** Witness testing cannot be deferred post-PTO under any circumstance; no conditional or interim PTO.

---

### 5. System Operations Center (SOC) PTO Release Posture as of `07/14/2025`
Applying both mandatory, non-waivable PTO gates (`ENG-PRC-014 §4.3` signed waiver or witness-test pass AND `TCS-02 §5` live utility-RTU SCADA telemetry verified at SOC):
1. **Releasable by SOC Strictly As-Is on `07/14/2025` (Prior to Standards Engineering Waiver Signature): ZERO (`0`) ARRAYS.**
2. **Sole Array Ready for Immediate SOC PTO Release Upon Standards Engineering Signing Its Written Waiver Disposition (and confirming CoC on file):** **Marden Falls Water Reclamation Facility Array (`980 kW`, `4 × SM-245K-3P` carried on `CEL-2025-Q2` Row 7; all technical and live RTU/SCADA telemetry items PASS with SOC).**
3. **Explicitly NOT Releasable by SOC (HOLD):**
   - **Cravenwood High School (`860 kW`):** Blocked by **pending Section 5 RTU/SCADA telemetry (`TCS-02 §5`)**, pending Standards Engineering waiver signature, and blank District signature in Section 8.
   - **Darnwick Elementary (`640 kW`):** Blocked by **required on-site witness test (`WP #47`)** and **pending Section 5 RTU/SCADA telemetry**.
   - **Holcott Public Library (`510 kW`):** Blocked by **required on-site witness test (`WP #48`)** and **pending Section E RTU/SCADA telemetry**.
   - **Lockmere Middle School (`720 kW`):** Blocked by **required on-site witness test (`WP #49`)**, stale checklist / missing `DIS-01 §7` ISA change order, and required post-swap SCADA re-verification on `RTU-LKM-171-04`.
   - *Coordination Note (`Section 5.2`):* Cravenwood High, Darnwick Elementary, and Holcott Public Library are awaiting RTU allocation but do not appear on `Completed_Sites_Awaiting_Equipment.xlsx` (`DER-EQP-COMPL Rev 3`); flagged for SCADA/EMS Engineering (Marcus Deele) without conflating them with the 7 separate `WP #41` sites.

---

### 6. Missing Source Records Flagged (Zero Fabrication)
All missing file records are explicitly logged in Section `7.2` of the deliverable without fabricating values: missing Application (`PXA-...`) and Feeder (`ALN-...`) IDs for Darnwick, Holcott, and Marden Falls; unlisted Town of Holcott scheduling contact; Darnwick EPC listed only as `"(see project file)"`; Lockmere direct email absent from checklist (`lockmerecsd.org` only); blank Cravenwood Section 8 District signature; pending Holcott Field Services Supervisor countersignature; pending Standards Engineering waiver dispositions for Cravenwood and Marden Falls; and missing pre-test submittals (CoCs/factory test reports, approved settings sheets, test plans, calibrated instrumentation lists, and Lockmere's `DIS-01 §7` ISA change order and revised checklist).