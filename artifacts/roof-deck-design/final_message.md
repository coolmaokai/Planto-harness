Status: done

### Deliverable Package
- **`/filesystem/final_batch4__structural_task7_roof_deck_design__blind/output/submission.zip`** (`36,105` bytes, `sha256: c3639e7cd39d8e27cceab6aec91eaef84044b2de96382f939f30f61f8f78855d`) containing at its root:
  1. `deck_design.xlsx` — exact template tabs (`Zones`, `DesignBasis`, `Drifts`, `CalcSummary`, `Diaphragm`, `BOM`), zero formula/format errors, 100% cross-reconciled across all sheets.
  2. `roof_deck_plan.dxf` — project grid coordinates in feet (`x ∈ [0, 240]`, `y ∈ [0, 180]`), 14 closed `LWPOLYLINE` rectangles on `S-DECK-ZONE`, 3 centered `TEXT` labels (`Z1`, `Z2`, `Z3`) strictly inside their respective zones on `S-DECK-TEXT`, roof framing and braced bays on `S-FRAMING`, and framed openings `RO-1`, `RO-2`, `RO-3` on `S-OPENING`.
  3. `constraint_register.xlsx` — 129 verified atomic rows (`<= 150` cap) covering all 21 active governing document sources and all 28 constraint families (`<= 1` document per row, `<= 3` clauses per row, `<= 6` numeric tokens in `value` and `<= 8` across `clause + value + applies_to`, zero superseded/decoy citations, zero warnings).
  4. `design_basis.md` — full engineering narrative covering document precedence & conflict resolution, missing server records (`A-202`, `LAT-2026-003` Appendix B), snow/drift & wind/seismic design bases, FE diaphragm analysis & `semi-rigid` classification, stiffness-coupled collector physics (including the fixed-frame `~55.5–56.5 kip` physical floor), zoning/cost optimization, BOM reconciliation, and OSHA/UFC construction safety & special inspections.

---

### Governing Document Precedence & Scope Discipline
- **Governing Geometry & Criteria**: `T-118` (2026-08-01), `DC2-A-STR Rev C` (IFC4 model, geometry of record, converted from mm/kg to ft/lb at `304.8 mm/ft` and `0.45359237 kg/lb`), `OBD-DC2-A Rev A`, `EOR-DC-RD-01 Rev 2`, `LAT-2026-003 Rev 1`, `SNOW-2026-014 Rev 0` (AHJ-approved 2026-04-28), `USGS_ASCE7-22_RC-III_SiteClass-D`, `S-101 Rev 3`, `S-501 Rev 2`, `A-201 Rev C`, `M-401 Rev C`, `Joist_and_Joist_Girder_Schedule.xlsx`, `Rooftop_Equipment_Schedule.xlsx` (Building A Rows 8–22 only), `NORDECK B-36 Design Manual 2026`, `Deck_Stock_Availability_2026-07.xlsx`, `Cost_Plan_CP-RD-2026_Roof_Deck.xlsx`, `UFC 3-301-01 Change 6`, `UFC 1-200-01 Change 4`, `29 CFR 1926 Subpart R`, and `29 CFR 1910 Subpart D`.
- **Excluded / Superseded Records**: `A-201 Rev B`, `EOR-DC-RD-01 Rev 1`, `S-101 Rev 2`, `M-401 Rev B`, `DC2-A-STR Rev B`, `USGS_ASCE7-16` (2019 preliminary), `Hall_A_Deck_Design_2019_Butte.pdf`, adjacent-building rows (`DC-1 Building B`) in `Rooftop_Equipment_Schedule.xlsx`, and `Met_Station_Records_Canyon_Ferry.csv` (valley supporting record only).
- **Missing Server Records**: `A-202` ("Roof Details") and `LAT-2026-003` Appendix B are absent from the project file server and are neither cited nor fabricated; all required parapet geometry (`3.5 ft` high, `8 in` thick) and braced frame stiffnesses (`BF-X1..X4`, `BF-Y1..Y4`) are explicitly defined in `DC2-A-STR Rev C`, `S-501 Rev 2`, `A-201 Rev C`, `EOR-DC-RD-01 Rev 2`, and `LAT-2026-003` Tables 3-1/3-2.

---

