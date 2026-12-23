import RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import { PHYSICS } from '../data/physics';

export type Rapier = typeof RAPIER;

/** A dynamic body and the mesh that displays it. */
export interface BodyLink {
  body: RAPIER.RigidBody;
  object: THREE.Object3D;
}

/** Owns the Rapier world and keeps dynamic meshes in sync with their bodies. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  private links: BodyLink[] = [];
  /** Pairs of bodies that do not collide together for now ("handle|handle", both ways). */
  private readonly ignored = new Set<string>();
  private readonly events: RAPIER.EventQueue;
  /** Called from inside the engine: it must only read our own data. */
  private readonly hooks: RAPIER.PhysicsHooks = {
    filterContactPair: (_c1, _c2, b1, b2) => (this.ignored.has(`${b1}|${b2}`) ? null : RAPIER.SolverFlags.COMPUTE_IMPULSE),
    filterIntersectionPair: () => true,
  };

  private constructor(readonly rapier: Rapier) {
    this.world = new rapier.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = PHYSICS.fixedDt;
    this.world.numSolverIterations = PHYSICS.solverIterations;
    this.events = new rapier.EventQueue(true);
  }

  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld(RAPIER);
  }

  step(): void {
    this.world.step(this.events, this.hooks);
  }

  /** Two bodies stop (or resume) colliding with each other, and only with each other. */
  ignorePair(a: RAPIER.RigidBody, b: RAPIER.RigidBody, on: boolean): void {
    for (const k of [`${a.handle}|${b.handle}`, `${b.handle}|${a.handle}`]) {
      if (on) this.ignored.add(k);
      else this.ignored.delete(k);
    }
    if (!on) return;
    for (let i = 0; i < a.numColliders(); i++) a.collider(i).setActiveHooks(this.rapier.ActiveHooks.FILTER_CONTACT_PAIRS);
  }

  /** Registers a dynamic body so its mesh follows it. */
  link(body: RAPIER.RigidBody, object: THREE.Object3D): BodyLink {
    const l = { body, object };
    this.links.push(l);
    return l;
  }

  unlink(link: BodyLink): void {
    const i = this.links.indexOf(link);
    if (i >= 0) this.links.splice(i, 1);
  }

  /** Copies body transforms onto meshes. Sleeping bodies are skipped. */
  syncMeshes(): void {
    for (const { body, object } of this.links) {
      if (body.isSleeping()) continue;
      const t = body.translation();
      const r = body.rotation();
      object.position.set(t.x, t.y, t.z);
      object.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  get dynamicCount(): number {
    return this.links.length;
  }

  get activeCount(): number {
    let n = 0;
    for (const l of this.links) if (!l.body.isSleeping()) n++;
    return n;
  }
}
