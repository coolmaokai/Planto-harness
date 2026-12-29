Status: done

# Tull Creek Data Hall — PCW Cleaning, Flushing, and Passivation Method of Procedure (MOP) Delivery Summary

## 1. Deliverable Package & Verification Status
The complete, verified engineering submission has been packaged at:
- **`/filesystem/final_batch4__mechanical_task5_pcw_flush_mop__blind/output/submission.zip`** (`94,751 bytes` uncompressed across 7 exact root files):
  1. `flush_plan.csv` — Multi-stage hydraulics, circuit/system volumes, water draw, effluent routing, equipment protection, and turnover method (`RETAIN_AND_TOP_UP`) for circuits `C1–C8`.
  2. `chemistry_plan.csv` — Metallurgy-matched cleaner (`CL-100` / `CL-210`), polyacrylate dispersant (`PD-45`), and polysilicate / polysilicate-azole (`PS-330` + `TA-90` on wetted Cu) dosing on system volume $V_s$, whole-package per-row rounding, pH target bands, and hold durations.
  3. `acceptance_matrix.csv` — 160-row circuit-by-circuit acceptance matrix covering all four mandatory gates (`RINSE`, `PASSIVATION`, `DISCHARGE`, `TURNOVER`) with exact per-circuit document/clause provenance.
  4. `schedule.csv` — Resource-leveled activity schedule with exact predecessor links, occupied-time stage durations, skid/crew assignments, and per-activity water draws.
  5. `resources.json` — Complete skid assignments, daily construction water & `SF-1` (`SV-2`) softener breakdown, sanitary sewer & tanker haul profile, temporary panel power check, crew shift allocation, chemical procurement lead-time schedule, and itemized programme cost reconciliation.
  6. `constraint_register.csv` — 98 atomic governing constraint rows (one document and one clause per row) with **zero** citations to superseded, cancelled, non-adopted, or out-of-scope documents (`UFC 3-240-13FN`, `M-PID-103 Rev A`, `SW-03 Rev A`, `40 CFR 122`, `22 11 23`, `VD-08`, `RFI-009`, `task.md`).
  7. `MOP.md` — Complete Method of Procedure, design basis, five-constraint governing margin matrix (`GOVERNING CONSTRAINT C1..C8` exact lines), conflict/defect resolutions, excluded lump-sum mobilisation scope (`23 25 16 cl.3.10 f`), `CX-03` protocol, and `29 CFR 1910.1200` / `VD-07` HazCom & safety procedures.

---

## 2. Resolution of All PMD Round 1 Rework Findings
Every finding raised in Independent PMD Blind Audit Round 1 has been resolved across all seven deliverables and independently re-verified:

1. **Circuit `C5` Flushing Head & Velocity Margin (`[SAFETY MARGIN]`)**:
   - Upgraded `C5` (`INITIAL_FLUSH`, `CHEM_CLEAN`, `DRAIN_RINSE`, `PASSIVATE`) from `1 x FS-600-A` (`478 gpm`, `D/C = 0.9707`) to **parallel `FS-600-A+FS-600-B` at `Q = 500.0 gpm`**.
   - Achieves `v = 4.200 ft/s` on 3-leg governing line `4033` (**`+5.0%` velocity buffer** over `4.00 ft/s`), `H_req = 91.65 ft w.c.` vs `H_avail = 167.33 ft w.c.` (**`D/C = 0.5477`**, **`45.23%` head margin**), `60 kW <= 90 kW` on `TP-L3-S` (`33.3%` power margin), and `20 ft x 6 ft` side-by-side footprint inside the `26 ft x 18 ft` `L3-S` pad (`C-101 Rev B`).
   - Updated `flush_plan.csv`, `schedule.csv`, `resources.json`, `MOP.md`, and `constraint_register.csv` (`CR-10` and `CR-50` now explicitly bind `C2, C3, C5`).
   - Across **all 8 circuits and all pumping stages**, worst-case pump head utilization is now **`D/C = 0.8307`** (`C6` flushing, **`16.93%` head margin**, well inside `D/C <= 0.90`).

