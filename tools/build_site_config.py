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
COOP_M = (22.10, 6.93)
YARD_POLYGON_M = [(15.11, 2.96), (28.15, 4.15), (28.74, 12.74), (15.41, 12.15)]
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


def main() -> None:
    with open(os.path.join(PRIVATE_DIR, "ground-meta.json")) as f:
        ground_meta = json.load(f)
    with open(os.path.join(PRIVATE_DIR, "osm-buildings.json")) as f:
        osm = json.load(f)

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
    }

    out_path = os.path.join(PRIVATE_DIR, "site-config.json")
    with open(out_path, "w") as f:
        json.dump(site_config, f, indent=2)
    print(f"wrote {out_path}: {len(houses)} houses, "
          f"extent {ground_meta['extent_m']}m")


if __name__ == "__main__":
    main()
