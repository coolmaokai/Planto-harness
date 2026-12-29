"""Meridian Data Center Phase 1 — Data Hall 1 (hall_seed005_d100) IFC4 Coordination & MEP Routing Model.

Self-contained, deterministic IFC4 generator using ifcopenshell==0.8.4 and numpy only.
All architectural, structural, equipment, containment, fire-protection, and MEP dimensions
are baked in as verified literals from the 7-sheet Rev 2 (2026-07-27) drawing set:
A-101, A-301, A-601, A-602, M-101, E-101, F-101.

Usage:
    python3 output/solution.py [output_ifc_path]
"""

import hashlib
import math
import os
import sys
import numpy as np
import ifcopenshell
import ifcopenshell.api
import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.unit
import ifcopenshell.guid


# ---------------------------------------------------------------------------
# 1. VERIFIED DRAWING LITERALS (ALL DIMENSIONS IN MILLIMETRES)
# ---------------------------------------------------------------------------

# L-shaped hall internal footprint (CCW, A-101, 45x40 tiles of 600 mm minus 8400x8400 NE cutout)
HALL_POLYGON_MM = [
    (0.0, 0.0),
    (27000.0, 0.0),
    (27000.0, 15600.0),
    (18600.0, 15600.0),
    (18600.0, 24000.0),
    (0.0, 24000.0),
]

# Vertical datums (A-602 General Construction Data governs; A-301)
SLAB_TOP_Z = -600.0
ACCESS_FLOOR_THK = 35.0
ACCESS_FLOOR_BOT_Z = -35.0
FINISHED_FLOOR_Z = 0.0
PLENUM_USABLE_TOP_Z = -55.0  # 20 mm clear below -35 mm panel underside (ANSI/TIA-942-B 8.6.2)
MIN_CLEAR_HEIGHT_Z = 2600.0
CEILING_SOFFIT_Z = 3050.0
CEILING_DEFLECTOR_Z = 3024.6  # 25.4 mm below soffit
IN_AISLE_DEFLECTOR_Z = 1890.0  # 110 mm below containment roof underside (+2000)
SPRINKLER_STANDOFF = 460.0
NFPA13_OBSTRUCTION_ZONE = 450.0

# Structural columns (8 inside L-shaped hall; 7200 mm grid offset 150 mm; 600x600 mm; Z in [0, 3050])
COL_SIZE = 600.0
COLUMNS = [
    ("COL-A1", "A", "1", 7050.0, 7050.0),
    ("COL-B1", "B", "1", 14250.0, 7050.0),
    ("COL-C1", "C", "1", 21450.0, 7050.0),
    ("COL-A2", "A", "2", 7050.0, 14250.0),
    ("COL-B2", "B", "2", 14250.0, 14250.0),
    ("COL-C2", "C", "2", 21450.0, 14250.0),
    ("COL-A3", "A", "3", 7050.0, 21450.0),
    ("COL-B3", "B", "3", 14250.0, 21450.0),
]

# Cabinet types (A-601): (width_mm, depth_mm, height_mm, ru, kw, load_kg)
CABINET_TYPES = {
    "C1": (600.0, 1200.0, 2000.0, 42, 8.0, 1363.0),
    "C2": (600.0, 1070.0, 2000.0, 42, 8.0, 1363.0),
    "N1": (800.0, 1200.0, 2000.0, 42, 8.0, 1363.0),
    "N2": (800.0, 1070.0, 2000.0, 42, 8.0, 1363.0),
}

# Row definitions (A-101, A-601): cross-aisle restarts all rows at X = 12600.0
ROW_DEFS = [
    {
        "row": "A",
        "y_cl": 3000.0,
        "depth": 1200.0,
        "facing": "SOUTH",
        "west_seq": [("C1", 4), ("CU", 1), ("C1", 4), ("N1", 1), ("C1", 4), ("CU", 1)],
        "east_seq": [("C1", 7), ("SP", 1), ("CU", 1), ("C1", 6)],
    },
    {
        "row": "B",
        "y_cl": 5935.0,
        "depth": 1070.0,
        "facing": "NORTH",
        "west_seq": [("C2", 4), ("CU", 1), ("C2", 3), ("OMIT600", 2), ("C2", 2), ("N2", 2), ("CU", 1)],
        "east_seq": [("C2", 2), ("OMIT600", 2), ("C2", 3), ("CU", 1), ("SP", 1), ("C2", 5), ("OMIT600", 2)],
    },
    {
        "row": "C",
        "y_cl": 8400.0,
        "depth": 1200.0,
        "facing": "SOUTH",
        "west_seq": [("C1", 4), ("CU", 1), ("C1", 3), ("OMIT600", 2), ("C1", 2), ("CU", 1), ("C1", 2)],
        "east_seq": [("N1", 1), ("OMIT600", 2), ("C1", 4), ("SP", 1), ("CU", 1), ("C1", 4), ("OMIT600", 2)],
    },
    {
        "row": "D",
        "y_cl": 11335.0,
        "depth": 1070.0,
        "facing": "NORTH",
        "west_seq": [("C2", 5), ("CU", 1), ("C2", 3), ("N2", 2), ("C2", 3), ("CU", 1)],
        "east_seq": [("C2", 8), ("SP", 1), ("CU", 1), ("C2", 6)],
    },
]

# Perimeter CRAHs (A-101, A-601, M-101): 1200 W x 900 D x 2000 H, NORTH, Y in [0, 900]
PERIMETER_CRAHS = [
    ("CRAH-01", "B01", 600.0, 0.0, 1200.0, 900.0, 2000.0, "NORTH", 100.0, 20000.0, "DN100"),
    ("CRAH-02", "P01", 9000.0, 0.0, 1200.0, 900.0, 2000.0, "NORTH", 100.0, 20000.0, "DN100"),
    ("CRAH-03", "AC01", 16800.0, 0.0, 1200.0, 900.0, 2000.0, "NORTH", 100.0, 20000.0, "DN100"),
    ("CRAH-04", "AQ01", 25200.0, 0.0, 1200.0, 900.0, 2000.0, "NORTH", 100.0, 20000.0, "DN100"),
]

# PDUs (A-101, A-601, E-101): 762 W x 813 D x 1959 H, front flush with served row front face
# Note: PDU-03 SW corner is at X=22400 (inside tile AL14 [22200,22800), 600 mm east of Row C end 21800, verified on E-101)
PDUS = [
    ("PDU-01", "A", "AN05", 23400.0, 2400.0, 762.0, 813.0, 1959.0, "SOUTH", 225.0),
    ("PDU-02", "B", "AM10", 22800.0, 5657.0, 762.0, 813.0, 1959.0, "NORTH", 225.0),
    ("PDU-03", "C", "AL14", 22400.0, 7800.0, 762.0, 813.0, 1959.0, "SOUTH", 225.0),
    ("PDU-04", "D", "AO19", 24000.0, 11057.0, 762.0, 813.0, 1959.0, "NORTH", 225.0),
]

