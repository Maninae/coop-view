/** Low-poly trees: tapered cylinder trunk + a small stack of icosahedron
 *  canopy blobs, sized from each placement's heightM / canopyRadiusM. Per-
 *  tree jitter is seeded by index so the arrangement stays deterministic
 *  across reloads. */
import * as THREE from 'three'
import { PALETTE } from '../config'
import type { SiteConfig, TreePlacement } from '../types'
import { makeSeededRandom } from './geometry-utils'

/** Fraction of tree height taken by trunk (rest is canopy stack). */
const TRUNK_HEIGHT_FRAC = 0.42
const TRUNK_BOTTOM_RADIUS_FRAC = 0.09
const TRUNK_TOP_RADIUS_FRAC = 0.06
/** Blobs per canopy: enough to look layered, not enough to look busy. */
const CANOPY_BLOBS = 3
/** Icosahedron detail: 1 = 20 tris → 80 tris. Perfect for stylized foliage. */
const CANOPY_DETAIL = 1

export interface TreesResult {
  group: THREE.Group
  /** Optional per-frame material tint driven by daylight (allocation-free). */
  updateNight(daylight01: number): void
}

export function createTrees(site: SiteConfig): TreesResult {
  const group = new THREE.Group()
  group.name = 'trees'
  const rand = makeSeededRandom(1729)

  // Two shared canopy materials so we can lerp their colors at night without
  // touching every mesh. Blobs alternate between them for a mottled look.
  const canopyMats: THREE.MeshLambertMaterial[] = [
    new THREE.MeshLambertMaterial({ color: PALETTE.leafGreen }),
    new THREE.MeshLambertMaterial({ color: PALETTE.leafGreenDark }),
  ]
  const trunkMat = new THREE.MeshLambertMaterial({ color: PALETTE.trunkBrown })

  // One unit-radius canopy geo shared by every blob; per-blob size is applied
  // via mesh.scale. Same for the trunk cylinder (unit height/radius).
  const canopyGeoUnit = new THREE.IcosahedronGeometry(1, CANOPY_DETAIL)
  const trunkGeoUnit = new THREE.CylinderGeometry(
    TRUNK_TOP_RADIUS_FRAC,
    TRUNK_BOTTOM_RADIUS_FRAC,
    1,
    8,
  )

  for (let i = 0; i < site.trees.length; i++) {
    group.add(buildTree(site.trees[i], canopyMats, trunkMat, canopyGeoUnit, trunkGeoUnit, rand))
  }

  // Precompute night-lerp targets so update() can be allocation-free.
  const dayColors = canopyMats.map(m => m.color.clone())
  const nightColors = canopyMats.map(m => m.color.clone().multiplyScalar(0.55))

  return {
    group,
    updateNight(daylight01) {
      const t = 1 - THREE.MathUtils.clamp(daylight01, 0, 1)
      // lerpColors writes into the receiver, no allocations per frame.
      for (let i = 0; i < canopyMats.length; i++) {
        canopyMats[i].color.lerpColors(dayColors[i], nightColors[i], t)
      }
    },
  }
}

function buildTree(
  placement: TreePlacement,
  canopyMats: THREE.MeshLambertMaterial[],
  trunkMat: THREE.Material,
  canopyGeoUnit: THREE.BufferGeometry,
  trunkGeoUnit: THREE.BufferGeometry,
  rand: () => number,
): THREE.Group {
  const tree = new THREE.Group()
  tree.name = 'tree'

  const trunkHeight = placement.heightM * TRUNK_HEIGHT_FRAC
  const canopyHeight = placement.heightM - trunkHeight

  const trunk = new THREE.Mesh(trunkGeoUnit, trunkMat)
  trunk.castShadow = true
  trunk.receiveShadow = true
  trunk.scale.set(placement.canopyRadiusM, trunkHeight, placement.canopyRadiusM)
  trunk.position.y = trunkHeight / 2
  tree.add(trunk)

  const baseR = placement.canopyRadiusM
  for (let k = 0; k < CANOPY_BLOBS; k++) {
    const blob = new THREE.Mesh(canopyGeoUnit, canopyMats[k % canopyMats.length])
    blob.castShadow = true
    blob.receiveShadow = true
    // Each blob is a squashed sphere; slight X/Z jitter breaks the stacked
    // look and per-blob radius tapers slightly toward the top.
    const blobFrac = 1 - k / (CANOPY_BLOBS + 1)
    const r = baseR * (0.7 + 0.35 * blobFrac)
    const jitter = 0.18 * baseR
    const jx = (rand() - 0.5) * jitter
    const jz = (rand() - 0.5) * jitter
    const cy = trunkHeight + canopyHeight * (0.35 + 0.55 * (k / Math.max(1, CANOPY_BLOBS - 1)))
    blob.position.set(jx, cy, jz)
    blob.scale.set(r, r * 0.85, r)
    blob.rotation.y = rand() * Math.PI * 2
    tree.add(blob)
  }

  tree.position.set(placement.pos.x, 0, placement.pos.z)
  // Very slight per-tree yaw + non-uniform scale so no two trees look cloned.
  tree.rotation.y = rand() * Math.PI * 2
  const s = 0.92 + rand() * 0.16
  tree.scale.set(s, 1, s)
  return tree
}
