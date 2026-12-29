Status: done

### Deliverable Issued
- **Verification Memorandum**: `/filesystem/Thelbridge_Verification_Memo_Item048_BlockB.docx` (built directly on `/filesystem/Thelbridge_Verification_Memo_TEMPLATE_v2.docx`, preserving the exact Thelbridge letterhead, header block, all five verbatim sections `1.  PURPOSE` through `5.  CONCLUSION AND RECOMMENDATION`, and signature block under Adrian Vance dated `07/20/2026`; no pre-existing workspace files were modified).

---

### Disposition & Register Status
- **Disposition**: **`NOT VERIFIED`**
- **Package A Verification Register Status (Item 048)**: **`Open`** (not closed; excavation hold-point **not released**)
- **Impact on Planned `08/10/2026` Excavation Start**: **Not achievable — must be deferred.** Only 21 calendar days separate `07/20/2026` from `08/10/2026`, which is insufficient to complete a full shoring redesign and drawings (`31-SH-B Rev.3`), a sealed Block B hydrogeologic/dewatering plan (`31-DW-B`), an Ohio EPA NPDES discharge permit, the joint EOR/Kelbrook permanent-work impact study and missing `S-201` cutoff-wall detail, EOR concurrence, Thelbridge verification, relief-well/piezometer installation, and the mandatory 72-hour confirmation hold. Under Rachel Marlbeck's `07/06/2026` NTP hold-point directive, mobilization and excavation may not proceed. Block B plant-room excavation lies on the critical path to the `11/06/2026` podium topping-out milestone (MPR No. 14 §3.1), requiring a revised recovery schedule from Rowan Bay. *(Unaffected baseline: the `07/22/2026` Level-3 concrete placement is governed independently by Items 052, 053, 057, 050, and 055 and is not gated by Item 048.)*

---

### Key Quantitative Verification Results (Python Independently Verified)

1. **Logged Groundwater & Subsurface Baseline (`KGI-2024-0417 Rev.2`, Appendix A through `06/28/2026`, `KGI-FO-2026-0528`)**:
   - Shallow phreatic water table: **El. `742.0`** (57 readings across `P-01, P-03, P-09`: `El. 741.6–742.4`; cut-face seepage `El. 741.8–742.2`).
   - Deep confined aquifer piezometric head (SW-GW below `El. 720.0`): **El. `738.0`** (38 readings across `P-04, P-08`: `El. 737.7–738.3`; unaffected by Block A well-points, Block B fill, or pile driving).
   - Controlling CL clay aquitard (`El. 738.0–720.0`, `18.0 ft`, `γ = 120 pcf`): **`Su = 900 to 1,100 psf`** (`KGI-2024-0417 Rev.2 §6.3`, p. 13; controlling per `CB-DBM-001 Rev.2 §9`), normally consolidated (`Cc = 0.28`, `e0 = 0.92`, `σ'0 = 1,850 psf`, `σ'p = 1,900 psf`, `OCR = 1.03`, `cv = 4.4×10⁻⁴ cm²/s` per `VMT-2025-0109-CON`).

2. **Base Heave (`R2.2`) & Piezometer Stop-Work Trigger (`R2.7`)**:
   - `6.0 ft` clay plug (`El. 726.0–720.0`): `W = 720.0 psf`, factored `0.9W = 648.0 psf` (`DBM §6.2`).
   - Unpumped/pump-failure (`El. 738.0`): `u = 1,123.2 psf` -> `FS = 0.58` (unfactored `0.64 < 1.00`, immediate blow-in).
   - Target depressed head (`El. 726.5`): `u = 405.6 psf` -> `FS = 1.60 ≥ 1.50` (conditionally sound **only** with a sealed, redundant, permitted Block B dewatering system).
   - **R2.7 trigger failure**: Stop-work trigger `> El. 727.0` allows `u = 436.8 psf` -> **`FS = 1.48 < 1.50`**, violating `DBM §6.2` before work stops (exact `FS = 1.50` threshold is **`El. 726.92`**; warning must be set at `El. 726.0` [`FS = 1.73`] and stop-work at `≤ El. 726.5` [`FS = 1.60`]).

