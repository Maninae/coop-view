/** The moon: a small emissive sphere in the sky plus a faint cool-blue
 *  DirectionalLight that only kicks in once the sun is well below the horizon.
 *  The disc's brightness follows the illuminated fraction (dim near new moon,
 *  bright near full) and dims further during the day. */
import * as THREE from 'three'

const MOON_LIGHT_DISTANCE_M = 80
const MOON_DISC_RADIUS_M = 2.4
const MOON_DISC_DISTANCE_M = 470
const MAX_MOON_INTENSITY = 0.15
const MOON_COLOR = new THREE.Color(0xcbd6ff)

export class Moon {
  readonly light: THREE.DirectionalLight
  private readonly disc: THREE.Mesh
  private readonly discMaterial: THREE.MeshBasicMaterial

  constructor(scene: THREE.Scene) {
    this.light = new THREE.DirectionalLight(MOON_COLOR.getHex(), 0)
    this.light.target.position.set(0, 0, 0)
    scene.add(this.light, this.light.target)

    const geom = new THREE.SphereGeometry(MOON_DISC_RADIUS_M, 20, 16)
    this.discMaterial = new THREE.MeshBasicMaterial({ color: MOON_COLOR.getHex(), fog: false })
    this.disc = new THREE.Mesh(geom, this.discMaterial)
    this.disc.renderOrder = 1
    scene.add(this.disc)
  }

  /** dirFromOrigin: unit vector toward the moon in scene coords.
   *  moonAltRad: moon altitude (>0 = above horizon).
   *  sunAltRad: sun altitude, used to gate moonlight to nighttime.
   *  illuminationFraction: 0 (new moon) → 1 (full moon). */
  update(
    dirFromOrigin: THREE.Vector3,
    moonAltRad: number,
    sunAltRad: number,
    illuminationFraction: number,
  ): void {
    this.light.position.copy(dirFromOrigin).multiplyScalar(MOON_LIGHT_DISTANCE_M)
    this.disc.position.copy(dirFromOrigin).multiplyScalar(MOON_DISC_DISTANCE_M)

    const aboveHorizon = moonAltRad > 0
    this.disc.visible = aboveHorizon

    // Disc brightness: floor of 0.25 so a new moon still shows a faint disc,
    // scaled down by the ambient daylight so the day-time moon reads as pale.
    const phaseBrightness = 0.25 + 0.75 * illuminationFraction
    const darkness = 1 - THREE.MathUtils.smoothstep(sunAltRad, 0, THREE.MathUtils.degToRad(6))
    const discScale = phaseBrightness * (0.35 + 0.65 * darkness)
    this.discMaterial.color.copy(MOON_COLOR).multiplyScalar(discScale)

    // Moonlight only when the sun is more than ~6° below the horizon and the
    // moon is at least ~10° above; scaled by phase.
    const nightGate = THREE.MathUtils.smoothstep(-sunAltRad, 0, THREE.MathUtils.degToRad(6))
    const altGate = THREE.MathUtils.smoothstep(moonAltRad, 0, THREE.MathUtils.degToRad(10))
    this.light.intensity = MAX_MOON_INTENSITY * illuminationFraction * nightGate * altGate
  }
}
