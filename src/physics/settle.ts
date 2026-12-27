import type RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../data/physics';

/**
 * A round item creeping for a while is stopped, so that the engine puts it to sleep by itself. Never call `sleep()` on
 * a body: Rapier then loses it, it can't be aimed at any more and sometimes never moves again.
 * `slowS`: how long it has been creeping (s). Returns the new value.
 */
export function settleRound(body: RAPIER.RigidBody, slowS: number, dt: number): number {
  const S = PHYSICS.settle, v = body.linvel(), w = body.angvel();
  if (Math.hypot(v.x, v.y, v.z) >= S.speed || Math.hypot(w.x, w.y, w.z) >= S.spin) return 0;
  if (slowS + dt > S.afterS) {
    body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    body.setAngvel({ x: 0, y: 0, z: 0 }, false);
  }
  return slowS + dt;
}
