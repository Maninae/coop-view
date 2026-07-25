/** One hen's behavior: state machine, steering, animation.
 *
 *  A brain owns a HenParts (its rig) and mutates its transforms every frame.
 *  Nothing here allocates on the hot path: scratch vectors are reused and
 *  target selection happens only on state changes.
 */
import * as THREE from 'three'
import { CHICKEN_TURN_SPEED_RAD_S, CHICKEN_WALK_SPEED_M_S } from '../config'
import type { Vec2 } from '../types'
import type { HenParts } from './chicken-mesh'

type BehaviorState = 'wander' | 'peck' | 'scratch'

const NEIGHBOR_AVOID_RADIUS_M = 0.6
// Must exceed the coop's half-diagonal (~1.0m for the 1.6x1.2m A-frame) plus
// body clearance, since the keep-out is measured from the coop CENTER.
const COOP_KEEP_OUT_RADIUS_M = 1.35
const TARGET_REACHED_DIST_M = 0.35
const NECK_REST_PITCH = -0.35 // matches mesh rest pose
const WALK_STRIDE_M = 0.28

/** Runtime environment a brain reads to steer: yard poly, coop keep-out, peers. */
export interface HenWorld {
  yard: Vec2[]
  yardBounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  coop: Vec2
  peers: HenBrain[]
}

/** Precomputes the yard bounding box so target sampling can rejection-test cheaply. */
export function buildYardBounds(yard: Vec2[]) {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of yard) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
  }
  return { minX, maxX, minZ, maxZ }
}

