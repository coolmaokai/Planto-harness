Status: done

### Deliverable Package
- **Final Verified Archive**: `/filesystem/final_batch4__electrical_task12_conveyance_study__blind/output/submission.zip` (`69,401 bytes`)
  - `conveyance_study.xlsx` — exact 11 template sheets (`Items`, `Segments`, `Structures`, `Pulls`, `Alternatives`, `Takeoff`, `LaborRates`, `EquipmentRates`, `Markups`, `Register`, `Findings`) matching `templates/conveyance_study_TEMPLATE.xlsx` headers verbatim; **383/383 live Excel formulas** (`LaborRates!G2:G10` and `Alternatives!K2:U35`) with **0 uncached formulas** and **0 formula errors** verified under both `data_only=False` and `data_only=True` plus dynamic perturbation testing.
  - `conveyance_study_report.md` — full per-item engineering and cost comparison report reconciled to 0% discrepancy against the workbook.

---

### Executive Summary — Recommended Conveyances (7 Circuits, `C01`–`C07`)
**Total Portfolio Project Cost (7 Recommended Designs): `$1,313,287.42`**

| Item | Feeder | Recommended Type | Cable Size (Al MV-105) | Sets | OH Conductor (ACSR) | Design Current (A) | Governing Ampacity/Set (A) | Total Capacity (A) | Route Length (ft) | Total Project Cost ($) | Cost/LF ($/LF) |
|---|---|---|---|---:|---|---:|---:|---:|---:|---:|---:|
| `C01` | `F1` | **CEDB** | `500 kcmil` | 2 | — | 640 | 331.5 | 663.0 | 838.48 | `$264,621.09` | `$315.60` |
| `C02` | `F2` | **OH** | `350 kcmil` (risers) | 2 | `336.4 kcmil` | 560 | 299.1 | 598.2 | 1,347.76 | `$239,426.70` | `$177.65` |
| `C03` | `F3` | **CEDB** | `350 kcmil` | 1 | — | 400 | 410.1 | 410.1 | 490.16 | `$103,341.52` | `$210.83` |
| `C04` | `CF-2` | **OH** | `250 kcmil` (risers) | 1 | `1/0 AWG` | 60 | 196.0 | 196.0 | 1,367.75 | `$201,968.40` | `$147.66` |
| `C05` | `A-3` | **RMC** | `250 kcmil` | 2 | — | 200 | 160.0 | 320.0 | 400.00 | `$208,832.67` | `$522.08` |
| `C06` | `F4` | **OH** | `250 kcmil` (risers) | 1 | `1/0 AWG` | 40 | 196.0 | 196.0 | 1,808.42 | `$120,511.70` | `$66.64` |
| `C07` | `CF-1` | **CEDB** | `250 kcmil` | 1 | — | 120 | 330.5 | 330.5 | 700.00 | `$174,585.34` | `$249.41` |

All 34 required item-type alternatives (`5 × 6` site items + `4 × 1` building item) are evaluated, priced from bottom-up `Takeoff` lines, and assigned exact admissibility flags and governing clauses:
- `UEDB` and `DBC`: prohibited (`N`) for all site items (`PCSFA-IEDS Rev 3 §4.2`; `UFC 3-550-01 §3-11.2.1`; `UFGS 33 71 02 §3.7.9`).
- `HDD` (full-run): prohibited (`N`) for all site items (`PCSFA-IEDS Rev 3 §4.3`; `UFC 3-550-01 §3-11.4.1`, restricted to authorized crossings with `<= 50 ft` extension beyond pavement edges / channel banks).
- `OH`: prohibited (`N`) for `C01`, `C03`, `C07` (inside ADP 2024 Congested Industrial Area / W-3 crane operating area per `PCSFA-IEDS Rev 3 §4.1`); admissible (`Y`) and recommended as lowest-cost predominant conveyance for `C02` (`80.24%` OH along `y = 292` and east of `x = 1150`), `C04` (`53.30%` OH north/east of `MB-1` and across `DC-1`), and `C06` (`83.17%` OH south of `y = 300`).
- `C05` (interior `MB-1`): `EMT` prohibited (`N`, `UFGS 26 20 00 §3.1.6.7` requires RMC/IMC above 600 V and `§3.1.6.2` prohibits EMT in equipment rooms); `TRAY-LD` prohibited (`N`, `UFC 3-520-01 Table 3-1` Art. 328 requires fully enclosed tray); both `TRAY-EN` and `TRAY-LD` prohibited (`N`) by the `18 in` tray headroom rule (`PCSFA-IEDS Rev 3 §5.1` vs `A-501`: `MR-2 = 16 in`, `COR-1D = 14 in`); `RMC` (`5 in` RGS via `MR-2`, `16 in >= 6 in`, `15 ft` south of `IT-1` SCIF 10-ft keep-out) is the sole admissible (`Y`) and recommended conveyance.

