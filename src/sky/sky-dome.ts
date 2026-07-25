/** The vault of the sky: an inside-out sphere driven by a shader that blends
 *  three palettes (night / day / dusk), a HemisphereLight for ambient fill,
 *  and a hemispherical starfield that fades in as the sun sinks past −6°.
 *  All three surfaces update per frame from sun altitude + daylight01. */
import * as THREE from 'three'

const DOME_RADIUS_M = 500

// HemisphereLight anchors (sky color / ground color / intensity).
const HEMI_DAY_SKY = new THREE.Color(0xbdd7f0)
const HEMI_DAY_GROUND = new THREE.Color(0x8a7a5c)
const HEMI_NIGHT_SKY = new THREE.Color(0x35486e)
const HEMI_NIGHT_GROUND = new THREE.Color(0x2a241c)
const HEMI_DAY_INTENSITY = 0.9
// Night floor is deliberately generous: the yard must stay readable on a
// moonless night (ACES tone mapping eats dim scenes).
const HEMI_NIGHT_INTENSITY = 0.65

// Sky-dome color anchors. Two colors per state (zenith + horizon) get lerped
// per frame; a dusk peak overlays the night↔day blend when the sun is near
// the horizon.
const DAY_ZENITH = new THREE.Color(0x2f6fbb)
const DAY_HORIZON = new THREE.Color(0xc7dff3)
const DUSK_ZENITH = new THREE.Color(0x2b2c58)
const DUSK_HORIZON = new THREE.Color(0xf49445)
const NIGHT_ZENITH = new THREE.Color(0x030818)
const NIGHT_HORIZON = new THREE.Color(0x121a34)

// Dusk peak: 1 when sun altitude ≈ 0°, tapering out by ±10°.
const DUSK_HALF_WIDTH_RAD = THREE.MathUtils.degToRad(10)

// Stars: uniform on the upper hemisphere; opacity 1 once the sun is at −6°.
const STAR_COUNT = 900
const STAR_RADIUS_M = 495
const STAR_FADE_START_RAD = 0                           // horizon: stars gone
const STAR_FADE_END_RAD = THREE.MathUtils.degToRad(-6)  // civil twilight: full

const vertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vWorldPos;
  uniform vec3 zenithColor;
  uniform vec3 horizonColor;
  uniform float radius;
  void main() {
    // Normalized vertical position on the sphere; below horizon stays at horizon color.
    float h = clamp(vWorldPos.y / radius, -1.0, 1.0);
    float t = smoothstep(0.0, 1.0, max(h, 0.0));
    vec3 color = mix(horizonColor, zenithColor, t);
    gl_FragColor = vec4(color, 1.0);
  }
`

export class SkyDome {
  readonly hemi: THREE.HemisphereLight
  private readonly dome: THREE.Mesh
  private readonly zenithUniform: { value: THREE.Color }
  private readonly horizonUniform: { value: THREE.Color }
  private readonly stars: THREE.Points
  private readonly starMaterial: THREE.PointsMaterial

  constructor(scene: THREE.Scene) {
    this.zenithUniform = { value: new THREE.Color().copy(DAY_ZENITH) }
    this.horizonUniform = { value: new THREE.Color().copy(DAY_HORIZON) }

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        zenithColor: this.zenithUniform,
        horizonColor: this.horizonUniform,
        radius: { value: DOME_RADIUS_M },
      },
      side: THREE.BackSide,
      depthWrite: false,
    })
    const geom = new THREE.SphereGeometry(DOME_RADIUS_M, 32, 24)
    this.dome = new THREE.Mesh(geom, material)
    this.dome.renderOrder = -1
    this.dome.frustumCulled = false
    scene.add(this.dome)

    this.hemi = new THREE.HemisphereLight(
      HEMI_DAY_SKY.getHex(),
      HEMI_DAY_GROUND.getHex(),
      HEMI_DAY_INTENSITY,
    )
    scene.add(this.hemi)

    this.stars = buildStars()
    this.starMaterial = this.stars.material as THREE.PointsMaterial
    scene.add(this.stars)
  }

  update(daylight01: number, sunAltRad: number): void {
    const duskWeight = smoothPeak(sunAltRad, -DUSK_HALF_WIDTH_RAD, DUSK_HALF_WIDTH_RAD)

    // Zenith and horizon: start from night, blend to day, then bias toward dusk.
    this.zenithUniform.value
      .copy(NIGHT_ZENITH)
      .lerp(DAY_ZENITH, daylight01)
      .lerp(DUSK_ZENITH, duskWeight)
    this.horizonUniform.value
      .copy(NIGHT_HORIZON)
      .lerp(DAY_HORIZON, daylight01)
      .lerp(DUSK_HORIZON, duskWeight)

    // Hemisphere ambient tracks day↔night.
    this.hemi.color.copy(HEMI_NIGHT_SKY).lerp(HEMI_DAY_SKY, daylight01)
    this.hemi.groundColor.copy(HEMI_NIGHT_GROUND).lerp(HEMI_DAY_GROUND, daylight01)
    this.hemi.intensity = HEMI_NIGHT_INTENSITY
      + (HEMI_DAY_INTENSITY - HEMI_NIGHT_INTENSITY) * daylight01

    // Stars come in as the sun sinks below the horizon. MathUtils.smoothstep
    // requires min < max, so feed it the negated altitude: 0 at the horizon,
    // 1 once the sun is 6° under.
    this.starMaterial.opacity = THREE.MathUtils.smoothstep(
      -sunAltRad,
      -STAR_FADE_START_RAD,
      -STAR_FADE_END_RAD,
    )
  }
}

function buildStars(): THREE.Points {
  const positions = new Float32Array(STAR_COUNT * 3)
  for (let i = 0; i < STAR_COUNT; i++) {
    // Uniform-area sampling on the upper hemisphere.
    const cosPhi = Math.random()             // y = cosφ, uniform in [0, 1]
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi)
    const theta = 2 * Math.PI * Math.random()
    positions[i * 3 + 0] = STAR_RADIUS_M * sinPhi * Math.cos(theta)
    positions[i * 3 + 1] = STAR_RADIUS_M * cosPhi
    positions[i * 3 + 2] = STAR_RADIUS_M * sinPhi * Math.sin(theta)
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  const points = new THREE.Points(geom, material)
  points.renderOrder = -1
  points.frustumCulled = false
  return points
}

/** Bell centered at (edge0 + edge1)/2, reaching 1 at the center and 0 at the
 *  edges. Simple quadratic, smooth enough for palette blending. */
function smoothPeak(x: number, edge0: number, edge1: number): number {
  const mid = (edge0 + edge1) / 2
  const half = (edge1 - edge0) / 2
  const dist = Math.abs(x - mid) / half
  return Math.max(0, 1 - dist * dist)
}
