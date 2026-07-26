/** Site-data loading for both deployment modes.
 *
 *  1. Plain mode (local dev at the family machine): gitignored
 *     /assets-private/ files served by vite from the project root.
 *  2. Encrypted mode (public demo): AES-GCM blobs under assets-encrypted/,
 *     unlocked by a passphrase typed into the gate. Wrong passphrase fails
 *     GCM auth and re-prompts.
 *
 *  Everything location-specific enters the app through loadSiteData(). */
import * as THREE from 'three'
import {
  ENCRYPTED_CONFIG_URL,
  ENCRYPTED_GROUND_URL,
  GROUND_TEXTURE_URL,
  SITE_CONFIG_URL,
} from '../config'
import type { SiteConfig } from '../types'
import { decryptBlob } from './crypto'
import { promptPassword, removeGate } from './password-gate'

export interface SiteData {
  site: SiteConfig
  groundTexture: THREE.Texture
}

export async function loadSiteData(): Promise<SiteData> {
  // Plain mode must see real JSON: SPA-fallback hosts answer missing paths
  // with 200 + index.html, which would otherwise masquerade as success.
  try {
    const plainConfig = await fetch(SITE_CONFIG_URL)
    const contentType = plainConfig.headers.get('content-type') ?? ''
    if (plainConfig.ok && contentType.includes('json')) {
      const site = (await plainConfig.json()) as SiteConfig
      const groundTexture = await loadTextureFromUrl(GROUND_TEXTURE_URL)
      return { site, groundTexture }
    }
  } catch {
    // fall through to the encrypted public-demo path
  }
  return loadEncrypted()
}

async function loadEncrypted(): Promise<SiteData> {
  const [configBlob, groundBlob] = await Promise.all([
    fetchArrayBuffer(ENCRYPTED_CONFIG_URL),
    fetchArrayBuffer(ENCRYPTED_GROUND_URL),
  ])

  let errorMessage: string | undefined
  for (;;) {
    const password = await promptPassword(errorMessage)
    try {
      const [configBuf, groundBuf] = await Promise.all([
        decryptBlob(configBlob, password),
        decryptBlob(groundBlob, password),
      ])
      const site = JSON.parse(new TextDecoder().decode(configBuf)) as SiteConfig
      const groundUrl = URL.createObjectURL(new Blob([groundBuf], { type: 'image/jpeg' }))
      const groundTexture = await loadTextureFromUrl(groundUrl)
      URL.revokeObjectURL(groundUrl)
      removeGate()
      return { site, groundTexture }
    } catch {
      errorMessage = 'that is not it; try again'
    }
  }
}

async function fetchArrayBuffer(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(
      `no site data found (${response.status}); run the tools/ scripts (private) ` +
      'or tools/encrypt-assets.mjs (public demo)',
    )
  }
  return response.arrayBuffer()
}

function loadTextureFromUrl(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = 8
        resolve(texture)
      },
      undefined,
      () => reject(new Error(`ground texture failed to load from ${url}`)),
    )
  })
}
