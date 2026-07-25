/** App coordinator: renderer, camera, frame loop, module wiring, HUD.
 *  State lives here; sky/world/chickens are constructed once and driven
 *  through the interfaces in types.ts. */
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import {
  CAMERA_FOV_DEG,
  CAMERA_MAX_DIST_M,
  CAMERA_MIN_DIST_M,
  CAMERA_START_POS,
  CAMERA_START_TARGET,
  MAX_FRAME_DELTA_S,
} from '../config'
import { createChickenSystem } from '../chickens/chicken-system'
import { createSkySystem } from '../sky/sky-system'
import { createWorldSystem } from '../world/world-system'
import type { SiteConfig } from '../types'

export class App {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly controls: OrbitControls
  private readonly clock = new THREE.Clock()
  private readonly hud = document.getElementById('hud')
  private readonly sky
  private readonly world
  private readonly chickens

  constructor(site: SiteConfig, groundTexture: THREE.Texture) {
    const canvas = document.getElementById('scene') as HTMLCanvasElement
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping

    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 600)
    // Dev convenience: ?cam=x,y,z&look=x,y,z override the starting framing
    // (used by the screenshot tooling for close-up verification shots).
    const params = new URLSearchParams(window.location.search)
    this.camera.position.set(...parseTriple(params.get('cam'), CAMERA_START_POS))
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(...parseTriple(params.get('look'), CAMERA_START_TARGET))
    this.controls.enableDamping = true
    this.controls.minDistance = CAMERA_MIN_DIST_M
    this.controls.maxDistance = CAMERA_MAX_DIST_M
    // Keep the orbit above the horizon so the ground plane never flips inside-out.
    this.controls.maxPolarAngle = Math.PI * 0.49

    this.sky = createSkySystem(this.scene, site)
    this.world = createWorldSystem(site, groundTexture)
    this.chickens = createChickenSystem(site)
    this.scene.add(this.world.group, this.chickens.group)

    window.addEventListener('resize', this.resize)
    this.resize()
  }

  start(): void {
    this.renderer.setAnimationLoop(this.frame)
  }

  // Reused every frame so the render loop allocates nothing.
  private readonly wallNow = new Date()

  private readonly frame = (): void => {
    const deltaS = Math.min(this.clock.getDelta(), MAX_FRAME_DELTA_S)
    this.wallNow.setTime(Date.now())
    const skyState = this.sky.update(this.wallNow)
    this.world.update(skyState)
    this.chickens.update(deltaS, skyState)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.updateHud(skyState)
  }

  private updateHud(skyState: {
    effectiveDate: Date
    sunAltitudeRad: number
    isNight: boolean
    moonPhase01: number
  }): void {
    if (!this.hud) return
    const time = skyState.effectiveDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    const sunDeg = THREE.MathUtils.radToDeg(skyState.sunAltitudeRad).toFixed(0)
    const moon = MOON_GLYPHS[Math.round(skyState.moonPhase01 * 8) % 8]
    this.hud.textContent = `the backyard · ${time}\nsun ${sunDeg}° ${skyState.isNight ? `· night ${moon}` : ''}`
  }

  private readonly resize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(window.innerWidth, window.innerHeight)
  }
}

/** suncalc phase: 0 = new, 0.5 = full, 1 = new again. */
const MOON_GLYPHS = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'] as const

/** Parse "x,y,z" into a tuple, falling back when absent or malformed. */
function parseTriple(
  raw: string | null,
  fallback: [number, number, number],
): [number, number, number] {
  if (!raw) return fallback
  const parts = raw.split(',').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return fallback
  return [parts[0], parts[1], parts[2]]
}