2. **Base-Building Softener `SF-1` (`SV-2`) Mixing Model & Regeneration Margin (`[SAFETY MARGIN / DESIGN CONSISTENCY]`)**:
   - Enforced **`<= 4,700 gal/day`** (`SF-1 D/C <= 0.900`, `>= 10.0%` buffer against the `5,225 gal/day` [`88,000 grains/day`] overnight capacity) on every active softening day, with **zero `SV-2` draw on Day 6** (utility main isolation).
   - **`C1` (`V_s = V_f = 32,983.4 gal`)**: Two consecutive overnight `SF-1` regenerations on **Day 9 (`4,600 gal`, `D/C = 0.880`, pre-staged in portable holding tank)** and **Day 10 (`4,600 gal`, `D/C = 0.880`)** supply **`9,200 gal`** of softened water (`< 20 mg/L CaCO3`) to `C1`'s final rinse (`A-C1-DR3`), yielding **`245.44 mg/L < 250 mg/L`** even under the conservative `23 25 16 cl.3.6` exponential mixing model (`eta = 0.62`: $20 + 268 e^{-0.62 \times 9200 / 32983.4}$) and **`213.25 mg/L`** under plug-flow displacement.
   - **`C8` (`V_s = V_f = 5,790.8 gal`)**: **`4,500 gal`** drawn on **Day 12 (`D/C = 0.861`)** into `C8`'s final rinse (`A-C8-DR`), yielding **`185.55 mg/L < 250 mg/L`** under `eta = 0.62` exponential mixing (`79.73 mg/L` plug-flow).
   - **`FINAL_FILL` (`C2–C7`) re-paired across Days 27–29**: Day 27 `C1+C2+C3` = **`4,700 gal`** (`D/C = 0.900`), Day 28 `C5+C7+C8` = **`4,530 gal`** (`D/C = 0.867`), Day 29 `C4+C6` = **`4,030 gal`** (`D/C = 0.771`), reducing standing hardness in `C2–C7` to **`201.3–220.0 mg/L < 250 mg/L`**.

3. **Daily Construction Water Utilization Level-Loaded to `D/C <= 0.9114` (`[SAFETY MARGIN]`)**:
   - Rebalanced `C1 DRAIN_RINSE` splits (`0.93 / 0.84 / 0.98 h`), shifted `C6 INITIAL_FLUSH` to Day 7 and `C2 DRAIN_RINSE` part 1 (`0.35 h`) to Day 12, and sequenced `C5` (`2 x FS-600`) across Days 10–11 while keeping crew shifts unchanged at **23 shifts** and `FS-1200-A` strictly at **4 calendar days** (Days 7–10).
   - Peak daily water draw across the entire 30-day programme dropped from `89,274 gal` (`D/C = 0.970`) to **`83,845.6 gal / 92,000 gal`** on Day 10 (**`D/C = 0.9114`**, **`8.86%` headroom**, every active day `<= 91.14%` of hard cap):
     - Day 5: `20,922.1 gal` (`D/C = 0.2274`) | Day 6: `0 gal` (isolation avoided) | Day 7: `81,373.3 gal` (`0.8845`) | Day 8: `83,823.5 gal` (`0.9111`) | Day 9: `82,898.4 gal` (`0.9011`) | Day 10: `83,845.6 gal` (`0.9114`) | Day 11: `83,430.7 gal` (`0.9069`) | Day 12: `82,537.2 gal` (`0.8971`) | Day 13: `75,168.5 gal` (`0.8170`) | Days 27–29: `4,700 / 4,530 / 4,030 gal`.

4. **Strict Per-Circuit `acceptance_matrix.csv` Provenance & `MOP.md` Sewer-Total Consistency (`[PROVENANCE / CONSISTENCY]`)**:
   - In `acceptance_matrix.csv`: `VD-04` is cited **exclusively** on `C6` (wetted 6061-T6 Al); `UFC 3-230-13 5-7.3.1, 5-7.3.2` and `RFI-022` are cited **exclusively** on `C8` (hot-dip galvanized); `UFC 3-230-13 Table 5-14` is cited **exclusively** on copper circuits `C4–C7` (non-Cu circuits `C1, C2, C3, C8` cite `Table 5-15` only).
   - In `MOP.md`: Section 1, Section 3.2, and `resources.json` all dynamically report the identical sanitary sewer total **`496,284.12 gal`** (`<= 500,000 gal` `SW-03 Rev B` cap, `0.743%` margin), with zero legacy `496,283.6 gal` discrepancies.

---

