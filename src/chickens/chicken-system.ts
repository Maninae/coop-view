/** Chicken system: builds the two-hen flock and drives their brains each frame.
 *  Contract from ../types: expose a THREE.Group and update(deltaS, sky).
 */
import * as THREE from 'three'
import { CHICKEN_PRESETS } from '../config'
import type { ChickenSystem, SiteConfig, SkyState, Vec2 } from '../types'
import { HenBrain, buildYardBounds, isInsideYard, makeRng, type HenWorld } from './chicken-brain'
import { createHenMesh } from './chicken-mesh'

/** Pick a starting spot inside the yard, avoiding the coop, deterministic per seed. */
function chooseStartPosition(site: SiteConfig, index: number, rng: () => number): Vec2 {
  const bounds = buildYardBounds(site.yard)
  const spanX = bounds.maxX - bounds.minX
  const spanZ = bounds.maxZ - bounds.minZ
  // Offset the two hens along the long yard axis so they don't spawn overlapping.
  const bias = index === 0 ? 0.3 : 0.7
  for (let i = 0; i < 20; i++) {
    const jitter = (i / 20) * 0.4
    const x = bounds.minX + spanX * (bias + (rng() - 0.5) * jitter)
    const z = bounds.minZ + spanZ * (0.5 + (rng() - 0.5) * jitter)
    if (!isInsideYard(x, z, site.yard)) continue
    const dx = x - site.coop.pos.x
    const dz = z - site.coop.pos.z
    if (dx * dx + dz * dz < 1.2 * 1.2) continue
    return { x, z }
  }
  return { x: (bounds.minX + bounds.maxX) * 0.5, z: (bounds.minZ + bounds.maxZ) * 0.5 }
}

export function createChickenSystem(site: SiteConfig): ChickenSystem {
  const group = new THREE.Group()

  // Shared world reference the brains all steer inside; peers list filled below.
  const world: HenWorld = {
    yard: site.yard,
    yardBounds: buildYardBounds(site.yard),
    coop: site.coop.pos,
    peers: [],
  }

  const scales = [0.95, 1.05]
  const brains: HenBrain[] = CHICKEN_PRESETS.map((preset, i) => {
    const parts = createHenMesh(preset.bodyColor, preset.accentColor, scales[i] ?? 1.0)
    group.add(parts.root)
    // Distinct seeds so the two hens desynchronize (peck, walk phase, targets).
    const seed = 0xa17f0000 + i * 0x9e37 + preset.bodyColor
    const spawnRng = makeRng(seed ^ 0x5eed)
    return new HenBrain(parts, seed, chooseStartPosition(site, i, spawnRng), world)
  })
  world.peers = brains

  return {
    group,
    update(deltaS: number, _sky: SkyState): void {
      for (const brain of brains) {
        brain.update(deltaS)
      }
    },
  }
}
