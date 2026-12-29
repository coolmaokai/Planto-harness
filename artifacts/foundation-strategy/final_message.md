Status: done

### Executive Summary — Cattail Run Data Campus Phase 1 Foundation Strategy (`AV-CR-2604`)

The Phase 1 foundation design and global campus ground-improvement optimization for all six building pads (`CR-P1` through `CR-P6`, 36 foundation units total) at the Cattail Run Data Campus (Loudoun County, Virginia; Permit `BP-26-11884`) is complete, verified against all 22 HARD and 10 SOFT requirement families with conservative Gate 3 safety margins (`D/C <= 0.914` across every structural and geotechnical check), and packaged into the final graded deliverable:

- **Deliverable Archive**: `/filesystem/dc_structural__foundation_strategy__blind/output/submission.zip` (`43,130 bytes`, exact 6 root files, `< 25 MB` and `< 200` files):
  1. `foundation_geometry.json` — Complete Revit BIM foundation geometry and analysis parameter file (`AV-CR-2604_BIM_parameter_standard.md` Rev. 2, zero nulls, exact 3-in dimensioning grid, zero pier fields on `SPREAD` units, all `W1` stability keys populated).
  2. `ground_improvement_plan.json` — Campus rammed aggregate pier (RAP) programme (`n_s = 10.0`, `D = 30 in`, `2` rigs, `$80,000.00` mobilisation, `4` improved pads, `1` production modulus test per improved pad, pad-specific `k_g`, deepest `treatment_depth_ft`, and exact `total_pier_lf`).
  3. `foundation_schedule.xlsx` — Owner-template foundation schedule (`FOUNDATION SCHEDULE` + `instructions` tabs, all 36 foundation rows × 19 columns, 100% cell-by-cell identical to `foundation_geometry.json`, zero Excel errors).
  4. `foundation_feasibility_matrix.md` — Pad-by-pad (`CR-P1`–`CR-P6`) and unit-by-unit (`F1`–`F5`, `W1`) feasibility, bearing (Terzaghi, Meyerhof, Brinch Hansen), settlement, adjacent-bay angular distortion, `W1` stability, governing constraint, and spread-only vs. improved-spread cost comparison.
  5. `constraint_register.xlsx` — Owner-template compliance register (`CONSTRAINT REGISTER`, `72` rows `<= 96`, covering all 32 requirement families with real data-room filenames and exact clauses/tables/equations; `64` live requirements + `8` superseded/cancelled/out-of-scope entries explicitly marked `SET ASIDE / NOT USED`; all numeric ranges programmatically generated from the delivered geometry).
  6. `design_basis.md` — Opens with the exact required fenced ```` ```json ```` block matching all cross-file totals, followed by the full engineering narrative covering governing vs. set-aside criteria, bearing/settlement/FS methodology, adopted vs. rejected tolerable movements, RAP design authorities, conflict resolutions, and campus rig-optimisation rationale.

---

### Optimal Campus Programme & Cost Summary

Global optimization over all discrete shared bearing depths (`42–180 in` in `3 in` increments), footing geometries, thicknesses/rebar layouts, verified non-overlapping 2D pier layouts, and all `2^6 = 64` campus improvement subsets yields:

- **Optimal Campus Total Cost**: **`$486,139.18`** (exact cross-file match across `foundation_geometry.json`, `design_basis.md`, `foundation_feasibility_matrix.md`, and independent clean-room repricing; difference `-$0.0046` from 2-decimal display rounding).
- **All-Spread Baseline Campus Cost (at identical Gate 3 margins)**: **`$814,034.48`** -> **Net Savings = `$327,895.30` (`40.3%`)**.
- **Rigs Mobilised**: **`2` rigs** (`$80,000.00` lump sum at `$40,000/rig`, max `2` pads/rig per `KGS-26-0917` Section 4):
  - **`RIG-1`**: `CR-P1`, `CR-P2`
  - **`RIG-2`**: `CR-P4`, `CR-P6`
- **Verification Testing**: **`4` production modulus tests** (`1` per improved pad at `$9,500/EA` = `$38,000.00`, included in improved pad costs below).
- **Dewatering**: **`0` days (`$0.00`)** across all six pads (all optimal bearing depths are `42–48 in <= 4.00 ft`, eliminating both open-cut `1.5H:1V` side slopes and construction dewatering below GWT `8.0–21.0 ft`).

| Pad | Building | Occupancy & `FS_b` | Concrete (`f'c` / `w/cm` / Exposure) | Selected Strategy | Shared `Df` (in) | Governing Constraint | Spread-Only Cost (USD) | Improved Cost ex-Mob (USD) | Selected Pad Cost ex-Mob (USD) | RAP Depth / Total LF |
|---|---|---|---|---|---:|---|---:|---:|---:|---|
| **`CR-P1`** | Data Hall 1 | Light Industrial, Public (`3.5`) | `4000 psi` / `0.50` / `F1,W1,C1,S1` (`SO4=0.14%`) | **`IMPROVED_SPREAD`** | `45` | `BEARING` | `$239,407.10` | `$94,913.13` | `$94,913.13` | `8–9 ft` / `835 LF` |
| **`CR-P2`** | Data Hall 2 | Light Industrial, Public (`3.5`) | `4500 psi` / `0.45` / `F1,W1,C1,S2` (`SO4=0.23%`) | **`IMPROVED_SPREAD`** | `48` | `BEARING` | `$247,774.63` | `$102,351.12` | `$102,351.12` | `8–9 ft` / `866 LF` |
| **`CR-P3`** | Electrical Yard Building | Light Industrial, Public (`3.5`) | `4000 psi` / `0.50` / `F1,W1,C1,S0` (`SO4=0.07%`) | **`SPREAD`** | `48` | `BEARING` | `$37,910.27` | `$63,340.69` | `$37,910.27` | `N/A (0 LF)` |
| **`CR-P4`** | Admin & Operations | Apartments, Office (`3.0`) | `4000 psi` / `0.50` / `F1,W1,C1,S1` (`SO4=0.11%`) | **`IMPROVED_SPREAD`** | `42` | `BEARING` | `$69,389.93` | `$51,917.35` | `$51,917.35` | `8 ft` / `472 LF` |
| **`CR-P5`** | Logistics Warehouse | Warehouse (`2.5`) | `5000 psi` / `0.40` / `F3,W1,C1,S0` (`SO4=0.05%`) | **`SPREAD`** | `42` | `BEARING` | `$20,546.00` | `$39,991.61` | `$20,546.00` | `N/A (0 LF)` |
| **`CR-P6`** | Data Hall 3 | Light Industrial, Public (`3.5`) | `4500 psi` / `0.45` / `F1,W1,C1,S2` (`SO4=0.26%`) | **`IMPROVED_SPREAD`** | `48` | `BEARING` | `$199,006.55` | `$98,501.30` | `$98,501.30` | `8–9 ft` / `842 LF` |
| **Mobilisation** | `2` Rigs (`RIG-1`, `RIG-2`) | Max `2` pads/rig (`KGS-26-0917` Sec. 4) | — | — | — | — | `$0.00` | `$80,000.00` | `$80,000.00` | `3,015 LF` total |
| **CAMPUS TOTAL** | **All 6 Pads (36 Units)** | — | — | **4 Improved / 2 Spread** | `42–48` | — | **`$814,034.48`** | — | **`$486,139.18`** | **Net Save `$327,895.30`** |

