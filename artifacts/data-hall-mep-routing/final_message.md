Status: done

### Deliverables Produced
1. **Self-Contained IFC4 Model Generator**: `/app/files/dc_model__hall_seed000_d000__mep_routing/output/solution.py` (30,744 bytes) — uses only Python stdlib + `ifcopenshell` (`0.8.4.post1`) + `numpy` (`1.26.4`), contains zero references to `input/` or `.png` files (all Rev 2 geometry baked as Python literals), accepts the target IFC path as `sys.argv[1]` (defaulting to `output/model.ifc`), runs headlessly in **1.57 s** (`<< 300 s`), and produces byte-for-byte deterministic IFC4 output across runs (modulo the ISO STEP `FILE_NAME` timestamp).
2. **Generated IFC4 Coordination Model**: `/app/files/dc_model__hall_seed000_d000__mep_routing/output/model.ifc` (481,584 bytes) — contains all **273** physical products in millimetre project units (`IfcSIUnit` `MILLI` `METRE`), placement-matrix translations in metres, strictly 2D extruded profile points, full spatial hierarchy (`IfcProject` → `IfcSite` → `IfcBuilding` → `IfcBuildingStorey`), exact required IFC4 element classes/types (including all 128 cabinets as `IfcFurniture`/`USERDEFINED`/`"Rack"` rotated about their footprint centres), and complete `Pset_DCM_*` property sets.
3. **Drawing-Note Reconciliation Log**: `/app/files/dc_model__hall_seed000_d000__mep_routing/output/reconciliation.json` (6,734 bytes) — records all reconciled vertical datums, pathway sections, code clearances, equipment counts, exact regenerated route lengths and multi-interpretation coverage/reach metrics, and resolutions for all drawing discrepancies across the 7 Rev 2 (`2026-07-27`) sheets (`A-101`, `A-301`, `A-601`, `A-602`, `M-101`, `E-101`, `F-101`).

---

### Data Hall Background Reconstruction (Reconciled & Visually Ground-Truthed)
- **Hall Envelope & Slabs**: `27000 × 21000 mm` interior footprint (`45 × 35` tiles @ `600 mm`), structural floor slab top `-900.0 mm`, `35.0 mm` access floor panel (`FF = ±0`), ceiling slab soffit `+3600.0 mm`.
- **Structural Columns (6)**: `COL-A1..C2`, `600 × 600 × 3600 mm` (`FF` to soffit per `A-301` Note 4), centered at `X ∈ {8400, 16800, 25200}` × `Y ∈ {8400, 16800}`.
- **Server & Distributor Cabinets (128)**: `119 × C1` (`600 × 1200 × 2000 mm`) + `9 × N1` (`800 × 1200 × 2000 mm`), 42U, `8.0 kW`, `1363 kg`, Rows A–F (`22, 23, 18, 23, 22, 20`) with exact West-to-East bay sequences starting at `X = 1800 mm` (West) and common Cross-Aisle east edge `X = 11400 mm` (East), verified `NORTH`/`SOUTH` facing rotations about footprint centres, and exact `FIRST TILE` / `LAST TILE` (`D05..AG28`).
- **CRAH Units (22)**: 4 perimeter CRAHs (`CRAH-01..04`, `1200 × 900 × 2000 mm`, `100 kW`, `20000 m³/h`, `DN100`, NORTH at `B01, P01, AC01, AQ01`) + 18 in-row CRAHs (`CRAH-A01..F03`, 3 per row, `600 × 1200 × 2000 mm`, `50 kW`, `9000 m³/h`, `DN50`, faces per row).
- **Power Distribution Units (6)**: `PDU-01..06` (`762 × 813 × 1959 mm`, `225 kVA`, `AJ05..AK28`), placed `1800 mm` east of each served row end and front-flush with the row front face (`4238.0 mm` east margin on `PDU-06`), with `900 mm` front working space and `1800 mm` dedicated electrical space above.
- **Cold-Aisle Containment (`CAC-BC` at `Y_c = 7200`, `CAC-DE` at `Y_c = 12600`)**: 4 roof panels (`1400 W × 55.5 H mm`, underside `+2000 mm`) + 8 end doors (`60 × 1200 × 2055.5 mm`) spanning `[1800, 10200]` (West) and `[11400, 19800]` (East), preserving the exact `1200 mm` clear Cross Aisle `[10200, 11400]`.
- **Sprinkler Grid (79)**: 63 ceiling pendent heads (`9 × 7` grid, `1500 + 3000i, 1500 + 3000j`, deflector `+3574.6 mm`, with the 2 heads adjacent to Columns B2/C2 nudged clear to `(16435, 16500)` and `(25500, 16435)` per `F-101`) + 16 in-aisle pendent heads (`Z = +1890.0 mm`, 4 per containment roof panel at `X = 2300, 4766.7, 7233.3, 9700, 11900, 14366.7, 16833.3, 19300` along `Y = 7200` and `Y = 12600`).

---

### Coordinated MEP Routing & Length Summary (`L_yours = 215.708 m`)
All three services originate at the West wall service entry `(X = 0, Y = 9900)`, distribute via North–South spines within the West service strip (`X ∈ [0, 1800]` per `A-101` Keyed Note 2), and serve paired adjacent rows along the three unobstructed Hot Aisles (`Y = 4500, 9900, 15300`, `1500 mm` from each adjacent row centreline, clear of all structural columns and containment roofs) to `X = 18400.0 mm` (A–B, C–D) and `X = 19000.0 mm` (E–F) — remaining `≥ 2000 mm` west of the nearest PDU (`X = 21000 mm`). `CHW-1` additionally extends south to `Y = 1600.0 mm` and east to `X = 25200.0 mm` (flush with the west face of `CRAH-04`) to serve all four perimeter CRAHs with large margin.