3. **Sheet-Pile Toe Embedment (`R2.4`) & Cascade Overstress (`R2.5`, `R2.6`)**:
   - Free-field above-subgrade loading (`R2.3`) is arithmetically verified (`P_soil = 11,622.2 lb/ft`, `P_w = 7,987.2 lb/ft`, total `19,609.4 ≈ 19,610 lb/ft`, `M_D = 237,275 ≈ 237,293 ft-lb/ft`, `σ_v0 = 3,106 psf`), but **incomplete** (omits abutting Grid `3` mat / Grid `H` pile surcharges and below-subgrade differential hydraulic head required by `GIR §8.2` Item 3).
   - **Unsupported `Su = 1,400 psf`**: Rev.2 carries `Su = 1,400 psf` from Rev.1 `§3.2` (citing a non-existent GIR `Table 6.2`) instead of controlling GIR `§6.3` `Su = 900–1,100 psf`. Recomputing across the GIR range (`D = 6.5 ft`, `z_p = 22.75 ft`):
     - `Su = 1,100 psf`: `pn = 1,294 psf`, **`FS_toe = 0.81 << 1.50`** (`D_req = 11.0 ft`), `Th = 14,002 lb/ft`, `T_des = 89.4 kips`, `PZ-35 M_max = 137.0 > 121.25 kip-ft/ft` (**`M_allow/M_max = 0.88 < 1.00`, overstressed**).
     - `Su = 1,000 psf`: `pn = 894 psf`, **`FS_toe = 0.56 << 1.50`** (`D_req = 14.8 ft`), `Th = 15,736 lb/ft`, `T_des = 100.5 kips`, `M_max = 166.0 kip-ft/ft` (`ratio = 0.73`).
     - `Su = 900 psf`: `pn = 494 psf`, **`FS_toe = 0.31 << 1.50`** (`D_req = 23.2 ft`), `Th = 17,469 lb/ft`, `T_des = 111.5 kips`, `M_max = 196.8 kip-ft/ft` (`ratio = 0.62`; waler line load `17.5 kips/ft` exceeds `15.7 kips/ft` checked in Rev.1 `§11.4`).
   - Additional R2.4/R2.6 defects: tip `El. 719.5` penetrates `0.5 ft` into refusal SW-GW (`N ≥ 50/6 in`) without stratum-transition adjustment, aquitard short-circuit protection (`GIR §9.6`), or verified driveability; internal equilibrium mismatch (`Pp,allow = 10,807 > Pp,eq = 10,430 lb/ft`, understating `Th` as `8,803` vs `9,180 lb/ft`); sheet-pile web shear check omitted.

4. **Tieback Ground Anchors (`R2.5`) — Four Disqualifying Defects**:
   - **Wrong stratum**: `El. 745.5` at `20°` with `25 ft` free + `24 ft` bond seats the entire bond zone at **`El. 736.95` to `El. 728.74`** — 100% inside the NC CL clay and **`8.74 ft` above** SW-GW (`El. 720.0`, which requires `74.6 ft` free length alone at `20°`), invalidating the `20 psi` dense sand/gravel bond stress and ignoring cohesive creep.
   - **Cascade load increase**: `T_des` rises from `56.2 kips` to **`89.4–111.5 kips`** under GIR `Su`.
   - **Substandard FS even on submitted loads**: `FS_anchor = 108.6 / 56.2 = 1.93 < 2.00` (`1.85` at `Th_eq = 9,180 lb/ft`), plus equivocation of `20 psi` as "design" stress (Rev.1 `§10.4`) vs. "ultimate" capacity (Rev.2 `§R2.5`).
   - **Physical collision**: `46.0 ft` horizontal reach behind all four walls directly intersects existing Block B pipe piles north of Grid `H` and passes through/under the completed Blocks A/B basement mat west of Grid `3` (underside `El. 731.5`).