## 3. Programme Cost, Mass Balance, Milestones & Key Technical Parameters

### 3.1 Optimized Total Programme Cost (`23 25 16 cl.3.10`) — **$49,869.87**
| Cost Component | Basis / Utilisation | Cost (USD) |
|---|---|---:|
| **Commissioning Crews** | **23 shifts** (`CREW-1`: 12, `CREW-2`: 11; max 2 concurrent) @ `$820/shift` | **$18,860.00** |
| **Flush Skid Rental** | **18 unit-days**: `FS-1200-A` 4d (Days 7–10, `$3,160`); `FS-600-A` 10d (Days 7–13, 27–29, `$4,300`); `FS-600-B` 4d (Days 10–13, `$1,720`) | **$9,180.00** |
| **Sanitary Sewer & Tanker Haul** | `496,284.12 gal` sewer @ `$9.40/kgal` (`$4,665.07`) + `26,466.33 gal` haul (`C4–C8 CHEM_CLEAN`) @ `$168.00/kgal` (`$4,446.34`) | **$9,111.41** |
| **Water Treatment Chemicals** | Whole-package per-row rounding (`VD-06 Rev B`): `CL-100`, `CL-210`, `PD-45`, `PS-330`, `TA-90` (`NB-700` & `SA-100` excluded) | **$7,062.00** |
| **Construction Water** | `468,182.13 gal` metered @ `$6.20/kgal` + `139,077.25 gal` trucked @ `$19.80/kgal` (avg `$9.3147/kgal`) | **$5,656.46** |
| **TOTAL PROGRAMME COST** | All 8 circuits (`C1–C8`), `23 25 16 cl.3.10` | **$49,869.87** |

### 3.2 Global Water Mass Balance (`23 25 16 cl.3.9`) & Cascade
- **Total Water Draw**: `607,259.38 gal`
- **Sanitary Sewer (`MH-14`)**: `496,284.12 gal` (`<= 500,000 gal` `SW-03 Rev B` cap; headroom `3,715.88 gal`, margin **`0.00743`** — governing binding constraint for all 8 circuits `C1–C8`)
- **Off-Site Vacuum Tanker Haul (`YARD` pad only)**: `26,466.33 gal` (`CHEM_CLEAN` spent cleaner from Cu circuits `C4–C7` [`Cu = 3.4 / 1.6 > 1.0 mg/L`] and galvanized circuit `C8` [`Zn = 5.5 > 1.0 mg/L`])
- **Retained Closed-Loop System Volume ($\sum V_s$)**: `84,508.96 gal` (`residual = -0.0270 gal`)
- **Unique 7-Link Rinse Cascade**: `C1 -> C5 -> C3 -> C4 -> C8 -> C2 -> C6 -> C7` (strictly descending $V_f$, donor rinse finished before receiver rinse), saving `38,265.5 gal` of both makeup water and sewer effluent (without cascade, sewer effluent would be `534,549.1 gal`, violating the `500,000 gal` cap by `34,549.1 gal`).

### 3.3 Contractual Milestones (`CX-01 Rev B`)
- **TM-1 (Hydrostatic Testing — `C3, C5, C6, C7` only)**: Complete at **`h = 128.00`** (`<= 144.00 h`, `16.0 h` buffer). Circuits `C1 (TR-0412)`, `C2 (TR-0413)`, `C4 (TR-0415)`, and `C8 (TR-0419)` have signed pressure charts on file and are accepted without retesting; `C3, C5, C6, C7` lack filed charts (`TR-0414/0416/0417/0418` missing from `CX-02`) and are tested at `127.5 psig` for `120 min` on Day 5 using the contractor's dedicated excluded hydrotest pump.
- **TM-2 (Chemical Cleaning — `C1–C8`)**: Complete at **`h = 293.19`** (`<= 528.00 h`, `234.81 h` buffer).
- **TM-3 (14-Day / 336 h Passivation Hold — `C1–C8`)**: Complete at **`h = 653.42`** (`<= 1,056.00 h`, `402.58 h` buffer).
- **TM-4 (Turnover `FINAL_FILL` & 40-Mesh Strainer Removal — `C1–C8`)**: Complete at **`h = 703.29`** (`<= 1,128.00 h`, `424.71 h` buffer).