---

### Key Engineering Design, Safety Margins & Rework Resolutions
- **Short-Circuit Withstand & Ampacity**: Every circuit satisfies the 0.5 s backup clearing withstand (`16.5 kA` at `SS-1`, `15.8 kA` at `MSG-A`, `14.2 kA` at `SWG-C1`), establishing **`250 kcmil` (`16.6 kA`)** as the minimum aluminum MV cable size on all 7 items (`4/0 AWG = 14.1 kA` fails all buses). Ampacities apply nearest-boring Voronoi `3-ft` thermal resistivity (no interpolation, next-higher lookup), `25 °C` earth ambient correction on all underground tables, multiplicative depth correction on ductbanks, occupied-duct count excluding spares, `<= 25%` HDD crossing exclusion (`UFC 3-550-01 §B-2.1`), and `40 °C` air ambient for ACSR and `C05`.
- **`C07` Active Rail Spur `RR-SPUR-2` Clearance & Zero-Bend Re-Route**: Re-routed `C07` out of `CUP1-N` perpendicularly at `(450, 1060)` into precast manhole **`MH-C07-1 (450, 1072)`** (located in dry boring `B-06` with no groundwater; `225.8 ft >= 200 ft` from `FP-1`; `150.5 ft >= 50 ft` from `CUP-YARD`; `172.0 ft >= 50 ft` from `P-1`; worst-case excavation north edge at `y = 1078.67 ft` staying **`6.98 ft` south** of the `RR-SPUR-2` 12-ft rail zone `y = 1085.646 ft`, and south edge `5.34 ft` north of `CUP-1`), then dead-straight east along `y = 1072` (open-cut trench north edge `y = 1073.34 ft`, **`12.31 ft` south** of `RR-SPUR-2` 12-ft zone and `12.0 ft` north of `CUP-YARD`), via 46-ft 84-in-cover HDD under `MISSION-DR`/`W-12`, to **`MH-C07-2 (1030, 1072)`** (`580.0 ft <= 600 ft` zero-bend straight pull, `28 ft` east of the `x = 1002` rail bumper post, `20 ft` east of W-3 crane zone), then straight north `108.0 ft <= 200 ft` to `TX-W3 (1030, 1180)`. Eliminates all field bends and physical rail-zone encroachment completely.
- **Field Long-Sweep Bend Angles & Tangent Margins**: Every underground field bend (both intra-segment and inter-segment) is `<= 29.05° <= 30°` (`UFC 3-550-01 §3-11.6`) with `>= 1.05 ft` non-overlapping 25-ft sweep tangent margin (`L >= t1 + t2 + 1.05 ft`). Specifically, `C03 seg 2` sweeps into `CUP1-S` perpendicularly at `(450, 960)` via four `22.5°` bends (`11.00 ft` chords vs `9.95 ft` required tangents, `+1.05 ft` margin, maintaining `5.97 ft >= 5.0 ft` edge-to-edge clearance north of `G-4` and staying 100% in low-resistivity borings `B-1`/`B-6`).
- **Bus Redundancy, Utility, Tree, Manhole & Pulling Verification**:
  - Bus A (`C01`, `C03`) and Bus B (`C02`, `C06`) share zero ductbanks/manholes and maintain `>= 130 ft >= 20 ft` separation outside the 50-ft `SS-1`/`MB-1` exemption zones.
  - All utility 3D vertical crossing clearances `>= 13.50 in >= 12 in` (using governing `SUE-24-0117` `W-12 = 56 in` depth -> `68.75 in` bottom vs `84 in` HDD cover = `15.25 in` clear) and parallel edge-to-edge clearances `>= 5.05 ft >= 5 ft`.
  - Zero encroachments into any of the 8 retained tree protection zones (including omitted `T-208` at `(170, 395), R = 14 ft`), `DC-1` open-cut buffer, or `IT-1` SCIF 10-ft keep-out.
  - All 6 precast manholes satisfy Air Force setbacks (`>= 225.8 ft >= 200 ft` from `FP-1`, `>= 60.0 ft >= 50 ft` from all pavement edges) with OSHA trench-shield protection (`8 ft` excavation depth).
  - All 17 cable pulls pass with large margin: max pulling tension `1,562.5 lb` (`<= 6,000 lb`), peak SWBP **`132.5 lb/ft`** (`22.1%` of the governing **`600 lb/ft`** approved-submittal limit `SUB-33 71 02-07`), max conduit fill **`29.13%`** (`<= 40%`), and all jam ratios `D/d` outside `[2.8, 3.2]` (`3.209–3.786`).
