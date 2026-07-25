/** The star prop: a tiny A-frame chicken coop. Built in a local frame with
 *  its ridge along +Z (so `rotationYRad` from the site config rotates the
 *  ridge in the XZ plane the same way as any other yard object), then
 *  positioned at site.coop.pos.
 *
 *  Local frame:
 *    +X = across the coop (short axis)
 *    +Y = up
 *    +Z = along the ridge (long axis); "front" of the coop is at −Z. */
import * as THREE from 'three'
import { PALETTE } from '../config'
import type { CoopPlacement } from '../types'

/** Coop footprint dimensions. Short and squat, it's a chicken house. */
const COOP_WIDTH_M = 1.2   // across the ridge
const COOP_LENGTH_M = 1.6  // along the ridge
const COOP_RIDGE_HEIGHT_M = 1.3
const COOP_WALL_BASE_HEIGHT_M = 0.15  // a tiny bit of "kickboard" under the A-frame
/** Door dimensions (recessed onto the front gable). */
const DOOR_WIDTH_M = 0.42
const DOOR_HEIGHT_M = 0.62
const DOOR_INSET_M = 0.02
/** Ramp dimensions. */
const RAMP_WIDTH_M = 0.4
const RAMP_LENGTH_M = 0.8
const RAMP_THICKNESS_M = 0.04

export function createCoop(placement: CoopPlacement): THREE.Group {
  const group = new THREE.Group()
  group.name = 'coop'

  const roofMat = new THREE.MeshLambertMaterial({ color: PALETTE.coopRed })
  const trimMat = new THREE.MeshLambertMaterial({ color: PALETTE.coopTrim })
  const doorMat = new THREE.MeshLambertMaterial({ color: 0x1a120c })
  const rampMat = new THREE.MeshLambertMaterial({ color: PALETTE.trunkBrown })

  // Kickboard base: a shallow box under the A-frame so the coop isn't
  // hovering-thin at the ground.
  const baseGeo = new THREE.BoxGeometry(COOP_WIDTH_M, COOP_WALL_BASE_HEIGHT_M, COOP_LENGTH_M)
  const base = new THREE.Mesh(baseGeo, trimMat)
  base.castShadow = true
  base.receiveShadow = true
  base.position.y = COOP_WALL_BASE_HEIGHT_M / 2
  group.add(base)

  // A-frame body: triangular prism, ridge along local +Z. Cross-section is
  // an isoceles triangle: (-W/2, 0) → (W/2, 0) → (0, ridgeHeight).
  const bodyBottom = COOP_WALL_BASE_HEIGHT_M
  const bodyTop = COOP_RIDGE_HEIGHT_M
  const bodyPitch = bodyTop - bodyBottom
  const gable = new THREE.Shape()
  gable.moveTo(-COOP_WIDTH_M / 2, 0)
  gable.lineTo(COOP_WIDTH_M / 2, 0)
  gable.lineTo(0, bodyPitch)
  gable.closePath()

  const bodyGeo = new THREE.ExtrudeGeometry(gable, {
    depth: COOP_LENGTH_M,
    bevelEnabled: false,
  })
  bodyGeo.translate(0, 0, -COOP_LENGTH_M / 2)

  // ExtrudeGeometry supplies two material groups: 0 = caps (front + back
  // gable triangles = trim color) and 1 = swept sides (the two sloped
  // roof panels + inner bottom = coop-red).
  const body = new THREE.Mesh(bodyGeo, [trimMat, roofMat])
  body.castShadow = true
  body.receiveShadow = true
  body.position.y = bodyBottom
  group.add(body)

  // Door on the front gable (at local −Z). Slightly recessed into the trim
  // for a bit of depth without needing real CSG.
  const doorGeo = new THREE.PlaneGeometry(DOOR_WIDTH_M, DOOR_HEIGHT_M)
  const door = new THREE.Mesh(doorGeo, doorMat)
  door.receiveShadow = true
  const doorCenterY = COOP_WALL_BASE_HEIGHT_M + DOOR_HEIGHT_M / 2
  const frontZ = -COOP_LENGTH_M / 2 - DOOR_INSET_M
  door.position.set(0, doorCenterY, frontZ)
  // PlaneGeometry faces +Z by default; flip to face −Z (outward on the front).
  door.rotation.y = Math.PI
  group.add(door)

  // Ramp: a thin plank tilting down from the doorway threshold to the ground
  // just in front of the coop.
  const ramp = new THREE.Mesh(
    new THREE.BoxGeometry(RAMP_WIDTH_M, RAMP_THICKNESS_M, RAMP_LENGTH_M),
    rampMat,
  )
  ramp.castShadow = true
  ramp.receiveShadow = true
  const rampTopY = COOP_WALL_BASE_HEIGHT_M   // start at the door threshold
  const rampRise = rampTopY
  const rampTilt = Math.asin(THREE.MathUtils.clamp(rampRise / RAMP_LENGTH_M, -1, 1))
  // Ramp centered midway between threshold and ground, offset in −Z.
  const rampCenterZ = frontZ - (RAMP_LENGTH_M / 2) * Math.cos(rampTilt)
  const rampCenterY = rampTopY / 2
  ramp.position.set(0, rampCenterY, rampCenterZ)
  // Rotate about local X so the ramp's local +Z axis tilts downward toward
  // the ground. Positive rotation.x lifts +Z, so we use a negative angle to
  // dip the far end.
  ramp.rotation.x = -rampTilt
  group.add(ramp)

  group.position.set(placement.pos.x, 0, placement.pos.z)
  group.rotation.y = placement.rotationYRad
  return group
}
