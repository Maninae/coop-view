/** House meshes: extruded footprints for every house, with the family home
 *  (`isTarget`) getting the detailed stylized treatment (gable roof, warm
 *  windows that glow at night). Non-target houses are context: darker walls,
 *  flat tops, no windows.
 *
 *  Roof orientation: we compute the minimum-area OBB of the footprint and run
 *  the ridge along its long axis. That gives believable roof directions for
 *  arbitrarily shaped house polygons without any per-house tuning. */
import * as THREE from 'three'
import { PALETTE } from '../config'
import type { HouseFootprint, SiteConfig } from '../types'
import {
  alignLocalZToXZAngle,
  computeOrientedBoundingBox,
  outwardEdgeNormal,
  polygonCentroid,
  polygonToShape,
  ridgeCoverageSpan,
} from './geometry-utils'

/** How far the target roof overhangs beyond the OBB walls. */
const ROOF_OVERHANG_M = 0.35
/** Gable peak scales with roof width so wide roofs never read as flat slabs. */
const ROOF_PITCH_RATIO = 0.32
const ROOF_PITCH_MIN_M = 2.5
const ROOF_PITCH_MAX_M = 4.5
/** Width of a lit window quad on the target house. */
const WINDOW_WIDTH_M = 1.4
/** Height of a lit window quad. */
const WINDOW_HEIGHT_M = 1.0
/** Vertical center of a window above the ground. */
const WINDOW_SILL_CENTER_M = 2.2
/** Minimum edge length that gets a window (skip tiny bump-outs). */
const MIN_EDGE_FOR_WINDOW_M = 3.0
/** Nudge windows a hair outside the wall so they don't z-fight the extrusion. */
const WINDOW_EPS_M = 0.02

export interface HousesResult {
  group: THREE.Group
  /** Called per frame with sky.daylight01 in [0,1]. Owns the window-glow tween. */
  updateNight(daylight01: number, isNight: boolean): void
}

