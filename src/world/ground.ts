/** Satellite-textured ground plane. This is the realism layer; every stylized
 *  prop stacks on top. */
import * as THREE from 'three'
import type { GroundMeta } from '../types'

export function createGround(meta: GroundMeta, texture: THREE.Texture): THREE.Mesh {
  // Nearest-ish filtering keeps aerial detail crisp; sRGB flag matches how the
  // texture was authored so lighting doesn't wash it out under ACES tonemap.
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(meta.extentM, meta.extentM),
    new THREE.MeshLambertMaterial({ map: texture }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.receiveShadow = true
  return mesh
}
