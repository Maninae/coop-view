/** Cross-cutting constants. Locked file: builders read it, never edit it.
 *  Site geometry (coordinates, footprints) is NOT here; that stays in the
 *  gitignored /assets-private/site-config.json. */

export const SITE_CONFIG_URL = '/assets-private/site-config.json'
export const GROUND_TEXTURE_URL = '/assets-private/ground.jpg'

/** Frame-loop delta clamp so a backgrounded tab doesn't teleport chickens. */
export const MAX_FRAME_DELTA_S = 0.1

/** Camera: orbit around the yard, never below ground, never past the fog. */
export const CAMERA_FOV_DEG = 50
export const CAMERA_MIN_DIST_M = 6
export const CAMERA_MAX_DIST_M = 110
export const CAMERA_START_POS: [number, number, number] = [30, 14, 26]
export const CAMERA_START_TARGET: [number, number, number] = [10, 1, 4]

/** Stylized-geometry palette (satellite ground carries the realism). */
export const PALETTE = {
  wallCream: 0xe8dcc3,
  roofBrown: 0x8a5a3c,
  roofTargetRed: 0x9c4632,
  fenceWood: 0x9a7b55,
  trunkBrown: 0x6e4f33,
  leafGreen: 0x5f8f4e,
  leafGreenDark: 0x4a7440,
  coopRed: 0xa8402f,
  coopTrim: 0xf0e6cf,
} as const

export const HOUSE_HEIGHT_DEFAULT_M = 4.6
export const FENCE_HEIGHT_M = 1.8

/** The two residents. Names are placeholders until the family weighs in. */
export const CHICKEN_PRESETS = [
  { name: 'Hen One', bodyColor: 0x9c5b33, accentColor: 0x6e3d20 },
  { name: 'Hen Two', bodyColor: 0xf2ede2, accentColor: 0xd9cfba },
] as const

export const CHICKEN_WALK_SPEED_M_S = 0.35
export const CHICKEN_TURN_SPEED_RAD_S = 2.4