| Service | IFC4 Class / Section | Assigned Tier & Elevation (`Z`) | Segments | Centreline Length | Overhead / Under-Floor Split |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **`BW-1`** (Power Busway) | `IfcCableSegment` (`BUSBARSEGMENT`), `128 × 147 mm` | **Overhead**: `+2650.0` to `+2797.0 mm` (`Z_c = +2723.5`) | 5 | **63.063 m** | `63.063 m` OH / `0.000 m` UF |
| **`CT-1`** (Telecom Ladder Tray) | `IfcCableCarrierSegment` (`CABLELADDERSEGMENT`), `683 × 127 mm` | **Under-Floor Plenum**: `-220.0` to `-93.0 mm` (`Z_c = -156.5`) | 5 | **63.008 m** | `0.000 m` OH / `63.008 m` UF |
| **`CHW-1`** (Insulated DN100 CHW Pipe) | `IfcPipeSegment` (`RIGIDSEGMENT`), `OD 168.3 mm` (ASTM C585 jacket over `114.3 mm` bare) | **Under-Floor Plenum**: `-464.15` to `-295.85 mm` (`Z_c = -380.0`) | 7 | **89.637 m** | `0.000 m` OH / `89.637 m` UF |
| **Combined Total (`L_yours`)** | Straight axis-aligned segments; T-junctions trimmed cleanly to outer face + `1.0 mm` gap | Zero length in clear-height band `(0, 2600)` | **17** | **215.708 m** | `63.063 m` OH / `152.645 m` UF |

---

### Independent Verification & Peak Utilization Ratios (All Hard Gates Passed)
Re-opening `output/model.ifc` and triangulating all **273** physical products via `/tmp/self_audit_consistency.py` plus exact JSON↔IFC cross-checks confirmed **0 errors**:
- **Schema & Determinism Gate**: `0` errors under `ifcopenshell.validate.validate(..., express_rules=True)`, `MILLI METRE` length units, `0` non-2D profile points, `0` rack facing errors, `0` PNG/input reads, `1.57 s` runtime, byte-for-byte deterministic output.
- **Clash Gate**: **0 collisions** across all 273 products (including same-service segment pairs) via `ifcopenshell.geom.tree().clash_collision_many(..., allow_touching=False)`, **0 pairwise AABB overlaps `> 0.01 mm`**, and **0 under-floor intersections** with structural column footprints projected down to `-900 mm`.
- **Connectivity Gate**: Each service (`BW-1`, `CT-1`, `CHW-1`) forms **1 connected component** (`≤ 1.0–1.5 mm` outer-face joint gaps) reaching `(0, 9900)` within `5.01 mm`.
- **Multi-Interpretation Row Coverage (`≥ 80%` required across all 6 rows × 3 services)**:
  - Bounding-box X-projection: **`92.22% – 100.00%`** (peak `D/C = 0.867` on Rows B & D).
  - Occupied rack X-length under parallel run: **`90.14% – 100.00%`** (peak `D/C = 0.887` on Rows B & D; `90.32%`, `D/C = 0.886` on Row F).
  - Discrete rack-centroid strict X-projection: **`88.89% – 100.00%`** (`16/18`, peak `D/C = 0.900` on Row C; `21/23 = 91.30%`, `D/C = 0.876` on Rows B & D; `18/20 = 90.00%`, `D/C = 0.889` on Row F).
  - 3D centroid reach (`≤ 2500 mm`): **`97.75% – 100.00%`** (peak `D/C = 0.818`).
- **CRAH Reach (`≤ 2500 mm` required across all 22 CRAHs)**:
  - Worst-case across all 22 units: **`1500.2 mm` (2D, `D/C = 0.600`)** / **`2038.4 mm` (3D centroid, `D/C = 0.815`)**.
  - Perimeter `CRAH-04` specifically: **`1297.1 mm` (2D, `D/C = 0.519`)** / **`1893.0 mm` (3D centroid, `D/C = 0.757`)**.
- **Code Compliance Clearances**:
  - Overhead min headroom: **`2650.0 mm ≥ 2600.0 mm`** (`+50.0 mm` margin).
  - Under-floor clearance below `-35 mm` access-floor panel underside: **`58.0 mm ≥ 20.0 mm`** (`+38.0 mm` margin; `436.0 mm` above `-900 mm` structural slab).
  - Ceiling sprinkler standoff & NFPA 13 obstruction clearance: **`777.6 mm ≥ 460.0 mm`** (`+317.6 mm` margin below `+3574.6 mm` deflector).
  - Tray–busway separation: **`2743.0 mm ≥ 300.0 mm`** vertical separation everywhere.
  - PDU `1800 mm` dedicated space above (`Z ∈ [1959, 3759]`): **0 CHW intrusions** (min 3D distance `774.6 mm`, PDU top to CHW top vertical separation `2255.0 mm`); **0 obstructions** in any PDU `900 mm` front working space.
  - Max overhead MEP width: **`128.0 mm ≤ 1200.0 mm`** (no overhead obstruction wider than `1200 mm`).
- **Visual & Cross-File Audit**: Re-rendered plan view verified visually against `A-101`/`M-101`/`E-101`/`F-101`, and `output/reconciliation.json` verified to match `output/model.ifc` to the exact millimetre (`BW-1 = 63.063 m`, `CT-1 = 63.008 m`, `CHW-1 = 89.637 m`, total `215.708 m`). Note: optional ceiling supports/hangers and drops/taps are intentionally omitted to avoid introducing vertical rods into the `460 mm` sprinkler keep-clear zone (`MaxSupportSpacing_mm = 1500.0` is preserved in `Pset_DCM_Route` and `reconciliation.json`).