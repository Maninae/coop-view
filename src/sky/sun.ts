/** The sun: a DirectionalLight that casts scene shadows plus a small emissive
 *  disc placed on the sky dome. Color warms toward the horizon (deep orange
 *  near 0°, neutral warm-white above ~30°), intensity ramps from 0 at the
 *  horizon up to full within the first 15° of altitude. Everything is skipped
 *  when the sun is below the horizon. */
import * as THREE from 'three'
import type { GroundMeta } from '../types'

const SUN_LIGHT_DISTANCE_M = 120
const SUN_DISC_RADIUS_M = 3
const SUN_DISC_DISTANCE_M = 480
const SHADOW_MAP_SIZE = 2048

const SUN_COLOR_HIGH = new THREE.Color(0xfff4e6)
const SUN_COLOR_LOW = new THREE.Color(0xff7a3a)
const SUN_ALT_LOW_RAD = THREE.MathUtils.degToRad(0)
const SUN_ALT_HIGH_RAD = THREE.MathUtils.degToRad(30)

const PEAK_INTENSITY = 3.2
const RAMP_START_RAD = 0
const RAMP_END_RAD = THREE.MathUtils.degToRad(15)

export class Sun {
  readonly light: THREE.DirectionalLight
  private readonly disc: THREE.Mesh
  private readonly discMaterial: THREE.MeshBasicMaterial

  constructor(scene: THREE.Scene, ground: GroundMeta) {
    this.light = new THREE.DirectionalLight(0xffffff, 0)
    this.light.castShadow = true
    this.light.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)

    // Ortho frustum covering the 80m ground square with margin so shadows
    // of edge trees don't clip when the sun is low.
    const half = ground.extentM / 2 + 8
    const cam = this.light.shadow.camera as THREE.OrthographicCamera
    cam.left = -half
    cam.right = half
    cam.top = half
    cam.bottom = -half
    cam.near = 1
    cam.far = SUN_LIGHT_DISTANCE_M * 2 + 50
    cam.updateProjectionMatrix()
    this.light.shadow.bias = -0.0004
    this.light.shadow.normalBias = 0.03

    // target must be in the scene graph for its transform to compose.
    this.light.target.position.set(0, 0, 0)
    scene.add(this.light, this.light.target)

    const geom = new THREE.SphereGeometry(SUN_DISC_RADIUS_M, 16, 12)
    this.discMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })
    this.disc = new THREE.Mesh(geom, this.discMaterial)
    this.disc.renderOrder = 1
    scene.add(this.disc)
  }

  /** dirFromOrigin: unit vector toward the sun in scene coords.
   *  altRad: sun altitude; ≤ 0 means the sun is at/below the horizon. */
  update(dirFromOrigin: THREE.Vector3, altRad: number): void {
    // DirectionalLight illuminates from position toward target(origin), so
    // placing position along dirFromOrigin means light hits the yard from
    // the correct side.
    this.light.position.copy(dirFromOrigin).multiplyScalar(SUN_LIGHT_DISTANCE_M)
    this.disc.position.copy(dirFromOrigin).multiplyScalar(SUN_DISC_DISTANCE_M)

    if (altRad <= 0) {
      this.light.intensity = 0
      this.disc.visible = false
      return
    }
    this.disc.visible = true

    const intensity = PEAK_INTENSITY * THREE.MathUtils.smoothstep(altRad, RAMP_START_RAD, RAMP_END_RAD)
    const warmT = THREE.MathUtils.clamp(
      (altRad - SUN_ALT_LOW_RAD) / (SUN_ALT_HIGH_RAD - SUN_ALT_LOW_RAD),
      0,
      1,
    )
    this.light.color.copy(SUN_COLOR_LOW).lerp(SUN_COLOR_HIGH, warmT)
    this.light.intensity = intensity
    this.discMaterial.color.copy(this.light.color)
  }
}
