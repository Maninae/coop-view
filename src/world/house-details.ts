/** Detailed trim for the target house: window frames + mullion cross,
 *  a front door on the street side, and a modest fascia strip under the
 *  roof eaves. Every widget is built in a local frame aligned so
 *    +X = along the wall,
 *    +Y = up,
 *    +Z = outward (away from the interior),
 *  then positioned by a Y-rotation only, which keeps the arithmetic small
 *  and lets every widget share the same handful of BoxGeometry instances.
 *
 *  Coordinate note: PlaneGeometry faces local +Z out of the box, so a
 *  widget group whose local +Z points outward can drop the pane straight
 *  in without extra rotation. */
import * as THREE from 'three'
import type { Vec2 } from '../types'
import type { OrientedBoundingBox } from './geometry-utils'
import { alignLocalZToXZAngle, outwardEdgeNormal, polygonCentroid } from './geometry-utils'
import { ROOF_OVERHANG_M } from './roofs'

const WINDOW_WIDTH_M = 1.4
const WINDOW_HEIGHT_M = 1.0
const WINDOW_SILL_CENTER_M = 2.2
const MIN_EDGE_FOR_WINDOW_M = 3.0
const WINDOW_EPS_M = 0.02
const WINDOW_TRIM_THICK_M = 0.08
const WINDOW_TRIM_DEPTH_M = 0.04
const MULLION_THICK_M = 0.05

const DOOR_WIDTH_M = 1.0
const DOOR_HEIGHT_M = 2.1
const DOOR_TRIM_THICK_M = 0.09
const DOOR_TRIM_DEPTH_M = 0.05
const DOOR_MIN_EAST_NORMAL = 0.5
const THRESHOLD_HEIGHT_M = 0.05
const THRESHOLD_DEPTH_M = 0.28
const THRESHOLD_WIDTH_M = DOOR_WIDTH_M + 0.2

const FASCIA_HEIGHT_M = 0.14
const FASCIA_DEPTH_M = 0.04

/** Shared box geometries so every window on the target reuses one draw
 *  spec per trim piece rather than allocating new ones per instance. */
interface WindowGeoBundle {
  pane: THREE.PlaneGeometry
  horizontalBar: THREE.BoxGeometry
  verticalBar: THREE.BoxGeometry
  mullionH: THREE.BoxGeometry
  mullionV: THREE.BoxGeometry
}

function makeWindowGeoBundle(): WindowGeoBundle {
  return {
    pane: new THREE.PlaneGeometry(WINDOW_WIDTH_M, WINDOW_HEIGHT_M),
    horizontalBar: new THREE.BoxGeometry(
      WINDOW_WIDTH_M + 2 * WINDOW_TRIM_THICK_M,
      WINDOW_TRIM_THICK_M,
      WINDOW_TRIM_DEPTH_M,
    ),
    verticalBar: new THREE.BoxGeometry(
      WINDOW_TRIM_THICK_M,
      WINDOW_HEIGHT_M,
      WINDOW_TRIM_DEPTH_M,
    ),
    mullionH: new THREE.BoxGeometry(WINDOW_WIDTH_M, MULLION_THICK_M, WINDOW_TRIM_DEPTH_M * 0.7),
    mullionV: new THREE.BoxGeometry(MULLION_THICK_M, WINDOW_HEIGHT_M, WINDOW_TRIM_DEPTH_M * 0.7),
  }
}

/** Add lit windows (with frame + mullion cross) to every south- or east-
 *  facing edge long enough to hold one. */
export function addTargetWindowsWithTrim(
  parent: THREE.Group,
  polygon: Vec2[],
  wallHeightM: number,
  windowMat: THREE.Material,
  trimMat: THREE.Material,
): void {
  const centroid = polygonCentroid(polygon)
  const geo = makeWindowGeoBundle()
  const sillY = Math.min(WINDOW_SILL_CENTER_M, wallHeightM - WINDOW_HEIGHT_M * 0.6)

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const edgeLen = Math.hypot(b.x - a.x, b.z - a.z)
    if (edgeLen < MIN_EDGE_FOR_WINDOW_M) continue
    const normal = outwardEdgeNormal(a, b, centroid)
    if (!(normal.z > 0.7 || normal.x > 0.7)) continue

    // 1 or 2 windows spaced along the edge, keeping some margin from corners.
    const margin = WINDOW_WIDTH_M * 0.6
    const usable = edgeLen - margin * 2
    const count = usable >= WINDOW_WIDTH_M * 3 ? 2 : 1
    const facingAngle = Math.atan2(normal.x, normal.z)

    for (let k = 0; k < count; k++) {
      const t = count === 1 ? 0.5 : (k + 1) / (count + 1)
      const cx = a.x + (b.x - a.x) * t
      const cz = a.z + (b.z - a.z) * t
      parent.add(buildWindowWidget(cx, sillY, cz, facingAngle, geo, windowMat, trimMat))
    }
  }
}

