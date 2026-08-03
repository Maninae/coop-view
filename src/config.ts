/** Cross-cutting constants. Locked file: builders read it, never edit it.
 *  Site geometry (coordinates, footprints) is NOT here; that stays in the
 *  gitignored /assets-private/site-config.json. */

export const SITE_CONFIG_URL = '/assets-private/site-config.json'
export const GROUND_TEXTURE_URL = '/assets-private/ground.jpg'
/** Public-demo blobs (AES-GCM, see site/crypto.ts). Relative paths so they
 *  resolve under a GitHub Pages subpath. */
export const ENCRYPTED_CONFIG_URL = 'assets-encrypted/site-config.json.enc'
export const ENCRYPTED_GROUND_URL = 'assets-encrypted/ground.jpg.enc'

/** Frame-loop delta clamp so a backgrounded tab doesn't teleport chickens. */
export const MAX_FRAME_DELTA_S = 0.1

/** Camera: orbit around the yard, never below ground, never past the fog. */
export const CAMERA_FOV_DEG = 50
export const CAMERA_MIN_DIST_M = 6
export const CAMERA_MAX_DIST_M = 110
// High enough to clear the southern neighbor's gable from the SE approach.
export const CAMERA_START_POS: [number, number, number] = [38, 24, 32]
export const CAMERA_START_TARGET: [number, number, number] = [8, 1, 4]

/** Stylized-geometry palette (satellite ground carries the realism). */
export const PALETTE = {
  wallCream: 0xe8dcc3,
  roofBrown: 0x8a5a3c,
  roofTargetRed: 0x9c4632,
  /** Muted rotation for neighbor gable roofs (seeded per house). */
  neighborRoofTones: [0x8a7f72, 0x7d6c5a, 0x6e7076, 0x857468] as number[],
  windowTrim: 0xf5f2ea,
  doorBrown: 0x6b4a2e,
  fenceWood: 0x9a7b55,
  trunkBrown: 0x6e4f33,
  leafGreen: 0x5f8f4e,
  leafGreenDark: 0x4a7440,
  coopRed: 0xa8402f,
  coopTrim: 0xf0e6cf,
} as const

export const HOUSE_HEIGHT_DEFAULT_M = 4.6
export const FENCE_HEIGHT_M = 1.8

/** Roads sink below parcel level so sidewalks and lawns get a real curb
 *  face; parcels stay at y=0 so houses/trees/chickens need no offset. */
export const GROUND_ROAD_DROP_M = 0.14
/** Horizontal width of the curb step in the displaced ground mesh. */
export const CURB_RAMP_M = 0.3
/** Ground plane subdivision (segments per side) for the curb displacement. */
export const GROUND_GRID_SEGMENTS = 768

/** The two residents. */
export const CHICKEN_PRESETS = [
  { name: 'Pidgey', bodyColor: 0x9c5b33, accentColor: 0x6e3d20 },
  { name: 'HeiHei', bodyColor: 0x2a2a30, accentColor: 0x45454e },
] as const

export const CHICKEN_WALK_SPEED_M_S = 0.35
export const CHICKEN_TURN_SPEED_RAD_S = 2.4
