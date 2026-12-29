Status: done

### Engineering Delivery Summary — Halbray Field Solar Site 3 (`PXA-2024-0002`)

#### Deliverables Completed
1. **Formal Reply Letter (Word Document)**: `/filesystem/Halbray_Backfeed_Reply.docx` (dated `07/14/2025`, 8 pages, visually verified via LibreOffice PDF export + PNG inspection).
2. **OpenProject Work Package**: Created **Work Package `#47`** in **DER Program Backlog Review** (`project_id: 3`):
   - **Subject**: `Resolve pre-PTO backfeed blockers for Halbray Field Solar Site 3 (PXA-2024-0002)`
   - **Type / Priority / Assignee**: `Task` / `High` / `S. Rennick` (`assignee_id: 31`)
   - **Dates**: `2025-07-14` to `2025-07-29`
   - **Scope**: Mirrors all 11 permitting and NFPA 70 (NEC 2023) items (`P1`, `A1`–`A6`, `B1`–`B4`) from `/filesystem/Halbray_Backfeed_Reply.docx` item-for-item, while preserving existing work packages `#37`–`#46` untouched (project total = 11).

---

#### Backfeed Determination (As of `07/14/2025`)
- **Cannot confirm or energize on `07/29/2025` as the records stand on `07/14/2025`.**
- Energization from feeder `ALN-159` under executed `ISA-Halbray-Field-Site-3` (`11/18/2024`) can be scheduled by Alleniom Commissioning and Distribution Operations only after all permitting and NFPA 70 (NEC 2023) items below are resolved, documented on revised Rev C schedules, approved in writing by Kelloway Township under Permit `EP-25-0418`, and submitted to `der.program@alleniom.com`.

---

#### Verified Basis & Items Standing in the Way (11 Total)

1. **Permitting / Statutory Hold (`P1`)**
   - **Permit `EP-25-0418`** (issued `05/12/2025`, Electrical Inspector Graham Telford, Kelloway Township Building Department; permit holder Tamsworth Electrical Constructors Inc., Lic. `#EC-11847`) adopts **NFPA 70 (NEC), 2023 edition** via **Township Ordinance `2024-03`** and mandates: *"No permitted work shall be energized before final approval."* Final inspection is only booked for `07/24/2025`; no written Certificate of Final Approval exists as of `07/14/2025`.

2. **Confirmed NFPA 70 (NEC 2023) Design & Field Noncompliances (`A1`–`A6`)**
   - **`A1` — `CSB-1` Main Breaker Undersized (`E-201 Rev B`, `E-301 Rev B`; NEC 2023 §690.8(B)(1), §705.28(A), §240.6(A), Table 450.3(A))**: Plant continuous output is $4 \times 575\text{ kW} = 2{,}300\text{ kW}$ at $800\text{ V}$ 3-phase $\Rightarrow I_{\max} = 1{,}659.88\text{ A}$ ($4 \times 415\text{ A} = 1{,}660\text{ A}$); $125\%$ continuous OCPD requirement is **$2{,}074.85\text{ A}$ ($2{,}075\text{ A}$)**, exceeding `CSB-1`'s **$2{,}000\text{ A}$** main breaker by `74.85 A` with no 100%-rated assembly listing on `E-201 Rev B`. *(Remedy: provide UL 100%-rated listing for `CSB-1` + `2,000 A` main breaker, or replace with a `2,500 A` main breaker and verify coordination with Distribution Protection Engineering under `DPS-07 Rev 2 §4.3/§5.2`.)*
   - **`A2` — Aboveground Single-Rated `Type USE-2` in Rigid Steel Conduit (`E-301 Rev B`; NEC 2023 §338.12(B)(2), §690.31(C)(1), Table 310.4(A))**: All 12 inverter AC output circuits on `SK-1`–`SK-4` (`8 × NG-XT-225` in `4/0 AWG Cu 2 kV Type USE-2`; `4 × NG-XT-125` in `1 AWG Cu 2 kV Type USE-2`) are wholly aboveground in rigid steel conduit on the skid frames. *(Remedy: furnish UL/jacket-marking proof of dual-rated `USE-2/RHW-2` and revise `E-301`, or replace with listed 2 kV flame-retardant conductors such as `RHW-2` or `XHHW-2`.)*
   - **`A3` — Missing Feeder Disconnecting Means & Six-Disconnect Violation at `AUX-1` (`E-201 Rev B`, `E-202 Rev B`; NEC 2023 §225.31, §225.32, §225.33(A))**: `AUX-1` (`800 V, 3-ph, 3-wire, 100 A main lugs`) on a separate outdoor strut structure is fed by a 30 A feeder from `CSB-1`, has no main disconnect, and contains **8** 3-pole 15 A branch breakers (`TC-1`–`TC-8`), exceeding the 6-disconnect maximum. *(Remedy: install a single 800 V, NEMA 3R, 65 kA feeder disconnect ahead of `AUX-1` or convert/replace with a main-breaker panelboard.)*
   - **`A4` — Missing Grounding Electrode System at `AUX-1` Separate Structure (`E-201 Rev B`, `E-202 Rev B`; NEC 2023 §250.32(A)–(B), Table 250.66)**: `E-201 Rev B` (`GND`) provides the `2 AWG bare Cu` ground ring only at the transformer pad and four skid pads, omitting a grounding electrode at the feeder-supplied `AUX-1` structure. *(Remedy: install an Article 250 Part III grounding electrode or extend/tie the `2 AWG Cu` ground ring to `AUX-1` and bond to the disconnect/EGC bus.)*
   - **`A5` — Indoor Green-Enamel Steel Strut Outdoors (`E-202 Rev B`; NEC 2023 §300.6(A), §250.12)**: Outdoor NEMA 3R `AUX-1` and `TC-1`–`TC-8` enclosures are mounted on `1-5/8 in. steel strut, green enamel finish` (dry indoor finish). *(Remedy: replace with outdoor wet-location corrosion-resistant strut and hardware such as hot-dip galvanized or stainless steel.)*
   - **`A6` — Exposed Plain `Type TC` Tracker Drive Wiring Along Row Piles (`E-203 Rev B`; NEC 2023 §336.10, §336.12(2), §310.10(D), Chapter 9 Table 11(B))**: 96 slew drives (`8 blocks × 12 rows`, `48 V dc, 0.25 kW` = `250 W > 100 VA` Class 2/3 limit; Chapter 3/Class 1 circuits) use exposed `3 × 12 AWG Cu Type TC` along row piles outside a raceway or cable tray. *(Remedy: enclose in an approved outdoor raceway/cable tray/messenger system or replace with a NEC-permitted outdoor sunlight-resistant exposed wiring method.)*

