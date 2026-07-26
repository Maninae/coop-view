/** Solid-plank property-line fences: vertical boards ~15cm wide with ~1cm
 *  gaps between them, punctuated by posts every ~2.4m with slightly proud
 *  square caps. Every board / post / cap across every fence line is drawn
 *  from one shared BoxGeometry via three THREE.InstancedMesh, so hundreds
 *  of boards cost only three draw calls; per-instance tint gives the plank
 *  field a mottled woodgrain feel without a texture. */
import * as THREE from 'three'
import { FENCE_HEIGHT_M, PALETTE } from '../config'
import type { SiteConfig, Vec2 } from '../types'
import { makeSeededRandom } from './geometry-utils'

const PLANK_WIDTH_M = 0.15
const PLANK_GAP_M = 0.01
const PLANK_PITCH_M = PLANK_WIDTH_M + PLANK_GAP_M
const PLANK_DEPTH_M = 0.025

/** Posts sit slightly taller than the plank line so the cap is always visible. */
const POST_SPACING_M = 2.4
const POST_WIDTH_M = 0.12
const POST_DEPTH_M = 0.12
const POST_HEIGHT_M = FENCE_HEIGHT_M + 0.06
const POST_CAP_WIDTH_M = 0.18
const POST_CAP_HEIGHT_M = 0.05
const POST_CAP_DEPTH_M = 0.18

/** Signed range of per-plank brightness jitter around PALETTE.fenceWood. */
const PLANK_COLOR_JITTER = 0.12

interface PlankSlot {
  x: number
  z: number
  angle: number
  tint: number
}

interface PostSlot {
  x: number
  z: number
  angle: number
}

export function createFences(site: SiteConfig): THREE.Group {
  const group = new THREE.Group()
  group.name = 'fences'

  const rand = makeSeededRandom(9001)
  const plankSlots: PlankSlot[] = []
  const postSlots: PostSlot[] = []

  for (const polyline of site.fences) {
    for (let i = 0; i < polyline.length - 1; i++) {
      collectSegment(polyline[i], polyline[i + 1], plankSlots, postSlots, rand)
    }
  }

  if (plankSlots.length > 0) group.add(buildPlankInstances(plankSlots))
  if (postSlots.length > 0) {
    const { posts, caps } = buildPostInstances(postSlots)
    group.add(posts)
    group.add(caps)
  }
  return group
}

/** Walk one straight span; drop plank centers on a uniform pitch and post
 *  centers at each endpoint plus interior spacings. */
function collectSegment(
  a: Vec2,
  b: Vec2,
  plankSlots: PlankSlot[],
  postSlots: PostSlot[],
  rand: () => number,
): void {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  if (length < 0.05) return
  const ux = dx / length
  const uz = dz / length
  const angle = Math.atan2(dz, dx)

  // Planks: as many full-pitch boards as fit, centered so the residual
  // (< PLANK_PITCH_M) is split between the two ends.
  const plankCount = Math.max(1, Math.floor(length / PLANK_PITCH_M))
  const usable = plankCount * PLANK_PITCH_M
  const startOffset = (length - usable) / 2 + PLANK_PITCH_M / 2
  for (let i = 0; i < plankCount; i++) {
    const t = startOffset + i * PLANK_PITCH_M
    plankSlots.push({
      x: a.x + ux * t,
      z: a.z + uz * t,
      angle,
      tint: 1 + (rand() - 0.5) * 2 * PLANK_COLOR_JITTER,
    })
  }

  // Posts: at each end + every ~POST_SPACING_M interior (rounded so the
  // interior posts land at even fractions of the span).
  const segments = Math.max(1, Math.round(length / POST_SPACING_M))
  for (let i = 0; i <= segments; i++) {
    const t = (i / segments) * length
    postSlots.push({
      x: a.x + ux * t,
      z: a.z + uz * t,
      angle,
    })
  }
}

/** One instanced draw for every plank across every fence line, with per-
 *  instance color set via InstancedMesh.setColorAt. */
function buildPlankInstances(slots: PlankSlot[]): THREE.InstancedMesh {
  // Plank box: X along the fence run, Y up, Z perpendicular (thickness).
  const geo = new THREE.BoxGeometry(PLANK_WIDTH_M, FENCE_HEIGHT_M, PLANK_DEPTH_M)
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff })
  const mesh = new THREE.InstancedMesh(geo, mat, slots.length)
  mesh.name = 'fence-planks'
  mesh.castShadow = true
  mesh.receiveShadow = true

  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  const base = new THREE.Color(PALETTE.fenceWood)
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]
    dummy.position.set(s.x, FENCE_HEIGHT_M / 2, s.z)
    // Y-rotation by -angle sends local +X → (cos angle, 0, sin angle),
    // i.e. the plank's width axis lines up with the fence direction.
    dummy.rotation.set(0, -s.angle, 0)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    color.copy(base).multiplyScalar(clampTint(s.tint))
    mesh.setColorAt(i, color)
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}

/** Posts + caps share one darker material; each is its own instanced mesh. */
function buildPostInstances(slots: PostSlot[]): {
  posts: THREE.InstancedMesh
  caps: THREE.InstancedMesh
} {
  const postGeo = new THREE.BoxGeometry(POST_WIDTH_M, POST_HEIGHT_M, POST_DEPTH_M)
  const capGeo = new THREE.BoxGeometry(POST_CAP_WIDTH_M, POST_CAP_HEIGHT_M, POST_CAP_DEPTH_M)
  const mat = new THREE.MeshLambertMaterial({ color: darkenHex(PALETTE.fenceWood, 0.82) })

  const posts = new THREE.InstancedMesh(postGeo, mat, slots.length)
  posts.name = 'fence-posts'
  posts.castShadow = true
  posts.receiveShadow = true
  const caps = new THREE.InstancedMesh(capGeo, mat, slots.length)
  caps.name = 'fence-post-caps'
  caps.castShadow = true
  caps.receiveShadow = true

  const dummy = new THREE.Object3D()
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]
    dummy.rotation.set(0, -s.angle, 0)
    dummy.position.set(s.x, POST_HEIGHT_M / 2, s.z)
    dummy.updateMatrix()
    posts.setMatrixAt(i, dummy.matrix)
    dummy.position.set(s.x, POST_HEIGHT_M + POST_CAP_HEIGHT_M / 2, s.z)
    dummy.updateMatrix()
    caps.setMatrixAt(i, dummy.matrix)
  }
  posts.instanceMatrix.needsUpdate = true
  caps.instanceMatrix.needsUpdate = true
  return { posts, caps }
}

function clampTint(t: number): number {
  return Math.max(0, Math.min(2, t))
}

function darkenHex(hex: number, factor: number): number {
  const r = Math.round(((hex >> 16) & 0xff) * factor)
  const g = Math.round(((hex >> 8) & 0xff) * factor)
  const b = Math.round((hex & 0xff) * factor)
  return (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, v))
}