### 3.4 Governing Chemistry, Multi-Stage Hydraulics & Key Defects Addressed
- **Treatment Programme**: `SW-02` makeup water (`Cl 505 + SO4 355 = 860 > 800 mg/L`) disqualifies `Nitrite-Azole` and `Molybdate-Nitrite-Azole` (`NB-700` banned). `Polysilicate` (`PS-330`, `C1–C3, C8`) and `Polysilicate-Azole` (`PS-330 + TA-90`, `C4–C7`) are selected per `23 25 16 cl.3.5` paragraph primacy (`UFC 3-230-13 6-2.2.5`, natural `SiO2 = 11 << 150 ppm`), mandatory for `C6` (Al) and `C8` (galvanized), with `RETAIN_AND_TOP_UP` turnover (`41 -> 82 ppm SiO2`, `10.5 -> 12.5 ppm TTA`).
- **Multi-Stage Hydraulics**: Temporary bypass spools installed on `HX-201A/B`, `CDU-301/302`, `CP-311/321/331`, and `CL-401` during `INITIAL_FLUSH`, `CHEM_CLEAN`, `DRAIN_RINSE`, and `PASSIVATE` (`Q = 1200, 630, 730, 420, 500, 420, 360, 220 gpm` for `C1–C8`; non-bypassed `ST-601` at `220 gpm` gives `dP = 20.17 <= 25.0 ft`). At `FINAL_FILL` (bypasses removed), controlled `FS-600-A` flows (`200–300 gpm`) hold every in-line device `< 67%` of `M-602` Max Allowable $\Delta P$ with `>= 34%` pump head margin.
- **Document Defects Logged**: Missing hydrotest charts (`TR-0414/0416/0417/0418`), `UFC 3-230-13 Table 5-14` dosage units typo (`"10-20 days as TTA"` corroborated as `10–20 ppm as TTA`), and `SW-02` hardness (`288 > 250 mg/L`) vs `SF-1` (`SV-2`) capacity resolved cleanly.

---

## 4. Independent Clean-Room Verification Results
Executed `/tmp/self_audit_consistency.py` from scratch against raw schedules/datasheets and `/filesystem/final_batch4__mechanical_task5_pcw_flush_mop__blind/output/submission.zip` and visually inspected `/tmp/audit_dashboard.png`:
- `[PASS] 1.` Exact 7 ZIP root entries confirmed.
- `[PASS] 2.` Zero fatal placeholders (`TBD`, `TBA`, `NaN`, `Inf`, `XXX`, `<fill in>`); every numeric CSV cell parses as a valid float.
- `[PASS] 3.` Closed vocabularies and exact hydrotest scope (`C3, C5, C6, C7` only) verified.
- `[PASS] 4.` Independent Colebrook-White/Darcy-Weisbach hydraulics, velocity margins (`C5 = 4.200 ft/s`), **all pumping-stage head `D/C <= 0.831`** (`<= 0.90` gate), and in-line equipment $\Delta P$ limits verified across all stages.
- `[PASS] 5.` Independent chemistry dosing, `NB-700` exclusion, pH intersection bands, per-row whole-package rounding, and vendor procurement lead times verified (`$7,062.00`).
- `[PASS] 6.` Independent schedule simulation, precedence, zero crew/skid/circuit overlaps, panel kW caps, 7-link cascade, **every calendar day water `D/C <= 0.9114` (`<= 0.92`)**, **every `SF-1` (`SV-2`) day `D/C <= 0.900`** + `eta = 0.62` standing hardness `< 250 mg/L` across all 8 circuits, global water/effluent mass balance, and total programme cost (`$49,869.87`) reconciled.
- `[PASS] 7.` Register hygiene (`0` banned/superseded citations across 98 atomic rows, `CR-10`/`CR-50` bind `C5`), strict per-circuit `acceptance_matrix.csv` provenance (160 rows), exact `GOVERNING CONSTRAINT C1..C8` lines, `496,284.12 gal` consistency, and `29 CFR 1910.1200(e)–(h)` / `VD-07` safety tokens verified in `MOP.md`.
- `[PASS] 8.` Visual inspection of the regenerated Gantt, daily water profile, and cost breakdown dashboard (`/tmp/audit_dashboard.png`) confirmed balanced daily draws (`8.86%` minimum headroom), zero Day 6 draw, and exact schedule/cost alignment.