"""Meridian Data Center Phase 1 — Data Hall 1 (dc_model hall_seed000_d000).

Self-contained IFC4 generator rebuilding the full data hall architectural/structural/MEP
coordination background and clash-free, code-compliant axis-aligned routing for:
  - Power Busway (BW-1, 128 x 147 mm) — Overhead pathway zone (Z = +2650..+2797 mm)
  - Telecom Cable Tray (CT-1, 683 x 127 mm) — Under-floor plenum (Z = -220..-93 mm)
  - Chilled-Water Pipe (CHW-1, DN100 bare 114.3 mm / ASTM C585 jacket OD 168.3 mm)
    — Under-floor plenum (Z = -464.15..-295.85 mm)

All geometry is baked directly from the 7-sheet Rev 2 (2026-07-27) IFC drawing set
(A-101, A-301, A-601, A-602, M-101, E-101, F-101) with zero runtime image reads.
"""

import math
import os
import sys
import uuid
import numpy as np
import ifcopenshell
import ifcopenshell.api.context
import ifcopenshell.api.geometry
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.system
import ifcopenshell.api.unit

DEFAULT_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "model.ifc")
OUT_PATH = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUT

_NS = uuid.UUID("a4f38c21-9b45-4c6e-8f12-77d910ab34cd")
_IFC_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"


def det_guid(key: str) -> str:
    """Return a deterministic 22-char IFC GlobalId from a unique string key."""
    u = uuid.uuid5(_NS, key).int
    out = []
    for _ in range(22):
        out.append(_IFC_CHARS[u & 63])
        u >>= 6
    return "".join(reversed(out))


# =============================================================================
# 1. VERIFIED HALL CONSTANTS & SCHEDULE DATA (ALL DIMENSIONS IN MILLIMETRES)
# =============================================================================

HALL_X = 27000.0
HALL_Y = 21000.0
TILE = 600.0

Z_STRUCT_SLAB_TOP = -900.0
Z_STRUCT_SLAB_THK = 200.0
Z_FLOOR_PANEL_THK = 35.0
Z_FF = 0.0
Z_CLEAR_HEIGHT = 2600.0
Z_CEILING_SOFFIT = 3600.0
Z_CEILING_SLAB_THK = 200.0
Z_CEILING_DEFLECTOR = 3574.6   # A-301: 25.4 mm below +3600 soffit (A-602 rounds to +3575)
Z_INAISLE_DEFLECTOR = 1890.0   # A-301 Detail 3: 110 mm below +2000 containment roof underside

# Structural columns: 6 units, 600 x 600 mm, FF (0) to soffit (+3600) per A-301 Note 4
COLUMNS = [
    ("COL-A1", "A-1", 8400.0, 8400.0),
    ("COL-A2", "A-2", 8400.0, 16800.0),
    ("COL-B1", "B-1", 16800.0, 8400.0),
    ("COL-B2", "B-2", 16800.0, 16800.0),
    ("COL-C1", "C-1", 25200.0, 8400.0),
    ("COL-C2", "C-2", 25200.0, 16800.0),
]
COL_SIZE = 600.0

# Cabinet row definitions per A-101 & A-601 (West starts at X=1800, East starts at X=11400)
ROW_DEFS = [
    {
        "row": "A", "yc": 3000.0, "facing": "SOUTH",
        "west": [("C1", 4), ("CU", 1), ("C1", 3), ("N1", 1), ("C1", 3), ("CU", 1)],
        "east": [("C1", 6), ("SP", 1), ("CU", 1), ("C1", 5)],
    },
    {
        "row": "B", "yc": 6000.0, "facing": "NORTH",
        "west": [("C1", 4), ("CU", 1), ("C1", 5), ("N1", 2), ("CU", 1)],
        "east": [("C1", 7), ("SP", 1), ("CU", 1), ("C1", 5)],
    },
    {
        "row": "C", "yc": 8400.0, "facing": "SOUTH",
        "west": [("C1", 3), ("CU", 1), ("C1", 6), ("OMIT600", 2), ("CU", 1)],
        "east": [("N1", 1), ("C1", 4), ("CU", 1), ("SP", 1), ("C1", 1), ("OMIT600", 2), ("C1", 3)],
    },
    {
        "row": "D", "yc": 11400.0, "facing": "NORTH",
        "west": [("C1", 4), ("CU", 1), ("C1", 3), ("N1", 2), ("C1", 2), ("CU", 1)],
        "east": [("C1", 7), ("SP", 1), ("CU", 1), ("C1", 5)],
    },
    {
        "row": "E", "yc": 13800.0, "facing": "SOUTH",
        "west": [("C1", 4), ("CU", 1), ("C1", 5), ("N1", 1), ("C1", 1), ("CU", 1)],
        "east": [("C1", 6), ("SP", 1), ("CU", 1), ("C1", 5)],
    },
    {
        "row": "F", "yc": 16800.0, "facing": "NORTH",
        "west": [("C1", 4), ("CU", 1), ("C1", 5), ("OMIT600", 2), ("CU", 1)],
        "east": [("N1", 2), ("C1", 5), ("SP", 1), ("OMIT600", 1), ("CU", 1), ("C1", 4)],
    },
]
ROW_WEST_X0 = 1800.0
ROW_EAST_X0 = 11400.0
CAB_DEPTH = 1200.0
CAB_HEIGHT = 2000.0
TOKEN_WIDTHS = {"C1": 600.0, "N1": 800.0, "CU": 600.0, "SP": 600.0, "OMIT600": 600.0}