# Cold-Aisle Containment CAC-BC (A-101, A-301 Detail 3, A-602)
# 4 roof panels split around Columns A1 [6750,7350], B1 [13950,14550] and CA [11400,12600] (2 mm clear of columns)
CAC_ROOF_PANELS = [
    ("CAC-BC-ROOF-01", 1800.0, 6748.0, 6370.0, 7900.0, 2000.0, 2055.5),
    ("CAC-BC-ROOF-02", 7352.0, 11400.0, 6370.0, 7900.0, 2000.0, 2055.5),
    ("CAC-BC-ROOF-03", 12600.0, 13948.0, 6370.0, 7900.0, 2000.0, 2055.5),
    ("CAC-BC-ROOF-04", 14552.0, 21000.0, 6370.0, 7900.0, 2000.0, 2055.5),
]
# 4 end doors (60 mm thick x 2055.5 mm tall; 2 mm clear of roof ends, cabinets, floor and columns)
CAC_END_DOORS = [
    ("CAC-BC-DOOR-01", 1738.0, 1798.0, 6472.0, 7798.0, 2.0, 2055.5),
    ("CAC-BC-DOOR-02", 11402.0, 11462.0, 6472.0, 7798.0, 2.0, 2055.5),
    ("CAC-BC-DOOR-03", 12538.0, 12598.0, 6472.0, 7798.0, 2.0, 2055.5),
    ("CAC-BC-DOOR-04", 21002.0, 21062.0, 6472.0, 7798.0, 2.0, 2055.5),
]

# 94 Ceiling Sprinkler Heads (F-101, Z_deflector = 3024.6 mm) + 10 In-Aisle Heads (Z_deflector = 1890.0 mm)
def build_sprinkler_coords():
    ceiling = []
    xs_full = [1250.0 + 2500.0 * k for k in range(11)]  # 1250 .. 26250
    # Rows 1..5 (Y = 1250, 3750, 6250, 8750, 11250): 5 x 11 = 55 heads
    for y in [1250.0, 3750.0, 6250.0, 8750.0, 11250.0]:
        for x in xs_full:
            ceiling.append((x, y))
    # Row 6 (nominal Y = 13750): east of cutout (X >= 18750) shifted to Y=14350 (=15600-1250) except X=21250 clear of Col C2
    for x in xs_full:
        if x in (18750.0, 23750.0, 26250.0):
            ceiling.append((x, 14350.0))
        else:
            ceiling.append((x, 13750.0))
    # Rows 7..10 (Y = 16250, 18750, 21250, 23750): west of NE cutout (X=18600), rightmost shifted to X=17350 (=18600-1250)
    xs_north = [1250.0, 3750.0, 6250.0, 8750.0, 11250.0, 13750.0, 17350.0]
    for y in [16250.0, 18750.0, 21250.0, 23750.0]:
        for x in xs_north:
            ceiling.append((x, y))
    # 10 In-aisle heads along CAC-BC centreline Y = 7135.0
    in_aisle_xs = [2300.0, 4275.0, 6250.0, 7850.0, 10900.0, 13275.0, 15050.0, 16866.7, 18683.3, 20500.0]
    in_aisle = [(x, 7135.0) for x in in_aisle_xs]
    return ceiling, in_aisle


# ---------------------------------------------------------------------------
# 2. TILE ADDRESS & EQUIPMENT LAYOUT EXPANSION
# ---------------------------------------------------------------------------

def tile_address(x_mm, y_mm):
    col_idx = int(math.floor(x_mm / 600.0))  # 0-based (0='A')
    row_idx = int(math.floor(y_mm / 600.0)) + 1  # 1-based
    letters = ""
    n = col_idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        letters = chr(ord("A") + rem) + letters
    return f"{letters}{row_idx:02d}"


def build_row_equipment():
    racks = []
    inrow_crahs = []
    row_extents = {}
    for rdef in ROW_DEFS:
        row = rdef["row"]
        y_cl = rdef["y_cl"]
        depth = rdef["depth"]
        facing = rdef["facing"]
        y0 = y_cl - depth / 2.0
        y1 = y_cl + depth / 2.0
        rack_num = 0
        crah_num = 0

        def place_seq(seq, x_start):
            nonlocal rack_num, crah_num
            x = x_start
            for kind, count in seq:
                for _ in range(count):
                    if kind in CABINET_TYPES:
                        w, d, h, ru, kw, load_kg = CABINET_TYPES[kind]
                        rack_num += 1
                        tag = f"RACK-{row}{rack_num:02d}"
                        racks.append({
                            "tag": tag, "row": row, "ctype": kind, "tile": tile_address(x, y0),
                            "x0": x, "y0": y0, "x1": x + w, "y1": y1, "w": w, "d": d, "h": h,
                            "facing": facing, "ru": ru, "kw": kw, "load_kg": load_kg,
                        })
                        x += w
                    elif kind == "CU":
                        w = 600.0
                        crah_num += 1
                        tag = f"CRAH-{row}{crah_num:02d}"
                        inrow_crahs.append({
                            "tag": tag, "row": row, "tile": tile_address(x, y0),
                            "x0": x, "y0": y0, "x1": x + w, "y1": y1, "w": w, "d": depth, "h": 2000.0,
                            "facing": facing, "kw": 50.0, "airflow": 9000.0, "conn": "DN50",
                        })
                        x += w
                    elif kind in ("SP", "OMIT600"):
                        x += 600.0
                    else:
                        raise ValueError(f"Unknown bay kind {kind}")
            return x

        place_seq(rdef["west_seq"], 1800.0)
        x_end_nominal = place_seq(rdef["east_seq"], 12600.0)
        row_racks = [r for r in racks if r["row"] == row]
        row_extents[row] = {
            "x_min": min(r["x0"] for r in row_racks),
            "x_max_installed": max(r["x1"] for r in row_racks),
            "x_max_nominal": x_end_nominal,
            "y_min": y0,
            "y_max": y1,
            "y_cl": y_cl,
            "facing": facing,
        }
    return racks, inrow_crahs, row_extents


# ---------------------------------------------------------------------------
# 3. COORDINATED UNDER-FLOOR PLENUM MEP ROUTING (ZERO CLASH, MIN LENGTH)
# ---------------------------------------------------------------------------
# Why under-floor plenum: A-602 Detail 4 proves ceiling deflector (+3024.6) minus
# 460 mm standoff = +2564.6 mm < +2600 mm minimum clear height -> NO OVERHEAD PATHWAY ZONE.
# Under-floor plenum Z in [-600, -55] (545 mm tall; >= 20 mm below -35 mm panel underside)
# is explicitly permitted for all 3 services (A-301 Note 3, A-602 Pathway Schedule, F-101 Note 7).
#
# Vertical Tier Allocation (all inside [-575, -70], 35 mm clear below panel, 25 mm above slab):
#   CT-1  (683 W x 127 H): Z in [-197.0, -70.0], z_c = -133.5 mm
#   BW-1  (128 W x 147 H): Z in [-217.0, -70.0], z_c = -143.5 mm  (non-crossing planar XY vs CT-1, >= 334.5 mm clear)
#   CHW-1 (OD 168.3 jacket): Z in [-575.0, -406.7], z_c = -490.85 mm (>= 189.7 mm vertical clear below BW-1 & CT-1)
#
# Butt-joint convention: every branch/turn segment is trimmed 1.0 mm clear of the mating
# outer face -> 0.000 mm solid overlap (passes allow_touching=False BVH) & 1.0 mm face gap
# (single connected component per service).

CT_W, CT_H, CT_ZC = 683.0, 127.0, -133.5
BW_W, BW_H, BW_ZC = 128.0, 147.0, -143.5
CHW_BARE_OD = 114.3
CHW_INSUL_THK = 25.4
CHW_JACKET_OD = 168.3  # ASTM C585 jacket OD per M-101 Note 4 (strictly encloses 114.3+2*25.4=165.1)
CHW_R = CHW_JACKET_OD / 2.0
CHW_ZC = -490.85

ENTRY_XY = (0.0, 12470.0)
JOINT_GAP = 1.0  # mm outer-face gap between adjoining same-service segments


