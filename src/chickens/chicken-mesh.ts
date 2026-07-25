/** Procedural low-poly hen. All parts hang off named pivots so the brain
 *  can pose them via rotation without touching any geometry.
 *
 *  Local frame: +Z is the hen's forward (beak points +Z), +Y is up. Root
 *  sits at ground level; body and head are offset upward.
 */
import * as THREE from 'three'

/** Handles the brain grabs to drive the walk cycle, pecks, and idle sway. */
export interface HenParts {
  root: THREE.Group
  bodyPivot: THREE.Group
  neckPivot: THREE.Group
  headPivot: THREE.Group
  tailPivot: THREE.Group
  leftLegPivot: THREE.Group
  rightLegPivot: THREE.Group
  /** Base Y of the body when both legs are planted; brain adds walk bob. */
  bodyRestY: number
}

const BODY_RADIUS = 0.13
const LEG_LENGTH = 0.13
const BODY_REST_Y = LEG_LENGTH + BODY_RADIUS * 0.85

// Shared geometries: build once at module load, both hens reference them.
const G = {
  body: new THREE.SphereGeometry(BODY_RADIUS, 16, 12),
  wing: new THREE.BoxGeometry(0.04, 0.05, 0.11),
  tailFeather: new THREE.BoxGeometry(0.09, 0.008, 0.06),
  neck: new THREE.CylinderGeometry(0.032, 0.048, 0.10, 10),
  head: new THREE.SphereGeometry(0.055, 12, 10),
  beak: new THREE.ConeGeometry(0.018, 0.048, 8),
  combBump: new THREE.SphereGeometry(0.018, 8, 6),
  wattle: new THREE.SphereGeometry(0.013, 8, 6),
  eye: new THREE.SphereGeometry(0.007, 6, 5),
  legBone: new THREE.CylinderGeometry(0.011, 0.011, LEG_LENGTH, 8),
  toe: new THREE.BoxGeometry(0.008, 0.006, 0.032),
} as const

const EYE_MAT = new THREE.MeshLambertMaterial({ color: 0x111111 })
const COMB_MAT = new THREE.MeshLambertMaterial({ color: 0xc63a2a })
const BEAK_MAT = new THREE.MeshLambertMaterial({ color: 0xe89838 })
const LEG_MAT = new THREE.MeshLambertMaterial({ color: 0xd9a25a })