# Perimeter CRAHs (A-601 & A-101): 1200 W x 900 D x 2000 H, Y in [0, 900], NORTH
PERIM_CRAHS = [
    ("CRAH-01", "B01", 600.0),
    ("CRAH-02", "P01", 9000.0),
    ("CRAH-03", "AC01", 16800.0),
    ("CRAH-04", "AQ01", 25200.0),
]
PCRAH_W, PCRAH_D, PCRAH_H = 1200.0, 900.0, 2000.0

# PDUs (A-601, A-101 Note 8, E-101): 762 W x 813 D x 1959 H, 1800 mm east of row end, front-flush
PDU_W, PDU_D, PDU_H = 762.0, 813.0, 1959.0
PDUS = [
    ("PDU-01", "A", "AJ05", 21000.0, 2400.0, "SOUTH"),
    ("PDU-02", "B", "AK10", 21600.0, 5787.0, "NORTH"),
    ("PDU-03", "C", "AJ14", 21200.0, 7800.0, "SOUTH"),
    ("PDU-04", "D", "AK19", 21600.0, 11187.0, "NORTH"),
    ("PDU-05", "E", "AJ23", 21000.0, 13200.0, "SOUTH"),
    ("PDU-06", "F", "AK28", 22000.0, 16587.0, "NORTH"),
]

# Cold-Aisle Containment (A-602, A-101): CAC-BC (Yc=7200) & CAC-DE (Yc=12600)
CAC_AISLES = [
    ("CAC-BC", "B/C", 7200.0),
    ("CAC-DE", "D/E", 12600.0),
]
CAC_ROOF_W = 1400.0
CAC_ROOF_THK = 55.5
CAC_ROOF_Z0 = 2000.0
CAC_DOOR_THK = 60.0
CAC_DOOR_W = 1200.0
CAC_DOOR_H = 2055.5

# Sprinkler grid (F-101): 63 ceiling heads + 16 in-aisle heads = 79 total
SPRINKLER_RELOCATIONS = {
    (16500.0, 16500.0): (16435.0, 16500.0),
    (25500.0, 16500.0): (25500.0, 16435.0),
}
INAISLE_XS = [
    2300.0, 4766.7, 7233.3, 9700.0,
    11900.0, 14366.7, 16833.3, 19300.0,
]
SPRINKLER_R = 25.0

# =============================================================================
# 2. COORDINATED MEP ROUTING DESIGN (STRAIGHT AXIS-ALIGNED SEGMENTS)
# =============================================================================
JOINT_GAP = 1.0

# Service 1: Power Busway (BW-1, 128 W x 147 H) — OVERHEAD
BW_W, BW_H, BW_ZC = 128.0, 147.0, 2723.5
BW_X_SPINE = 1700.0
BW_HW = BW_W / 2.0
BW_SEGMENTS = [
    ("BW-1-MAIN-CD",  "X", 9900.0,      5.0,                        18400.0),
    ("BW-1-SPINE-S",  "Y", BW_X_SPINE,  4500.0 + BW_HW + JOINT_GAP, 9900.0 - BW_HW - JOINT_GAP),
    ("BW-1-SPINE-N",  "Y", BW_X_SPINE,  9900.0 + BW_HW + JOINT_GAP, 15300.0 - BW_HW - JOINT_GAP),
    ("BW-1-ROW-AB",   "X", 4500.0,      BW_X_SPINE - BW_HW,         18400.0),
    ("BW-1-ROW-EF",   "X", 15300.0,     BW_X_SPINE - BW_HW,         19000.0),
]

