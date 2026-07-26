/** Trimmed gable roofs for house footprints.
 *
 *  For each house we build a triangular-prism roof whose ridge follows the
 *  OBB long axis; ridgeCoverageSpan trims it so L / T footprints do not
 *  hover a roof over open air. Tiny footprints (sheds, half-width wings)
 *  fail `shouldGableRoof` and the caller falls back to a flat top.
 *
 *  ExtrudeGeometry hands us two material groups: 0 = the two triangular
 *  caps (gable ends), 1 = the three swept side faces (two sloped roof
 *  panels + an inner bottom hidden by the walls). */
import * as THREE from 'three'
import type { OrientedBoundingBox } from './geometry-utils'
import { alignLocalZToXZAngle } from './geometry-utils'

/** How far the roof projects beyond the OBB walls on every side. */
export const ROOF_OVERHANG_M = 0.35

/** Gable peak scales with roof width so wide roofs never look like slabs. */
const ROOF_PITCH_RATIO = 0.32
const ROOF_PITCH_MIN_M = 2.5
const ROOF_PITCH_MAX_M = 4.5

/** Below these, a pitched roof looks absurd (bump-outs, sheds, garages). */
const GABLE_MIN_WIDTH_M = 3
const GABLE_MIN_LENGTH_M = 3

export interface RidgeSpan {
  offsetM: number
  lengthM: number
}

/** Guard so callers know whether to build a gable or fall back to a flat top. */
export function shouldGableRoof(obb: OrientedBoundingBox, span: RidgeSpan): boolean {
  return obb.widthM >= GABLE_MIN_WIDTH_M && span.lengthM >= GABLE_MIN_LENGTH_M
}

/** Peak height of the gable, above the eave line (i.e. above wallHeightM). */
export function roofPitchHeightM(obbWidthM: number): number {
  const W = obbWidthM + ROOF_OVERHANG_M * 2
  return THREE.MathUtils.clamp(W * ROOF_PITCH_RATIO, ROOF_PITCH_MIN_M, ROOF_PITCH_MAX_M)
}

/** Build the roof mesh in world space. Base sits at y = wallHeightM (with a
 *  hair of upward nudge to defeat z-fighting against the wall top). */
export function buildGableRoof(
  obb: OrientedBoundingBox,
  span: RidgeSpan,
  wallHeightM: number,
  roofMat: THREE.Material,
  gableMat: THREE.Material,
): THREE.Mesh {
  const L = span.lengthM + ROOF_OVERHANG_M * 2
  const W = obb.widthM + ROOF_OVERHANG_M * 2
  const H = roofPitchHeightM(obb.widthM)

  // Gable cross-section triangle: base along shape-X, apex up on +Y.
  const gableShape = new THREE.Shape()
  gableShape.moveTo(-W / 2, 0)
  gableShape.lineTo(W / 2, 0)
  gableShape.lineTo(0, H)
  gableShape.closePath()

  const geo = new THREE.ExtrudeGeometry(gableShape, { depth: L, bevelEnabled: false })
  // Center the prism along its ridge (which currently runs 0..L along +z_shape).
  geo.translate(0, 0, -L / 2)

  const mesh = new THREE.Mesh(geo, [gableMat, roofMat])
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.position.set(
    obb.center.x + Math.cos(obb.ridgeAngleRad) * span.offsetM,
    wallHeightM + 0.01,
    obb.center.z + Math.sin(obb.ridgeAngleRad) * span.offsetM,
  )
  alignLocalZToXZAngle(mesh, obb.ridgeAngleRad)
  return mesh
}