/** Build one hen. `scale` is a small uniform tweak (~0.95 or 1.05). */
export function createHenMesh(bodyColor: number, accentColor: number, scale: number): HenParts {
  const bodyMat = new THREE.MeshLambertMaterial({ color: bodyColor })
  const accentMat = new THREE.MeshLambertMaterial({ color: accentColor })

  const root = new THREE.Group()
  root.scale.setScalar(scale)

  const bodyPivot = new THREE.Group()
  bodyPivot.position.y = BODY_REST_Y
  root.add(bodyPivot)

  const body = new THREE.Mesh(G.body, bodyMat)
  body.scale.set(0.85, 0.95, 1.25) // plumper front-to-back
  body.castShadow = true
  bodyPivot.add(body)

  // Wing hints on each flank, accent-colored, tilted along body curve.
  const leftWing = new THREE.Mesh(G.wing, accentMat)
  leftWing.position.set(-BODY_RADIUS * 0.9, 0.02, 0.0)
  leftWing.rotation.z = 0.15
  leftWing.castShadow = true
  bodyPivot.add(leftWing)
  const rightWing = new THREE.Mesh(G.wing, accentMat)
  rightWing.position.set(BODY_RADIUS * 0.9, 0.02, 0.0)
  rightWing.rotation.z = -0.15
  rightWing.castShadow = true
  bodyPivot.add(rightWing)

  // Tail: 3 feathers fanning up and back from the hen's rear (-Z side).
  const tailPivot = new THREE.Group()
  tailPivot.position.set(0, 0.06, -BODY_RADIUS * 1.15)
  tailPivot.rotation.x = -0.9 // tilt fan up
  bodyPivot.add(tailPivot)
  for (let i = -1; i <= 1; i++) {
    const feather = new THREE.Mesh(G.tailFeather, i === 0 ? accentMat : bodyMat)
    feather.position.set(i * 0.028, 0, -0.03)
    feather.rotation.y = i * 0.25
    feather.rotation.z = i * 0.12
    feather.castShadow = true
    tailPivot.add(feather)
  }

  // Neck: hinges at the body top-front, angles up so head sits above shoulders.
  const neckPivot = new THREE.Group()
  neckPivot.position.set(0, BODY_RADIUS * 0.55, BODY_RADIUS * 0.85)
  neckPivot.rotation.x = -0.35 // upright rest pose
  bodyPivot.add(neckPivot)

  const neck = new THREE.Mesh(G.neck, bodyMat)
  neck.position.y = 0.05
  neck.castShadow = true
  neckPivot.add(neck)

  // Head sits at the end of the neck; its own pivot allows small yaw looks.
  const headPivot = new THREE.Group()
  headPivot.position.set(0, 0.11, 0.01)
  neckPivot.add(headPivot)

  const head = new THREE.Mesh(G.head, bodyMat)
  head.castShadow = true
  headPivot.add(head)

  // Beak points +Z, cone default is +Y so rotate 90° forward.
  const beak = new THREE.Mesh(G.beak, BEAK_MAT)
  beak.position.set(0, -0.005, 0.055)
  beak.rotation.x = Math.PI / 2
  headPivot.add(beak)

  // Comb: three bumps along the crown, sized-down toward the rear.
  const combSizes = [1.0, 0.9, 0.7]
  combSizes.forEach((s, i) => {
    const bump = new THREE.Mesh(G.combBump, COMB_MAT)
    bump.position.set(0, 0.05, 0.02 - i * 0.018)
    bump.scale.setScalar(s)
    bump.castShadow = true
    headPivot.add(bump)
  })

  const wattle = new THREE.Mesh(G.wattle, COMB_MAT)
  wattle.position.set(0, -0.03, 0.035)
  wattle.castShadow = true
  headPivot.add(wattle)

  const leftEye = new THREE.Mesh(G.eye, EYE_MAT)
  leftEye.position.set(-0.028, 0.012, 0.038)
  headPivot.add(leftEye)
  const rightEye = new THREE.Mesh(G.eye, EYE_MAT)
  rightEye.position.set(0.028, 0.012, 0.038)
  headPivot.add(rightEye)

  // Legs: pivots at the hip so a rotation on X sweeps the whole leg + foot.
  const leftLegPivot = makeLegPivot(-0.045)
  const rightLegPivot = makeLegPivot(0.045)
  root.add(leftLegPivot, rightLegPivot)

  return {
    root,
    bodyPivot,
    neckPivot,
    headPivot,
    tailPivot,
    leftLegPivot,
    rightLegPivot,
    bodyRestY: BODY_REST_Y,
  }
}

/** One leg + foot, hinged at the hip. Hip sits exactly LEG_LENGTH above the
 *  ground so planted feet land at y=0 (the body bottom hides the hip joint). */
function makeLegPivot(hipX: number): THREE.Group {
  const pivot = new THREE.Group()
  pivot.position.set(hipX, LEG_LENGTH, -0.01)

  const bone = new THREE.Mesh(G.legBone, LEG_MAT)
  bone.position.y = -LEG_LENGTH / 2
  bone.castShadow = true
  pivot.add(bone)

  // Three toes fanning forward from the ankle.
  const toeAngles = [-0.4, 0.0, 0.4]
  toeAngles.forEach((angle) => {
    const toe = new THREE.Mesh(G.toe, LEG_MAT)
    toe.position.set(Math.sin(angle) * 0.015, -LEG_LENGTH + 0.003, Math.cos(angle) * 0.018)
    toe.rotation.y = angle
    toe.castShadow = true
    pivot.add(toe)
  })

  return pivot
}