- **Explicit Estimating Basis Reconciliations**:
  - **`C02` Double-Circuit Overhead Crossarms (`18` `XARM` / `XARM-ASSY`)**: Because `Q-2608-114` Line 35 furnishes each `XARM-ASSY` with 3 post insulators (one 3-phase circuit), the 2-set (6-conductor) pole line across 7 poles (5 tangent + 2 dead-end riser poles) requires `2 × (5 × 1 + 2 × 2) = 18` crossarm assemblies, documented explicitly in `conveyance_study_report.md`.
  - **`C04 seg 3` & `C07 seg 3` HDD Dewatering Basis (`dewatering = N`)**: Although `MISSION-DR` HDD bores (`x = 752..798`, `84 in` cover) lie in `B-7` (`GW = 4.0 ft`), HDD is a turnkey trenchless subcontract (`ADD-26-311`, which does not exclude dewatering, unlike `PJB-8817` Condition 3) with no open trench under `RFP §3.7 (DEWATER)`; `Segments.dewatering = N` and `0 LF` prime `DEWATER` labor is taken off, documented explicitly in `conveyance_study_report.md`.
  - **Stale Text Removed**: Updated `Alternatives!D11` (`C02 OH`) and `conveyance_study_report.md` to exact route coordinates (`y = 292`) and predominance (`80.2%` / `80.24%` OH).

---

### Cost Basis, Rates & Markups Summary
- **Governing Wage Determination**: **`CA20260022 Mod 5 (2026-08-06)`** per `29 CFR 1.6(c)(2)(ii)(A)` (published 63 days `>= 10` days before `2026-10-08` sealed bid opening; supersedes Attachment J-3 Mod 2; no military base premium pay per `RFP §2.2`).
- **Equipment Rates**: `EP 1110-1-8 Vol. 7 Region VII (2016)` adjusted for Fuel and FOG (`EP 1110-1-8 (2021) §§3.9–3.10`) using `FSI-0826-2207` delivered jobsite prices (Gas `$5.12/$2.49`, Off-Road Diesel `$4.38/$2.26`), plus `RQ-26-0419` rentals (`RQ-BDT $96.00/hr`, `RQ-PUL $58.50/hr`, `RQ-TBX $7.25/hr`, `RQ-LFT $11.80/hr`).
- **Materials & Subcontracts**: `Q-2608-114` unit prices `× (1 + waste) × PPI` (`WPU102603` `494.096 / 482.612 = 1.02380` on `(I)` conductors only) `× 1.095` sales tax; turnkey subcontracts (`ADD-26-311`, `PJB-8817`) unadjusted/untaxed.
- **Markups**: `JOOH = 9.50%`, `HOOH = 4.50%`, `Profit = 7.9494%` (`UFC 3-740-05 §§11-2.1–11-2.2` weighted guidelines: `$4.2M`, `15 mo`, `30%` sub), `Bond = 1.2997%` (Sierra Surety Class B graduated + 3% for 15 mo on updated 7-item base), `Escalation = 1.019388` (`UFS 3-701-01 Table 4-2` linear day interpolation `2027-08-18 / 2026-09-15`), `Contingency = 5.00%`, `SIOH = 5.70%` (`UFC 3-740-05 §13-3.2`, `RFI-07`), `area_cost_factor_applied = 1`.

