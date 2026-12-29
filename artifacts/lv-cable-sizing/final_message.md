Status: done

### Deliverable Summary
- **Archive**: `/filesystem/electrical__lv_cable_sizing__blind/output/submission.zip` (54,324 bytes; exact 5 top-level files, no nested directory):
  1. `wire_schedule.csv` — All 32 LV power circuits (`B-01`–`B-18`, `F-01`–`F-13`, `SE-1`) with the exact 27 required columns in exact order, orthogonal plan + riser + 16 ft lengths, per-set corrected ampacities, VD audit parameters, `ambient_c`, `ccc` (`2` for 208 V 1-phase 2-wire, `3` for 3-phase RSC/duct banks, `18` for CT-R1), and circuit-level governing constraints.
  2. `E-621_wire_schedule.dxf` — Contract wire schedule drawing with `P-4210` / `E-621` title block, all 32 circuit rows rendered as readable `TEXT` entities across the 27 columns in exact order, abbreviation legend, and design basis notes (visually audited via full-sheet and zoomed PNG renders).
  3. `calc_book.xlsx` — Stored static values only (zero formulas, zero Excel errors) across exact 3 sheets: `front_sheet` (all 17 mandatory parameters + rejected native soil `0.95 K·m/W` row + DB-2 mutual heating & total footage rows), `duct_assignment` (`SE-1`, `F-10`, `F-05` set-to-duct mapping), and `cost_ledger` (material + labor breakdown by line item + `-6%` campus quantity break + `Total` row).
  4. `design_basis.md` — Opens with a valid fenced ```json block carrying `codes_of_record`, `environment`, `sources`, `voltage_drop`, `cost`, `duct_assignment`, and `mutual_heating_rise_k`, followed by full engineering narrative covering code adoption/precedence, environmental provenance, shared VD allocation without LV transformer reset, service-entrance sizing, duct-bank thermal separation, material/tray/standardisation decisions, and cost reconciliation.
  5. `constraint_register.xlsx` — Stored static values only (zero formulas), 108 strictly atomic 1-requirement-per-row compliance entries covering all governing criteria (`UFC 1-200-01`, `UFC 3-501-01`, `UFC 3-520-01`, `NSA-WR EDS-26 Rev 4`, Specs `26 05 19`/`26 05 33`/`26 24 16`, Drawings `G-001`/`E-601`/`E-611`–`E-619`, site/NOAA/geotech/WRPU documents, schedules, Cascadia 2026-1, unit price book, and adopted `NFPA 70-2023` articles) with zero superseded/decoy documents (`EDS-26 Rev 2`, `E-601 Rev A`, `Meridian Cable`, `E-401`) cited as governing.

---

### Key Engineering Results, Peak Utilizations & Hard-Constraint Verification
- **Codes of Record & Basis**: Fixed 14 July 2025 (`G-001`): `UFC 1-200-01` Chg 4 adopts `2024 IBC` and redirects `NFPA 70 (2023)` references to `UFC 3-501-01`; `UFC 3-520-01` and `NSA-WR EDS-26 Rev 4` apply with most-restrictive precedence. Ampacities calculated under engineering supervision per `NFPA 70 (2023) Article 310 (310.14(B))` using `Cascadia Wire Engineering Data Sec 4, issue 2026-1` exclusively.
- **Environment & Thermal Parameters**:
  - Outdoor design dry-bulb = `42 °C` (`ceil(106.8 °F)` from `NOAA USW00003145`); Roof ambient = `46 °C` (`+4 K`); Solar gain `S = 1030 W/m²` (`alpha_s = 0.6`, `h = 14.0 W/(m²·K)` → `dT_s = 14.05 K`).
  - Earth ambient = `27.45 °C` (annual mean `DLY-TAVG-NORMAL = 24.45 °C + 3 K`; verified compliant at `27.46 °C` 365-day mean and `27.50 °C`).
  - Thermal resistivities: `rho_e = 0.60 K·m/W` (fluidised thermal backfill per `GEO-4210-T §2.2` & `E-619`; rejected native soil `0.95 K·m/W` logged separately), `rho_c = 0.55 K·m/W`, `rho_i = 3.5 K·m/W`, `rho_pvc = 6.0 K·m/W`, `R_air = 0.40 K·m/W`, `LF = 1.0`.
  - Interior space ambients: `45 °C` (`F-01`, `F-03`, `B-11`–`B-15`) and `40 °C` (all remaining 18 interior circuits per `M-501-C` Note 3).
- **Duct-Bank Assignment & Thermal Performance (Neher-McGrath @ 100% LF)**:
  - **DB-1 (10 available ducts `D1`–`D10`; `D11`, `D12` empty/reserved)**:
    - `SE-1`: `6 × 500 kcmil CU` (`4/0 CU` EGC) in `D1, D2, D5, D6, D9, D10` → `2088.7 A >= 2000 A` MSB-1 main bus (D/C = `0.958`).
    - `F-10`: `2 × 500 kcmil AL` (`#1 CU` EGC) in `D4, D8` → `604.5 A >= 600 A` (D/C = `0.993`).
    - Leaving `D3, D7` empty as a vertical thermal barrier caps worst-case DB-1 `mutual_heating_rise_k` at **`31.09 K`** and passes sensitivity checks across `L_bank`, individual duct depths `L_i`, and `Ta_e = 27.45 / 27.46 / 27.50 °C`.
  - **DB-2 (3 available ducts `E1`–`E3`; `E4` empty/reserved)**:
    - `F-05`: `3 × 600 kcmil AL` (`250 kcmil CU` EGC upsized per `NEC 250.122(B)`) in `E1, E2, E3` → `1008.0 A >= 400 A`, `dT_m = 1.54 K`.
