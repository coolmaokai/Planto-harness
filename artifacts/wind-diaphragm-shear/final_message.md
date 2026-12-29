Status: done

## Building A2 — Roof Diaphragm Shears & Perimeter Shear Wall Lateral Package (Final Verified Submittal)

### 1. Deliverable Archive Manifest
- **Graded Deliverable Archive:** `/filesystem/final_batch4__structural_task5_wind_diaphragm_shear__blind/output/submission.zip` (`236,320` bytes)
- **Exact Root Archive Contents (5 files, verified against `Spec 01 33 00` and `templates/`):**
  1. `lateral_schedule.xlsx` — 9 worksheets matching template sheet names and column headings with zero blanks, formula errors, or placeholders (`DeckZones` 12 rows, `ChordSchedule` 12 rows, `Piers` 73 valid piers from 63 panels, `ShearWalls` 72 rows, `Diaphragm` 216 rows, `Chords` 144 rows, `Drift` 24 rows, `Convergence` 3 rows `L1/L2/L3`, `Cost` 6 rows).
  2. `diaphragm_plan.dxf` — Building grid coordinates in feet (`(0,0)` at SW corner, `+X` East, `+Y` North) with all 7 required layers populated (`S-DIAP-SHEAR`, `S-DIAP-ZONE`, `S-WALL-REAC`, `S-CHRD`, `S-COLL`, `S-ANNO-TEXT`, `S-GRID`), explicit `TRANSVERSE` (W01) and `LONGITUDINAL` (W03) wind plans, explicit `ASD (0.6W)` face note, and visually verified zero text/line overlaps.
  3. `constraint_register.xlsx` — Worksheet `Register`, `121` rows covering all 19 non-superseded governing corpus documents and all 36 constraint families (`<= 150` rows, 1 document/row, `<= 3` clauses/row, `<= 8` numbers/row, zero superseded/decoy citations).
  4. `calculations.pdf` — 6-page `8.5 × 11 in` portrait (`612 × 792 pt`) calculation package with front-page ASD (`0.6W`, stability `0.6D + 0.6W`) load basis statement, VE-1 verification benchmark, L1/L2/L3 mesh convergence, envelope shear map, complete deck/chord/panel/drift checks, and cleanly paginated cost summary with cent-rounding reconciliation note.
  5. `design_basis.md` — Narrative design basis containing exact Table 1 (all 9 required items), Table 2 (governing wind scenario for all 6 wall lines), summary of verified outcomes, and complete conflict-resolution log excluding all superseded 2024 revisions and the Building A1 study.

---

### 2. Governing Design Basis & As-Built Geometry Verification
- **Code & Wind Parameters:** 2021 IBC (Montana ARM 24.301.131), ASCE/SEI 7-16, Risk Category III, `V = 115 mph`, Exposure C, `Kd = 0.85` (`NDDC-AHJ-014`); `Kzt = 1.19` uniform across all elevations and azimuths (`TS-2026-02` §4); ground elevation `zg = 3940.0 ft` NAVD 88 (`ALTA-2025-77` §1) → `Ke = exp(-0.0000362 × 3940.0) = 0.867077`; `q_h(28.0 ft) = 28.75 psf` (`28.7458 psf`), `q_p(31.0 ft) = 29.37 psf` (`29.3684 psf`), `q_p(36.0 ft) = 30.31 psf` (`30.3076 psf`). Internal pressure `GCpi = ±0.18` cancels across MWFRS and is excluded (`EOR-NDDC-A2-S01` Rev 2 §4.1). All reported forces, shears, reactions, and deflections are **ASD (`0.6W`; panel overturning stability `0.6D + 0.6W`)**.
- **As-Built Geometry (`NDDC-A2_Federated_Model_2026.ifc`, `SR-2026-118`, `A-101 Rev C`, `S-201 Rev C`):**
  - L-shaped roof (`240 × 180 ft` less NE generator yard notch `[180,240]×[140,180]` and mechanical well `[100,140]×[100,130]`), exact net roof area = `39,600 sf`, deck bearing `h = 28.00 ft` (`336.0 in`).
  - `63` precast wall panels (`f'c = 5,000 psi`, `Ec = 4,030 ksi`, `G = 1,612 ksi`, `γc = 150 pcf`) with `11` IFC openings (including post-erection field-cut opening `S14-O1` at `s = 194.50–202.50 ft` in panel `S14`). The `1.50 ft` east leg of `S14` (`< 2.0 ft`) is neglected (`k = 0`) per §5.4, yielding **`73` valid cantilever piers**.
  - Solid precast north mechanical screen wall panels **`N108–N111`** (`x = 96–168 ft` on `N1`) extend to `EL +36.00 ft` (`8.00 ft` above deck; lever transfer `z_c / h = 32.0 / 28.0 = 1.1429`); all other 59 panels terminate at `EL +31.00 ft` (`z_c / h = 29.5 / 28.0 = 1.0536`).
