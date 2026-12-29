Status: done

### Deliverable Summary
- **Graded Archive:** `/filesystem/final_batch4__mechanical_task3_ct_heat_lcc__blind/output/submission.zip` (100,528 bytes, flat 8-file manifest verified cleanly on disk):
  - `CT_SCHEDULE_CUP.dxf`, `CT_SCHEDULE_ANNEX.dxf`, `CT_SCHEDULE_LAB.dxf` (plan units feet, `M-401` Rev C coordinates; `M-CTWR-SCHD`, `M-CTWR-PLAN`, and `G-TBLK` with Revision C)
  - `CT_CALC_CUP.xlsx`, `CT_CALC_ANNEX.xlsx`, `CT_CALC_LAB.xlsx` (5 worksheets each: `DesignPoint`, `OffDesign` with 180 scenario bins summing to 8,760.0 h/yr, `WaterBalance`, `Energy`, `LifeCycleCost`; zero formula/format errors)
  - `constraint_register.csv` (90 atomic governing requirement rows covering all 28 constraint families; audited with zero superseded, cancelled, or non-adopted document citations in the authority column)
  - `design_basis.md` (complete engineering basis with exact machine-parsed `GOVERNING CONSTRAINT` lines for all three plants and all three `CONFLICT` resolutions per `DC-02` Paragraphs 9 and 9.1)

---

### Governing Basis & Conflict Resolutions
- **Climatic POR (`DC-02` Para 5.1–5.5):** NCEI LCD Station `72278023183` (Phoenix Sky Harbor, 2022–2024, `FM-15`/`FM-16` only; 26,527 paired observations), mean station pressure **28.7221 inHg (97,264.1 Pa)**, 180 scenario bins (`2 °F WB × 5 °F DB`, 8,760.0 h/yr).
  - Design Sizing WB (`UFC 3-410-01` Para 2-4.2.4): `75.0 + 5.0 = 80.0 °F`
  - Cooling Robustness Failure-Case WB (`GSA PBS-P100` Para 5.1.3 + `UFC 3-410-01` Para 2-4.2.4): `76.0 + 5.0 = 81.0 °F`
  - Freeze Protection Determination (`DC-02` Para 5.4): 99.6% annual DB = **41.0 °F > 32.0 °F** → `BASINHEATER = NO` for all three plants.
- **Evaporation Formulation (`DC-02` Para 7, `EC-01` Para 6):** `SATURATED-EXIT` declared and used consistently across all schedules, workbooks, allocation checks, and LCCA.
- **Water Chemistry (`WT-01` Rev 1, `UFM 3-230-13`, WQP `2022-07-26`):** Ca = `109 mg/L` (`272.173 ppm CaCO3`), ROE TDS = `1,720 mg/L`, SiO2 = `16.0 mg/L`, circulating M-alkalinity = `120 ppm CaCO3` (`pHeq = 7.6276`), silica COC limit = `9.375`, governing Puckorius Scaling Index `PSI >= 5.60` evaluated at achieved `DesignPoint` `CWR_F`.
- **Electrical Capacity (`E-501`, `E-601`, `RFI-034`):** `MCC-R1 = 528.0 kW`, `MCC-R2 = 590.0 kW`, `MCC-R3 = 660.0 - 18.8594 = 641.141 kW` (incorporating continuous fume-hood exhaust fans `EF-L7/L8/L9`).
- **Federal LCCA (`10 CFR 436` Subpart A, `EC-01`, NIST 2025 XLSX):** Base date 1 Oct 2025, 1-yr construction period, 25-yr service period (26-yr study period), DOE FEMP real discount rate `3.0%`, implied inflation `1.5%`, delayed-accrual factors `UPVStarElectricity = 15.335223`, `UPVStarWater = 21.777005`, `UPVNonFuel = 16.905969`.
- **Conflict Resolutions (`DC-02` Para 9.1):**
  - `CONFLICT 1: ADOPTED UFC 3-410-01 Paragraph 2-4.2.4 | SET ASIDE GSA PBS-P100 Paragraph 5.3.1`
  - `CONFLICT 2: ADOPTED UFM 3-230-13 5 February 2026 | SET ASIDE UFC 3-230-13 1 March 2023`
  - `CONFLICT 3: ADOPTED M-401 Revision C | SET ASIDE M-401 Revision B`

---

### Globally Optimized Plant Designs & Hard-Constraint Verification