# Service 2: Telecom Cable Tray (CT-1, 683 W x 127 H) — UNDER-FLOOR PLENUM
CT_W, CT_H, CT_ZC = 683.0, 127.0, -156.5
CT_X_SPINE = 1450.0
CT_HW = CT_W / 2.0
CT_SEGMENTS = [
    ("CT-1-MAIN-CD",  "X", 9900.0,      5.0,                        18400.0),
    ("CT-1-SPINE-S",  "Y", CT_X_SPINE,  4500.0 + CT_HW + JOINT_GAP, 9900.0 - CT_HW - JOINT_GAP),
    ("CT-1-SPINE-N",  "Y", CT_X_SPINE,  9900.0 + CT_HW + JOINT_GAP, 15300.0 - CT_HW - JOINT_GAP),
    ("CT-1-ROW-AB",   "X", 4500.0,      CT_X_SPINE - CT_HW,         18400.0),
    ("CT-1-ROW-EF",   "X", 15300.0,     CT_X_SPINE - CT_HW,         19000.0),
]

# Service 3: Chilled-Water Pipe (CHW-1, DN100 bare 114.3 mm, insulated ASTM C585 OD 168.3 mm)
CHW_BARE_OD = 114.3
CHW_INSUL_OD = 168.3
CHW_R = CHW_INSUL_OD / 2.0
CHW_ZC = -380.0
CHW_X_SPINE = 1600.0
CHW_SEGMENTS = [
    ("CHW-1-MAIN-CD",   "X", 9900.0,      5.0,                        18400.0),
    ("CHW-1-SPINE-S1",  "Y", CHW_X_SPINE, 4500.0 + CHW_R + JOINT_GAP, 9900.0 - CHW_R - JOINT_GAP),
    ("CHW-1-SPINE-S2",  "Y", CHW_X_SPINE, 1600.0 + CHW_R + JOINT_GAP, 4500.0 - CHW_R - JOINT_GAP),
    ("CHW-1-SPINE-N",   "Y", CHW_X_SPINE, 9900.0 + CHW_R + JOINT_GAP, 15300.0 - CHW_R - JOINT_GAP),
    ("CHW-1-PERIM",     "X", 1600.0,      CHW_X_SPINE - CHW_R,        25200.0),
    ("CHW-1-ROW-AB",    "X", 4500.0,      CHW_X_SPINE - CHW_R,        18400.0),
    ("CHW-1-ROW-EF",    "X", 15300.0,     CHW_X_SPINE - CHW_R,        19000.0),
]


# =============================================================================
# 3. HELPER FUNCTIONS
# =============================================================================

def col_index_to_letters(idx: int) -> str:
    chars = []
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        chars.append(chr(ord("A") + rem))
    return "".join(reversed(chars))


def tile_address(x_min: float, y_min: float) -> str:
    c = int(math.floor((x_min + 1e-6) / TILE))
    r = int(math.floor((y_min + 1e-6) / TILE)) + 1
    return f"{col_index_to_letters(c)}{r:02d}"


def make_rect_extrusion(model, body_ctx, w_mm: float, d_mm: float, h_mm: float):
    """Create a unique IfcShapeRepresentation with strictly 2D profile points."""
    hw, hd = w_mm / 2.0, d_mm / 2.0
    pts = [
        model.createIfcCartesianPoint((-hw, -hd)),
        model.createIfcCartesianPoint((hw, -hd)),
        model.createIfcCartesianPoint((hw, hd)),
        model.createIfcCartesianPoint((-hw, hd)),
        model.createIfcCartesianPoint((-hw, -hd)),
    ]
    poly = model.createIfcPolyline(pts)
    profile = model.createIfcArbitraryClosedProfileDef("AREA", None, poly)
    pos = model.createIfcAxis2Placement3D(
        model.createIfcCartesianPoint((0.0, 0.0, 0.0)),
        model.createIfcDirection((0.0, 0.0, 1.0)),
        model.createIfcDirection((1.0, 0.0, 0.0)),
    )
    solid = model.createIfcExtrudedAreaSolid(
        profile, pos, model.createIfcDirection((0.0, 0.0, 1.0)), float(h_mm)
    )
    return model.createIfcShapeRepresentation(body_ctx, "Body", "SweptSolid", [solid])


def make_circle_extrusion(model, body_ctx, radius_mm: float, length_mm: float):
    """Create a unique cylindrical IfcShapeRepresentation with strictly 2D profile."""
    pos2d = model.createIfcAxis2Placement2D(
        model.createIfcCartesianPoint((0.0, 0.0)),
        model.createIfcDirection((1.0, 0.0)),
    )
    profile = model.createIfcCircleProfileDef("AREA", None, pos2d, float(radius_mm))
    pos = model.createIfcAxis2Placement3D(
        model.createIfcCartesianPoint((0.0, 0.0, 0.0)),
        model.createIfcDirection((0.0, 0.0, 1.0)),
        model.createIfcDirection((1.0, 0.0, 0.0)),
    )
    solid = model.createIfcExtrudedAreaSolid(
        profile, pos, model.createIfcDirection((0.0, 0.0, 1.0)), float(length_mm)
    )
    return model.createIfcShapeRepresentation(body_ctx, "Body", "SweptSolid", [solid])


