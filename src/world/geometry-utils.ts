/** Shared 2D → 3D geometry helpers for the world module.
 *
 *  Scene frame reminder: +X east, +Y up, +Z south, origin at ground center.
 *  Site polygons live in the XZ plane as Vec2 with fields (x, z).
 *
 *  Coordinate mapping used here for THREE.Shape:
 *    shape.x = scene.x, shape.y = -scene.z.
 *  This puts +sy = north (up on a top-down map view), so a scene polygon that
 *  is CCW when viewed from above the yard is also CCW in shape space (the
 *  winding THREE.Shape expects for a solid outer ring). After extruding along
 *  +z_shape and rotating the mesh −π/2 about X, the base sits at world y=0
 *  and world z equals the original scene z. */
import * as THREE from 'three'
import type { Vec2 } from '../types'

/** Signed area of a scene polygon (top-down view from +Y).
 *  Positive = CCW in shape space (scene.x, -scene.z), the winding THREE.Shape
 *  wants for a filled outer ring. */
export function signedShapeArea(polygon: Vec2[]): number {
  let a = 0
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i]
    const q = polygon[(i + 1) % polygon.length]
    // shape coords: (p.x, -p.z), (q.x, -q.z); shoelace on those.
    a += p.x * -q.z - q.x * -p.z
  }
  return 0.5 * a
}

/** Build a THREE.Shape from a scene polygon, guaranteeing CCW winding. */
export function polygonToShape(polygon: Vec2[]): THREE.Shape {
  const pts = polygon.map(p => new THREE.Vector2(p.x, -p.z))
  if (signedShapeArea(polygon) < 0) pts.reverse()
  return new THREE.Shape(pts)
}

/** Centroid of a scene polygon (simple vertex average, good enough here). */
export function polygonCentroid(polygon: Vec2[]): Vec2 {
  let sx = 0
  let sz = 0
  for (const p of polygon) {
    sx += p.x
    sz += p.z
  }
  return { x: sx / polygon.length, z: sz / polygon.length }
}

/** Oriented bounding box of a scene polygon via the rotating-calipers idea:
 *  the min-area rectangle is aligned with one of the polygon's edges. */
export interface OrientedBoundingBox {
  center: Vec2
  /** World-frame angle (radians) along which the ridge/long axis runs,
   *  measured from +X toward +Z (i.e., east toward south). */
  ridgeAngleRad: number
  /** Length along the ridge (long axis). */
  lengthM: number
  /** Width across the ridge (short axis). */
  widthM: number
}

export function computeOrientedBoundingBox(polygon: Vec2[]): OrientedBoundingBox {
  let bestArea = Infinity
  let best: OrientedBoundingBox = {
    center: { x: 0, z: 0 },
    ridgeAngleRad: 0,
    lengthM: 0,
    widthM: 0,
  }
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const edgeAngle = Math.atan2(b.z - a.z, b.x - a.x)
    const c = Math.cos(-edgeAngle)
    const s = Math.sin(-edgeAngle)
    let minX = Infinity
    let maxX = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (const p of polygon) {
      // Rotate polygon so this edge lies along +X in the rotated frame.
      const rx = p.x * c - p.z * s
      const rz = p.x * s + p.z * c
      if (rx < minX) minX = rx
      if (rx > maxX) maxX = rx
      if (rz < minZ) minZ = rz
      if (rz > maxZ) maxZ = rz
    }
    const dx = maxX - minX
    const dz = maxZ - minZ
    const area = dx * dz
    if (area >= bestArea) continue
    bestArea = area
    // Rotate the rectangle center back into world XZ.
    const cxRot = (minX + maxX) / 2
    const czRot = (minZ + maxZ) / 2
    const cc = Math.cos(edgeAngle)
    const ss = Math.sin(edgeAngle)
    const cx = cxRot * cc - czRot * ss
    const cz = cxRot * ss + czRot * cc
    // Ridge runs along the LONGER OBB side.
    const lengthM = Math.max(dx, dz)
    const widthM = Math.min(dx, dz)
    const ridgeAngleRad = dx >= dz ? edgeAngle : edgeAngle + Math.PI / 2
    best = { center: { x: cx, z: cz }, ridgeAngleRad, lengthM, widthM }
  }
  return best
}

/** Outward unit normal of a polygon edge (a → b), assuming the polygon is
 *  simple (no self-intersection). Uses the centroid to pick which side is
 *  "outside". Returned normal lies in the scene XZ plane. */