- **Document Conflicts Resolved:** Superseded 2024 revisions (`EOR-NDDC-A2-S01` Rev 0, `A-101` Rev A, `PC-S02` Rev 1, `PC-S01` 2024 schedule) and other-building decoy (`HallB_Lateral_Study_2023.pdf`, Building A1) are fully excluded from design and from `constraint_register.xlsx` and documented solely in `design_basis.md`.

---

### 3. DIAPH-MT 1.0 Benchmark, Mesh Convergence & Governing Scenarios
- **Verification Example VE-1 (`EOR-NDDC-A2-S01` §9.8, strength level):** Independently reproduced all 7 published targets to `< 0.05%`:
  - `240` elements / `273` nodes; applied `Y = 20.0000 kips`; `R(x=0) = R(x=100) = 10.0000 kips`; max unit shear `185.23 plf` (target `185.2`); max chord bar force `2.571 kips` (target `2.57`); max `Y` displacement `0.16690 in` (target `0.1669`).
- **Mesh Convergence (`W01`, wall line `W` ASD reaction):**
  - `L1` (`H = 10.0 ft`, `396` elements): `52.816 kips` (`max v = 640.55 plf`)
  - `L2` (`H = 5.0 ft`, `1,584` elements, reported): `53.009 kips` (`max v = 659.62 plf`)
  - `L3` (`H = 2.5 ft`, `6,336` elements): `53.087 kips` (`max v = 668.42 plf`)
  - **`L2` vs `L3` relative change = `0.147% <= 5.0%` (PASS).**
- **Global Static Equilibrium:** Verified across all 12 wind scenarios (`W01–W12`) in independent clean-room FEM re-analysis (`max equilibrium residual = 6.01e-11 kips`).
- **Governing Wall Line Scenarios (Table 2):** `S → W03`, `E → W01`, `N1 → W03`, `W → W01`, `N2 → W03`, `E2 → W01`.

---

### 4. Optimized Lateral Design, Peak Utilizations & Safety Margins (ASD, Mesh `L2`)
- **Roof Deck Zoning (`3` distinct `CDS-B36` types `<= 4` OBD §4.6 cap; `ω_d = 2.35`):**
  - `Z11`: `D18-36/9-5` (`3,600 sf`, `G'_used = 63.500 k/in`, `V_asd = 1,791.49 plf`, peak `659.6 plf`, `D/C = 0.368`)
  - `Z12`, `Z41`: `D20-36/9-4` (`7,200 sf` total, `G'_used = 46.100 k/in`, `V_asd = 1,268.09 plf`, peak `479.0 plf` in `Z41`, `D/C = 0.378`)
  - `Z13, Z21, Z22, Z23, Z31, Z32, Z33, Z42, Z43`: `D22-36/4-4` (`28,800 sf` total, `V_asd = 527.66 plf`; `Z22` uses `4'-0"` span stiffness factor `1.15×` → `G'_used = 26.335 k/in` with strength unchanged; all other 8 zones `G'_used = 22.900 k/in`).
  - **Peak Deck Shear Utilization:** **`D/C = 0.8833`** (`Z33`, `466.06 / 527.66 plf`, `11.67%` margin).
- **Chords & Collectors (`KRS-CH`, ASTM A572 Gr. 50, `$2.85/lb`):**
  - `C-E2` = `PL10x5/8` (`40 ft`, equalizes shear across the four `10 ft` panels `E201–E204` at the re-entrant corner); all other 11 chord/collector lines = `PL3x3/8`.
  - **Peak Chord/Collector Utilization:** **`D/C = 0.4328`** (`K-E2`, signed compression `8.785 kips / 20.3 kips` allowable, `56.7%` margin).