def upright_matrix(cx_mm: float, cy_mm: float, z0_mm: float, facing: str = "NORTH") -> np.ndarray:
    m = np.eye(4, dtype=float)
    if facing == "SOUTH":
        m[0, 0] = -1.0
        m[1, 1] = -1.0
    m[0, 3] = cx_mm / 1000.0
    m[1, 3] = cy_mm / 1000.0
    m[2, 3] = z0_mm / 1000.0
    return m


def segment_matrix(axis: str, fixed_mm: float, start_mm: float, zc_mm: float) -> np.ndarray:
    m = np.eye(4, dtype=float)
    if axis == "X":
        m[:3, :3] = np.array([
            [0.0, 0.0, 1.0],
            [1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
        ])
        m[0, 3] = start_mm / 1000.0
        m[1, 3] = fixed_mm / 1000.0
        m[2, 3] = zc_mm / 1000.0
    elif axis == "Y":
        m[:3, :3] = np.array([
            [-1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0],
            [0.0, 1.0, 0.0],
        ])
        m[0, 3] = fixed_mm / 1000.0
        m[1, 3] = start_mm / 1000.0
        m[2, 3] = zc_mm / 1000.0
    else:
        raise ValueError(f"Unsupported axis: {axis}")
    return m


def add_pset(model, product, name: str, props: dict):
    pset = ifcopenshell.api.pset.add_pset(model, product=product, name=name)
    pset.GlobalId = det_guid(f"pset:{product.GlobalId}:{name}")
    ifcopenshell.api.pset.edit_pset(model, pset=pset, properties=props)


def create_element(
    model, storey, body_ctx, ifc_class: str, name: str,
    predefined_type: str, object_type: str, shape_rep, matrix: np.ndarray,
    guid_key: str
):
    el = ifcopenshell.api.root.create_entity(
        model, ifc_class=ifc_class, name=name, predefined_type=predefined_type
    )
    el.GlobalId = det_guid(guid_key)
    el.ObjectType = object_type
    ifcopenshell.api.spatial.assign_container(model, products=[el], relating_structure=storey)
    ifcopenshell.api.geometry.assign_representation(model, product=el, representation=shape_rep)
    ifcopenshell.api.geometry.edit_object_placement(model, product=el, matrix=matrix, is_si=True)
    return el


# =============================================================================
# 4. BUILD IFC4 MODEL
# =============================================================================

def build_model(out_path: str):
    model = ifcopenshell.file(schema="IFC4")

    project = ifcopenshell.api.root.create_entity(
        model, ifc_class="IfcProject", name="MDC-2026-014 Meridian Data Center Phase 1"
    )
    project.GlobalId = det_guid("project")
    ifcopenshell.api.unit.assign_unit(model, length={"is_metric": True, "raw": "MILLIMETRE"})

    ctx_model = ifcopenshell.api.context.add_context(model, context_type="Model")
    body_ctx = ifcopenshell.api.context.add_context(
        model,
        context_type="Model",
        context_identifier="Body",
        target_view="MODEL_VIEW",
        parent=ctx_model,
    )

    site = ifcopenshell.api.root.create_entity(model, ifc_class="IfcSite", name="Meridian Data Center")
    site.GlobalId = det_guid("site")
    building = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuilding", name="Phase 1 Data Center")
    building.GlobalId = det_guid("building")
    storey = ifcopenshell.api.root.create_entity(model, ifc_class="IfcBuildingStorey", name="Data Hall 1")
    storey.GlobalId = det_guid("storey")
    storey.Elevation = 0.0

    model.createIfcRelAggregates(det_guid("agg:proj-site"), None, None, None, project, [site])
    model.createIfcRelAggregates(det_guid("agg:site-bldg"), None, None, None, site, [building])
    model.createIfcRelAggregates(det_guid("agg:bldg-storey"), None, None, None, building, [storey])
    ifcopenshell.api.geometry.edit_object_placement(model, product=site, matrix=np.eye(4), is_si=True)
    ifcopenshell.api.geometry.edit_object_placement(model, product=building, matrix=np.eye(4), is_si=True)
    ifcopenshell.api.geometry.edit_object_placement(model, product=storey, matrix=np.eye(4), is_si=True)

    # A. Slabs
    slab_struct = create_element(
        model, storey, body_ctx, "IfcSlab", "STRUCTURAL-SLAB", "BASESLAB", "StructuralSlab",
        make_rect_extrusion(model, body_ctx, HALL_X, HALL_Y, Z_STRUCT_SLAB_THK),
        upright_matrix(HALL_X / 2.0, HALL_Y / 2.0, Z_STRUCT_SLAB_TOP - Z_STRUCT_SLAB_THK),
        "slab:structural",
    )
    add_pset(model, slab_struct, "Pset_DCM_Slab", {
        "Tag": "STRUCTURAL-SLAB",
        "TopElevation_mm": Z_STRUCT_SLAB_TOP,
        "Thickness_mm": Z_STRUCT_SLAB_THK,
        "LengthX_mm": HALL_X,
        "LengthY_mm": HALL_Y,
    })

    slab_af = create_element(
        model, storey, body_ctx, "IfcSlab", "ACCESS-FLOOR", "FLOOR", "AccessFloor",
        make_rect_extrusion(model, body_ctx, HALL_X, HALL_Y, Z_FLOOR_PANEL_THK),
        upright_matrix(HALL_X / 2.0, HALL_Y / 2.0, -Z_FLOOR_PANEL_THK - 0.5),
        "slab:access-floor",
    )
    add_pset(model, slab_af, "Pset_DCM_AccessFloor", {
        "Tag": "ACCESS-FLOOR",
        "NominalTopElevation_mm": Z_FF,
        "Thickness_mm": Z_FLOOR_PANEL_THK,
        "PlenumDepth_mm": 865.0,
        "TileGrid_mm": TILE,
        "MinClearUnderPanel_mm": 20.0,
    })

    slab_ceil = create_element(
        model, storey, body_ctx, "IfcSlab", "CEILING-SLAB", "ROOF", "CeilingSlab",
        make_rect_extrusion(model, body_ctx, HALL_X, HALL_Y, Z_CEILING_SLAB_THK),
        upright_matrix(HALL_X / 2.0, HALL_Y / 2.0, Z_CEILING_SOFFIT + 0.5),
        "slab:ceiling",
    )
    add_pset(model, slab_ceil, "Pset_DCM_Slab", {
        "Tag": "CEILING-SLAB",
        "SoffitElevation_mm": Z_CEILING_SOFFIT,
        "Thickness_mm": Z_CEILING_SLAB_THK,
        "ClearHeight_mm": Z_CLEAR_HEIGHT,
    })

    # B. Structural Columns (6)
    for tag, grid_ref, cx, cy in COLUMNS:
        col = create_element(
            model, storey, body_ctx, "IfcColumn", tag, "COLUMN", "StructuralColumn",
            make_rect_extrusion(model, body_ctx, COL_SIZE, COL_SIZE, Z_CEILING_SOFFIT),
            upright_matrix(cx, cy, Z_FF), f"col:{tag}",
        )
        add_pset(model, col, "Pset_DCM_Column", {
            "Tag": tag,
            "GridReference": grid_ref,
            "CenterX_mm": cx,
            "CenterY_mm": cy,
            "Width_mm": COL_SIZE,
            "Depth_mm": COL_SIZE,
            "Height_mm": Z_CEILING_SOFFIT,
            "SprinklerKeepOut_mm": 1500.0,
        })

    # C. Cabinet Rows A-F (128 Racks + 18 In-Row CRAHs)
    BAY_CLEAR = 0.5
    for rdef in ROW_DEFS:
        row_id = rdef["row"]
        yc = rdef["yc"]
        facing = rdef["facing"]
        rack_idx = 0
        crah_idx = 0
        for x0, tokens in [(ROW_WEST_X0, rdef["west"]), (ROW_EAST_X0, rdef["east"])]:
            x_cur = x0
            for tok, count in tokens:
                w = TOKEN_WIDTHS[tok]
                for _ in range(count):
                    cx = x_cur + w / 2.0
                    y_min = yc - CAB_DEPTH / 2.0
                    taddr = tile_address(x_cur, y_min)
                    if tok in ("C1", "N1"):
                        rack_idx += 1
                        tag = f"RACK-{row_id}{rack_idx:02d}"
                        rep = make_rect_extrusion(model, body_ctx, w - BAY_CLEAR, CAB_DEPTH, CAB_HEIGHT)
                        el = create_element(
                            model, storey, body_ctx,
                            "IfcFurniture", tag, "USERDEFINED", "Rack",
                            rep, upright_matrix(cx, yc, Z_FF, facing), f"rack:{tag}",
                        )
                        add_pset(model, el, "Pset_DCM_Rack", {
                            "Tag": tag,
                            "Row": row_id,
                            "CabinetType": tok,
                            "TileAddress": taddr,
                            "Width_mm": w,
                            "Depth_mm": CAB_DEPTH,
                            "Height_mm": CAB_HEIGHT,
                            "RU": 42,
                            "FrontFaces": facing,
                            "Power_kW": 8.0,
                            "Load_kg": 1363.0,
                        })
                    elif tok == "CU":
                        crah_idx += 1
                        tag = f"CRAH-{row_id}{crah_idx:02d}"
                        rep = make_rect_extrusion(model, body_ctx, w - BAY_CLEAR, CAB_DEPTH, CAB_HEIGHT)
                        el = create_element(
                            model, storey, body_ctx,
                            "IfcUnitaryEquipment", tag, "AIRHANDLER", "CRAH",
                            rep, upright_matrix(cx, yc, Z_FF, facing), f"crah:{tag}",
                        )
                        add_pset(model, el, "Pset_DCM_CRAH", {
                            "Tag": tag,
                            "Placement": "IN_ROW",
                            "Row": row_id,
                            "TileAddress": taddr,
                            "Width_mm": w,
                            "Depth_mm": CAB_DEPTH,
                            "Height_mm": CAB_HEIGHT,
                            "Capacity_kW": 50.0,
                            "Airflow_m3h": 9000.0,
                            "FrontFaces": facing,
                            "Service": "CHILLED_WATER",
                            "BranchSize": "DN50",
                            "ServiceClearanceFront_mm": 914.0,
                        })
                    x_cur += w

    # D. Perimeter CRAHs (4)
    for tag, taddr, x_min in PERIM_CRAHS:
        cx = x_min + PCRAH_W / 2.0
        cy = PCRAH_D / 2.0
        el = create_element(
            model, storey, body_ctx,
            "IfcUnitaryEquipment", tag, "AIRHANDLER", "CRAH",
            make_rect_extrusion(model, body_ctx, PCRAH_W, PCRAH_D, PCRAH_H),
            upright_matrix(cx, cy, Z_FF, "NORTH"), f"pcrah:{tag}",
        )
        add_pset(model, el, "Pset_DCM_CRAH", {
            "Tag": tag,
            "Placement": "PERIMETER",
            "Row": "PERIMETER",
            "TileAddress": taddr,
            "Width_mm": PCRAH_W,
            "Depth_mm": PCRAH_D,
            "Height_mm": PCRAH_H,
            "Capacity_kW": 100.0,
            "Airflow_m3h": 20000.0,
            "FrontFaces": "NORTH",
            "Service": "CHILLED_WATER",
            "BranchSize": "DN100",
        })

    # E. PDUs (6)
    for tag, row_id, taddr, x_min, y_min, facing in PDUS:
        cx = x_min + PDU_W / 2.0
        cy = y_min + PDU_D / 2.0
        el = create_element(
            model, storey, body_ctx,
            "IfcElectricDistributionBoard", tag, "DISTRIBUTIONBOARD", "PDU",
            make_rect_extrusion(model, body_ctx, PDU_W, PDU_D, PDU_H),
            upright_matrix(cx, cy, Z_FF, facing), f"pdu:{tag}",
        )
        add_pset(model, el, "Pset_DCM_PDU", {
            "Tag": tag,
            "ServesRow": row_id,
            "TileAddress": taddr,
            "Width_mm": PDU_W,
            "Depth_mm": PDU_D,
            "Height_mm": PDU_H,
            "Rating_kVA": 225.0,
            "FrontFaces": facing,
            "WorkingSpaceFront_mm": 900.0,
            "DedicatedSpaceAbove_mm": 1800.0,
        })

    # F. Cold-Aisle Containment (4 Roof Panels + 8 End Doors)
    for cac_tag, rows_label, yc in CAC_AISLES:
        for side, px0, px1 in [("W", 1800.0, 10139.0), ("E", 11461.0, 19800.0)]:
            plen = px1 - px0
            rtag = f"{cac_tag}-ROOF-{side}"
            roof = create_element(
                model, storey, body_ctx,
                "IfcCovering", rtag, "CEILING", "ContainmentRoof",
                make_rect_extrusion(model, body_ctx, plen, CAC_ROOF_W, CAC_ROOF_THK),
                upright_matrix((px0 + px1) / 2.0, yc, CAC_ROOF_Z0 + 1.0), f"cac:{rtag}",
            )
            add_pset(model, roof, "Pset_DCM_Containment", {
                "Tag": rtag,
                "SystemTag": cac_tag,
                "ContainsRows": rows_label,
                "Component": "ROOF_PANEL",
                "Length_mm": plen,
                "Width_mm": CAC_ROOF_W,
                "Thickness_mm": CAC_ROOF_THK,
                "RoofUnderside_mm": CAC_ROOF_Z0,
            })

        for dcode, dcx in [
            ("W1", 1739.0 + CAC_DOOR_THK / 2.0),
            ("W2", 10140.0 + CAC_DOOR_THK / 2.0),
            ("E1", 11400.0 + CAC_DOOR_THK / 2.0),
            ("E2", 19801.0 + CAC_DOOR_THK / 2.0),
        ]:
            dtag = f"{cac_tag}-DOOR-{dcode}"
            door = create_element(
                model, storey, body_ctx,
                "IfcDoor", dtag, "DOOR", "ContainmentDoor",
                make_rect_extrusion(model, body_ctx, CAC_DOOR_THK, CAC_DOOR_W - 2.0, CAC_DOOR_H),
                upright_matrix(dcx, yc, Z_FF), f"cac:{dtag}",
            )
            add_pset(model, door, "Pset_DCM_Containment", {
                "Tag": dtag,
                "SystemTag": cac_tag,
                "ContainsRows": rows_label,
                "Component": "END_DOOR",
                "Thickness_mm": CAC_DOOR_THK,
                "Width_mm": CAC_DOOR_W,
                "Height_mm": CAC_DOOR_H,
            })

    # G. Sprinkler Heads (63 Ceiling + 16 In-Aisle = 79)
    sys_fp = ifcopenshell.api.system.add_system(model, ifc_class="IfcDistributionSystem")
    sys_fp.GlobalId = det_guid("sys:fire")
    sys_fp.Name = "FP-1 Fire Protection Sprinkler Grid"
    sys_fp.PredefinedType = "FIREPROTECTION"
    fp_members = []

    c_idx = 0
    for j in range(7):
        for i in range(9):
            c_idx += 1
            nx, ny = 1500.0 + 3000.0 * i, 1500.0 + 3000.0 * j
            reloc = (nx, ny) in SPRINKLER_RELOCATIONS
            hx, hy = SPRINKLER_RELOCATIONS.get((nx, ny), (nx, ny))
            tag = f"SPR-C{c_idx:02d}"
            el = create_element(
                model, storey, body_ctx,
                "IfcFireSuppressionTerminal", tag, "SPRINKLER", "SprinklerHead",
                make_circle_extrusion(model, body_ctx, SPRINKLER_R, Z_CEILING_SOFFIT - 1.0 - Z_CEILING_DEFLECTOR),
                upright_matrix(hx, hy, Z_CEILING_DEFLECTOR), f"spr:{tag}",
            )
            add_pset(model, el, "Pset_DCM_Sprinkler", {
                "Tag": tag,
                "Zone": "CEILING",
                "CenterX_mm": hx,
                "CenterY_mm": hy,
                "DeflectorElevation_mm": Z_CEILING_DEFLECTOR,
                "KeepClearBelow_mm": 460.0,
                "ObstructionRuleDepth_mm": 450.0,
                "RelocatedForColumn": reloc,
            })
            fp_members.append(el)

    a_idx = 0
    for cac_tag, _, yc in CAC_AISLES:
        for hx in INAISLE_XS:
            a_idx += 1
            tag = f"SPR-A{a_idx:02d}"
            el = create_element(
                model, storey, body_ctx,
                "IfcFireSuppressionTerminal", tag, "SPRINKLER", "SprinklerHead",
                make_circle_extrusion(model, body_ctx, SPRINKLER_R, CAC_ROOF_Z0 - 1.0 - Z_INAISLE_DEFLECTOR),
                upright_matrix(hx, yc, Z_INAISLE_DEFLECTOR), f"spr:{tag}",
            )
            add_pset(model, el, "Pset_DCM_Sprinkler", {
                "Tag": tag,
                "Zone": "IN_AISLE",
                "ContainmentAisle": cac_tag,
                "CenterX_mm": hx,
                "CenterY_mm": yc,
                "DeflectorElevation_mm": Z_INAISLE_DEFLECTOR,
                "KeepClearBelow_mm": 460.0,
                "ObstructionRuleDepth_mm": 450.0,
                "RelocatedForColumn": False,
            })
            fp_members.append(el)

    ifcopenshell.api.system.assign_system(model, products=fp_members, system=sys_fp)

    # H. MEP Services (BW-1, CT-1, CHW-1)
    sys_bw = ifcopenshell.api.system.add_system(model, ifc_class="IfcDistributionSystem")
    sys_bw.GlobalId = det_guid("sys:bw1")
    sys_bw.Name = "BW-1 Power Busway"
    sys_bw.PredefinedType = "ELECTRICAL"
    bw_members = []
    for seg_name, axis, fixed_mm, start_mm, end_mm in BW_SEGMENTS:
        length_mm = end_mm - start_mm
        assert length_mm > 0.0
        el = create_element(
            model, storey, body_ctx,
            "IfcCableSegment", seg_name, "BUSBARSEGMENT", "Busway",
            make_rect_extrusion(model, body_ctx, BW_W, BW_H, length_mm),
            segment_matrix(axis, fixed_mm, start_mm, BW_ZC), f"mep:{seg_name}",
        )
        add_pset(model, el, "Pset_DCM_Route", {
            "Tag": seg_name,
            "ServiceTag": "BW-1",
            "Service": "POWER",
            "Zone": "OVERHEAD",
            "Axis": axis,
            "Length_mm": round(length_mm, 3),
            "Width_mm": BW_W,
            "Height_mm": BW_H,
            "CenterElevation_mm": BW_ZC,
            "BottomElevation_mm": BW_ZC - BW_H / 2.0,
            "TopElevation_mm": BW_ZC + BW_H / 2.0,
            "MinTraySeparation_mm": 300.0,
            "MaxSupportSpacing_mm": 1500.0,
        })
        bw_members.append(el)
    ifcopenshell.api.system.assign_system(model, products=bw_members, system=sys_bw)

    sys_ct = ifcopenshell.api.system.add_system(model, ifc_class="IfcDistributionSystem")
    sys_ct.GlobalId = det_guid("sys:ct1")
    sys_ct.Name = "CT-1 Telecom Ladder Cable Tray"
    sys_ct.PredefinedType = "COMMUNICATION"
    ct_members = []
    for seg_name, axis, fixed_mm, start_mm, end_mm in CT_SEGMENTS:
        length_mm = end_mm - start_mm
        assert length_mm > 0.0
        el = create_element(
            model, storey, body_ctx,
            "IfcCableCarrierSegment", seg_name, "CABLELADDERSEGMENT", "CableTray",
            make_rect_extrusion(model, body_ctx, CT_W, CT_H, length_mm),
            segment_matrix(axis, fixed_mm, start_mm, CT_ZC), f"mep:{seg_name}",
        )
        add_pset(model, el, "Pset_DCM_Route", {
            "Tag": seg_name,
            "ServiceTag": "CT-1",
            "Service": "TELECOM",
            "Zone": "PLENUM",
            "Axis": axis,
            "Length_mm": round(length_mm, 3),
            "Width_mm": CT_W,
            "Height_mm": CT_H,
            "NominalLadderWidth_mm": 610.0,
            "CenterElevation_mm": CT_ZC,
            "BottomElevation_mm": CT_ZC - CT_H / 2.0,
            "TopElevation_mm": CT_ZC + CT_H / 2.0,
            "MinPowerSeparation_mm": 300.0,
        })
        ct_members.append(el)
    ifcopenshell.api.system.assign_system(model, products=ct_members, system=sys_ct)

    sys_chw = ifcopenshell.api.system.add_system(model, ifc_class="IfcDistributionSystem")
    sys_chw.GlobalId = det_guid("sys:chw1")
    sys_chw.Name = "CHW-1 Chilled Water Main (DN100 Insulated)"
    sys_chw.PredefinedType = "CHILLEDWATER"
    chw_members = []
    for seg_name, axis, fixed_mm, start_mm, end_mm in CHW_SEGMENTS:
        length_mm = end_mm - start_mm
        assert length_mm > 0.0
        el = create_element(
            model, storey, body_ctx,
            "IfcPipeSegment", seg_name, "RIGIDSEGMENT", "ChilledWaterPipe",
            make_circle_extrusion(model, body_ctx, CHW_R, length_mm),
            segment_matrix(axis, fixed_mm, start_mm, CHW_ZC), f"mep:{seg_name}",
        )
        add_pset(model, el, "Pset_DCM_Route", {
            "Tag": seg_name,
            "ServiceTag": "CHW-1",
            "Service": "CHILLED_WATER",
            "Zone": "PLENUM",
            "Axis": axis,
            "Length_mm": round(length_mm, 3),
            "NominalSize": "DN100",
            "BareOD_mm": CHW_BARE_OD,
            "InsulationThickness_mm": round((CHW_INSUL_OD - CHW_BARE_OD) / 2.0, 2),
            "InsulatedOD_mm": CHW_INSUL_OD,
            "CenterElevation_mm": CHW_ZC,
            "BottomElevation_mm": round(CHW_ZC - CHW_R, 2),
            "TopElevation_mm": round(CHW_ZC + CHW_R, 2),
        })
        chw_members.append(el)
    ifcopenshell.api.system.assign_system(model, products=chw_members, system=sys_chw)

    # Ensure 100% byte-for-byte determinism across runs (GUIDs, set ordering, timestamps)
    for idx, rel in enumerate(model.by_type("IfcRelationship")):
        rel.GlobalId = det_guid(f"rel:{idx}:{rel.is_a()}")
    for ua in model.by_type("IfcUnitAssignment"):
        ua.Units = tuple(sorted(ua.Units, key=lambda e: e.id()))
    for rel in model.by_type("IfcRelContainedInSpatialStructure"):
        rel.RelatedElements = tuple(sorted(rel.RelatedElements, key=lambda e: e.id()))
    for rel in model.by_type("IfcRelAssignsToGroup"):
        rel.RelatedObjects = tuple(sorted(rel.RelatedObjects, key=lambda e: e.id()))
    for oh in model.by_type("IfcOwnerHistory"):
        oh.CreationDate = 1785110400

    out_dir = os.path.dirname(os.path.abspath(out_path))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    model.write(out_path)


if __name__ == "__main__":
    build_model(OUT_PATH)