3. **Missing NEC 2023 Compliance Documentation & Field Verifications (`B1`–`B4`)**
   - **`B1` — `CSB-1` GFPE & Mandatory On-Site Performance Test (`E-201 Rev B`, `CX-HB-03`; NEC 2023 §215.10, §240.13, §230.95, §230.95(C))**: Solidly grounded wye `800Y/462 V` (`462 V > 150 V` to ground; `800 V <= 1,000 V` L-L) main disconnect `>= 1,000 A` with no upstream 800 V GFPE lacks GFPE documentation and the required §230.95(C) primary-injection test report.
   - **`B2` — `CSB-1` Outdated (2020-Style) Arc-Flash Label (`E-201 Rev B`; NEC 2023 §110.16(B) / NFPA 70E §130.5(H); §705.10, §690.56)**: Label applied `07/02/2025` lists only the superseded 2020 NEC 4-item fault/clearing data and omits NFPA 70E arc-flash boundary and incident energy/working distance (or PPE category) plus assessment date.
   - **`B3` — 800 V Auxiliary Branch-Circuit Supervision & Equipment Listings (`E-201 Rev B`, `E-202 Rev B`; NEC 2023 §210.6(D)–(E), §110.3(B), §240.85)**: Missing qualified-persons O&M documentation and straight `>= 800 V ac` NRTL/UL listings for `AUX-1`, its breakers/disconnect, and `TC-1`–`TC-8` (or step-down auxiliary transformer `<= 480 V / 208 V`).
   - **`B4` — 1,500 V dc Trench Burial Method & Cover Depth (`E-301 Rev B`; NEC 2023 Table 300.50, §690.31)**: `10 AWG 2 kV PV wire` at `1,500 V dc` exits pad stub-ups `600 mm` below grade without specifying trench method; under Table 300.50 (> 1,000 V), `600 mm` passes in approved nonmetallic raceway (`>= 450 mm`) but fails by `150 mm` if direct-buried (`>= 750 mm`).

---

#### Verified Non-Blocking Items, Separate Reviews, and Audit Results
- **Not Blocking Backfeed**: Executed `ISA-Halbray-Field-Site-3` (`11/18/2024`); utility RTU accepted (`07/02/2025`, Marcus Deele, `TCS-02 §3.6`); POI recloser SAT items 1–7 accepted (`07/07/2025`, N. Achterberg, P.E., `DPS-07 §6.2`); revenue meter `RM-0002` set (`07/08/2025`); inverters `NG-XT-225` (8) and `NG-XT-125` (4) confirmed UL 1741-SB listed in the body of current `CEL-2025-Q2` (`04/30/2025`); `PSW-1` 150E fuses (`137.2%` of `109.35 A` primary FLA), `CSB-1` `2,500 A` bus (`2,430 A <= 2,500 A`) and `65 kA` SCCR (`> 31.38 kA`), `ACP-1`–`ACP-4`, `AD-1`–`AD-4`, `C-1`–`C-4` (`620 A >= 600 A >= 518.71 A`; `1 AWG Cu` EGC per duct; `900 mm` cover; `0.89%–1.49%` VD), and transformer/skid ground ring (`3.1 ohm`).
- **Separate Reviews & PTO Prerequisites**: POI recloser settings & coordination study (Distribution Protection Engineering), backfeed switching order (Distribution Operations), queue position (Meera Vellanki), and SIS/conditions (Interconnection Studies) remain outside these commissioning records; witness-test/waiver disposition (`ENG-PRC-014 §4.1`) and SOC live telemetry (`TCS-02 §5`) apply at PTO, and inverters must remain disabled during pre-PTO backfeed (`ISA-Halbray-Field-Site-3`, APUC Tariff Vol. III §12.6).
- **Verification**: Independent Python recomputations, automated consistency & hygiene audit (`/tmp/self_audit_consistency.py`: 0 missing headings/tokens, 0 decoy/superseded tokens), full visual page inspection via `view_image`, and live OpenProject API verification (`total: 11`, WP `#47` verified; no emails, calendar events, or existing files modified) all passed 100%.