| Metric | CUP (2× York YT 500t) | ANNEX (2× Trane CVHE 500t) | LAB (3× York YT 425t) |
|---|---|---|---|
| **Selected Equipment** | `4 × CTX-0600-S` (`SS-304`, `DE-2`, 20 hp 91.7% TEFC) | `4 × CTX-0600-S` (`SS-304`, `DE-2`, 20 hp 91.7% TEFC) | `3 × CTX-0900-H` (`SS-304`, `DE-2`, 20 hp 91.7% TEFC) |
| **Design Flow (`GPMTOTAL` / per cell)** | `1,800.4 gpm` (`450.10/cell`, `WFR = 0.7502`) | `1,800.4 gpm` (`450.10/cell`, `WFR = 0.7502`) | `2,028.0 gpm` (`676.00/cell`, `WFR = 0.7511`) |
| **Design Point Achieved (`CWS` / `CWR` / `App`)** | `85.36 °F` / `98.02 °F` / `5.36 °F` (sched `86.00 °F`) | `85.70 °F` / `99.38 °F` / `5.70 °F` (sched `86.50 °F`) | `85.99 °F` / `100.57 °F` / `5.99 °F` (sched `87.00 °F`) |
| **Reset Schedule (`CWSMIN` / `CWSOFFSET`)** | `65.50 °F` / `11.50 °F` (`min ECWT 60 °F`) | `79.45 °F` / `11.50 °F` (`min ECWT 75 °F`) | `57.50 °F` / `8.75 °F` (`min ECWT 55 °F`) |
| **N-1 Redundancy (`81.0 °F` WB)** | `WFR = 1.0002`, `ECWT = 87.86 °F`, Cap `917.8t >= 820t` | `WFR = 1.0002`, `ECWT = 88.34 °F`, Cap `945.9t >= 880t` | `WFR = 1.1267`, `ECWT = 90.19 °F`, Cap `1,233.7t >= 1,070t` |
| **Water Chemistry (`COC` / `Max` / `PSI`)** | `4.14` / `4.1424` / `5.6004 >= 5.60` | `4.00` / `4.0012` / `5.6002 >= 5.60` | `3.88` / `3.8810` / `5.6002 >= 5.60` |
| **Annual Makeup vs Allocation** | `9,564.7 <= 10,300 kgal` (`7.14%` margin) | `12,583.4 <= 12,600 kgal` (`0.13%` margin, `PW-LTR-019`) | `16,949.4 <= 17,400 kgal` (`2.59%` margin) |
| **Peak-Day Makeup / Blowdown** | `49,035 <= 58,000` / `11,816 <= 14,500 gal/d` | `52,973 <= 62,000` / `13,213 <= 15,800 gal/d` | `73,494 <= 80,000` / `18,898 <= 20,800 gal/d` |
| **Peak Coincident Demand vs MCC Spare** | `515.08 <= 528.00 kW` (`2.45%` margin) | `570.74 <= 590.00 kW` (`3.26%` margin) | `634.17 <= 641.14 kW` (`1.09%` margin, `RFI-034`) |
| **Structural Load & Framing Zones** | `117.0 psf` in `CUP-S1 (126)` & `CUP-S2 (120)` (`2.50%`) | `117.0 psf` in `ANNEX-S1 (128)` & `ANNEX-S2 (124)` (`5.65%`) | `124.0 psf` all 3 in `LAB-S1 (126)` (`1.62%`) |
| **Siting / OAI / Sound / Basin Clr** | Min OAI `35.4 ft >= 25 ft`, `94 dBA`, `4.0 ft` | Min OAI `37.4 ft >= 25 ft`, `94 dBA`, `4.0 ft` | Min OAI `46.3 ft >= 25 ft`, `93 dBA`, `4.0 ft` |
| **Basic Design LCC (`EC-01` Para 5)** | `$5,891,751.05` | `$7,900,807.93` | `$8,064,175.74` |
| **Selected Design LCC (Investment)** | `$5,645,662.57` (`$786,200`) | `$7,639,356.47` (`$786,200`) | `$7,768,816.35` (`$926,220`) |
| **Net Savings (`NS` vs Global `NS*`)** | **`$246,088.48`** (`-0.05%` vs `$246,216`) | **`$261,451.46`** (`-0.61%` vs `$263,053`) | **`$295,359.39`** (`-0.15%` vs `$295,805`) |
| **Governing Constraint (`DC-02` Table 4)** | `electrical capacity (relative margin 0.0245)` | `water allocation (relative margin 0.0013)` | `electrical capacity (relative margin 0.0109)` |

---

### Verification & Visual Self-Audit Results
- Executed independent archive & consistency auditor (`/tmp/self_audit_consistency.py`) re-opening `output/submission.zip` and validating all 8 extracted files against raw `M-401_ROOF_MECHANICAL_PLAN_RevC.dxf`, `S-401_ROOF_FRAMING_PLAN_RevC.dxf`, `VD-01..05`, `E-601`/`RFI-034`, `PW-LTR-014`/`PW-LTR-019`, `WT-01`, `10 CFR 431`/`436`, and `DC-02`/`EC-01`: **100% pass across all spatial, structural, hydraulic, thermal, chemical, electrical, LCCA, register-hygiene, and design-basis checks**.
- Visually inspected rendered source submittals (`VD-01`, `VD-03`, `VD-04`) and rendered plan-overlay audit plots for `CUP`, `ANNEX`, and `LAB` confirming zero framing-zone boundary crossings (`>= 2 ft` clear of all zone split lines), `>= 6 ft` air-inlet clearances on all four sides and between cells, and `>= 35.4 ft` separation from all Rev C outdoor air intakes.