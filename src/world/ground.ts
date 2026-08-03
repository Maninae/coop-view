/** Satellite-textured ground plane with road-corridor relief.
 *
 *  This is the realism layer; every stylized prop stacks on top. When the
 *  site defines road ribbons, we build a fine displaced grid so each road
 *  corridor sinks by GROUND_ROAD_DROP_M and the drop ramps back up across
 *  a CURB_RAMP_M band on either side, producing a real curb the eye can
 *  read. The satellite imagery drapes over the relief because the plane's
 *  default UVs are untouched.
 *
 *  Height profile as a function of distance d from the nearest ribbon
 *  centerline (measured in the world XZ plane) for that ribbon's halfWidth:
 *
 *    d <  halfWidth - CURB_RAMP_M           →  y = -GROUND_ROAD_DROP_M   (road floor)
 *    halfWidth - ramp ≤ d ≤ halfWidth       →  y = smoothstep back to 0  (curb face)
 *    d >  halfWidth                         →  y = 0                     (sidewalk / lawn)
 *
 *  Overlapping ribbons take the MINIMUM height (deepest drop wins) so an
 *  intersection stays fully sunken. */
import * as THREE from 'three'
import { CURB_RAMP_M, GROUND_GRID_SEGMENTS, GROUND_ROAD_DROP_M } from '../config'
import type { GroundMeta, RoadRibbon } from '../types'

export function createGround(
  meta: GroundMeta,
  texture: THREE.Texture,
  roads: RoadRibbon[],
): THREE.Mesh {
  // Nearest-ish filtering keeps aerial detail crisp; sRGB flag matches how the
  // texture was authored so lighting doesn't wash it out under ACES tonemap.
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8

  const material = new THREE.MeshLambertMaterial({ map: texture })

  // Fast path: no roads → flat plane, no subdivision cost.
  if (roads.length === 0) {
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(meta.extentM, meta.extentM), material)
    flat.rotation.x = -Math.PI / 2
    flat.receiveShadow = true
    return flat
  }

  const geometry = new THREE.PlaneGeometry(
    meta.extentM, meta.extentM, GROUND_GRID_SEGMENTS, GROUND_GRID_SEGMENTS,
  )
  displacePlaneForRoads(geometry, meta.extentM, roads)
  geometry.computeVertexNormals()

  const mesh = new THREE.Mesh(geometry, material)
  mesh.rotation.x = -Math.PI / 2
  mesh.receiveShadow = true
  return mesh
}

/** Segment record with world XZ endpoints and an AABB expanded by
 *  (halfWidth + ramp) so grid vertices outside the box are skipped. */
interface RoadSegment {
  ax: number
  az: number
  bx: number
  bz: number
  lengthSq: number
  halfWidth: number
  innerThreshold: number   // halfWidth - CURB_RAMP_M (start of the ramp band)
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Displace the plane's vertex Z (which becomes world Y after the mesh
 *  rotation) so road corridors are recessed and their edges rise back to
 *  ground level across the curb band.
 *
 *  Layout note: PlaneGeometry lays vertices row-major on the XY plane. After
 *  the mesh is rotated -π/2 about X, local (x, y, z) maps to world (x, z, -y).
 *  So a vertex's world XZ is (localX, -localY) and pushing localZ negative
 *  drops the vertex downward in world space, which is exactly the road sink.
 *
 *  Performance: for each road segment we compute the column and row range in
 *  the grid that its expanded AABB touches, then only visit those vertices.
 *  With ~590k grid vertices and a couple dozen short segments, this is well
 *  under a couple hundred milliseconds because each segment only touches the
 *  small strip near its corridor. Untouched vertices stay at z=0 (flat). */