function buildWindowWidget(
  cx: number,
  sillY: number,
  cz: number,
  facingAngle: number,
  geo: WindowGeoBundle,
  windowMat: THREE.Material,
  trimMat: THREE.Material,
): THREE.Group {
  const widget = new THREE.Group()
  widget.name = 'window'
  widget.position.set(cx, sillY, cz)
  widget.rotation.y = facingAngle

  // Pane sits just outside the wall so the emissive quad never z-fights.
  const pane = new THREE.Mesh(geo.pane, windowMat)
  pane.position.z = WINDOW_EPS_M
  widget.add(pane)

  // Trim frame: top + bottom + left + right, mounted a hair proud of the pane.
  const trimZ = WINDOW_EPS_M + WINDOW_TRIM_DEPTH_M / 2 - 0.005
  const top = new THREE.Mesh(geo.horizontalBar, trimMat)
  top.position.set(0, WINDOW_HEIGHT_M / 2 + WINDOW_TRIM_THICK_M / 2, trimZ)
  top.castShadow = true
  widget.add(top)

  const bottom = new THREE.Mesh(geo.horizontalBar, trimMat)
  bottom.position.set(0, -WINDOW_HEIGHT_M / 2 - WINDOW_TRIM_THICK_M / 2, trimZ)
  bottom.castShadow = true
  widget.add(bottom)

  const left = new THREE.Mesh(geo.verticalBar, trimMat)
  left.position.set(-WINDOW_WIDTH_M / 2 - WINDOW_TRIM_THICK_M / 2, 0, trimZ)
  left.castShadow = true
  widget.add(left)

  const right = new THREE.Mesh(geo.verticalBar, trimMat)
  right.position.set(WINDOW_WIDTH_M / 2 + WINDOW_TRIM_THICK_M / 2, 0, trimZ)
  right.castShadow = true
  widget.add(right)

  // Mullion cross: thinner and slightly more proud than the frame.
  const mullionZ = WINDOW_EPS_M + WINDOW_TRIM_DEPTH_M * 0.6
  const mullionH = new THREE.Mesh(geo.mullionH, trimMat)
  mullionH.position.set(0, 0, mullionZ)
  widget.add(mullionH)

  const mullionV = new THREE.Mesh(geo.mullionV, trimMat)
  mullionV.position.set(0, 0, mullionZ)
  widget.add(mullionV)

  return widget
}

/** Add a front door on the longest edge whose outward normal points mostly
 *  east (+X). No east-facing edge → nothing added. */
export function addTargetFrontDoor(
  parent: THREE.Group,
  polygon: Vec2[],
  doorMat: THREE.Material,
  trimMat: THREE.Material,
): void {
  const centroid = polygonCentroid(polygon)
  let bestI = -1
  let bestLen = -1
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const normal = outwardEdgeNormal(a, b, centroid)
    if (normal.x <= DOOR_MIN_EAST_NORMAL) continue
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len < DOOR_WIDTH_M + 0.4) continue
    if (len > bestLen) {
      bestLen = len
      bestI = i
    }
  }
  if (bestI < 0) return

  const a = polygon[bestI]
  const b = polygon[(bestI + 1) % polygon.length]
  const normal = outwardEdgeNormal(a, b, centroid)
  const cx = (a.x + b.x) / 2
  const cz = (a.z + b.z) / 2
  const facingAngle = Math.atan2(normal.x, normal.z)
  parent.add(buildDoorWidget(cx, cz, facingAngle, doorMat, trimMat))
}