def build_mep_segments():
    # Each segment dict: name, service, tag, axis ('X'|'Y'|'Z'), p0, p1, w, h, od
    segs = []

    def add_seg(name, service, ptag, axis, p0, p1, w=None, h=None, od=None):
        length = math.dist(p0, p1)
        assert length > 1.0, f"Degenerate segment {name}"
        if od is not None:
            r = od / 2.0
            if axis == "X":
                bbox = (min(p0[0], p1[0]), p0[1] - r, p0[2] - r, max(p0[0], p1[0]), p0[1] + r, p0[2] + r)
            elif axis == "Y":
                bbox = (p0[0] - r, min(p0[1], p1[1]), p0[2] - r, p0[0] + r, max(p0[1], p1[1]), p0[2] + r)
            else:
                bbox = (p0[0] - r, p0[1] - r, min(p0[2], p1[2]), p0[0] + r, p0[1] + r, max(p0[2], p1[2]))
        else:
            hw, hh = w / 2.0, h / 2.0
            if axis == "X":
                bbox = (min(p0[0], p1[0]), p0[1] - hw, p0[2] - hh, max(p0[0], p1[0]), p0[1] + hw, p0[2] + hh)
            elif axis == "Y":
                bbox = (p0[0] - hw, min(p0[1], p1[1]), p0[2] - hh, p0[0] + hw, max(p0[1], p1[1]), p0[2] + hh)
            else:
                bbox = (p0[0] - hw, p0[1] - hh, min(p0[2], p1[2]), p0[0] + hw, p0[1] + hh, max(p0[2], p1[2]))
        segs.append({
            "name": name, "service": service, "ptag": ptag, "axis": axis,
            "p0": p0, "p1": p1, "length": length, "w": w, "h": h, "od": od, "bbox": bbox,
        })

    # --- POWER BUSWAY BW-1 (West-spined dual-aisle comb; enters at Y=12100, 370 mm from entry) ---
    bw_hw = BW_W / 2.0  # 64.0
    bw_x_spine = 350.0
    bw_y_entry = 12100.0
    bw_y_cd = 9500.0
    bw_y_ab = 4050.0
    bw_x_east = 19910.0  # >= 88.8% nominal & installed row coverage across all rows
    add_seg("BW-SEG-01", "POWER", "BW-1", "X", (0.0, bw_y_entry, BW_ZC), (bw_x_spine - bw_hw - JOINT_GAP, bw_y_entry, BW_ZC), BW_W, BW_H)
    add_seg("BW-SEG-02", "POWER", "BW-1", "Y", (bw_x_spine, bw_y_ab - bw_hw, BW_ZC), (bw_x_spine, bw_y_entry + bw_hw, BW_ZC), BW_W, BW_H)
    add_seg("BW-SEG-03", "POWER", "BW-1", "X", (bw_x_spine + bw_hw + JOINT_GAP, bw_y_cd, BW_ZC), (bw_x_east, bw_y_cd, BW_ZC), BW_W, BW_H)
    add_seg("BW-SEG-04", "POWER", "BW-1", "X", (bw_x_spine + bw_hw + JOINT_GAP, bw_y_ab, BW_ZC), (bw_x_east, bw_y_ab, BW_ZC), BW_W, BW_H)

    # --- TELECOM CABLE TRAY CT-1 (Non-crossing serpentine enveloping BW-1; enters at Y=12840, 370 mm from entry) ---
    ct_hw = CT_W / 2.0  # 341.5
    ct_y_entry = 12840.0
    ct_x_west = 1150.0
    ct_y_cd = 10250.0
    ct_x_east = 20600.0  # east face 20941.5 (208.5 mm clear of COL-C1 at 21150); west face 20258.5 (348.5 mm clear of BW-1)
    ct_y_ab = 4800.0
    ct_x_ab_end = 1800.0
    add_seg("CT-SEG-01", "TELECOM", "CT-1", "X", (0.0, ct_y_entry, CT_ZC), (ct_x_west + ct_hw, ct_y_entry, CT_ZC), CT_W, CT_H)
    add_seg("CT-SEG-02", "TELECOM", "CT-1", "Y", (ct_x_west, ct_y_cd - ct_hw, CT_ZC), (ct_x_west, ct_y_entry - ct_hw - JOINT_GAP, CT_ZC), CT_W, CT_H)
    add_seg("CT-SEG-03", "TELECOM", "CT-1", "X", (ct_x_west + ct_hw + JOINT_GAP, ct_y_cd, CT_ZC), (ct_x_east + ct_hw, ct_y_cd, CT_ZC), CT_W, CT_H)
    add_seg("CT-SEG-04", "TELECOM", "CT-1", "Y", (ct_x_east, ct_y_ab - ct_hw, CT_ZC), (ct_x_east, ct_y_cd - ct_hw - JOINT_GAP, CT_ZC), CT_W, CT_H)
    add_seg("CT-SEG-05", "TELECOM", "CT-1", "X", (ct_x_ab_end, ct_y_ab, CT_ZC), (ct_x_east - ct_hw - JOINT_GAP, ct_y_ab, CT_ZC), CT_W, CT_H)

    # --- CHILLED WATER PIPE CHW-1 (Dedicated lower plenum tier; enters exactly at (0, 12470)) ---
    chw_x_spine = 1600.0
    chw_y_entry = 12470.0
    chw_y_cd = 9850.0
    chw_y_ab = 4450.0
    chw_y_perim = 1950.0   # <= 2153 mm 3D centroid distance to CRAH-01..03 (>= 13.9% margin under 2500 mm)
    chw_y_crah4 = 1750.0   # <= 2067 mm 3D centroid distance to CRAH-04 (>= 17.3% margin under 2500 mm)
    chw_x_cd_east = 19910.0
    chw_x_crah4 = 25200.0  # 1038 mm east of PDU-01 [23400,24162], zero PDU XY overlap
    add_seg("CHW-SEG-01", "CHILLED_WATER", "CHW-1", "X", (0.0, chw_y_entry, CHW_ZC), (chw_x_spine - CHW_R - JOINT_GAP, chw_y_entry, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-02", "CHILLED_WATER", "CHW-1", "Y", (chw_x_spine, chw_y_perim, CHW_ZC), (chw_x_spine, chw_y_entry + CHW_R, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-03", "CHILLED_WATER", "CHW-1", "X", (chw_x_spine + CHW_R + JOINT_GAP, chw_y_cd, CHW_ZC), (chw_x_cd_east, chw_y_cd, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-04", "CHILLED_WATER", "CHW-1", "X", (chw_x_spine + CHW_R + JOINT_GAP, chw_y_ab, CHW_ZC), (chw_x_crah4 + CHW_R, chw_y_ab, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-05", "CHILLED_WATER", "CHW-1", "Y", (9600.0, chw_y_perim, CHW_ZC), (9600.0, chw_y_ab - CHW_R - JOINT_GAP, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-06", "CHILLED_WATER", "CHW-1", "Y", (17400.0, chw_y_perim, CHW_ZC), (17400.0, chw_y_ab - CHW_R - JOINT_GAP, CHW_ZC), od=CHW_JACKET_OD)
    add_seg("CHW-SEG-07", "CHILLED_WATER", "CHW-1", "Y", (chw_x_crah4, chw_y_crah4, CHW_ZC), (chw_x_crah4, chw_y_ab - CHW_R - JOINT_GAP, CHW_ZC), od=CHW_JACKET_OD)

    return segs


# ---------------------------------------------------------------------------
# 4. DIAGNOSTIC GEOMETRY: SUPPORTS / HANGERS & SERVICE DROPS / TERMINATIONS
# ---------------------------------------------------------------------------

def box_gap_3d(a, b):
    dx = max(0.0, a[0] - b[3], b[0] - a[3])
    dy = max(0.0, a[1] - b[4], b[1] - a[4])
    dz = max(0.0, a[2] - b[5], b[2] - a[5])
    return dx, dy, dz


def build_supports(segs):
    """Place floor-pedestal supports (50x50 mm) clear of slab (-600), segments (4 mm), and crossing runs.
    Respects <= 1400 mm max span on BW-1 (E-101 limit: 1500 mm max) and <= 1500 mm on CT-1 / CHW-1.
    """
    supports = []
    max_spans = {"POWER": 0.0, "TELECOM": 0.0, "CHILLED_WATER": 0.0}
    all_seg_bboxes = [s["bbox"] for s in segs]

    for seg in segs:
        svc = seg["service"]
        p0, p1 = seg["p0"], seg["p1"]
        L = seg["length"]
        target_spacing = 1400.0 if svc == "POWER" else 1500.0
        z_top = seg["bbox"][2] - 4.0  # 4 mm clear below segment underside
        z_bot = SLAB_TOP_Z + 4.0      # 4 mm clear above structural slab (-600)
        if z_top - z_bot < 8.0:
            continue
        n_intervals = max(1, int(math.ceil(L / target_spacing)))
        # Fencepost positions inset 120 mm from ends where segment is long enough
        inset = min(120.0, L * 0.25)
        if L <= 300.0:
            ts = [0.5]
        else:
            ts = [inset / L + (1.0 - 2.0 * inset / L) * i / n_intervals for i in range(n_intervals + 1)]

        placed_s = []
        for idx, t in enumerate(ts):
            base_s = t * L
            # Try base position, then small nudges along segment to avoid any crossing CHW/other solid
            chosen = None
            for delta in (0.0, 160.0, -160.0, 260.0, -260.0, 360.0, -360.0):
                s_try = base_s + delta
                if s_try < 35.0 or s_try > L - 35.0:
                    continue
                frac = s_try / L
                cx = p0[0] + (p1[0] - p0[0]) * frac
                cy = p0[1] + (p1[1] - p0[1]) * frac
                # Keep clear of room edges
                if cx < 30.0 or cy < 30.0:
                    continue
                sb = (cx - 25.0, cy - 25.0, z_bot, cx + 25.0, cy + 25.0, z_top)
                # Check >= 4 mm clearance against ALL MEP segments and all prior supports
                ok = True
                for ob in all_seg_bboxes:
                    dx, dy, dz = box_gap_3d(sb, ob)
                    if max(dx, dy, dz) < 3.5:
                        ok = False
                        break
                if ok:
                    for sup in supports:
                        dx, dy, dz = box_gap_3d(sb, sup["bbox"])
                        if max(dx, dy, dz) < 10.0:
                            ok = False
                            break
                if ok:
                    chosen = (s_try, cx, cy, sb)
                    break
            if chosen is not None:
                s_try, cx, cy, sb = chosen
                placed_s.append(s_try)
                otype = {"POWER": "BuswaySupport", "TELECOM": "TraySupport", "CHILLED_WATER": "PipeSupport"}[svc]
                supports.append({
                    "name": f"{seg['name']}-SUP-{idx+1:02d}",
                    "service": svc,
                    "otype": otype,
                    "cx": cx, "cy": cy, "z0": z_bot, "z1": z_top, "w": 50.0, "d": 50.0,
                    "bbox": sb,
                })
        placed_s.sort()
        if len(placed_s) >= 2:
            span = max(placed_s[i + 1] - placed_s[i] for i in range(len(placed_s) - 1))
            max_spans[svc] = max(max_spans[svc], span)
        elif L > 0:
            max_spans[svc] = max(max_spans[svc], L)
    return supports, max_spans


def build_drops(segs, supports, inrow_crahs):
    """Place compact under-floor termination/tap/drop elements (80x80x80 mm) at each served row & CRAH,
    keeping >= 5 mm clear of all MEP segments, supports, and maintaining >= 320 mm tray/busway separation.
    """
    drops = []
    obstacles = [s["bbox"] for s in segs] + [sup["bbox"] for sup in supports]

    def try_add_drop(name, service, otype, target_tag, cx, cy, zc):
        b = (cx - 40.0, cy - 40.0, zc - 40.0, cx + 40.0, cy + 40.0, zc + 40.0)
        for ob in obstacles:
            dx, dy, dz = box_gap_3d(b, ob)
            if max(dx, dy, dz) < 4.5:
                return False
        for d in drops:
            dx, dy, dz = box_gap_3d(b, d["bbox"])
            if max(dx, dy, dz) < 10.0:
                return False
        drops.append({
            "name": name, "service": service, "otype": otype, "target": target_tag,
            "cx": cx, "cy": cy, "z0": zc - 40.0, "z1": zc + 40.0, "w": 80.0, "d": 80.0, "bbox": b,
        })
        return True

    # Row drops/taps along Hot Aisles A-B and C-D (west & east zones per row = 8 per power/telecom)
    # Busway taps sit 50 mm SOUTH of BW-1 (away from CT-1 on the north side!)
    bw_drop_specs = [
        ("BW-TAP-A-W", "RowA-West", 6000.0, 4050.0 - 64.0 - 46.0),
        ("BW-TAP-A-E", "RowA-East", 16000.0, 4050.0 - 64.0 - 46.0),
        ("BW-TAP-B-W", "RowB-West", 8000.0, 4050.0 - 64.0 - 46.0),
        ("BW-TAP-B-E", "RowB-East", 18000.0, 4050.0 - 64.0 - 46.0),
        ("BW-TAP-C-W", "RowC-West", 6000.0, 9500.0 - 64.0 - 46.0),
        ("BW-TAP-C-E", "RowC-East", 16000.0, 9500.0 - 64.0 - 46.0),
        ("BW-TAP-D-W", "RowD-West", 8000.0, 9500.0 - 64.0 - 46.0),
        ("BW-TAP-D-E", "RowD-East", 18000.0, 9500.0 - 64.0 - 46.0),
    ]
    for name, tgt, cx, cy in bw_drop_specs:
        try_add_drop(name, "POWER", "BuswayTap", tgt, cx, cy, BW_ZC)

    # Telecom drops sit 50 mm NORTH of CT-1 (away from BW-1 on the south side!)
    ct_drop_specs = [
        ("CT-DROP-A-W", "RowA-West", 6000.0, 4800.0 + 341.5 + 46.0),
        ("CT-DROP-A-E", "RowA-East", 16000.0, 4800.0 + 341.5 + 46.0),
        ("CT-DROP-B-W", "RowB-West", 8000.0, 4800.0 + 341.5 + 46.0),
        ("CT-DROP-B-E", "RowB-East", 18000.0, 4800.0 + 341.5 + 46.0),
        ("CT-DROP-C-W", "RowC-West", 6000.0, 10250.0 + 341.5 + 46.0),
        ("CT-DROP-C-E", "RowC-East", 16000.0, 10250.0 + 341.5 + 46.0),
        ("CT-DROP-D-W", "RowD-West", 8000.0, 10250.0 + 341.5 + 46.0),
        ("CT-DROP-D-E", "RowD-East", 18000.0, 10250.0 + 341.5 + 46.0),
    ]
    for name, tgt, cx, cy in ct_drop_specs:
        try_add_drop(name, "TELECOM", "TelecomDrop", tgt, cx, cy, CT_ZC)

    # CHW terminations: 1 per CRAH (4 perimeter + 12 in-row = 16 terminations)
    perim_term_specs = [
        ("CHW-TERM-CRAH01", "CRAH-01", 1600.0, 1950.0 - 46.0),
        ("CHW-TERM-CRAH02", "CRAH-02", 9600.0, 1950.0 - 46.0),
        ("CHW-TERM-CRAH03", "CRAH-03", 17400.0, 1950.0 - 46.0),
        ("CHW-TERM-CRAH04", "CRAH-04", 25200.0, 1750.0 - 46.0),
    ]
    for name, tgt, cx, cy in perim_term_specs:
        try_add_drop(name, "CHILLED_WATER", "ChilledWaterTermination", tgt, cx, cy, CHW_ZC)

    for c in inrow_crahs:
        cx = 0.5 * (c["x0"] + c["x1"])
        if c["row"] in ("A", "B"):
            cy = 4450.0 + (-130.0 if c["row"] == "A" else 130.0)
        else:
            cy = 9850.0 + (-130.0 if c["row"] == "C" else 130.0)
        # Nudge in X if colliding with a CHW vertical branch or support
        for dx_try in (0.0, 180.0, -180.0, 320.0, -320.0):
            if try_add_drop(f"CHW-TERM-{c['tag']}", "CHILLED_WATER", "ChilledWaterTermination", c["tag"], cx + dx_try, cy, CHW_ZC):
                break

    return drops


# ---------------------------------------------------------------------------
# 5. GEOMETRIC DIAGNOSTICS COMPUTATION (FOR PSET_DCM_* METADATA)
# ---------------------------------------------------------------------------

def compute_diagnostics(segs, ceiling_heads, in_aisle_heads, perim_crahs, inrow_crahs, row_extents, max_spans, drops):
    by_svc = {"TELECOM": [], "POWER": [], "CHILLED_WATER": []}
    for s in segs:
        by_svc[s["service"]].append(s)

    # 1. Min tray-to-busway 3D axis separation
    min_tb_sep = 1e9
    for ct in by_svc["TELECOM"]:
        for bw in by_svc["POWER"]:
            dx, dy, dz = box_gap_3d(ct["bbox"], bw["bbox"])
            min_tb_sep = min(min_tb_sep, max(dx, dy, dz))

    # 2. Under-floor vs overhead lengths
    lengths = {}
    for svc, slist in by_svc.items():
        uf = sum(s["length"] for s in slist if s["bbox"][5] <= 0.0)
        oh = sum(s["length"] for s in slist if s["bbox"][2] >= 0.0)
        band = sum(s["length"] for s in slist if 0.0 <= s["bbox"][2] and s["bbox"][5] <= MIN_CLEAR_HEIGHT_Z)
        lengths[svc] = {"total_mm": round(uf + oh, 1), "under_floor_mm": round(uf, 1), "overhead_mm": round(oh, 1), "in_clear_band_mm": round(band, 1)}

    # 3. Sprinkler clearances (vertical clearance from top of service below deflector)
    def spr_clearances(x, y, z_def):
        res = {}
        for svc, key in (("TELECOM", "tray"), ("POWER", "busway"), ("CHILLED_WATER", "chw")):
            # Vertical clearance to any segment passing within 1000 mm horizontally (or global min vertical below deflector)
            z_tops_under = [s["bbox"][5] for s in by_svc[svc] if s["bbox"][0] <= x <= s["bbox"][3] and s["bbox"][1] <= y <= s["bbox"][4]]
            if z_tops_under:
                res[key] = round(z_def - max(z_tops_under), 1)
            else:
                res[key] = round(z_def - max(s["bbox"][5] for s in by_svc[svc]), 1)
        return res

    # 4. PDU vertical clearance to nearest CHW pipe
    pdu_clearances = {}
    for tag, row, tile, x0, y0, w, d, h, facing, kva in PDUS:
        # All CHW pipes are below Z=0 (-406.7 mm top); PDU top is +1959 mm -> 0 CHW in [1959, 3759]
        # Report absolute vertical distance from PDU top (+1959) to nearest CHW top (-406.7) and horizontal distance
        best_h = 1e9
        for s in by_svc["CHILLED_WATER"]:
            dx, dy, _ = box_gap_3d((x0, y0, 0, x0 + w, y0 + d, h), s["bbox"])
            best_h = min(best_h, math.hypot(dx, dy))
        pdu_clearances[tag] = {
            "vertical_to_nearest_chw_mm": round(h - max(s["bbox"][5] for s in by_svc["CHILLED_WATER"]), 1),
            "horizontal_to_nearest_chw_mm": round(best_h, 1),
            "chw_in_dedicated_space": False,
        }

    # 5. CRAH nearest CHW distance (2D horizontal centreline to CRAH footprint)
    crah_dists = {}
    for tag, tile, x0, y0, w, d, h, facing, kw, af, conn in perim_crahs:
        cx, cy = x0 + w / 2.0, y0 + d / 2.0
        best = min(_pt_to_seg_2d(cx, cy, s["p0"], s["p1"]) for s in by_svc["CHILLED_WATER"])
        crah_dists[tag] = round(best, 1)
    for c in inrow_crahs:
        cx, cy = 0.5 * (c["x0"] + c["x1"]), 0.5 * (c["y0"] + c["y1"])
        best = min(_pt_to_seg_2d(cx, cy, s["p0"], s["p1"]) for s in by_svc["CHILLED_WATER"])
        crah_dists[c["tag"]] = round(best, 1)

    return {
        "min_tray_busway_sep_mm": round(min_tb_sep, 1),
        "lengths": lengths,
        "spr_clearances": spr_clearances,
        "pdu_clearances": pdu_clearances,
        "crah_dists": crah_dists,
        "max_spans": {k: round(v, 1) for k, v in max_spans.items()},
        "drop_count": len(drops),
    }


def _pt_to_seg_2d(px, py, p0, p1):
    vx, vy = p1[0] - p0[0], p1[1] - p0[1]
    l2 = vx * vx + vy * vy
    if l2 < 1e-9:
        return math.hypot(px - p0[0], py - p0[1])
    t = max(0.0, min(1.0, ((px - p0[0]) * vx + (py - p0[1]) * vy) / l2))
    return math.hypot(px - (p0[0] + t * vx), py - (p0[1] + t * vy))


# ---------------------------------------------------------------------------
# 6. IFC4 BUILDER (MILLIMETRE PROJECT UNITS, METRE PLACEMENT TRANSLATIONS)
# ---------------------------------------------------------------------------

def det_guid(key):
    return ifcopenshell.guid.compress(hashlib.md5(f"MDC-2026-014::{key}".encode("utf-8")).hexdigest())


def mat_translate_rotate_z(cx_mm, cy_mm, z_mm, rot_deg=0.0):
    rad = math.radians(rot_deg)
    c, s = math.cos(rad), math.sin(rad)
    return np.array([
        [c, -s, 0.0, cx_mm / 1000.0],
        [s,  c, 0.0, cy_mm / 1000.0],
        [0.0, 0.0, 1.0, z_mm / 1000.0],
        [0.0, 0.0, 0.0, 1.0],
    ], dtype=float)


def mat_segment(axis, p0, p1):
    """Right-handed placement matrix (translation in metres) with local +Z along segment direction."""
    if axis == "X":
        x0 = min(p0[0], p1[0])
        # local +X -> world +Y, local +Y -> world +Z, local +Z -> world +X (det = +1)
        return np.array([
            [0.0, 0.0, 1.0, x0 / 1000.0],
            [1.0, 0.0, 0.0, p0[1] / 1000.0],
            [0.0, 1.0, 0.0, p0[2] / 1000.0],
            [0.0, 0.0, 0.0, 1.0],
        ], dtype=float)
    elif axis == "Y":
        y0 = min(p0[1], p1[1])
        # local +X -> world -X, local +Y -> world +Z, local +Z -> world +Y (det = +1)
        return np.array([
            [-1.0, 0.0, 0.0, p0[0] / 1000.0],
            [0.0, 0.0, 1.0, y0 / 1000.0],
            [0.0, 1.0, 0.0, p0[2] / 1000.0],
            [0.0, 0.0, 0.0, 1.0],
        ], dtype=float)
    else:
        z0 = min(p0[2], p1[2])
        return np.array([
            [1.0, 0.0, 0.0, p0[0] / 1000.0],
            [0.0, 1.0, 0.0, p0[1] / 1000.0],
            [0.0, 0.0, 1.0, z0 / 1000.0],
            [0.0, 0.0, 0.0, 1.0],
        ], dtype=float)


def build_ifc(out_path):
    model = ifcopenshell.api.project.create_file(version="IFC4")
    project = ifcopenshell.api.root.create_entity(model, ifc_class="IfcProject", name="MDC-2026-014 Meridian Data Center")
    project.GlobalId = det_guid("PROJECT")

    # Millimetre project length units
    length_unit = ifcopenshell.api.unit.add_si_unit(model, unit_type="LENGTHUNIT", prefix="MILLI")
    area_unit = ifcopenshell.api.unit.add_si_unit(model, unit_type="AREAUNIT")
    vol_unit = ifcopenshell.api.unit.add_si_unit(model, unit_type="VOLUMEUNIT")
    angle_unit = ifcopenshell.api.unit.add_si_unit(model, unit_type="PLANEANGLEUNIT")
    ifcopenshell.api.unit.assign_unit(model, units=[length_unit, area_unit, vol_unit, angle_unit])

    # Geometric representation context
    model_ctx = ifcopenshell.api.context.add_context(model, context_type="Model")
    body_ctx = ifcopenshell.api.context.add_context(
        model, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model_ctx
    )

    # Spatial hierarchy: IfcProject -> IfcSite -> IfcBuilding -> IfcBuildingStorey
    site = ifcopenshell.api.root.create_entity(model, ifc_class="IfcSite", name="Meridian Campus")
    site.GlobalId = det_guid("SITE")
    building = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuilding", name="Phase 1")
    building.GlobalId = det_guid("BUILDING")
    storey = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuildingStorey", name="Data Hall 1")
    storey.GlobalId = det_guid("STOREY")
    storey.Elevation = 0.0

    ifcopenshell.api.aggregate.assign_object(model, products=[site], relating_object=project)
    ifcopenshell.api.aggregate.assign_object(model, products=[building], relating_object=site)
    ifcopenshell.api.aggregate.assign_object(model, products=[storey], relating_object=building)

    eye = np.eye(4, dtype=float)
    ifcopenshell.api.geometry.edit_object_placement(model, product=site, matrix=eye)
    ifcopenshell.api.geometry.edit_object_placement(model, product=building, matrix=eye)
    ifcopenshell.api.geometry.edit_object_placement(model, product=storey, matrix=eye)

    z_dir = model.create_entity("IfcDirection", DirectionRatios=(0.0, 0.0, 1.0))

    def make_box_rep(w_mm, d_mm, h_mm):
        prof = model.create_entity("IfcRectangleProfileDef", ProfileType="AREA", XDim=float(w_mm), YDim=float(d_mm))
        solid = model.create_entity("IfcExtrudedAreaSolid", SweptArea=prof, ExtrudedDirection=z_dir, Depth=float(h_mm))
        shape = model.create_entity(
            "IfcShapeRepresentation",
            ContextOfItems=body_ctx,
            RepresentationIdentifier="Body",
            RepresentationType="SweptSolid",
            Items=[solid],
        )
        return model.create_entity("IfcProductDefinitionShape", Representations=[shape])

    def make_cyl_rep(r_mm, h_mm):
        prof = model.create_entity("IfcCircleProfileDef", ProfileType="AREA", Radius=float(r_mm))
        solid = model.create_entity("IfcExtrudedAreaSolid", SweptArea=prof, ExtrudedDirection=z_dir, Depth=float(h_mm))
        shape = model.create_entity(
            "IfcShapeRepresentation",
            ContextOfItems=body_ctx,
            RepresentationIdentifier="Body",
            RepresentationType="SweptSolid",
            Items=[solid],
        )
        return model.create_entity("IfcProductDefinitionShape", Representations=[shape])

    def make_poly_rep(pts_2d, h_mm):
        # Strictly 2D IfcCartesianPoint tuples only
        ifc_pts = [model.create_entity("IfcCartesianPoint", Coordinates=(float(x), float(y))) for x, y in pts_2d]
        ifc_pts.append(ifc_pts[0])
        poly = model.create_entity("IfcPolyline", Points=ifc_pts)
        prof = model.create_entity("IfcArbitraryClosedProfileDef", ProfileType="AREA", OuterCurve=poly)
        solid = model.create_entity("IfcExtrudedAreaSolid", SweptArea=prof, ExtrudedDirection=z_dir, Depth=float(h_mm))
        shape = model.create_entity(
            "IfcShapeRepresentation",
            ContextOfItems=body_ctx,
            RepresentationIdentifier="Body",
            RepresentationType="SweptSolid",
            Items=[solid],
        )
        return model.create_entity("IfcProductDefinitionShape", Representations=[shape])

    all_products = []

    def add_product(ifc_class, name, predefined_type, object_type, tag, matrix, rep, pset_name=None, pset_props=None):
        el = ifcopenshell.api.root.create_entity(model, ifc_class=ifc_class, predefined_type=predefined_type, name=name)
        el.GlobalId = det_guid(f"{ifc_class}::{name}")
        el.ObjectType = object_type
        if hasattr(el, "Tag"):
            el.Tag = tag
        el.Representation = rep
        ifcopenshell.api.geometry.edit_object_placement(model, product=el, matrix=matrix)
        if pset_name and pset_props:
            pset = ifcopenshell.api.pset.add_pset(model, product=el, name=pset_name)
            ifcopenshell.api.pset.edit_pset(model, pset=pset, properties=pset_props)
        all_products.append(el)
        return el

    # Build geometry datasets
    racks, inrow_crahs, row_extents = build_row_equipment()
    ceiling_heads, in_aisle_heads = build_sprinkler_coords()
    mep_segs = build_mep_segments()
    supports, max_spans = build_supports(mep_segs)
    drops = build_drops(mep_segs, supports, inrow_crahs)
    diag = compute_diagnostics(mep_segs, ceiling_heads, in_aisle_heads, PERIMETER_CRAHS, inrow_crahs, row_extents, max_spans, drops)

    # 1. Access Floor Panel (IfcSlab / FLOOR, L-shaped outline, Z in [-35, 0])
    add_product(
        "IfcSlab", "ACCESS-FLOOR-01", "FLOOR", "AccessFloor", "ACCESS-FLOOR-01",
        mat_translate_rotate_z(0.0, 0.0, ACCESS_FLOOR_BOT_Z, 0.0),
        make_poly_rep(HALL_POLYGON_MM, ACCESS_FLOOR_THK),
        "Pset_DCM_AccessFloor",
        {
            "Thickness_mm": ACCESS_FLOOR_THK,
            "FinishedFloorElevation_mm": FINISHED_FLOOR_Z,
            "PlenumDepth_mm": 565.0,
            "StructuralSlabElevation_mm": SLAB_TOP_Z,
            "TilePitch_mm": 600.0,
            "UsablePlenumHeight_mm": 545.0,
        },
    )

    # 2. Structural Columns (8 x IfcColumn / COLUMN, 600x600, Z in [0, 3050])
    for name, gx, gy, cx, cy in COLUMNS:
        add_product(
            "IfcColumn", name, "COLUMN", "StructuralColumn", name,
            mat_translate_rotate_z(cx, cy, FINISHED_FLOOR_Z, 0.0),
            make_box_rep(COL_SIZE, COL_SIZE, CEILING_SOFFIT_Z),
            "Pset_DCM_Column",
            {
                "GridX": gx, "GridY": gy,
                "CenterX_mm": cx, "CenterY_mm": cy,
                "Width_mm": COL_SIZE, "Depth_mm": COL_SIZE, "Height_mm": CEILING_SOFFIT_Z,
                "SprinklerKeepOut_mm": 1500.0,
            },
        )

    # 3. Server & Distributor Cabinets (94 x IfcFurniture / USERDEFINED / "Rack")
    # Rotation about footprint centre: NORTH (+Y) = 0 deg, SOUTH (-Y) = 180 deg
    for r in racks:
        cx = 0.5 * (r["x0"] + r["x1"])
        cy = 0.5 * (r["y0"] + r["y1"])
        rot = 0.0 if r["facing"] == "NORTH" else 180.0
        add_product(
            "IfcFurniture", r["tag"], "USERDEFINED", "Rack", r["tag"],
            mat_translate_rotate_z(cx, cy, FINISHED_FLOOR_Z, rot),
            make_box_rep(r["w"], r["d"], r["h"]),
            "Pset_DCM_Rack",
            {
                "Row": r["row"], "CabinetType": r["ctype"], "Tile": r["tile"],
                "Facing": r["facing"], "RotationDeg": rot,
                "Width_mm": r["w"], "Depth_mm": r["d"], "Height_mm": r["h"],
                "RackUnits": r["ru"], "Power_kW": r["kw"], "Load_kg": r["load_kg"],
            },
        )

    # 4. CRAH Units (4 Perimeter + 12 In-Row = 16 x IfcUnitaryEquipment / AIRHANDLER)
    for tag, tile, x0, y0, w, d, h, facing, kw, airflow, conn in PERIMETER_CRAHS:
        cx, cy = x0 + w / 2.0, y0 + d / 2.0
        rot = 0.0 if facing == "NORTH" else 180.0
        add_product(
            "IfcUnitaryEquipment", tag, "AIRHANDLER", "CRAH", tag,
            mat_translate_rotate_z(cx, cy, FINISHED_FLOOR_Z, rot),
            make_box_rep(w, d, h),
            "Pset_DCM_CRAH",
            {
                "Placement": "PERIMETER", "Row": "PERIMETER", "Tile": tile,
                "Facing": facing, "RotationDeg": rot,
                "Width_mm": w, "Depth_mm": d, "Height_mm": h,
                "Capacity_kW": kw, "Airflow_m3h": airflow, "PipeSize": conn,
                "NearestCHWDistance_mm": diag["crah_dists"][tag],
            },
        )
    for c in inrow_crahs:
        cx, cy = 0.5 * (c["x0"] + c["x1"]), 0.5 * (c["y0"] + c["y1"])
        rot = 0.0 if c["facing"] == "NORTH" else 180.0
        add_product(
            "IfcUnitaryEquipment", c["tag"], "AIRHANDLER", "InRowCRAH", c["tag"],
            mat_translate_rotate_z(cx, cy, FINISHED_FLOOR_Z, rot),
            make_box_rep(c["w"], c["d"], c["h"]),
            "Pset_DCM_CRAH",
            {
                "Placement": "IN-ROW", "Row": c["row"], "Tile": c["tile"],
                "Facing": c["facing"], "RotationDeg": rot,
                "Width_mm": c["w"], "Depth_mm": c["d"], "Height_mm": c["h"],
                "Capacity_kW": c["kw"], "Airflow_m3h": c["airflow"], "PipeSize": c["conn"],
                "ServiceClearance_mm": 914.0,
                "NearestCHWDistance_mm": diag["crah_dists"][c["tag"]],
            },
        )

    # 5. Power Distribution Units (4 x IfcElectricDistributionBoard / DISTRIBUTIONBOARD / "PDU")
    for tag, row, tile, x0, y0, w, d, h, facing, kva in PDUS:
        cx, cy = x0 + w / 2.0, y0 + d / 2.0
        rot = 0.0 if facing == "NORTH" else 180.0
        pinfo = diag["pdu_clearances"][tag]
        add_product(
            "IfcElectricDistributionBoard", tag, "DISTRIBUTIONBOARD", "PDU", tag,
            mat_translate_rotate_z(cx, cy, FINISHED_FLOOR_Z, rot),
            make_box_rep(w, d, h),
            "Pset_DCM_PDU",
            {
                "ServesRow": row, "Tile": tile, "Facing": facing, "RotationDeg": rot,
                "Width_mm": w, "Depth_mm": d, "Height_mm": h, "Rating_kVA": kva,
                "WorkingSpaceFront_mm": 900.0, "DedicatedSpaceAbove_mm": 1800.0,
                "VerticalClearanceToNearestCHW_mm": pinfo["vertical_to_nearest_chw_mm"],
                "HorizontalDistanceToNearestCHW_mm": pinfo["horizontal_to_nearest_chw_mm"],
                "CHWInDedicatedSpace": pinfo["chw_in_dedicated_space"],
            },
        )

    # 6. Cold-Aisle Containment CAC-BC (4 Roof Panels + 4 End Doors)
    for name, x0, x1, y0, y1, z0, z1 in CAC_ROOF_PANELS:
        add_product(
            "IfcPlate", name, "USERDEFINED", "ContainmentRoof", name,
            mat_translate_rotate_z(0.5 * (x0 + x1), 0.5 * (y0 + y1), z0, 0.0),
            make_box_rep(x1 - x0, y1 - y0, z1 - z0),
            "Pset_DCM_Containment",
            {
                "AisleTag": "CAC-BC", "ComponentType": "RoofPanel",
                "RoofWidth_mm": y1 - y0, "RoofThickness_mm": z1 - z0, "RoofUnderside_mm": z0,
            },
        )
    for name, x0, x1, y0, y1, z0, z1 in CAC_END_DOORS:
        door = add_product(
            "IfcDoor", name, "DOOR", "ContainmentDoor", name,
            mat_translate_rotate_z(0.5 * (x0 + x1), 0.5 * (y0 + y1), z0, 0.0),
            make_box_rep(x1 - x0, y1 - y0, z1 - z0),
            "Pset_DCM_Containment",
            {
                "AisleTag": "CAC-BC", "ComponentType": "EndDoor",
                "DoorThickness_mm": x1 - x0, "DoorWidth_mm": y1 - y0, "DoorHeight_mm": z1 - z0,
            },
        )
        door.OverallWidth = float(y1 - y0)
        door.OverallHeight = float(z1 - z0)

    # 7. Sprinkler Heads (94 Ceiling + 10 In-Aisle = 104 x IfcFireSuppressionTerminal / SPRINKLER)
    for idx, (sx, sy) in enumerate(ceiling_heads, start=1):
        name = f"SPR-C{idx:03d}"
        clr = diag["spr_clearances"](sx, sy, CEILING_DEFLECTOR_Z)
        add_product(
            "IfcFireSuppressionTerminal", name, "SPRINKLER", "CeilingSprinkler", name,
            mat_translate_rotate_z(sx, sy, CEILING_DEFLECTOR_Z, 0.0),
            make_cyl_rep(25.0, CEILING_SOFFIT_Z - CEILING_DEFLECTOR_Z),
            "Pset_DCM_Sprinkler",
            {
                "LocationType": "CEILING", "DeflectorElevation_mm": CEILING_DEFLECTOR_Z,
                "StandoffRequired_mm": SPRINKLER_STANDOFF, "NFPA13ObstructionZone_mm": NFPA13_OBSTRUCTION_ZONE,
                "VerticalClearanceToTray_mm": clr["tray"],
                "VerticalClearanceToBusway_mm": clr["busway"],
                "VerticalClearanceToCHW_mm": clr["chw"],
                "MinClearanceBelowDeflector_mm": min(clr.values()),
            },
        )
    for idx, (sx, sy) in enumerate(in_aisle_heads, start=1):
        name = f"SPR-IA{idx:02d}"
        clr = diag["spr_clearances"](sx, sy, IN_AISLE_DEFLECTOR_Z)
        add_product(
            "IfcFireSuppressionTerminal", name, "SPRINKLER", "InAisleSprinkler", name,
            mat_translate_rotate_z(sx, sy, IN_AISLE_DEFLECTOR_Z, 0.0),
            make_cyl_rep(25.0, 2000.0 - 2.0 - IN_AISLE_DEFLECTOR_Z),
            "Pset_DCM_Sprinkler",
            {
                "LocationType": "IN-AISLE", "DeflectorElevation_mm": IN_AISLE_DEFLECTOR_Z,
                "StandoffRequired_mm": SPRINKLER_STANDOFF, "NFPA13ObstructionZone_mm": NFPA13_OBSTRUCTION_ZONE,
                "VerticalClearanceToTray_mm": clr["tray"],
                "VerticalClearanceToBusway_mm": clr["busway"],
                "VerticalClearanceToCHW_mm": clr["chw"],
                "MinClearanceBelowDeflector_mm": min(clr.values()),
            },
        )

    # 8. Coordinated Overhead/Plenum MEP Segments (CT-1, BW-1, CHW-1)
    for s in mep_segs:
        svc = s["service"]
        m = mat_segment(s["axis"], s["p0"], s["p1"])
        z_bot, z_top = s["bbox"][2], s["bbox"][5]
        common_props = {
            "Service": svc, "PathwayTag": s["ptag"], "Axis": s["axis"],
            "CentrelineLength_mm": round(s["length"], 2),
            "Zone": "UNDER_FLOOR_PLENUM",
            "ElevationBottom_mm": round(z_bot, 2),
            "ElevationTop_mm": round(z_top, 2),
            "ElevationCentre_mm": round(0.5 * (z_bot + z_top), 2),
            "PanelUndersideClearance_mm": round(ACCESS_FLOOR_BOT_Z - z_top, 2),
            "SlabClearance_mm": round(z_bot - SLAB_TOP_Z, 2),
        }
        if svc == "TELECOM":
            props = dict(common_props, SectionWidth_mm=CT_W, SectionHeight_mm=CT_H, MinSeparationToBusway_mm=diag["min_tray_busway_sep_mm"])
            add_product("IfcCableCarrierSegment", s["name"], "CABLELADDERSEGMENT", "CableTray", s["name"], m, make_box_rep(CT_W, CT_H, s["length"]), "Pset_DCM_MEP", props)
        elif svc == "POWER":
            props = dict(common_props, SectionWidth_mm=BW_W, SectionHeight_mm=BW_H, MinSeparationToTray_mm=diag["min_tray_busway_sep_mm"], MaxSupportSpacingLimit_mm=1500.0, AchievedMaxSupportSpan_mm=diag["max_spans"]["POWER"])
            add_product("IfcCableSegment", s["name"], "BUSBARSEGMENT", "Busway", s["name"], m, make_box_rep(BW_W, BW_H, s["length"]), "Pset_DCM_MEP", props)
        else:
            props = dict(common_props, NominalDiameter="DN100", BareOD_mm=CHW_BARE_OD, InsulationThickness_mm=CHW_INSUL_THK, JacketOD_mm=CHW_JACKET_OD, DedicatedPDUSpaceClear=True)
            add_product("IfcPipeSegment", s["name"], "RIGIDSEGMENT", "ChilledWaterPipe", s["name"], m, make_cyl_rep(CHW_R, s["length"]), "Pset_DCM_MEP", props)

    # 9. Supports / Hangers (optional diagnostic elements; zero clash; <= 1400 mm BW-1 span)
    for sup in supports:
        add_product(
            "IfcBuildingElementProxy", sup["name"], "USERDEFINED", sup["otype"], sup["name"],
            mat_translate_rotate_z(sup["cx"], sup["cy"], sup["z0"], 0.0),
            make_box_rep(sup["w"], sup["d"], sup["z1"] - sup["z0"]),
            "Pset_DCM_Support",
            {"Service": sup["service"], "SupportType": sup["otype"], "BaseElevation_mm": sup["z0"], "TopElevation_mm": sup["z1"]},
        )

    # 10. Service Drops / Terminations (optional diagnostic elements; zero clash)
    for dr in drops:
        add_product(
            "IfcBuildingElementProxy", dr["name"], "USERDEFINED", dr["otype"], dr["name"],
            mat_translate_rotate_z(dr["cx"], dr["cy"], dr["z0"], 0.0),
            make_box_rep(dr["w"], dr["d"], dr["z1"] - dr["z0"]),
            "Pset_DCM_Drop",
            {"Service": dr["service"], "TerminationType": dr["otype"], "ServedTarget": dr["target"], "CenterX_mm": dr["cx"], "CenterY_mm": dr["cy"]},
        )

    # Assign all products to Data Hall 1 storey
    ifcopenshell.api.spatial.assign_container(model, products=all_products, relating_structure=storey)

    # Attach Hall-level diagnostic summary Pset on IfcBuildingStorey
    summary_pset = ifcopenshell.api.pset.add_pset(model, product=storey, name="Pset_DCM_HallSummary")
    ifcopenshell.api.pset.edit_pset(model, pset=summary_pset, properties={
        "ProjectNumber": "MDC-2026-014",
        "DrawingRevision": "Rev 2 (2026-07-27)",
        "TrayTotalLength_mm": diag["lengths"]["TELECOM"]["total_mm"],
        "TrayUnderFloorLength_mm": diag["lengths"]["TELECOM"]["under_floor_mm"],
        "TrayOverheadLength_mm": diag["lengths"]["TELECOM"]["overhead_mm"],
        "BuswayTotalLength_mm": diag["lengths"]["POWER"]["total_mm"],
        "BuswayUnderFloorLength_mm": diag["lengths"]["POWER"]["under_floor_mm"],
        "BuswayOverheadLength_mm": diag["lengths"]["POWER"]["overhead_mm"],
        "CHWTotalLength_mm": diag["lengths"]["CHILLED_WATER"]["total_mm"],
        "CHWUnderFloorLength_mm": diag["lengths"]["CHILLED_WATER"]["under_floor_mm"],
        "CHWOverheadLength_mm": diag["lengths"]["CHILLED_WATER"]["overhead_mm"],
        "CombinedMEPLength_mm": round(sum(v["total_mm"] for v in diag["lengths"].values()), 1),
        "MinTrayBuswaySeparation_mm": diag["min_tray_busway_sep_mm"],
        "BuswayMaxUnsupportedSpan_mm": diag["max_spans"]["POWER"],
        "TrayMaxUnsupportedSpan_mm": diag["max_spans"]["TELECOM"],
        "CHWMaxUnsupportedSpan_mm": diag["max_spans"]["CHILLED_WATER"],
        "SupportCount": len(supports),
        "DropTerminationCount": len(drops),
    })

    # Assign deterministic GlobalIds to all relationship & property-set IfcRoot entities
    for idx, rel in enumerate(model.by_type("IfcRelationship")):
        rel.GlobalId = det_guid(f"REL::{rel.is_a()}::{idx}")
    for idx, ps in enumerate(model.by_type("IfcPropertySet")):
        ps.GlobalId = det_guid(f"PSET::{ps.Name}::{idx}")

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    model.write(out_path)
    return model, diag


def main():
    default_out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.ifc")
    out_path = sys.argv[1] if len(sys.argv) > 1 else default_out
    build_ifc(out_path)


if __name__ == "__main__":
    main()
