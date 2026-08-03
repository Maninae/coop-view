/** World assembler. Wires together the satellite ground, house extrusions,
 *  wooden fences, low-poly trees, and the A-frame coop into one group and
 *  routes the per-frame sky state to the modules that care about daylight
 *  (windows glow at night, foliage cools). */
import * as THREE from 'three'
import type { SiteConfig, SkyState, WorldSystem } from '../types'
import { createCars } from './cars'
import { createCoop } from './coop'
import { createFences } from './fences'
import { createGround } from './ground'
import { createHouses } from './houses'
import { createTrees } from './trees'

export function createWorldSystem(site: SiteConfig, groundTexture: THREE.Texture): WorldSystem {
  const group = new THREE.Group()
  group.name = 'world'

  group.add(createGround(site.ground, groundTexture, site.roads))

  const houses = createHouses(site)
  group.add(houses.group)

  group.add(createFences(site))

  const trees = createTrees(site)
  group.add(trees.group)

  group.add(createCoop(site.coop))

  group.add(createCars(site))

  return {
    group,
    update(sky: SkyState) {
      houses.updateNight(sky.daylight01, sky.isNight)
      trees.updateNight(sky.daylight01)
    },
  }
}