- **Precast Shear Wall Connections & Stability (`KRS-CN`, all 63 panels):**
  - **B1 Base Shear (`1.40 kip/ft` ASD, non-adjustable):** Peak **`D/C = 0.8950`** (`E201`, `12.530 / 14.00 kips`, `10.50%` margin).
  - **E1 Deck-to-Panel Embeds (`4.20 kips` ASD, `<= 8'-0"` o.c. using conservative `ceil(L/8)+1` fencepost spacing, min `2/panel`):** `198` embeds total; peak **`D/C = 0.7867`** (`E202`).
  - **T1 Base Tie-Downs (`0.6D + 0.6W` on gross panel weight, `88 kips` ASD at lever arm `L_panel`):** **`21` panels** scheduled with `tiedown = yes` (including `S16`, `N202`, `W15`, and `W06` added to enforce Gate 3 margin across all non-T1 panels). Peak non-T1 overturning **`D/C = 0.9135`** (`S15`, `122.34 / 133.92 kip-ft`, `8.65%` margin `<= 0.92`); peak T1-anchored overturning **`D/C = 0.3606`** (`E201`, `350.84 / 973.00 kip-ft`).
- **Serviceability (`OBD-NDDC-A2` §4.4, `EOR-NDDC-A2-S01` §8.2–8.3):**
  - **Peak Diaphragm Deflection:** **`0.4757 in <= 0.55 in`** (`W01`, `Y`-axis; `D/C = 0.8650`, `13.50%` margin).
  - **Peak Pier Drift:** **`0.0374 in <= 0.84 in`** (`h / 400`; `D/C = 0.0445`).
- **Dual-Interpretation Robustness:** Verified 100% feasible across all hard limits under both governing uniform wall-line loads (`EOR-NDDC-A2-S01` §6.4/§9.5) and panel-varying loads, as well as `Z22` doubled-joist `EAy` sensitivity (`< 0.02%` reaction shift).

---

### 5. Installed Lateral Package Cost Summary (OBD §4.7 Cap `<= $310,000`)
| Cost Item | Quantity | Unit Cost | Total (USD) |
| --- | ---: | ---: | ---: |
| Roof deck `D18-36/9-5` | `3,600 sf` | `$5.72/sf` | `$20,592.00` |
| Roof deck `D20-36/9-4` | `7,200 sf` | `$4.77/sf` | `$34,344.00` |
| Roof deck `D22-36/4-4` | `28,800 sf` | `$3.34/sf` | `$96,192.00` |
| Chord & collector steel plates (`KRS-CH`)* | `5,675.80 lb` | `$2.85/lb` | `$16,176.04` |
| `E1` deck-to-panel embeds (`KRS-CN` §2.4) | `198 ea` | `$185.00/ea` | `$36,630.00` |
| `T1` panel base tie-down assemblies (`KRS-CN` §4.3) | `21 panels` | `$2,450.00/panel` | `$51,450.00` |
| **Total Installed Lateral Package Cost** | — | — | **`$255,384.04`** |

*\*Cent-rounding reconciliation:* `$16,176.04` is the exact sum of the 12 individually cent-rounded lines in `lateral_schedule.xlsx!ChordSchedule` (openings `O-W` and `O-E` each compute to `114.90 lb × $2.85/lb = $327.465`, rounded to `$327.47`), differing by `$0.01` from the unrounded aggregate product `5,675.80 lb × $2.85/lb = $16,176.03`. Total installed cost saves **`$54,615.96` (`17.6%`)** below the `$310,000.00` OBD budget cap.

---

### 6. Independent Verification & Visual Ground-Truthing Summary
- **Clean-Room Self-Audit (`/tmp/self_audit_consistency.py`):** All 11 audit gates passed — exact 5-file ZIP manifest, zero blank/error/placeholder cells across both workbooks, exact cross-sheet cost reconciliation (`$255,384.04 == $255,384.04`), independent Q4/bar/spring FEM agreement (`ShearWalls max Δ = 0.0005 k`, `Chords max Δ = 0.0005 k`, `Drift max Δ = 0.00005 in`, all orders of magnitude inside §11.3 tolerances), Gate 3 safety-margin assertions (`max non-T1 OT D/C = 0.9135 <= 0.92`, `max B1 D/C = 0.8950 <= 0.92`), and `constraint_register.xlsx` precision hygiene (`121` rows, zero banned/superseded tokens).
- **Visual Inspection (`view_image`):** Rendered and inspected `diaphragm_plan.dxf` (`TRANSVERSE W01` and `LONGITUDINAL W03` zooms) confirming zero text/line overlaps around `Z43`/`N2`, `Z33`/`E2`, `Z12`/`W`, and all chord/reaction callouts; rendered and inspected `calculations.pdf` Pages 3, 5, and 6 confirming `Z22 G_used = 26.335`, clean Page 6 isolation of Section 8, `$16,176.04` currency formatting, and the cent-rounding reconciliation footnote.