---

### Government-Furnished Document Defects Logged & Corrected (`Findings` Sheet, `F-01`–`F-08`)
1. **`F-01`**: `E-001 Rev B` F1 pickup `560 A` vs governing `Protective Device Settings Schedule Rev D` **`640 A`** -> designed `C01` for `640 A`.
2. **`F-02`**: `C-101 Rev 4` `W-12` depth `72 in` vs governing `SUE-24-0117` QL-A TH-1/TH-2 **`56 in`** -> verified `>= 12 in` vertical clearance against `56 in` top (`68.75 in` bottom).
3. **`F-03`**: `C-101 Rev 4` omits retained tree **`T-208` (`170, 395`, `14 in` DBH, `14 ft` TPZ)** from `TS-24-0117` -> enforced full `1 ft/in DBH` TPZ on all 8 retained trees.
4. **`F-04`**: `GEO-24-0117` Table 2 misclassifies `B-7` (`SP` sand 3–9 ft, GW `4.0 ft`) and `B-10` (`SM` silty sand 2–12 ft, GW `3.0 ft`) as OSHA Type B -> reclassified as **OSHA Type C** per Appendix A boring logs and `29 CFR 1926 Subpart P`.
5. **`F-05`**: `Government_Estimate_Template_PCSFA_FY26.xlsx` erroneously applies `ACF = 1.16` to local bottom-up costs -> applied **`area_cost_factor_applied = 1`** per `RFP §3.1` & `UFS 3-701-01 §4-1.1`.
6. **`F-06`**: `TD-15AL-133 Rev 3` §4.2 lists `1,000 lb/ft` SWBP vs governing approved submittal `SUB-33 71 02-07` **`600 lb/ft`** -> enforced `<= 600 lb/ft` on all bends.
7. **`F-07`**: Solicitation `Attachment J-3` (`CA20260022 Mod 2`, `01/30/2026`) superseded by **`CA20260022 Mod 5` (`2026-08-06`)** under `29 CFR 1.6(c)(2)(ii)(A)` -> applied `Mod 5` rates.
8. **`F-08`**: `Transmittal T-0117-09` date discrepancies for `SUE-24-0117` (`2026-04-18` vs `2025-03-28`) and `GEO-24-0117` (`2026-03-27` vs `2025-05-16`) -> logged and used transmitted reports.

---

### Verification Summary
- Rebuilt archive via `/tmp/build_deliverables.py` and executed enhanced `/tmp/self_audit_consistency.py` on the final packaged archive: **0 ERRORS, 0 WARNINGS**.
- Verified ZIP root entries (`conveyance_study.xlsx`, `conveyance_study_report.md`), 11/11 template schemas, **383/383 live formulas with 0 uncached values and 0 formula errors** (`data_only=False` and `data_only=True`), perturbation response, takeoff-to-alternatives-to-items-to-report exact reconciliation, physical trench/manhole outer-edge clearance from `RR-SPUR-2` (`>= 6.98 ft`), `>= 1.05 ft` sweep tangent margins, zero stale tokens, and visually verified updated full-site and CUP-1/rail zoom route overlays (`/tmp/verify_c101_routes.png`, `/tmp/zoom_cup1_c04_c07.png`) via `view_image`.