/** Ray-cast point-in-polygon; yard is a small quad so the cost is trivial. */
export function isInsideYard(x: number, z: number, yard: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = yard.length - 1; i < yard.length; j = i++) {
    const xi = yard[i].x
    const zi = yard[i].z
    const xj = yard[j].x
    const zj = yard[j].z
    const crosses = zi > z !== zj > z
    if (crosses && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Rejection-sample a spot inside the yard and clear of the coop. Bounded loop. */
function pickYardTarget(world: HenWorld, out: THREE.Vector2, rng: () => number): void {
  const { minX, maxX, minZ, maxZ } = world.yardBounds
  const spanX = maxX - minX
  const spanZ = maxZ - minZ
  for (let i = 0; i < 40; i++) {
    const x = minX + rng() * spanX
    const z = minZ + rng() * spanZ
    if (!isInsideYard(x, z, world.yard)) continue
    const dx = x - world.coop.x
    const dz = z - world.coop.z
    if (dx * dx + dz * dz < COOP_KEEP_OUT_RADIUS_M * COOP_KEEP_OUT_RADIUS_M) continue
    out.set(x, z)
    return
  }
  // Fallback: yard centroid (never expected in this small quad).
  out.set((minX + maxX) * 0.5, (minZ + maxZ) * 0.5)
}

/** Deterministic-enough per-hen RNG so the two hens desynchronize but are stable. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

/** Wraps yaw error into (-π, π] so the turn-toward step picks the short way. */
function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/** Scratch vector reused every frame: no allocations in the hot path. */
const scratchTarget = new THREE.Vector2()

export class HenBrain {
  private state: BehaviorState = 'wander'
  private stateTimer = 0 // seconds remaining in current state
  private readonly target = new THREE.Vector2()
  private walkPhase: number
  private currentSpeed = 0 // m/s, drives leg cycle so feet don't skate
  private neckPitch = NECK_REST_PITCH
  private headYaw = 0
  private peckPhase = 0
  private pecksLeft = 0
  private scratchPhase = 0
  private readonly rng: () => number

  constructor(
    readonly parts: HenParts,
    seed: number,
    startPos: Vec2,
    private readonly world: HenWorld,
  ) {
    this.rng = makeRng(seed)
    this.parts.root.position.set(startPos.x, 0, startPos.z)
    this.parts.root.rotation.y = this.rng() * Math.PI * 2
    this.walkPhase = this.rng() * Math.PI * 2
    pickYardTarget(this.world, this.target, this.rng)
    this.enterWander()
  }

  /** World-space XZ position; peers read this for avoidance. */
  positionInto(out: THREE.Vector2): void {
    out.set(this.parts.root.position.x, this.parts.root.position.z)
  }

  update(deltaS: number): void {
    this.stateTimer -= deltaS
    switch (this.state) {
      case 'wander':
        this.updateWander(deltaS)
        break
      case 'peck':
        this.updatePeck(deltaS)
        break
      case 'scratch':
        this.updateScratch(deltaS)
        break
    }
    this.applyAnimation(deltaS)
  }

  private updateWander(deltaS: number): void {
    const pos = this.parts.root.position
    const dx = this.target.x - pos.x
    const dz = this.target.y - pos.z
    const distSq = dx * dx + dz * dz

    // Reached target or timer expired: pick next state.
    if (distSq < TARGET_REACHED_DIST_M * TARGET_REACHED_DIST_M || this.stateTimer <= 0) {
      const roll = this.rng()
      if (roll < 0.55) this.enterPeck()
      else if (roll < 0.7) this.enterScratch()
      else this.enterWander() // fresh wander target
      return
    }

    // Peer avoidance: nudge the immediate heading, not the long-term target.
    let steerX = dx
    let steerZ = dz
    for (const peer of this.world.peers) {
      if (peer === this) continue
      peer.positionInto(scratchTarget)
      const px = pos.x - scratchTarget.x
      const pz = pos.z - scratchTarget.y
      const pDistSq = px * px + pz * pz
      if (pDistSq > 0 && pDistSq < NEIGHBOR_AVOID_RADIUS_M * NEIGHBOR_AVOID_RADIUS_M) {
        const pushMag = (NEIGHBOR_AVOID_RADIUS_M - Math.sqrt(pDistSq)) * 2.0
        const invLen = 1 / Math.sqrt(pDistSq)
        steerX += px * invLen * pushMag
        steerZ += pz * invLen * pushMag
      }
    }

    // Turn toward the steering direction, capped by the max turn rate.
    const desiredYaw = Math.atan2(steerX, steerZ)
    const yawError = wrapAngle(desiredYaw - this.parts.root.rotation.y)
    const maxTurn = CHICKEN_TURN_SPEED_RAD_S * deltaS
    const yawStep = Math.max(-maxTurn, Math.min(maxTurn, yawError))
    this.parts.root.rotation.y += yawStep

    // Walk only when facing roughly the right way; ease speed by yaw alignment.
    const alignment = Math.max(0, Math.cos(yawError))
    this.currentSpeed = CHICKEN_WALK_SPEED_M_S * alignment
    const stepDist = this.currentSpeed * deltaS

    // Propose the next spot along current heading; back off if it exits the yard
    // or clips the coop, and re-aim toward a fresh interior point.
    const yaw = this.parts.root.rotation.y
    const nextX = pos.x + Math.sin(yaw) * stepDist
    const nextZ = pos.z + Math.cos(yaw) * stepDist
    const coopDx = nextX - this.world.coop.x
    const coopDz = nextZ - this.world.coop.z
    const coopClear = coopDx * coopDx + coopDz * coopDz >= COOP_KEEP_OUT_RADIUS_M * COOP_KEEP_OUT_RADIUS_M
    if (isInsideYard(nextX, nextZ, this.world.yard) && coopClear) {
      pos.x = nextX
      pos.z = nextZ
    } else {
      pickYardTarget(this.world, this.target, this.rng)
      this.currentSpeed = 0
    }
  }

  private updatePeck(deltaS: number): void {
    this.currentSpeed = 0
    // One peck lasts ~0.45s: neck dives, holds, lifts.
    const cyclePeriod = 0.45
    this.peckPhase += deltaS
    const t = this.peckPhase / cyclePeriod
    // Bell curve down, minimum at t=0.5.
    const dive = Math.sin(Math.min(1, t) * Math.PI)
    this.neckPitch = NECK_REST_PITCH + dive * 1.4
    if (this.peckPhase >= cyclePeriod) {
      this.peckPhase = 0
      this.pecksLeft -= 1
      if (this.pecksLeft <= 0 && this.stateTimer > 0 && this.rng() > 0.45) {
        this.pecksLeft = 1 // chain another peck
      }
      if (this.pecksLeft <= 0) {
        this.enterWander()
      }
    }
  }

  private updateScratch(deltaS: number): void {
    this.currentSpeed = 0
    this.scratchPhase += deltaS
    // Two rakes then a hop-settle; total ~1.4s driven by stateTimer.
    const rakeRate = 6.0
    const rake = Math.sin(this.scratchPhase * rakeRate)
    this.parts.rightLegPivot.rotation.x = rake * 0.7
    if (this.stateTimer <= 0) {
      this.parts.rightLegPivot.rotation.x = 0
      this.enterWander()
    }
  }

  private enterWander(): void {
    this.state = 'wander'
    this.stateTimer = 3 + this.rng() * 5
    pickYardTarget(this.world, this.target, this.rng)
  }

  private enterPeck(): void {
    this.state = 'peck'
    this.peckPhase = 0
    this.pecksLeft = 2 + Math.floor(this.rng() * 2)
    this.stateTimer = 4 // hard cap: no new peck chain starts once this expires
  }

  private enterScratch(): void {
    this.state = 'scratch'
    this.scratchPhase = 0
    this.stateTimer = 1.2 + this.rng() * 0.6
  }

  /** Every frame: leg cycle tied to real speed, head/tail sway, neck pose. */
  private applyAnimation(deltaS: number): void {
    // Leg cycle: advance by actual distance covered so feet plant at ground speed.
    const stridesPerMeter = 1 / WALK_STRIDE_M
    this.walkPhase += this.currentSpeed * stridesPerMeter * Math.PI * 2 * deltaS
    const legSwing = 0.55
    const walking = this.currentSpeed > 0.01
    if (walking) {
      this.parts.leftLegPivot.rotation.x = Math.sin(this.walkPhase) * legSwing
      this.parts.rightLegPivot.rotation.x = Math.sin(this.walkPhase + Math.PI) * legSwing
    } else if (this.state !== 'scratch') {
      // Ease back to standing when stopped.
      this.parts.leftLegPivot.rotation.x *= Math.max(0, 1 - deltaS * 6)
      this.parts.rightLegPivot.rotation.x *= Math.max(0, 1 - deltaS * 6)
    }

    // Body bob: small vertical rise on each footfall (|sin| at 2x leg freq).
    const bob = walking ? Math.abs(Math.sin(this.walkPhase)) * 0.015 : 0
    this.parts.bodyPivot.position.y = this.parts.bodyRestY + bob

    // Neck: pushed forward on walk beats, dives for peck.
    const bobLean = walking ? Math.sin(this.walkPhase * 2) * 0.08 : 0
    this.parts.neckPivot.rotation.x = this.neckPitch + bobLean

    // Ease neck pitch back to rest when not pecking.
    if (this.state !== 'peck') {
      this.neckPitch += (NECK_REST_PITCH - this.neckPitch) * Math.min(1, deltaS * 5)
    }

    // Idle head yaw: gentle look-around at low frequency, unique per hen phase.
    this.headYaw = Math.sin(this.walkPhase * 0.15 + this.parts.root.id) * 0.35
    this.parts.headPivot.rotation.y = this.headYaw

    // Tail sway: shallow left/right rock, always alive.
    this.parts.tailPivot.rotation.z = Math.sin(this.walkPhase * 0.5) * 0.12
  }
}
