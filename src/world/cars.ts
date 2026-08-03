/** Parked cars traced from the satellite imagery. Each placement gets a
 *  low-poly stylized car built in a local frame with +Z forward:
 *
 *    +X = across the car (from driver door to passenger door)
 *    +Y = up
 *    +Z = forward (hood direction). Applied via mesh.rotation.y directly.
 *
 *  Anatomy:
 *    - four wheels: shared dark cylinder geometry + material, radius 0.33m,
 *      inset slightly from the width; wheel bottoms touch the local y=0 plane
 *      so the car "sits" on whatever surface it is placed on.
 *    - lower body: gently tapered box (bottom wider than top) painted with
 *      the car's paint color; fenders overlap the wheels.
 *    - cabin: dark-tinted glass box on top of the lower body. Proportions
 *      differ by kind: compact/sedan are centered, SUVs are long and pushed
 *      toward the rear so the cabin is near-flush with the tailgate, and
 *      pickups get a short cab pushed toward the front which leaves a
 *      visibly lower open bed behind it.
 *
 *  Sharing model:
 *    - one wheel geo + one wheel/trim material for the whole scene.
 *    - one dark-glass cabin material for the whole scene.
 *    - one lower-body geometry AND one cabin geometry per CarKind (four
 *      geos total), shared across every car of that kind.
 *    - one paint-color material per unique colorHex value across all cars. */
import * as THREE from 'three'
import { GROUND_ROAD_DROP_M } from '../config'
import type { CarKind, CarPlacement, SiteConfig } from '../types'

/** Wheel: single geo/material shared across every car. */
const WHEEL_RADIUS_M = 0.33
const WHEEL_WIDTH_M = 0.22
const WHEEL_RADIAL_SEGMENTS = 12
/** Distance from car center out to each wheel center, as fractions of L/W. */
const WHEEL_LENGTH_FRAC = 0.34
const WHEEL_WIDTH_FRAC = 0.44

/** Vertical layout common to all kinds. */
const GROUND_CLEARANCE_M = 0.20
const CABIN_INSET_M = 0.09    // per-side glass inset from the body edge
const CABIN_LENGTH_INSET_M = 0.12

interface CarKindSpec {
  lengthM: number
  widthM: number
  /** Total height above ground: wheel-bottom to cabin-top. */
  heightM: number
  /** Cabin height (glass box), the rest of the body is the lower shell. */
  cabinHeightM: number
  /** Cabin length along the car's forward (+Z) axis. */
  cabinLengthM: number
  /** Cabin center offset from car center along +Z (positive = toward hood). */
  cabinCenterFwdM: number
}

/** Rough proportions per kind. All meters. */
const CAR_KIND_SPECS: Record<CarKind, CarKindSpec> = {
  compact: {
    lengthM: 4.0, widthM: 1.72, heightM: 1.35,
    cabinHeightM: 0.50, cabinLengthM: 2.05, cabinCenterFwdM: 0.05,
  },
  sedan: {
    lengthM: 4.6, widthM: 1.80, heightM: 1.40,
    cabinHeightM: 0.52, cabinLengthM: 2.40, cabinCenterFwdM: 0.05,
  },
  suv: {
    lengthM: 4.7, widthM: 1.90, heightM: 1.75,
    cabinHeightM: 0.85, cabinLengthM: 3.55, cabinCenterFwdM: -0.20,
  },
  pickup: {
    lengthM: 5.3, widthM: 1.90, heightM: 1.75,
    cabinHeightM: 0.85, cabinLengthM: 2.00, cabinCenterFwdM: 1.00,
  },
}

/** Vertical taper of the lower body: top is inset this fraction on each side. */
const LOWER_TAPER_FRAC = 0.06

export function createCars(site: SiteConfig): THREE.Group {
  const group = new THREE.Group()
  group.name = 'cars'
  if (site.cars.length === 0) return group

  const wheelGeo = new THREE.CylinderGeometry(
    WHEEL_RADIUS_M, WHEEL_RADIUS_M, WHEEL_WIDTH_M, WHEEL_RADIAL_SEGMENTS,
  )
  // Cylinder axis is +Y by default; rotate so it lies along +X (the car's axle direction).
  wheelGeo.rotateZ(Math.PI / 2)

  const wheelMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1c })
  const cabinMat = new THREE.MeshLambertMaterial({ color: 0x1a1f26 })

  // One lower-body + one cabin geometry per kind, built lazily.
  const lowerGeoByKind = new Map<CarKind, THREE.BufferGeometry>()
  const cabinGeoByKind = new Map<CarKind, THREE.BoxGeometry>()
  const paintMatByHex = new Map<number, THREE.MeshLambertMaterial>()

  for (const car of site.cars) {
    group.add(buildCar(car, wheelGeo, wheelMat, cabinMat, lowerGeoByKind, cabinGeoByKind, paintMatByHex))
  }
  return group
}