5. **Design Check Carryover & Supersession Hygiene**:
   - **Can carry forward**: Pit geometry (`68 × 44 ft`, `El. 750.0` to `726.0`), codes, stratigraphy, `250 psf` construction surcharge (`RFI 058`), logged groundwater elevations (`El. 742.0 / 738.0 / 720.0`), and unit weights (`118 / 120 / 130 pcf`).
   - **Conditional only**: `R2.2` base-heave arithmetic (`FS = 1.60` at `El. 726.5`), strictly contingent on a sealed, redundant, permitted Block B dewatering system.
   - **Cannot carry forward**: `R2.1` (unengineered narrative; `31-DW-A Rev.1`, sealed by Halvard himself, excludes Block B; no NPDES permit; CO-19 unexecuted), `R2.3` (incomplete loading), `R2.4`, `R2.5`, `R2.6`, `R2.7`, and retained stale Rev.1 sections (`§8` dry overturning/sliding, false `§4.4`/`§12.3` proximity claims, obsolete `§13.1`/`§13.2` `31-DW-A` and `75-kip` lock-off references, and mis-mapped Rev.2 Table 1 section numbers).

6. **Impact on Permanent Work Already Built at Block B (and Adjacent Block C)**:
   - **48 Block B Driven Pipe Piles & Caps (driven `11/06–11/21/2025`, caps cast `12/2025`, Open Item 049)**: Ongoing 12-ft fill consolidation (`6.7–7.3 in`) already reverses upper-shaft friction to downdrag (`Q_all = 197.5 kips` vs. `227–265 kips` demand, `util = 1.15–1.34`, `FS = 1.49–1.74 < 2.00`). Adding `11.5 ft` confined drawdown (`Δu = 717.6 psf` at `El. 720.0`, `Δσ'_avg = 358.8 psf`) raises total virgin clay consolidation to **`8.2–8.8 in`** (`+1.5 in` incremental; `2.4 in` standalone), compounding downdrag, while `46.0-ft` tiebacks and adjacent 24-ft unloading directly threaten the southernmost row of six piles on Grid `H`.
   - **Blocks A/B 3.0-ft Basement Mat (cast `01/12/2026`, underside `El. 731.5`, Open Item 050 where `0.9D/u = 0.96 < 1.00`) & Exterior Walls (cast `03/2026`)**: Cutting `5.5 ft` below the mat underside directly east of Grid `3` risks undermining, concrete cracking, and waterstop/waterproofing rupture at joints `B-2, F-2, K-5` (seepage at `C-4` already active under Open Item 056). Visual inspection of `S-101 Rev.4` and `S-201 Rev.4` also exposed that `S-101` refers to `S-201/4` for the plant-room cutoff-wall interface, whereas actual `4/S-201` is the Wall-to-Mat Waterstop detail — no cutoff-wall interface detail exists.
   - **Block C Spread Footings (Open Item 051)**: High-permeability SW-GW aquifer transmits `11.5-ft` drawdown radially beneath Block C, where monitored settlement is already **`0.61 in`** (`06/26/2026`, `MP-7`) against `1.0 in` total / `0.5 in` differential (`Spec 31 20 00 §3.6`), and `CB-GEO-007` omitted primary clay consolidation (`5.4 in` at `Δσ = 900 psf`, rising to `7.1 in` with `358.8 psf` drawdown).

---

### Pre-Excavation Deliverables & Responsible Parties
1. **Sealed Integrated Shoring Redesign & Drawings (`31-SH-B Rev.3`)** — *Kesterline Engineering, PC (B. Halvard, PE) via Rowan Bay Constructors*.
2. **Sealed Block B Dewatering & Relief-Well Design Package (`31-DW-B`) + Ohio EPA NPDES Discharge Permit** — *Rowan Bay Constructors, Inc. & Delegated Dewatering Engineer (Kesterline / Specialty PE)*.
3. **Joint Permanent-Work SSI & Drawdown Impact Evaluation + Missing `S-201` Cutoff-Wall Interface Detail + EOR Formal Concurrence (NET)** — *Calloway Braddock Structural Engineers (G. Nash, PE) & Kelbrook Geotechnical (A. Roscombe, PE)*.
4. **Post-Verification Field Instrumentation, Relief-Well Installation & Mandatory 72-Hour Piezometer Hold (`≤ El. 726.5`)** — *Rowan Bay Constructors, Inc. (M. Whitfield) with Kelbrook/Vantree QA witness*.
5. **Written Hold-Point Verification & Register Closure (Items 048, 049, and Item 056 groundwater component)** — *Thelbridge Project Management Services (A. Vance, with R. Nimkar)*.

