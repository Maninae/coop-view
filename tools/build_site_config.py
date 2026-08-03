"""Build assets-private/site-config.json from OSM footprints + traced features.

Converts lat/lon building rings to scene meters (+X east, +Z south, origin at
the ground-texture center) and merges the hand-traced yard features, which are
authored in scene METERS so they survive ground-texture re-stitches at any
extent. Output is gitignored; it contains the family's location.

To trace a new feature off the current texture:
meters = (px - px_size/2) * (extent_m / px_size), with ground-meta.json values.

Run: python3 tools/build_site_config.py   (from the repo root)
"""
import json
import math
import os

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRIVATE_DIR = os.path.join(REPO_ROOT, "assets-private")

# The OSM way id identifies the family house as directly as coordinates do,
# so it lives only in the gitignored seed file.
with open(os.path.join(PRIVATE_DIR, "site-seed.json")) as seed_file:
    TARGET_OSM_WAY_ID = json.load(seed_file)["target_osm_way_id"]

HOUSE_HEIGHT_DEFAULT_M = 4.6
TARGET_HOUSE_HEIGHT_M = 5.2
HOUSE_KEEP_MARGIN_M = 6.0      # keep buildings poking past the ground edge

# ---- Hand-traced features, in scene METERS (+X east, +Z south) --------------
# The chicken yard is the real backyard BEHIND (west/south of) the house:
# back-fence strip, west patio, and the south side yard around the green shed.
# The shed is the actual coop; the front-lawn A-frame was a decoy.
COOP_M = (2.2, 9.2)
YARD_POLYGON_M = [
    (-8.8, -2.9),
    (-5.6, -4.6),
    (-2.9, 1.9),
    (7.5, 5.6),
    (12.0, 8.2),
    (13.4, 14.2),
    (-6.9, 21.9),
]

# ---- Cars traced off the CURRENT ground texture, in texture px ---------------
# (px, py, kind, body_hex, heading): heading "street" snaps parallel to the
# nearest road; a float is an explicit rotation.y (radians, +Z forward).
EAST = 1.5708
CARS_PX = [
    (2485, 1485, "compact", 0x8a2a24, "street"),
    (2493, 1545, "sedan", 0x30363e, "street"),
    (2367, 1600, "compact", 0xd0d3d6, "street"),
    (2335, 2122, "suv", 0xe8e8e6, EAST),
    (2358, 2168, "compact", 0x3a3f45, EAST),
    (2428, 2255, "suv", 0x474b50, "street"),
    (2568, 2322, "suv", 0x1d2126, "street"),
    (2616, 2420, "sedan", 0x6e2430, "street"),
    (2692, 2250, "suv", 0x3c4046, "street"),
    (2585, 2655, "sedan", 0xdcdcda, EAST),
    (2635, 2692, "compact", 0x34383d, EAST),
]

ROAD_HALF_WIDTH_M = {"residential": 5.8, "primary": 8.0}
TREES_M = [
    # (x, z, height_m, canopy_radius_m): back-fence cluster + driveway tree
    (-6.81, 9.19, 8.0, 3.2),
    (-2.07, 13.33, 9.0, 3.8),
    (1.48, 16.89, 7.0, 3.0),
    (-9.78, -2.07, 6.0, 2.5),
    (21.33, -7.11, 4.0, 1.8),
]
FENCES_M = [
    [(13.63, -13.63), (-9.48, -3.85)],     # north property line
    [(15.70, 13.63), (-7.11, 22.81)],      # south property line
    [(-9.48, -3.85), (-7.11, 22.81)],      # back (west) fence
]


def meters_per_degree(lat_deg: float):
    """WGS84 series expansion; plenty accurate at parcel scale."""
    phi = math.radians(lat_deg)
    m_per_deg_lat = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
    m_per_deg_lon = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
    return m_per_deg_lat, m_per_deg_lon


def nearest_road_bearing(x: float, z: float, roads):
    """(bearing_rad, distance_m) of the closest point across all road paths.

    Bearing is three.js rotation.y for a +Z-forward object aligned with the
    road direction at that segment.
    """
    best = (0.0, float("inf"))
    for road in roads:
        path = road["path"]
        for i in range(len(path) - 1):
            ax, az = path[i]["x"], path[i]["z"]
            bx, bz = path[i + 1]["x"], path[i + 1]["z"]
            dx, dz = bx - ax, bz - az
            seg_len_sq = dx * dx + dz * dz or 1e-9
            t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / seg_len_sq))
            px_, pz_ = ax + t * dx, az + t * dz
            dist = math.hypot(x - px_, z - pz_)
            if dist < best[1]:
                best = (math.atan2(dx, dz), dist)
    return best