function buildCar(
  placement: CarPlacement,
  wheelGeo: THREE.BufferGeometry,
  wheelMat: THREE.Material,
  cabinMat: THREE.Material,
  lowerGeoByKind: Map<CarKind, THREE.BufferGeometry>,
  cabinGeoByKind: Map<CarKind, THREE.BoxGeometry>,
  paintMatByHex: Map<number, THREE.MeshLambertMaterial>,
): THREE.Group {
  const spec = CAR_KIND_SPECS[placement.kind]
  const car = new THREE.Group()
  car.name = `car-${placement.kind}`

  const paintMat = getOrCreatePaintMaterial(placement.colorHex, paintMatByHex)

  // Lower body sits on top of ground-clearance gap; its top face meets the cabin bottom.
  const lowerHeightM = spec.heightM - GROUND_CLEARANCE_M - spec.cabinHeightM
  const lowerGeo = getOrBuildLowerBodyGeo(placement.kind, spec, lowerHeightM, lowerGeoByKind)
  const lowerMesh = new THREE.Mesh(lowerGeo, paintMat)
  lowerMesh.castShadow = true
  lowerMesh.receiveShadow = true
  lowerMesh.position.y = GROUND_CLEARANCE_M
  car.add(lowerMesh)

  // Cabin (dark tinted glass all around). Slightly inset from the body edges,
  // and pushed forward/back per the kind spec.
  const cabinGeo = getOrBuildCabinGeo(placement.kind, spec, cabinGeoByKind)
  const cabinMesh = new THREE.Mesh(cabinGeo, cabinMat)
  cabinMesh.castShadow = true
  cabinMesh.receiveShadow = true
  const cabinBottomY = GROUND_CLEARANCE_M + lowerHeightM
  cabinMesh.position.set(0, cabinBottomY + spec.cabinHeightM / 2, spec.cabinCenterFwdM)
  car.add(cabinMesh)

  // Four wheels at the wheelbase corners. Y = wheel radius so the bottoms
  // touch the local y=0 plane.
  const halfL = spec.lengthM * WHEEL_LENGTH_FRAC
  const halfW = spec.widthM * WHEEL_WIDTH_FRAC
  const wheelYs = [
    [+halfW, +halfL],  // front right
    [-halfW, +halfL],  // front left
    [+halfW, -halfL],  // rear right
    [-halfW, -halfL],  // rear left
  ] as const
  for (const [wx, wz] of wheelYs) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat)
    wheel.castShadow = true
    wheel.position.set(wx, WHEEL_RADIUS_M, wz)
    car.add(wheel)
  }

  // Place the car. Street-parked cars sit on the sunken road surface, so we
  // drop them by the road-drop so their wheels rest on the road, not on the
  // curb.
  const yOffset = placement.onStreet ? -GROUND_ROAD_DROP_M : 0
  car.position.set(placement.pos.x, yOffset, placement.pos.z)
  car.rotation.y = placement.rotationYRad
  return car
}

/** Paint material per unique color hex. Materials are cached so ten silver
 *  cars share one silver material and one draw-call worth of state. */
function getOrCreatePaintMaterial(
  colorHex: number,
  cache: Map<number, THREE.MeshLambertMaterial>,
): THREE.MeshLambertMaterial {
  let mat = cache.get(colorHex)
  if (mat) return mat
  mat = new THREE.MeshLambertMaterial({ color: colorHex })
  cache.set(colorHex, mat)
  return mat
}

/** Slightly tapered lower body: bottom rectangle is the full width/length,
 *  top rectangle is inset by LOWER_TAPER_FRAC. One geometry per kind. */
function getOrBuildLowerBodyGeo(
  kind: CarKind,
  spec: CarKindSpec,
  heightM: number,
  cache: Map<CarKind, THREE.BufferGeometry>,
): THREE.BufferGeometry {
  let geo = cache.get(kind)
  if (geo) return geo
  geo = buildTaperedBoxGeometry(spec.lengthM, spec.widthM, heightM, LOWER_TAPER_FRAC)
  cache.set(kind, geo)
  return geo
}

/** Cabin box, cached per kind. Dimensions include the CABIN_INSET_M shrinkage
 *  so cabin sides sit just inside the lower body's top face. */
function getOrBuildCabinGeo(
  kind: CarKind,
  spec: CarKindSpec,
  cache: Map<CarKind, THREE.BoxGeometry>,
): THREE.BoxGeometry {
  let geo = cache.get(kind)
  if (geo) return geo
  const cabinWidth = Math.max(0.1, spec.widthM - 2 * CABIN_INSET_M)
  const cabinLength = Math.max(0.1, spec.cabinLengthM - 2 * CABIN_LENGTH_INSET_M)
  geo = new THREE.BoxGeometry(cabinWidth, spec.cabinHeightM, cabinLength)
  cache.set(kind, geo)
  return geo
}

/** Custom box with the top face inset relative to the bottom (vertical taper).
 *  Length is along +Z, width along +X, height along +Y. Origin at the bottom
 *  center; bottom face lies at y=0. */
function buildTaperedBoxGeometry(
  lengthM: number,
  widthM: number,
  heightM: number,
  taperFrac: number,
): THREE.BufferGeometry {
  const hxB = widthM / 2
  const hzB = lengthM / 2
  const hxT = hxB * (1 - taperFrac)
  const hzT = hzB * (1 - taperFrac * 0.35)  // taper the sides more than the ends

  // 8 corners: 0-3 bottom (y=0), 4-7 top (y=heightM); each ring ordered
  // back-left, back-right, front-right, front-left (going CCW when viewed from above).
  const positions = new Float32Array([
    -hxB, 0, -hzB,
    +hxB, 0, -hzB,
    +hxB, 0, +hzB,
    -hxB, 0, +hzB,
    -hxT, heightM, -hzT,
    +hxT, heightM, -hzT,
    +hxT, heightM, +hzT,
    -hxT, heightM, +hzT,
  ])

  // Every quad face split into two tris. Winding chosen so outward normal
  // points away from the interior.
  const indices = [
    // bottom (y=0), normal -Y
    0, 2, 1,  0, 3, 2,
    // top (y=heightM), normal +Y
    4, 5, 6,  4, 6, 7,
    // back (-Z), normal -Z
    0, 1, 5,  0, 5, 4,
    // front (+Z), normal +Z
    3, 6, 2,  3, 7, 6,
    // right (+X), normal +X
    1, 2, 6,  1, 6, 5,
    // left (-X), normal -X
    0, 4, 7,  0, 7, 3,
  ]

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
