/** Runtime loaders for the private site data (gitignored assets-private/).
 *  Everything location-specific enters the app through these two calls. */
import * as THREE from 'three'
import { GROUND_TEXTURE_URL, SITE_CONFIG_URL } from '../config'
import type { SiteConfig } from '../types'

export async function loadSiteConfig(): Promise<SiteConfig> {
  const response = await fetch(SITE_CONFIG_URL)
  if (!response.ok) {
    throw new Error(`site-config fetch failed (${response.status}); run tools/build_site_config.py`)
  }
  return (await response.json()) as SiteConfig
}

export function loadGroundTexture(): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      GROUND_TEXTURE_URL,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = 8
        resolve(texture)
      },
      undefined,
      () => reject(new Error('ground texture failed to load; run tools/stitch_ground.py')),
    )
  })
}