function displacePlaneForRoads(
  geometry: THREE.PlaneGeometry,
  extentM: number,
  roads: RoadRibbon[],
): void {
  const segments = collectRoadSegments(roads)
  if (segments.length === 0) return

  const posAttr = geometry.attributes.position as THREE.BufferAttribute
  const step = extentM / GROUND_GRID_SEGMENTS
  const vertsPerRow = GROUND_GRID_SEGMENTS + 1
  const half = extentM / 2

  for (const seg of segments) {
    const colMin = Math.max(0, Math.floor((seg.minX + half) / step))
    const colMax = Math.min(GROUND_GRID_SEGMENTS, Math.ceil((seg.maxX + half) / step))
    // World Z runs opposite to plane Y: worldZ = -localY, so smaller local Y
    // corresponds to larger world Z. row=0 is at localY = -half → worldZ = +half.
    const rowMin = Math.max(0, Math.floor((half - seg.maxZ) / step))
    const rowMax = Math.min(GROUND_GRID_SEGMENTS, Math.ceil((half - seg.minZ) / step))
    if (colMin > colMax || rowMin > rowMax) continue

    for (let row = rowMin; row <= rowMax; row++) {
      const worldZ = half - row * step
      const rowOffset = row * vertsPerRow
      for (let col = colMin; col <= colMax; col++) {
        const worldX = -half + col * step
        const d = distancePointToSegment(worldX, worldZ, seg)
        if (d >= seg.halfWidth) continue

        let drop: number
        if (d <= seg.innerThreshold) {
          drop = -GROUND_ROAD_DROP_M
        } else {
          // Smoothstep 0 → 1 as d moves from innerThreshold → halfWidth.
          // Blend the drop back up to 0 across the curb band.
          const t = (d - seg.innerThreshold) / CURB_RAMP_M
          const s = t * t * (3 - 2 * t)
          drop = -GROUND_ROAD_DROP_M * (1 - s)
        }

        const vi = rowOffset + col
        const current = posAttr.getZ(vi)
        // "Deepest wins": overlapping ribbons keep the lowest (most negative) drop.
        if (drop < current) posAttr.setZ(vi, drop)
      }
    }
  }

  posAttr.needsUpdate = true
}

/** Flatten every ribbon polyline into individual (a → b) segments with the
 *  precomputed AABB and length² needed by the vertex loop. Zero-length or
 *  degenerate segments are dropped. */
function collectRoadSegments(roads: RoadRibbon[]): RoadSegment[] {
  const out: RoadSegment[] = []
  for (const ribbon of roads) {
    const halfWidth = ribbon.halfWidthM
    if (halfWidth <= 0) continue
    const innerThreshold = Math.max(0, halfWidth - CURB_RAMP_M)
    const expand = halfWidth + CURB_RAMP_M
    for (let i = 0; i < ribbon.path.length - 1; i++) {
      const a = ribbon.path[i]
      const b = ribbon.path[i + 1]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const lenSq = dx * dx + dz * dz
      if (lenSq < 1e-8) continue
      out.push({
        ax: a.x, az: a.z,
        bx: b.x, bz: b.z,
        lengthSq: lenSq,
        halfWidth,
        innerThreshold,
        minX: Math.min(a.x, b.x) - expand,
        maxX: Math.max(a.x, b.x) + expand,
        minZ: Math.min(a.z, b.z) - expand,
        maxZ: Math.max(a.z, b.z) + expand,
      })
    }
  }
  return out
}

/** Shortest distance from point (px, pz) to segment (ax,az)-(bx,bz) in the
 *  XZ plane. Standard parametric projection, clamped to the [0,1] segment. */
function distancePointToSegment(px: number, pz: number, seg: RoadSegment): number {
  const abx = seg.bx - seg.ax
  const abz = seg.bz - seg.az
  const apx = px - seg.ax
  const apz = pz - seg.az
  let t = (abx * apx + abz * apz) / seg.lengthSq
  if (t < 0) t = 0
  else if (t > 1) t = 1
  const cx = seg.ax + t * abx
  const cz = seg.az + t * abz
  const dx = px - cx
  const dz = pz - cz
  return Math.sqrt(dx * dx + dz * dz)
}
