/** THE CONTRACTS: every cross-module interface lives here.
 *
 * Locked file: only the coordinator changes it. Module implementations
 * (sky/, world/, chickens/) import from here and never from each other.
 *
 * Scene frame: +X east, +Y up, +Z south, meters, origin at the center of the
 * ground square. All 2D site geometry uses this frame via Vec2.
 */
import type * as THREE from 'three'

/** Scene-space 2D point in meters (+X east, +Z south). */
export interface Vec2 {
  x: number
  z: number
}

/** Georeference sidecar for the satellite ground texture (square). */
export interface GroundMeta {
  extentM: number
  px: number
  attribution: string
}

export interface HouseFootprint {
  /** Closed ring in scene meters; first vertex NOT repeated at the end. */
  polygon: Vec2[]
  heightM: number
  /** The family house: gets the detailed stylized treatment. */
  isTarget: boolean
}

export interface TreePlacement {
  pos: Vec2
  heightM: number
  canopyRadiusM: number
}

export interface CoopPlacement {
  pos: Vec2
  rotationYRad: number
}

export type CarKind = 'compact' | 'sedan' | 'suv' | 'pickup'

/** A parked car traced from the satellite imagery, rendered as a 3D model. */
export interface CarPlacement {
  pos: Vec2
  /** Applied directly as mesh.rotation.y; local +Z is the car's forward axis. */
  rotationYRad: number
  kind: CarKind
  /** Body paint sampled from the imagery. */
  colorHex: number
  /** Street parking sits down on the sunken road surface; driveways don't. */
  onStreet: boolean
}

/** A road corridor: the ground mesh sinks by the road-drop inside it,
 *  producing a real curb face at its edge. */
export interface RoadRibbon {
  /** Centerline polyline in scene meters. */
  path: Vec2[]
  halfWidthM: number
}

/** Everything the app knows about the site. Loaded at runtime from
 *  /assets-private/site-config.json; never bundled, never committed. */
export interface SiteConfig {
  lat: number
  lon: number
  ground: GroundMeta
  houses: HouseFootprint[]
  /** Open polylines in scene meters (property-line fences). */
  fences: Vec2[][]
  trees: TreePlacement[]
  coop: CoopPlacement
  cars: CarPlacement[]
  roads: RoadRibbon[]
  /** Polygon the chickens roam inside (their yard). */
  yard: Vec2[]
}

/** Sky state pushed to the other systems every frame. */
export interface SkyState {
  /** The instant the sky is actually showing (differs from wall clock when
   *  the ?time= debug scrub is active). HUD renders this. */
  effectiveDate: Date
  sunAltitudeRad: number
  /** Azimuth in scene frame: 0 = north (−Z), π/2 = east (+X). */
  sunAzimuthRad: number
  /** Smooth 0 (deep night) → 1 (full day); drives palettes and HUD. */
  daylight01: number
  isNight: boolean
  /** 0 = new moon, 0.5 = full, 1 = new again (suncalc convention). */
  moonPhase01: number
}

export interface SkySystem {
  /** Advance the sky to a wall-clock instant (the module may remap it for
   *  the ?time= debug scrub); returns the state other systems read. */
  update(now: Date): SkyState
}

export interface WorldSystem {
  readonly group: THREE.Group
  /** Per-frame hook for palette shifts with daylight (cheap, no allocation). */
  update(sky: SkyState): void
}

export interface ChickenSystem {
  readonly group: THREE.Group
  /** Advance steering + animation. deltaS is clamped by the caller. */
  update(deltaS: number, sky: SkyState): void
}