export function createHouses(site: SiteConfig): HousesResult {
  const group = new THREE.Group()
  group.name = 'houses'

  // One shared material per role so identical houses share a draw call.
  const contextWallMat = new THREE.MeshLambertMaterial({
    color: darkenHex(PALETTE.wallCream, 0.68),
  })
  const targetWallMat = new THREE.MeshLambertMaterial({ color: PALETTE.wallCream })
  const roofMat = new THREE.MeshLambertMaterial({ color: PALETTE.roofTargetRed })
  const gableMat = new THREE.MeshLambertMaterial({ color: PALETTE.wallCream })
  // Emissive material: the color IS the glow. Set emissiveIntensity to 0 by
  // day and 1 at night; toggle happens in updateNight() without allocating.
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x51677f, // blue-grey glass by day, so windows never read as black holes
    emissive: 0xffcd7a,
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0,
  })

  for (const house of site.houses) {
    if (house.isTarget) {
      group.add(buildTargetHouse(house, targetWallMat, roofMat, gableMat, windowMat))
    } else {
      group.add(buildContextHouse(house, contextWallMat))
    }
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

/** Simple context house: extruded polygon with a flat top, muted walls. */
function buildContextHouse(house: HouseFootprint, wallMat: THREE.Material): THREE.Mesh {
  const mesh = extrudeFootprint(house.polygon, house.heightM, wallMat)
  mesh.name = 'context-house'
  return mesh
}

/** Target house: cream walls + gable roof over the OBB + emissive windows on
 *  edges facing south (+Z) or east (+X). */
function buildTargetHouse(
  house: HouseFootprint,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  gableMat: THREE.Material,
  windowMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group()
  group.name = 'target-house'

  const walls = extrudeFootprint(house.polygon, house.heightM, wallMat)
  group.add(walls)

  const obb = computeOrientedBoundingBox(house.polygon)
  const span = ridgeCoverageSpan(house.polygon, obb)
  group.add(buildGableRoof(obb, span, house.heightM, roofMat, gableMat))

  addWindowsOnSouthAndEastEdges(group, house.polygon, house.heightM, windowMat)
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

/** Gable roof: a single triangular prism (built via ExtrudeGeometry on a
 *  triangle shape) whose ridge runs along the OBB long axis, overhanging
 *  the walls a bit on all four sides.
 *
 *  ExtrudeGeometry gives us two material groups for free: group 0 = the two
 *  triangular caps (gable ends), group 1 = the three swept side faces
 *  (two sloped roof panels + a bottom rectangle that sits inside the walls
 *  and is not visible from any normal viewing angle). */
function buildGableRoof(
  obb: ReturnType<typeof computeOrientedBoundingBox>,
  span: { offsetM: number; lengthM: number },
  wallHeightM: number,
  roofMat: THREE.Material,
  gableMat: THREE.Material,
): THREE.Mesh {
  const L = span.lengthM + ROOF_OVERHANG_M * 2
  const W = obb.widthM + ROOF_OVERHANG_M * 2
  const H = THREE.MathUtils.clamp(W * ROOF_PITCH_RATIO, ROOF_PITCH_MIN_M, ROOF_PITCH_MAX_M)

  // Gable cross-section triangle: base along shape-X, apex up on +Y.
  const gableShape = new THREE.Shape()
  gableShape.moveTo(-W / 2, 0)
  gableShape.lineTo(W / 2, 0)
  gableShape.lineTo(0, H)
  gableShape.closePath()

  const geo = new THREE.ExtrudeGeometry(gableShape, { depth: L, bevelEnabled: false })
  // Center the prism along its ridge (which currently runs 0..L along +z_shape).
  geo.translate(0, 0, -L / 2)

  // Group 0 = caps (front/back triangles = gables), group 1 = sides
  // (the two sloped panels + inner bottom). Slight upward nudge kills any
  // z-fighting between the roof's underside and the wall top face.
  const mesh = new THREE.Mesh(geo, [gableMat, roofMat])
  mesh.castShadow = true
  mesh.receiveShadow = true
  // Shift along the ridge to the trimmed span's center (L-shapes).
  mesh.position.set(
    obb.center.x + Math.cos(obb.ridgeAngleRad) * span.offsetM,
    wallHeightM + 0.01,
    obb.center.z + Math.sin(obb.ridgeAngleRad) * span.offsetM,
  )
  alignLocalZToXZAngle(mesh, obb.ridgeAngleRad)
  return mesh
}

/** Iterate polygon edges; for each one whose outward normal points mostly
 *  south (+Z) or east (+X), add one or two warm window quads at sill height. */
function addWindowsOnSouthAndEastEdges(
  parent: THREE.Group,
  polygon: { x: number; z: number }[],
  wallHeightM: number,
  windowMat: THREE.Material,
): void {
  const centroid = polygonCentroid(polygon)
  const windowGeo = new THREE.PlaneGeometry(WINDOW_WIDTH_M, WINDOW_HEIGHT_M)
  const sillY = Math.min(WINDOW_SILL_CENTER_M, wallHeightM - WINDOW_HEIGHT_M * 0.6)

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const edgeLen = Math.hypot(b.x - a.x, b.z - a.z)
    if (edgeLen < MIN_EDGE_FOR_WINDOW_M) continue
    const normal = outwardEdgeNormal(a, b, centroid)
    const facesSouthOrEast = normal.z > 0.7 || normal.x > 0.7
    if (!facesSouthOrEast) continue

    // Fit 1 or 2 windows spaced along the edge, keeping a bit of margin.
    const margin = WINDOW_WIDTH_M * 0.6
    const usable = edgeLen - margin * 2
    const count = usable >= WINDOW_WIDTH_M * 3 ? 2 : 1
    for (let k = 0; k < count; k++) {
      const t = count === 1 ? 0.5 : (k + 1) / (count + 1)
      const cx = a.x + (b.x - a.x) * t + normal.x * WINDOW_EPS_M
      const cz = a.z + (b.z - a.z) * t + normal.z * WINDOW_EPS_M
      const window = new THREE.Mesh(windowGeo, windowMat)
      window.position.set(cx, sillY, cz)
      // Face the window outward along the edge normal (world XZ).
      const facingAngle = Math.atan2(normal.x, normal.z)
      window.rotation.y = facingAngle
      parent.add(window)
    }
  }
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
