/** Coordinate conversions between SunCalc's astronomical frame and our scene.
 *
 * SunCalc azimuth is measured from south, positive toward west (verified
 * against mourner/suncalc README: "0 is south and Math.PI * 3/4 is northwest").
 * Our scene uses compass bearing: 0 = north (−Z), π/2 = east (+X). So
 * scene_az = suncalc_az + π, wrapped into [0, 2π).
 *
 * Sanity check: solar noon (northern latitude) → suncalc_az ≈ 0 (south) →
 * scene_az = π. The unit direction below then evaluates to +Z, i.e. south. */
import * as THREE from 'three'

const TWO_PI = Math.PI * 2

export function sceneAzimuthFromSunCalc(suncalcAzRad: number): number {
  return ((suncalcAzRad + Math.PI) % TWO_PI + TWO_PI) % TWO_PI
}

/** Unit vector FROM the origin TOWARD the celestial body, in scene coords. */
export function altAzToSceneDirection(
  altRad: number,
  sceneAzRad: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const cosAlt = Math.cos(altRad)
  out.set(
    Math.sin(sceneAzRad) * cosAlt,
    Math.sin(altRad),
    -Math.cos(sceneAzRad) * cosAlt,
  )
  return out
}