### Margin-Hardened Optimal Roof Deck Zoning & Cost Summary
The 240 ft × 180 ft roof is discretized on the 6 ft × 6 ft checking grid (`1,172` decked cells = `42,192 sf`; `28` void opening cells = `1,008 sf`, cleanly voiding `RO-1` `[96,108]×[48,60]`, `RO-2` `[132,144]×[120,132]`, and `RO-3` `[180,210]×[60,80]` including row `y ∈ [78,84]`). Shifting the interior `Z2`/`Z3` boundary one bay west to `x = 36 ft` places the `RTU-11` west drift cells (`x ∈ [36,42]`) into 18-gage `Z3`, keeping every gravity, deflection, uplift, and diaphragm shear D/C ratio `<= 0.926` within a **3-zone, 3-pattern, 2-gage, 14-rectangle** layout:

| Zone | Gage (Lead Time) | Pattern | Sidelap | ns/span | Rects | Area (sf) | `Sn` / `φSn` (plf) | `G'` (kip/in) | Governing Scenario (Max D/C) |
|---|---|---|---|---:|---:|---:|---:|---:|---|
| `Z1` | 18 ga (4 wk) | `36/9` | `SCREW-10` | 5 | 2 | 8,640 | 1,751 / 1,225.7 | 45.6 | `S04` (0.909) |
| `Z2` | 22 ga (2 wk) | `36/9` | `BP` | 4 | 4 | 15,264 | 745 / 521.5 | 17.6 | `S04` (0.926) |
| `Z3` | 18 ga (4 wk) | `36/7` | `SCREW-10` | 3 | 8 | 18,288 | 1,061 / 742.7 | 26.8 | `S02` (0.909) |

- **Zone Rectangles (`Zones` tab, exact 6 ft module, 0 overlaps, 0 opening cells)**:
  - `Z1` (2 rects): `[0, 18]×[0, 180]`, `[210, 240]×[0, 180]`
  - `Z2` (4 rects): `[18, 210]×[0, 24]`, `[18, 36]×[48, 132]`, `[66, 180]×[60, 120]`, `[18, 210]×[168, 180]`
  - `Z3` (8 rects): `[18, 210]×[24, 48]`, `[36, 66]×[48, 132]`, `[66, 96]×[48, 60]`, `[108, 210]×[48, 60]`, `[66, 132]×[120, 132]`, `[144, 180]×[120, 132]`, `[180, 210]×[84, 132]`, `[18, 210]×[132, 168]`
- **Installed Cost (`Cost_Plan_CP-RD-2026_Roof_Deck.xlsx`)**: **`$218,804.00`**
  - Deck supply & erect: `$165,576.96` (`26,928 sf` 18 ga @ `$4.42` + `15,264 sf` 22 ga @ `$3.05`)
  - Fasteners & sidelaps: `$33,087.04` (`19,064` `HX-12` support fasteners @ `$1.35`, `5,448` `SCREW-10` @ `$1.15`, `3,392` `BP` @ `$0.32`; total sidelaps = `8,840 ea`)
  - Indirects: `$20,140.00` (`3` zones `$2,700` + `14` rectangles `$3,640` + `2` gages `$9,600` + `3` patterns `$4,200`)

---

### Verified Engineering Results & Hard-Constraint Checks
All 10 scenarios (`S01`–`S10`), all 1,172 decked cells, and cross-file/register consistency gates passed via `/tmp/build_deliverables.py` and `/tmp/self_audit_consistency.py`:

- **Design Basis (`DesignBasis` tab)**: `PG_PSF = 63`, `CE = 0.90`, `CT = 1.0`, `IS = 1.10`, `PF_PSF = 43.66`, `GAMMA_PCF = 22.19`, `LR_PSF = 20` (unreduced, `At = 18 sf <= 200 sf`), `QH_PSF = 29.93`, `A_ZONE_FT = 12.8`, `SDS = 0.44`, `IE = 1.25`, `R = 3.25`, `W_SEISMIC_PSF = 26.73` (`18.0 + 0.20 × 43.66`), `FPX_KIP = 195.43` (`Cs = 0.16923` over `43,200 sf`; net `42,192 sf` sensitivity `190.87 kip` also passes), `WIND_X_KIP = 118`, `WIND_Y_KIP = 152`, `DIAPHRAGM_CLASS = semi-rigid`.
- **Reported Snow Drifts (`Drifts` tab, face-outwards)**:
  - `MEP-PH-1` face `W`: `104.28 psf`, `60.00 → 41.20 ft`
  - `SCR-N` face `S`: `89.46 psf`, `163.67 → 147.54 ft`
  - `PARAPET` face `N` (inside face): `34.00 psf`, `179.33 → 167.07 ft`
  - `RTU-1` face `E`: `98.17 psf`, `36.00 → 53.70 ft`