- **Roof Cable Tray `CT-R1`**:
  - Standardised all 4 roof circuits on `4/0 AL` (`F-04`, `F-12` = 2 sets each; `F-08`, `F-13` = 1 set each; `N = 18` CCCs, `k_t = 1.90`, `171.93 A/set`).
  - Single-layer sum OD = **`12.206 in`** including EGCs (`10.404 in` phase-only) `<= 16.20 in` (90% of `18 in` usable width).
- **Voltage Drop Budget (`T-1` Secondary Lugs Start, `transformer_reset = false`, `SE-1` VD Load = `1600 A`)**:
  - Peak feeder chain VD: **`2.777%`** (`SE-1 → F-10`) and **`2.749%`** on the 4-segment `LP-1` chain (`SE-1 → F-02 → F-06 → F-07`, with `F-07` capped at `LP-1`'s `60 °C` lug rating using `3 × 500 kcmil AL @ 263 A = 789 A >= 781.25 A`) — all 7 feeder chains strictly `<= 3.00%`.
  - Peak branch individual VD: **`2.347%`** (`B-17`, direct `#6 CU` termination within `CMP-1` `#6 AWG` lug limit — zero reduction adapters required) `<= 3.00%`.
  - Peak cumulative load VD across all 24 non-fire-pump load circuits (18 panel branches + 6 branch-classified equipment feeders): **`4.928%`** (`B-17`) `<= 5.00%`.
  - Fire pump `F-03` (`FP-1`, `96 A` FLA / `543 A` LRA): **`1.339% <= 5.0%`** at FLA and **`2.713% <= 15.0%`** at LRA (`3.067%` even with `SE-1` simultaneously carrying `+543 A`).
- **Standardisation, Raceways & EGC Compliance**:
  - Phase sizes `> #1 AWG`: **4 distinct trade sizes** (`4/0, 300 kcmil, 500 kcmil, 600 kcmil`) and **5 distinct `(size, material)` pairs** (`<= 5` limit under both interpretations of `EDS-26 §3.4.2`).
  - All 25 interior RSC conduits `>=` Cascadia §4.4 reference size, all 28 raceways/ducts `<= 30%` fill (`<= 40%` limit) and jam ratio `>= 4.25` (outside `[2.8, 3.2]`).
  - All 32 EGCs are green copper sized per `NFPA 70 (2023) Table 250.122` with `250.122(B)` proportional cmil upsizing applied across all 11 upsized circuits (`B-01`–`B-08`, `B-18`, `F-05`, `F-06`).

---

### Global Cost Optimization & Reconciliation
- **Total Installed Conductor Length**: **`40,888 ft`** (phase + EGC, properly counting 2 ungrounded phase conductors + 1 EGC on all nine 208 V 1-phase 2-wire circuits) `>= 38,000 ft` → unlocks the **-6% campus quantity break** on both conductor material and conductor labor (`-$6,115.69`).
- **Installed Package Cost (`total_usd`)**: **`$150,967.07`**
  - Material: **`$97,187.54`** | Labor: **`$53,779.53`**
  - Net Conductors (phase + EGC after -6% break): **`$95,812.44`** | Terminations: **`$8,579.28`** | Interior RSC: **`$46,575.35`** | Existing DB-1/DB-2/CT-R1: **`$0.00`**
  - Independent clean-room recomputation from `wire_schedule.csv` and raw project price tables agrees to **`$0.0021`** (`$150,967.07` exact match across `calc_book.xlsx`, `design_basis.md`, and `E-621_wire_schedule.dxf`).