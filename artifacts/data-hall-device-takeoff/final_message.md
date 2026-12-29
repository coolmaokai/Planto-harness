Status: done

### Deliverable Package
- **Final Graded Archive**: `/filesystem/final_batch4__electrical_task17_ec_0205_d100__blind/output/submission.zip` (13,813 bytes; `ZipFile.testzip() is None`; 5 UTF-8 root files):
  1. `takeoff.csv` — 17 scheduled legend marks (`15` active totaling **242** devices; `2` unused marks `R8=0`, `F6=0`; zero unresolved symbols).
  2. `locations.csv` — 140 aggregated `(sheet, type_mark, grid_bay, condition, count)` rows using the `E-001` Note 7 structural bay convention, 100% reconciled to `takeoff.csv` and `bom.csv`.
  3. `bom.csv` — 100 rows (`83` `(type_mark, condition)` attribution rows + `17` `(PURCHASE)/(STOCK)` rows across 17 catalogue SKUs from `product_data/device_catalogue_2026.md`).
  4. `register.csv` — 23/23 clauses (`E-01` through `E-22`, including `E-04b`) with exact governing document citations, quantitative values, and verification mechanisms.
  5. `basis.md` — Complete Basis of Estimate covering `C1`–`C9`, sheet-by-sheet provenance, `ADD-02` (`2026-08-07`) override rationale, CRAH census resolution, unresolved symbols, 4-tier condition derivation, assemblies, absent while-in-use hood disclosure, mounting heights (`E-15`), firestop separation (`E-14`), spare-stock/carton rounding, and reconciled Basket Total.

### Key Verified Engineering Results
- **Device Takeoff Totals (`242` scheduled devices = `198` visually verified drawn symbols `- 4 R1 + 2 R2` per `ADD-02` `+ 46` undrawn keyed-note devices)**:
  - `R1`: **51** (`DAMP`: 3, `DRY-MASONRY`: 19, `DRY-STUD`: 19, `RATED-2HR`: 10)
  - `R2`: **8** (`DRY-MASONRY`: 2 from `ADD-02`, `DRY-STUD`: 6)
  - `R3`: **8** (`DAMP`: 1, `DRY-STUD`: 7)
  - `R4`: **6** (`IG`: 6)
  - `R5`: **32** (`DAMP`: 4 drawn on `E-201`, `DRY-STUD`: 28 via Keynote `<2>` across 28 Rev 2 CRAHs)
  - `R6`: **4** (`EMERGENCY`: 4)
  - `R7`: **6** (`ACCESS-FLOOR`: 6 via Keynote `<3>` across `PDU-01`–`PDU-06`)
  - `R8`: **0**, `F6`: **0**
  - `J1`: **38** (`DAMP`: 2, `DRY-MASONRY`: 18, `DRY-STUD`: 5, `RATED-2HR`: 13)
  - `P1`: **7** (`DAMP`: 3, `DRY-STUD`: 3, `RATED-2HR`: 1)
  - `F1`: **12** (`DRY-MASONRY`: 8 via Keynote `<1>` N/S column bays; `RATED-2HR`: 2 + `DRY-STUD`: 2 via Keynote `<4>` egress doors `D-01, D-02, D-04, D-05`, excluding non-egress `D-03`)
  - `F2`: **4** (`DAMP`: 1, `DRY-STUD`: 1, `RATED-2HR`: 2)
  - `F3`: **3** (`DRY-MASONRY`: 1, `DRY-STUD`: 1, `RATED-2HR`: 1)
  - `F4`: **6** (`CEILING`: 6)
  - `F5`: **30** (`ACCESS-FLOOR`: 30 — 25 on `E-211` + 5 on `E-232`/`E-233`)
  - `D1`: **27** (`CEILING`: 27 — 25 on `E-211` + 1 on `E-231` + 1 on `E-232`; Div. 23 furnished, Div. 26 install-only `INS-DUCT-DET`)
- **Unresolved (Non-Legend) Symbols Excluded (`C3`, `E-04`, `E-04b`)**:
  - 2 instances of a square enclosing a diamond (not in `E-001`, distinct from `R7` square enclosing a circle): **`E-232` (`PDU-2`, Grid Bay `A4`)** and **`E-233` (`PDU-6`, Grid Bay `C4`)**. Zero quantity carried; both documented in `basis.md`.
- **Pricing & Cost Optimization (`O'`, `E-18`–`E-21`)**:
  - Lowest-cost specification-compliant SKUs selected across all pairs (`BOX-4SQ-15`, `RING-1G-58`, `BOX-MAS-4KO`, `BOX-FLOOR-2G`, `BOX-PULL-12`, `DEV-DUP-20`, `DEV-GFCI-20`, `APP-BS-120`), maximizing volume-band breaks in `product_data/price_list_2026Q2.md`.
  - **Basket Total (Sum of Attribution Rows ONLY)**: **`$17,933.05`** (exact `$0.00` variance across `bom.csv`, `register.csv`, and `basis.md`).
  - **Informational Purchase Total (with 5% owner spare stock rounded UP to whole cartons)**: `$21,116.30`.
  - Missing catalogue item (`extra-duty while-in-use hood` and gasketed wet-location plate required by `E-13` / `UFGS 26 20 00` §2.12.2 & §2.9 h) explicitly stated in `basis.md` with no BOM line per `task.md`.

### Verification & Self-Audit Summary
- **Visual Ground-Truthing**: Inspected all 8 device plans (`E-201`–`E-204`, `E-211`, `E-231`–`E-233`), `E-001`, `A-101`, `A-102`, `A-601`, `M-101`, `E-101`, plus 1:1 native-pixel zooms of `E-201` Grid Bay `A1` Rev 2 cloud, `E-204` north wall, `E-231` overlapping `P1`+`R3`, `E-232`/`E-233` unresolved square-with-diamond symbols, `E-211` Row F, `M-101` 28-CRAH Rev 2 clouds, `A-102` Entry Vestibule `DAMP` boundary, all 44 rare symbols, and the unified `<2 mm`-calibrated `A-102` device overlay. Residual dark-blob scans confirmed zero missed symbols across all 8 device sheets.
- **Coordinate & Condition Robustness**: Unified outer-wall calibration (`27,000 × 24,000 mm`, exact CAD scales `0.105 / 0.1575 / 0.315 / 0.39375 px/mm`) verified zero cross-sheet duplicates within `500 mm` and zero condition changes across all 198 drawn devices under `±75 mm` wall-centreline perturbation.
- **Independent End-to-End Consistency Audit (`/tmp/self_audit_consistency.py`)**: Re-opened `output/submission.zip` and raw `device_catalogue_2026.md` / `price_list_2026Q2.md` from disk; confirmed 100% pass across all 14 HARD and 9 soft clauses (`E-01`–`E-22`), exact per-SKU band pricing (`E-20`), exact `>= 1.05x` whole-carton purchase quantities (`E-18`, `E-19`), exact `$0.00` line/total math (`E-21`), 23/23 bidirectional register coverage, and clean spec hygiene (zero fabricated SKUs, zero superseded standard citations).