- **Gravity, Deflection & Bearing (`S01`–`S04`, 3-span continuous everywhere, `>= 5` continuous spans)**:
  - ASD Bending: `Z2` peak **`98.18 / 106.0 psf` (`D/C = 0.9262`, `7.4%` reserve)**; `Z1` & `Z3` peak **`160.94 / 177.0 psf` (`D/C = 0.9093`, `9.1%` reserve)**.
  - Live/Snow Deflection (`L/240 = 0.300 in`): `Z1`/`Z3` peak **`0.272 in` (`D/C = 0.9064`)**; `Z2` peak **`0.267 in` (`D/C = 0.889`)**.
  - End Reaction & Bearing: peak web-crippling D/C **`0.5492`**; `>= 1.5 in` bearing confirmed on `2.5 in` `26K9` top chords (`t = 0.1875 in >= 0.125 in`), `L5×3-1/2×5/16` edge angle, and `L4×4×3/8` opening headers.
- **Wind C&C Uplift (`S09`, LRFD `0.9D + 1.0W`, `6.0 psf` MEP excluded)**:
  - `Z1` (18 ga `36/9`): `94.90 / 119.66 psf` (`D/C = 0.793`); `Z2` (22 ga `36/9`): `68.71 / 74.47 psf` (`D/C = 0.923`); `Z3` (18 ga `36/7`): `67.90 / 93.07 psf` (`D/C = 0.730`).
- **In-Plane Diaphragm FE (`S05`–`S08`, `S10`, 41×7 girder-bay pure-shear panel + axial-bar + braced-frame spring model)**:
  - Regularization spring load share `< 0.04%` (`<< 2.0%` limit).
  - `S05` (Wind X): `v_max = 396.6 plf`, `δ = 0.492 in`, `chord = 11.72 kip`, `collector = 15.65 kip`, `semi-rigid`.
  - `S06` (Wind Y): `v_max = 733.8 plf`, `δ = 1.046 in`, `chord = 23.37 kip`, `collector = 16.34 kip`, `semi-rigid`.
  - `S07` (Seismic X): `v_max = 666.2 plf`, `δ = 0.821 in`, `chord = 19.15 kip`, `collector = 28.22 kip`, `semi-rigid`.
  - `S08` (Seismic Y): `v_max = 1,006.2 plf` (`Z1 D/C = 0.821`), `δ = 1.353 in <= 1.60 in` (`15.4%` reserve), `chord = 30.58 <= 38.0 kip` (`19.5%` reserve), `collector = 21.70 kip` (`Ω0`-amplified `43.41 <= 58.0 kip`), `semi-rigid`.
  - `S10` (Seismic X, `Ω0 = 2.0` collectors): `v_max = 666.2 plf` (`Z2` peak `479.1 / 521.5 plf`, `D/C = 0.919`; `Z3` peak `631.5 / 742.7 plf`, `D/C = 0.850`), `δ = 0.821 in`, `chord = 19.15 kip`, **`collector = 56.44 <= 58.0 kip`** (`55.02 kip` on net `wpx`), right at the `~55.5–56.5 kip` physical floor imposed by the fixed `55 vs 18 kip/in` frame asymmetry. Max storey drift `2.313 in <= 5.76 in`; max `δ / avg_frame_drift = 1.13 <= 2.0` ⇒ **`semi-rigid`**.
- **Procurement, Zoning, Register & Visual QA**: 16 gage (`14 wk > 9 wk`) excluded; `BP` used exclusively on 22 gage; `EOR` Cl. 10.4 (`>= 36/7`, `>= 3` sidelaps) satisfied on all 3 zones; `constraint_register.xlsx` updated to 129 atomic rows including selected `NORDECK` Tables 5-1/5-3 `Sn`/`G'`, Cl. 6.3, Cl. 3.1, Table 2-1 `Sn`, `LAT-2026-003` Cl. 2.4/8.4, `RO-1..3` dimensions, and corrected `1926.757(e)(4), 1926.757(e)(5)` citation; updated `roof_deck_plan.dxf` rendered and visually inspected confirming clean `x = 36 ft` alignment west of `RTU-11`, exact opening voids, and centered zone labels.