**Programme Rationale**: `CR-P1`, `CR-P2`, and `CR-P6` carry heavy Data Hall loads over thick, compressible Stratum I soils (`Es = 85–110 ksf`, `z_I` up to `12.5–14.0 ft`) with shallow groundwater (`8.0–9.0 ft`), saving `$100.5k–$145.4k` per pad with RAPs. Serving those three mandatory pads already requires `ceil(3/2) = 2` rigs (`$80,000`), leaving one paid pad slot on `RIG-2` at `$0` incremental mobilisation. Placing `CR-P4` into that spare slot captures an additional `$17,472.57` net campus savings (`$69,389.93` spread vs. `$51,917.35` improved incl. `$9,500` modulus test), while `CR-P3` and `CR-P5` remain substantially cheaper on unimproved shallow spread footings (`<= 4.0 ft`, no 3rd rig).

---

### Governing Criteria, Conflict Resolutions & Set-Aside Documents

- **Frost Depth (HARD)**: `NOAA_NCEI_AFI_1981-2010_rtp_tavg_afzndx.txt` at station `USC00444909 (LINCOLN, VA)` gives **100-yr AFI = `556` °F-days (`> 500`)** -> **`42 in` (`3.5 ft`) minimum bearing depth** (`Loudoun County AHJ Letter LC-BD-26-0774` Amendment 3, `RFI-007`, `UFC 3-220-01` para 2-4.8.4). Superseded `1951-1980` edition (`416` °F-days -> `30 in`) was set aside.
- **Presumptive Bearing Ban (HARD)**: All presumptive bearing pressures (`3,000 psf` GDR Rev. 2 Sec. 7 preliminary, `4,000 psf` superseded Addendum 1, `5,500 psf` Broadview Commons adjacent parcel, IBC Table 1806.2 / UFC 3-220-20 Table 5-1 / EM 1110-1-1905 Table 4-8) were rejected per AHJ Amendment 4, `RFI-009`, `RFI-013`, and `UFC 3-220-01` paras 2-4.5.2 & 2-4.6.4.
- **Bearing Capacity & Groundwater Correction (HARD)**: Drained effective-stress analysis across three widely accepted methods — **Terzaghi**, **Meyerhof**, and **Brinch Hansen** (`UFC 3-220-20` Eq. 5-15 & Tables 5-2/5-5/5-6/5-8, plus Table 5-8 Note C & **Vesic** per `EM 1110-1-1905` Table 4-6) — with exact three-case groundwater correction (`UFC 3-220-20` Fig. 5-6, `gamma_w = 62.4 pcf`), net allowable bearing per strict `UFC 3-220-20` Eq. (5-14) (`q_ult/F_BC - sigma'_zD`), reporting conservative `min(Terzaghi, Meyerhof, Brinch Hansen)` per `RFI-021`.
- **Tolerable Movements & Settlement (HARD)**: Adopted building limits of `UFC 3-220-01` para 2-4.7.1 (**`<= 1.00 in` total settlement** and **`<= 1/500 = 0.00200 rad` adjacent-bay angular distortion**) using `RFI-019` layered elastic `0.25 ft` 2V:1H integration to `max(4B, 40 ft)` and `FHWA GEC 13` Eqs. 5-11..5-14 for RAPs. Explicitly rejected `FHWA GEC 6` Section 5.3.1 highway-bridge limits (`0.004/0.005 rad`, `1.5 in`).
- **Concrete Durability & Sulfate Classification (HARD)**: Maximum Stratum I water-soluble `SO4 %` per pad from `AV-CR-2604_laboratory_test_summary.xlsx` classified via `EM 1110-2-2000` Table 2-2 (`S0` on `P3/P5`, `S1` on `P1/P4`, `S2` on `P2/P6`) and combined with `BOD Rev. 3` Table 1 `F/W/C` classes via `UFGS 03 30 00` paras 2.5.2.2–2.5.2.6 (`P1/P3/P4 = 4000 psi / 0.50`, `P2/P6 = 4500 psi / 0.45`, `P5 = 5000 psi / 0.40`).
- **Set-Aside / Superseded / Cancelled / Out-of-Scope Documents**: `UFC_3-220-01N` (cancelled), `UFC_3-220-10N` (cancelled), `BOD Rev. 1` (superseded by Rev. 3), `Geotechnical Addendum 1` (superseded by GDR Rev. 2), `Broadview Commons Adjacent Parcel Report` (different property per `RFI-013`), `NOAA NCEI AFI 1951-1980` (superseded per `RFI-007`), `FHWA GEC 6` (bridges), `EM 1110-2-2104 Table 3-1` (hydraulic load factors excluded by Load Combination Memo), vendor `n_s >= 20` (`RFI-011`), and deep foundations (`RFI-015`).