---

### Register Entry to Record (`Thelbridge_Verification_Register_PkgA.xlsx`, Item 048)
- **Response by**: `A. Vance (Thelbridge)`
- **Response date**: `07/20/2026`
- **Status**: `Open` *(Verification date: `—`, not closed)*
- **Response / Disposition**: *"NOT VERIFIED (Item remains Open — hold-point NOT released; 08/10/2026 excavation start deferred). Kesterline Submittal 31-SH-B Rev.1 (06/11/2026) as supplemented by Rev.2 (KE-L-2026-0713, 07/13/2026) properly withdraws the dry-excavation assumption and adopts logged groundwater elevations (El. 742.0 shallow; El. 738.0 confined; El. 720.0 aquifer top), and R2.2 base-heave arithmetic (FS = 1.60 at El. 726.5) is conditionally sound only with redundant engineered depressurization. However, the design fails verification on multiple critical grounds: (1) R2.4 toe embedment adopts unsupported Su = 1,400 psf instead of controlling GIR §6.3 Su = 900–1,100 psf, collapsing FS_toe to 0.31–0.81 (<< 1.50), penetrates 0.5 ft into refusal SW-GW without driveability/aquitard-seal proof, and overstates passive reaction (Pp,allow > Pp,eq); (2) R2.5 tiebacks (25 ft free / 24 ft bond at 20°) place the entire bond zone in CL clay (El. 736.95–728.74, 8.74 ft above SW-GW), invalidate the 20 psi sand/gravel bond stress, fail minimum FS >= 2.00 even on submitted loads (FS = 1.93), suffer cascade load increase to 89.4–111.5 kips, and physically collide over their 46.0-ft horizontal reach with existing Block B piles (Grid H) and the completed Blocks A/B mat (Grid 3); (3) R2.6 PZ-35 Grade 50 is overstressed in flexure (137.0–196.8 > 121 kip-ft/ft) under GIR Su, omits web shear, and leaves waler/deflection checks invalid; (4) R2.7 stop-work trigger (> El. 727.0) permits FS_heave = 1.48 < 1.50 (violating DBM §6.2; cliff El. 726.92); (5) R2.3 omits abutting mat/pile surcharges and below-subgrade differential head (GIR §8.2 Item 3), while Rev.2 Table 1 mis-maps Rev.1 sections and leaves stale dry-load §8, false proximity claims (§4.4, §12.3), and 31-DW-A sequence (§13.1) in force; (6) R2.1 lacks a sealed Block B dewatering/hydrogeologic plan (31-DW-A excludes Block B), backup redundancy, and Ohio EPA NPDES permit (GIR §9.6); and (7) unanalyzed 11.5-ft drawdown and adjacent 24-ft cut threaten permanent Block B piles (compounding fill consolidation from 6.7–7.3 in to 8.2–8.8 in and downdrag util 1.15–1.34, Item 049), the Blocks A/B mat/waterproofing (Items 050/056; missing S-201 cutoff-wall detail), and Block C spread footings (0.61 in monitored, Item 051). Requires sealed 31-SH-B Rev.3 + drawings (Kesterline/Rowan Bay), sealed 31-DW-B + NPDES permit (Rowan Bay/Dewatering PE), joint permanent-work SSI/drawdown evaluation + S-201 cutoff-wall detail + EOR concurrence (Calloway Braddock/Kelbrook), coordinated closure of Item 049, and subsequent written Thelbridge verification prior to mobilization. See Verification Memorandum dated 07/20/2026."*

---

### Verification & Visual Audit Summary
- Automated consistency audit (`/tmp/self_audit_consistency.py`) confirmed: exact template letterhead/headers/five headings/signature block preserved; zero leftover placeholder strings; zero banned `*approv*` tokens; 100% bidirectional reference coverage between Section 2 and body; exact numerical match against independent Python solver; and workspace non-mutation (58 files total = 57 original + 1 deliverable).
- Visual ground-truthing confirmed both source drawings (`S-101 Rev.4`, `S-201 Rev.4`) and LibreOffice-rendered PDF pages (13 balanced pages with crisp tables, single-line footer, zero clipped text, and properly placed signature block on Page 13).