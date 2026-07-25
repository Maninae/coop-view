"""Stitch Esri World Imagery tiles into an exact square ground texture.

Downloads the tile grid covering an 80m x 80m ground square centered on the
parcel, at the highest zoom Esri serves there, crops to the exact square in
web-mercator space, and writes ground.jpg + ground-meta.json (georeference
sidecar the app uses to scale the plane).
"""
import io
import json
import math
import os
import urllib.request
from typing import Optional

# The site center lives ONLY in the gitignored seed file; no coordinate
# literals may appear in this committed script.
OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                       "assets-private")
with open(os.path.join(OUT_DIR, "site-seed.json")) as seed_file:
    SITE_SEED = json.load(seed_file)
CENTER_LAT = SITE_SEED["center_lat"]
CENTER_LON = SITE_SEED["center_lon"]
HALF_EXTENT_GROUND_M = 40.0          # 80m x 80m ground square
TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"

EARTH_RADIUS_M = 6378137.0
ORIGIN_SHIFT = math.pi * EARTH_RADIUS_M

from PIL import Image, ImageStat


def lonlat_to_mercator(lon: float, lat: float) -> tuple[float, float]:
    mx = lon / 180.0 * ORIGIN_SHIFT
    my = math.log(math.tan((90 + lat) * math.pi / 360.0)) * EARTH_RADIUS_M
    return mx, my


def mercator_to_tile(mx: float, my: float, zoom: int) -> tuple[float, float]:
    n = 2 ** zoom
    tx = (mx + ORIGIN_SHIFT) / (2 * ORIGIN_SHIFT) * n
    ty = (ORIGIN_SHIFT - my) / (2 * ORIGIN_SHIFT) * n
    return tx, ty


def fetch_tile(z: int, x: int, y: int) -> Optional[Image.Image]:
    req = urllib.request.Request(TILE_URL.format(z=z, y=y, x=x),
                                 headers={"User-Agent": "coop-view-local/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = resp.read()
        tile = Image.open(io.BytesIO(data)).convert("RGB")
    except Exception as fetch_error:
        print(f"  tile z{z} {x},{y} failed: {fetch_error}")
        return None
    # Esri overzoom returns uniform-gray "Map data not yet available" placeholders;
    # sparse white text barely moves the stddev, real imagery sits far above 8.
    if ImageStat.Stat(tile.convert("L")).stddev[0] < 8.0:
        print(f"  tile z{z} {x},{y} is a placeholder (flat gray)")
        return None
    return tile


def main() -> None:
    # Web-mercator meters are inflated by 1/cos(lat) vs ground meters.
    merc_half = HALF_EXTENT_GROUND_M / math.cos(math.radians(CENTER_LAT))
    cx, cy = lonlat_to_mercator(CENTER_LON, CENTER_LAT)
    m_min_x, m_max_x = cx - merc_half, cx + merc_half
    m_min_y, m_max_y = cy - merc_half, cy + merc_half

    for zoom in (23, 22, 21, 20, 19):
        tx0, ty1 = mercator_to_tile(m_min_x, m_min_y, zoom)   # ty grows southward
        tx1, ty0 = mercator_to_tile(m_max_x, m_max_y, zoom)
        x_range = range(math.floor(tx0), math.floor(tx1) + 1)
        y_range = range(math.floor(ty0), math.floor(ty1) + 1)
        probe = fetch_tile(zoom, x_range[len(x_range) // 2], y_range[len(y_range) // 2])
        if probe is None:
            print(f"z{zoom}: unavailable, dropping down")
            continue

        print(f"z{zoom}: stitching {len(x_range)}x{len(y_range)} tiles")
        mosaic = Image.new("RGB", (256 * len(x_range), 256 * len(y_range)))
        ok = True
        for yi, ty in enumerate(y_range):
            for xi, tx in enumerate(x_range):
                tile = fetch_tile(zoom, tx, ty)
                if tile is None:
                    ok = False
                    break
                mosaic.paste(tile, (256 * xi, 256 * yi))
            if not ok:
                break
        if not ok:
            print(f"z{zoom}: hole in coverage, dropping down")
            continue

        # Crop the exact mercator square out of the mosaic.
        n = 2 ** zoom
        merc_per_px = 2 * ORIGIN_SHIFT / n / 256
        mosaic_min_x = (x_range[0] / n) * 2 * ORIGIN_SHIFT - ORIGIN_SHIFT
        mosaic_max_y = ORIGIN_SHIFT - (y_range[0] / n) * 2 * ORIGIN_SHIFT
        left = round((m_min_x - mosaic_min_x) / merc_per_px)
        top = round((mosaic_max_y - m_max_y) / merc_per_px)
        side = round(2 * merc_half / merc_per_px)
        crop = mosaic.crop((left, top, left + side, top + side))
        crop.save(f"{OUT_DIR}/ground.jpg", quality=92)

        meta = {
            "center_lat": CENTER_LAT,
            "center_lon": CENTER_LON,
            "extent_m": 2 * HALF_EXTENT_GROUND_M,
            "px": side,
            "zoom": zoom,
            "meters_per_px": 2 * HALF_EXTENT_GROUND_M / side,
            "attribution": "Esri World Imagery (Maxar, Earthstar Geographics)",
        }
        with open(f"{OUT_DIR}/ground-meta.json", "w") as f:
            json.dump(meta, f, indent=2)
        print(f"saved ground.jpg {side}x{side}px, {meta['meters_per_px']:.3f} m/px")
        return

    raise SystemExit("no zoom level worked")


if __name__ == "__main__":
    main()