---

### Independent Clean-Room Verification & Peak Utilization Ratios (ALL `<= 0.914`)

Verified independently via `/tmp/self_audit_consistency.py` and `/tmp/pmd_cleanroom_audit.py` against raw project inputs (`0` errors across all checks) plus visual inspection of all 24 non-overlapping 2D pier layouts (`/tmp/zoom_pier_layouts.png`):

| Verification Gate / Hard Family | Governing Limit | Peak Delivered Value / D/C | Safety Margin Status |
|---|---|---|---|
| **Bearing Capacity (`q_net / q_allow_rep`, `P/A`)** | `<= 1.000` | **`0.8960`** (`0.8803` vs Hansen Note C; `0.7514` vs Vesic Eq. 4-2) | **PASS (`>= 10.4%` buffer; `>= 80%` validates `BEARING` on all 6 pads)** |
| **Bearing Capacity (`q_net_wt / q_allow_rep`, concrete-soil wt)** | `<= 1.000` | **`0.914`** (all 36 units `<= 0.915`) | **PASS (`>= 8.6%` buffer)** |
| **Total Settlement (`P/A` / `wt-adj`)** | `<= 1.000 in` | **`0.8771 in` / `0.8938 in`** (`CR-P3 F3`) | **PASS (`>= 10.6%` buffer)** |
| **Adjacent-Bay Angular Distortion (`P/A` / `wt-adj`, 30 bays)** | `<= 0.00200 rad` (`1/500`) | **`0.00138 rad` (`68.9%`) / `0.00144 rad` (`72.0%`)** (`CR-P3 F5–W1`) | **PASS (`>= 28.0%` buffer)** |
| **Two-Way Punching Shear (`EM 1110-2-2104` Ch. 5, `phi_v = 0.75`)** | `<= 1.000` | **`0.8920`** (`CR-P6 F3`) | **PASS (`>= 10.8%` buffer)** |
| **One-Way Beam Shear (`EM 1110-2-2104` Ch. 5, `phi_v = 0.75`)** | `<= 1.000` | **`0.8845`** (`CR-P3 W1`) | **PASS (`>= 11.5%` buffer)** |
| **Flexural Reinforcement (`phi_f = 0.90`, exact bar layout)** | `<= 1.000`, `rho >= 0.0018` | **`0.9000`** (`rho_req/rho_rep`), `t = 18–45 in`, `#4+ @ <= 12 in` | **PASS (`>= 10.0%` buffer; exact `Ab/(s*t)` match)** |
| **RAP Top-of-Pier Stress (`q_g`)** | `<= 18,000 psf` | **`12,690.6 psf`** (`70.5%`; range `9,619.5–12,690.6 psf`) | **PASS (`>= 29.5%` buffer)** |
| **RAP Area Replacement & 2D Packing (`D = 30 in`, `c-c >= 3.5 ft`)** | `R_a >= 0.330`, `min_cc >= 3.50 ft` | **`R_a = 0.333–0.381`**, **`min_cc = 3.50–4.25 ft`**, depth `8–9 ft` | **PASS (all 24 layouts visually & geometrically verified)** |
| **Shear-Wall (`W1`) Sliding FS (`0.6D + W`, base friction only)** | `>= 2.00` (UFC) / `>= 1.50` (EM) | **`2.301–2.303`** (without passive credit) | **PASS (`+15.1%` above `2.0`)** |
| **Shear-Wall (`W1`) Overturning Eccentricity (`D+L+W`)** | `e <= L/6` (`48.0–50.0 in`) | **`e = 7.45–8.50 in`** (`max e/(L/6) = 0.170`) | **PASS (`100%` base in compression)** |
| **Shear-Wall (`W1`) Net Uplift FS (`0.6D + W`)** | `>= 2.00` (EM Eq. 4-15) | **`3.024–3.212`** | **PASS (`+51.2%` above `2.0`)** |
| **Cross-File Reconciliation & Register Hygiene** | `0` diffs, `<= 96` rows | **36/36 schedule cells match; 72 register rows; 0 stale citations** | **PASS (`0` audit errors)** |