export function outwardEdgeNormal(a: Vec2, b: Vec2, centroid: Vec2): Vec2 {
  const tx = b.x - a.x
  const tz = b.z - a.z
  const len = Math.hypot(tx, tz) || 1
  // Two 90° rotations of the tangent. Pick the one pointing away from centroid.
  const nAx = -tz / len
  const nAz = tx / len
  const midX = (a.x + b.x) / 2
  const midZ = (a.z + b.z) / 2
  const toOutX = midX - centroid.x
  const toOutZ = midZ - centroid.z
  const sign = nAx * toOutX + nAz * toOutZ >= 0 ? 1 : -1
  return { x: nAx * sign, z: nAz * sign }
}

/** Where a gable roof should actually span along the OBB ridge axis.
 *
 *  An L-shaped footprint's OBB covers the notch, which would leave roof
 *  floating over open air. We slice the footprint along the ridge axis and
 *  keep the contiguous run of slices where the footprint covers a meaningful
 *  fraction of the roof width, so the roof hugs the main mass.
 *
 *  Returns the span center offset (meters along the ridge from the OBB
 *  center) and the trimmed span length. Full rectangles come back untrimmed. */
export function ridgeCoverageSpan(
  polygon: Vec2[],
  obb: OrientedBoundingBox,
): { offsetM: number; lengthM: number } {
  const SLICES = 48
  const CROSS_SAMPLES = 12
  // Above half-width coverage: keeps front-room wings under the gable while
  // trimming half-width patio/garage wings (their real roofs are flat).
  const MIN_COVERAGE = 0.55
  const cos = Math.cos(-obb.ridgeAngleRad)
  const sin = Math.sin(-obb.ridgeAngleRad)
  // Footprint in the OBB frame: ridge along +X, cross axis along +Z.
  const rotated = polygon.map((p) => ({
    x: (p.x - obb.center.x) * cos - (p.z - obb.center.z) * sin,
    z: (p.x - obb.center.x) * sin + (p.z - obb.center.z) * cos,
  }))

  const coverage: number[] = []
  for (let i = 0; i < SLICES; i++) {
    const u = -obb.lengthM / 2 + ((i + 0.5) / SLICES) * obb.lengthM
    let inside = 0
    for (let j = 0; j < CROSS_SAMPLES; j++) {
      const v = -obb.widthM / 2 + ((j + 0.5) / CROSS_SAMPLES) * obb.widthM
      if (pointInPolygon(u, v, rotated)) inside++
    }
    coverage.push(inside / CROSS_SAMPLES)
  }

  // Longest contiguous run of well-covered slices.
  let bestStart = 0
  let bestLen = 0
  let runStart = -1
  for (let i = 0; i <= SLICES; i++) {
    if (i < SLICES && coverage[i] >= MIN_COVERAGE) {
      if (runStart < 0) runStart = i
    } else if (runStart >= 0) {
      if (i - runStart > bestLen) {
        bestLen = i - runStart
        bestStart = runStart
      }
      runStart = -1
    }
  }
  if (bestLen === 0) return { offsetM: 0, lengthM: obb.lengthM }

  const sliceM = obb.lengthM / SLICES
  const uStart = -obb.lengthM / 2 + bestStart * sliceM
  const uEnd = uStart + bestLen * sliceM
  return { offsetM: (uStart + uEnd) / 2, lengthM: uEnd - uStart }
}

/** Standard even-odd ray cast in the rotated 2D frame. */
function pointInPolygon(x: number, z: number, polygon: { x: number; z: number }[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    const crosses = a.z > z !== b.z > z
    if (crosses && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/** Rotate the mesh so its local +Z axis lines up with a world XZ direction
 *  given as an angle from +X toward +Z. Convenient for props (coops, roofs)
 *  whose "along" direction is the local Z axis. */
export function alignLocalZToXZAngle(mesh: THREE.Object3D, worldAngleRad: number): void {
  // three.js rotation.y = α sends local +Z (0,0,1) → (sinα, 0, cosα) in world.
  // We want (sinα, 0, cosα) = (cos θ, 0, sin θ), so α = π/2 − θ.
  mesh.rotation.y = Math.PI / 2 - worldAngleRad
}

/** Tiny deterministic RNG so repeated meshes (trees, fence posts) get stable
 *  per-instance jitter without introducing render-time nondeterminism. */
export function makeSeededRandom(seed: number): () => number {
  let state = (seed | 0) || 1
  return () => {
    // Mulberry32.
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