function buildDoorWidget(
  cx: number,
  cz: number,
  facingAngle: number,
  doorMat: THREE.Material,
  trimMat: THREE.Material,
): THREE.Group {
  const widget = new THREE.Group()
  widget.name = 'front-door'
  widget.position.set(cx, 0, cz)
  widget.rotation.y = facingAngle

  // Door panel: base at y=0, centered horizontally on the edge midpoint.
  const paneGeo = new THREE.PlaneGeometry(DOOR_WIDTH_M, DOOR_HEIGHT_M)
  const pane = new THREE.Mesh(paneGeo, doorMat)
  pane.position.set(0, DOOR_HEIGHT_M / 2, WINDOW_EPS_M)
  widget.add(pane)

  // Trim: header + two side jambs (no sill; ground handles that).
  const trimZ = WINDOW_EPS_M + DOOR_TRIM_DEPTH_M / 2 - 0.005
  const headerGeo = new THREE.BoxGeometry(
    DOOR_WIDTH_M + 2 * DOOR_TRIM_THICK_M,
    DOOR_TRIM_THICK_M,
    DOOR_TRIM_DEPTH_M,
  )
  const header = new THREE.Mesh(headerGeo, trimMat)
  header.position.set(0, DOOR_HEIGHT_M + DOOR_TRIM_THICK_M / 2, trimZ)
  header.castShadow = true
  widget.add(header)

  const jambGeo = new THREE.BoxGeometry(
    DOOR_TRIM_THICK_M,
    DOOR_HEIGHT_M + DOOR_TRIM_THICK_M,
    DOOR_TRIM_DEPTH_M,
  )
  const leftJamb = new THREE.Mesh(jambGeo, trimMat)
  leftJamb.position.set(
    -DOOR_WIDTH_M / 2 - DOOR_TRIM_THICK_M / 2,
    (DOOR_HEIGHT_M + DOOR_TRIM_THICK_M) / 2,
    trimZ,
  )
  leftJamb.castShadow = true
  widget.add(leftJamb)

  const rightJamb = new THREE.Mesh(jambGeo, trimMat)
  rightJamb.position.set(
    DOOR_WIDTH_M / 2 + DOOR_TRIM_THICK_M / 2,
    (DOOR_HEIGHT_M + DOOR_TRIM_THICK_M) / 2,
    trimZ,
  )
  rightJamb.castShadow = true
  widget.add(rightJamb)

  // Threshold step: shallow slab in front of the door.
  const stepGeo = new THREE.BoxGeometry(THRESHOLD_WIDTH_M, THRESHOLD_HEIGHT_M, THRESHOLD_DEPTH_M)
  const step = new THREE.Mesh(stepGeo, trimMat)
  step.position.set(0, THRESHOLD_HEIGHT_M / 2, WINDOW_EPS_M + THRESHOLD_DEPTH_M / 2)
  step.castShadow = true
  step.receiveShadow = true
  widget.add(step)

  return widget
}

/** Fascia strip along the two long eaves of the target roof. */
export function addTargetFascia(
  parent: THREE.Group,
  obb: OrientedBoundingBox,
  span: { offsetM: number; lengthM: number },
  wallHeightM: number,
  trimMat: THREE.Material,
): void {
  const stripLength = span.lengthM + 2 * ROOF_OVERHANG_M
  const halfWidth = obb.widthM / 2 + ROOF_OVERHANG_M
  // Box built with long axis on +Z so alignLocalZToXZAngle points it along
  // the ridge; +X is the perpendicular "depth" that we inset per side.
  const geo = new THREE.BoxGeometry(FASCIA_DEPTH_M, FASCIA_HEIGHT_M, stripLength)

  const ra = obb.ridgeAngleRad
  const ridgeDX = Math.cos(ra)
  const ridgeDZ = Math.sin(ra)
  const perpX = -Math.sin(ra)
  const perpZ = Math.cos(ra)
  const midX = obb.center.x + ridgeDX * span.offsetM
  const midZ = obb.center.z + ridgeDZ * span.offsetM
  const stripY = wallHeightM - FASCIA_HEIGHT_M / 2 + 0.005

  for (const sign of [-1, 1]) {
    const strip = new THREE.Mesh(geo, trimMat)
    strip.castShadow = true
    strip.receiveShadow = true
    // Inset by half the fascia depth so the outer face lines up with the eave.
    const offset = (halfWidth - FASCIA_DEPTH_M / 2) * sign
    strip.position.set(midX + perpX * offset, stripY, midZ + perpZ * offset)
    alignLocalZToXZAngle(strip, ra)
    parent.add(strip)
  }
}
