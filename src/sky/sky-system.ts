/** Sky coordinator: drives the sun, moon, sky dome, stars, and ambient fill
 *  off the real wall clock via SunCalc. Publishes SkyState per contract so
 *  world and chicken systems can re-tint themselves each frame.
 *
 *  SunCalc positions are recomputed at most once per second of effective
 *  time (much cheaper than the render rate), and cached between; the
 *  per-frame update just returns the cached SkyState. */
import * as THREE from 'three'
import { getMoonIllumination, getMoonPosition, getPosition } from 'suncalc'
import type { SiteConfig, SkyState, SkySystem } from '../types'
import { altAzToSceneDirection, sceneAzimuthFromSunCalc } from './astronomy'
import { Moon } from './moon'
import { SkyDome } from './sky-dome'
import { Sun } from './sun'
import { TimeController } from './time-controller'

const RECOMPUTE_INTERVAL_MS = 1000

// Civil twilight: −6° is where we call it "night" for gameplay/lighting
// purposes (chickens roosting, stars fully in, etc.).
const NIGHT_ALT_THRESHOLD_RAD = THREE.MathUtils.degToRad(-6)

// Daylight ramp: 0 well below the horizon, 1 once the sun is safely up.
const DAYLIGHT_START_RAD = THREE.MathUtils.degToRad(-6)
const DAYLIGHT_END_RAD = THREE.MathUtils.degToRad(10)

export function createSkySystem(scene: THREE.Scene, site: SiteConfig): SkySystem {
  const time = new TimeController()
  const sun = new Sun(scene, site.ground)
  const moon = new Moon(scene)
  const dome = new SkyDome(scene)

  const sunDir = new THREE.Vector3()
  const moonDir = new THREE.Vector3()

  const state: SkyState = {
    effectiveDate: new Date(0),
    sunAltitudeRad: 0,
    sunAzimuthRad: 0,
    daylight01: 0,
    isNight: true,
    moonPhase01: 0,
  }
  let lastComputedMs = Number.NEGATIVE_INFINITY

  const update = (now: Date): SkyState => {
    const effective = time.effectiveDate(now)
    state.effectiveDate = effective

    const effMs = effective.getTime()
    if (Math.abs(effMs - lastComputedMs) < RECOMPUTE_INTERVAL_MS) return state
    lastComputedMs = effMs

    const sunPos = getPosition(effective, site.lat, site.lon)
    const moonPos = getMoonPosition(effective, site.lat, site.lon)
    const illum = getMoonIllumination(effective)

    const sunAz = sceneAzimuthFromSunCalc(sunPos.azimuth)
    const moonAz = sceneAzimuthFromSunCalc(moonPos.azimuth)

    state.sunAltitudeRad = sunPos.altitude
    state.sunAzimuthRad = sunAz
    state.daylight01 = THREE.MathUtils.smoothstep(
      sunPos.altitude,
      DAYLIGHT_START_RAD,
      DAYLIGHT_END_RAD,
    )
    state.isNight = sunPos.altitude < NIGHT_ALT_THRESHOLD_RAD
    state.moonPhase01 = illum.phase

    altAzToSceneDirection(sunPos.altitude, sunAz, sunDir)
    altAzToSceneDirection(moonPos.altitude, moonAz, moonDir)

    sun.update(sunDir, sunPos.altitude)
    moon.update(moonDir, moonPos.altitude, sunPos.altitude, illum.fraction)
    dome.update(state.daylight01, sunPos.altitude)

    return state
  }

  return { update }
}