def main() -> None:
    with open(os.path.join(PRIVATE_DIR, "ground-meta.json")) as f:
        ground_meta = json.load(f)
    with open(os.path.join(PRIVATE_DIR, "osm-buildings.json")) as f:
        osm = json.load(f)
    with open(os.path.join(PRIVATE_DIR, "osm-roads.json")) as f:
        osm_roads = json.load(f)

    center_lat = ground_meta["center_lat"]
    center_lon = ground_meta["center_lon"]
    m_per_deg_lat, m_per_deg_lon = meters_per_degree(center_lat)
    keep_radius = ground_meta["extent_m"] / 2 + HOUSE_KEEP_MARGIN_M

    def lonlat_to_scene(lon: float, lat: float):
        return {
            "x": round((lon - center_lon) * m_per_deg_lon, 2),
            "z": round((center_lat - lat) * m_per_deg_lat, 2),
        }

    houses = []
    for way in osm["elements"]:
        ring = [lonlat_to_scene(p["lon"], p["lat"]) for p in way["geometry"]]
        if len(ring) > 1 and ring[0] == ring[-1]:
            ring = ring[:-1]
        if not any(abs(p["x"]) <= keep_radius and abs(p["z"]) <= keep_radius
                   for p in ring):
            continue
        is_target = way["id"] == TARGET_OSM_WAY_ID
        houses.append({
            "polygon": ring,
            "heightM": TARGET_HOUSE_HEIGHT_M if is_target else HOUSE_HEIGHT_DEFAULT_M,
            "isTarget": is_target,
        })

    target = next(h for h in houses if h["isTarget"])

    meters_per_px = ground_meta["extent_m"] / ground_meta["px"]
    half_px = ground_meta["px"] / 2.0

    def px_to_scene(px: float, py: float):
        return {
            "x": round((px - half_px) * meters_per_px, 2),
            "z": round((py - half_px) * meters_per_px, 2),
        }

    roads = []
    for way in osm_roads["elements"]:
        highway = way["tags"].get("highway", "residential")
        roads.append({
            "path": [lonlat_to_scene(p["lon"], p["lat"]) for p in way["geometry"]],
            "halfWidthM": ROAD_HALF_WIDTH_M.get(highway, 5.2),
        })

    cars = []
    for i, (px, py, kind, color, heading) in enumerate(CARS_PX):
        pos = px_to_scene(px, py)
        bearing, road_dist = nearest_road_bearing(pos["x"], pos["z"], roads)
        if heading == "street":
            # Alternate nose direction so a parked row doesn't look cloned.
            rot = bearing + (math.pi if i % 2 else 0.0)
        else:
            rot = float(heading)
        cars.append({
            "pos": pos,
            "rotationYRad": round(rot, 3),
            "kind": kind,
            "colorHex": color,
            "onStreet": road_dist < 5.8,
        })

    # Coop ridge follows the lot bearing: use the target house's longest edge.
    ring = target["polygon"]
    edges = [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))]
    longest = max(edges, key=lambda e: (e[1]["x"] - e[0]["x"]) ** 2 + (e[1]["z"] - e[0]["z"]) ** 2)
    coop_rotation = math.atan2(longest[1]["x"] - longest[0]["x"],
                               longest[1]["z"] - longest[0]["z"])

    site_config = {
        "lat": center_lat,
        "lon": center_lon,
        "ground": {
            "extentM": ground_meta["extent_m"],
            "px": ground_meta["px"],
            "attribution": ground_meta["attribution"],
        },
        "houses": houses,
        "fences": [[{"x": x, "z": z} for (x, z) in line] for line in FENCES_M],
        "trees": [
            {"pos": {"x": x, "z": z}, "heightM": h, "canopyRadiusM": r}
            for (x, z, h, r) in TREES_M
        ],
        "coop": {"pos": {"x": COOP_M[0], "z": COOP_M[1]}, "rotationYRad": round(coop_rotation, 3)},
        "yard": [{"x": x, "z": z} for (x, z) in YARD_POLYGON_M],
        "cars": cars,
        "roads": roads,
    }

    out_path = os.path.join(PRIVATE_DIR, "site-config.json")
    with open(out_path, "w") as f:
        json.dump(site_config, f, indent=2)
    print(f"wrote {out_path}: {len(houses)} houses, "
          f"extent {ground_meta['extent_m']}m")


if __name__ == "__main__":
    main()
