/** House meshes for every footprint in the site. Every house is extruded
 *  and gets a trimmed gable roof (with a flat-top fallback for tiny footprints
 *  where a pitched roof would look absurd). The family home (`isTarget`)
 *  additionally receives windows-with-trim, a front door, and an eave fascia.
 *
 *  Material policy:
 *    - Target house: dedicated cream wall + red roof + cream gable-end.
 *    - Neighbor houses: walls get per-house tone jitter (unique material each
 *      so the street doesn't read as copy-paste); roofs share one material per
 *      tone from PALETTE.neighborRoofTones, selected deterministically by a
 *      seeded RNG so the arrangement is stable across reloads.
 *
 *  The window material is emissive and shared across every window on the
 *  target house; updateNight() nudges its emissiveIntensity per frame. */
import * as THREE from 'three'
import { PALETTE } from '../config'
import type { HouseFootprint, SiteConfig } from '../types'
import { computeOrientedBoundingBox, makeSeededRandom, polygonToShape, ridgeCoverageSpan } from './geometry-utils'
import { addTargetFascia, addTargetFrontDoor, addTargetWindowsWithTrim } from './house-details'
import { buildGableRoof, shouldGableRoof } from './roofs'

/** Range (±) of per-house wall tone jitter, in channel scale. */
const WALL_TONE_JITTER = 0.14

export interface HousesResult {
  group: THREE.Group
  /** Called per frame with sky.daylight01 in [0,1]. Owns the window-glow tween. */
  updateNight(daylight01: number, isNight: boolean): void
}

export function createHouses(site: SiteConfig): HousesResult {
  const group = new THREE.Group()
  group.name = 'houses'

  const rand = makeSeededRandom(31)
  const neighborRoofMats = PALETTE.neighborRoofTones.map(
    (hex) => new THREE.MeshLambertMaterial({ color: hex }),
  )
  const targetWallMat = new THREE.MeshLambertMaterial({ color: PALETTE.wallCream })
  const targetRoofMat = new THREE.MeshLambertMaterial({ color: PALETTE.roofTargetRed })
  const neighborWallBase = darkenHex(PALETTE.wallCream, 0.68)
  const trimMat = new THREE.MeshLambertMaterial({ color: PALETTE.windowTrim })
  const doorMat = new THREE.MeshLambertMaterial({ color: PALETTE.doorBrown })

  // Emissive glass: color IS the glow at night. Toggled in updateNight(),
  // never re-allocated. Shared across every target-house window.
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x51677f,
    emissive: 0xffcd7a,
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0,
  })

  for (let i = 0; i < site.houses.length; i++) {
    const house = site.houses[i]
    if (house.isTarget) {
      group.add(buildTargetHouse(house, targetWallMat, targetRoofMat, trimMat, doorMat, windowMat))
      continue
    }
    // Neighbor: seed-driven roof tone + per-house wall material.
    const roofMat = neighborRoofMats[Math.floor(rand() * neighborRoofMats.length)]
    const wallHex = jitterChannels(neighborWallBase, (rand() - 0.5) * 2 * WALL_TONE_JITTER)
    const wallMat = new THREE.MeshLambertMaterial({ color: wallHex })
    group.add(buildContextHouse(house, wallMat, roofMat))
  }

  return {
    group,
    updateNight(daylight01, isNight) {
      // Smooth ramp: full glow below daylight01 ≈ 0.2, off above 0.5.
      const glow = THREE.MathUtils.clamp((0.5 - daylight01) / 0.3, 0, 1)
      windowMat.emissiveIntensity = isNight ? Math.max(0.35, glow) : glow
    },
  }
}

/** Extruded walls + gable roof (or flat top when too small). Neighbor walls
 *  double as the gable-end color, matching how real siding wraps around. */
function buildContextHouse(
  house: HouseFootprint,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'context-house'

  const walls = extrudeFootprint(house.polygon, house.heightM, wallMat)
  group.add(walls)

  const obb = computeOrientedBoundingBox(house.polygon)
  const span = ridgeCoverageSpan(house.polygon, obb)
  if (shouldGableRoof(obb, span)) {
    group.add(buildGableRoof(obb, span, house.heightM, roofMat, wallMat))
  }
  return group
}

/** Target house: cream walls + red gable roof + framed emissive windows +
 *  a front door on the street side + a fascia strip at the eaves. */
function buildTargetHouse(
  house: HouseFootprint,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  trimMat: THREE.Material,
  doorMat: THREE.Material,
  windowMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'target-house'

  const walls = extrudeFootprint(house.polygon, house.heightM, wallMat)
  group.add(walls)

  const obb = computeOrientedBoundingBox(house.polygon)
  const span = ridgeCoverageSpan(house.polygon, obb)
  if (shouldGableRoof(obb, span)) {
    // Gable ends stay cream (same material as walls).
    group.add(buildGableRoof(obb, span, house.heightM, roofMat, wallMat))
    addTargetFascia(group, obb, span, house.heightM, trimMat)
  }

  addTargetWindowsWithTrim(group, house.polygon, house.heightM, windowMat, trimMat)
  addTargetFrontDoor(group, house.polygon, doorMat, trimMat)
  return group
}

/** Extrude a scene-frame polygon upward from y=0 to y=heightM. */
function extrudeFootprint(
  polygon: { x: number; z: number }[],
  heightM: number,
  material: THREE.Material,
): THREE.Mesh {
  const shape = polygonToShape(polygon)
  const geo = new THREE.ExtrudeGeometry(shape, { depth: heightM, bevelEnabled: false })
  // Extrude runs along +z_shape; rotate so it stands up along +Y.
  geo.rotateX(-Math.PI / 2)
  // Version-proof: pin the base to y=0 whichever direction ExtrudeGeometry chose.
  geo.computeBoundingBox()
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0)
  }
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Scale each RGB channel by (1 + factor), clamped to [0,255]. Positive
 *  factor brightens, negative darkens. */
function jitterChannels(hex: number, factor: number): number {
  return darkenHex(hex, 1 + factor)
}

/** Multiply an RGB hex by a scalar factor (0..1 darker, >1 brighter). */
function darkenHex(hex: number, factor: number): number {
  const r = Math.round(((hex >> 16) & 0xff) * factor)
  const g = Math.round(((hex >> 8) & 0xff) * factor)
  const b = Math.round((hex & 0xff) * factor)
  return (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, v))
}
