/** Wooden property-line fences: posts every ~2.4m plus two horizontal rails
 *  running the full segment length. Every segment shares the same three
 *  geometries and one material so N fences still cost only a handful of
 *  draw calls thanks to instancing. */
import * as THREE from 'three'
import { FENCE_HEIGHT_M, PALETTE } from '../config'
import type { SiteConfig, Vec2 } from '../types'

const POST_SPACING_M = 2.4
const POST_SIZE_M = 0.09
const RAIL_THICKNESS_M = 0.06
const RAIL_HEIGHT_TOP = FENCE_HEIGHT_M * 0.85
const RAIL_HEIGHT_BOTTOM = FENCE_HEIGHT_M * 0.3

export function createFences(site: SiteConfig): THREE.Group {
  const group = new THREE.Group()
  group.name = 'fences'

  const material = new THREE.MeshLambertMaterial({ color: PALETTE.fenceWood })
  const postGeo = new THREE.BoxGeometry(POST_SIZE_M, FENCE_HEIGHT_M, POST_SIZE_M)

  // Collect every post position across every segment, then build one
  // InstancedMesh at the end (shadows still work per-instance in three.js).
  const postCenters: { x: number; y: number; z: number }[] = []
  const railMeshes: THREE.Mesh[] = []

  for (const polyline of site.fences) {
    for (let i = 0; i < polyline.length - 1; i++) {
      const a = polyline[i]
      const b = polyline[i + 1]
      collectSegment(a, b, postCenters, railMeshes, material)
    }
  }

  if (postCenters.length > 0) {
    const posts = new THREE.InstancedMesh(postGeo, material, postCenters.length)
    posts.castShadow = true
    posts.receiveShadow = true
    const dummy = new THREE.Object3D()
    for (let i = 0; i < postCenters.length; i++) {
      const c = postCenters[i]
      dummy.position.set(c.x, c.y, c.z)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      posts.setMatrixAt(i, dummy.matrix)
    }
    posts.instanceMatrix.needsUpdate = true
    group.add(posts)
  }

  for (const rail of railMeshes) group.add(rail)
  return group
}

/** Enumerate posts along one straight span and add both horizontal rails. */
function collectSegment(
  a: Vec2,
  b: Vec2,
  postCentersOut: { x: number; y: number; z: number }[],
  railMeshesOut: THREE.Mesh[],
  material: THREE.Material,
): void {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length = Math.hypot(dx, dz)
  if (length < 0.05) return

  // At least a post at each end plus interior posts every ~POST_SPACING_M.
  const segments = Math.max(1, Math.round(length / POST_SPACING_M))
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    postCentersOut.push({
      x: a.x + dx * t,
      y: FENCE_HEIGHT_M / 2,
      z: a.z + dz * t,
    })
  }

  // Rails are thin boxes stretched between the two endpoints. Build one box
  // per rail per segment so each rail is a single draw with its own transform;
  // 3 short fence lines won't budge the frame budget.
  const angle = Math.atan2(dz, dx)
  for (const railY of [RAIL_HEIGHT_TOP, RAIL_HEIGHT_BOTTOM]) {
    const railGeo = new THREE.BoxGeometry(length, RAIL_THICKNESS_M, RAIL_THICKNESS_M)
    const rail = new THREE.Mesh(railGeo, material)
    rail.castShadow = true
    rail.receiveShadow = true
    rail.position.set(a.x + dx / 2, railY, a.z + dz / 2)
    // Y-rotation by −angle sends local (1,0,0) → (cos angle, 0, sin angle),
    // i.e., the rail's long axis lines up with the (dx, dz) direction.
    rail.rotation.y = -angle
    railMeshesOut.push(rail)
  }
}
