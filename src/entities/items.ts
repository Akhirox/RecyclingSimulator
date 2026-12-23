import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, BodyLink } from '../physics/physicsWorld';
import { ITEMS, type ItemDef, type ItemId, type PartShape } from '../data/items';
import { SPAWN } from '../data/carry';
import { PHYSICS } from '../data/physics';
import { ITEM_GROUPS } from '../physics/groups';
import { itemGeometry, itemMesh, itemVariants } from './itemModels';
import type { LooseItem } from '../state/gameState';

/** A physical item in the world. */
export interface Item {
  /** Unique instance id (stable for the session; used by commands). */
  id: number;
  def: ItemDef;
  body: RAPIER.RigidBody;
  object: THREE.Object3D;
  link: BodyLink;
  /** How long it has been barely moving (s): see PHYSICS.settle. */
  slowS?: number;
}

interface Template {
  colliders: { shape: PartShape; pos: THREE.Vector3; rot: THREE.Quaternion; volume: number }[];
  totalVolume: number;
  /** Radius of a sphere around the whole item. */
  radius: number;
}

const DEG = Math.PI / 180;
const _at = new THREE.Vector3(), _t = new THREE.Vector3();
const _rot = new THREE.Quaternion(), _q = new THREE.Quaternion();

/** Spawns and tracks items. Colliders come from the parts in `data/items.ts`, meshes from `itemModels.ts`. */
export class ItemManager {
  private readonly templates = new Map<ItemId, Template>();
  private readonly byCollider = new Map<number, Item>();
  private readonly items = new Map<number, Item>();
  private nextId = 1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
  ) {}

  spawn(defId: ItemId, pos: { x: number; y: number; z: number }, rotation?: THREE.Quaternion): Item {
    const def = ITEMS[defId];
    const tpl = this.template(def);
    const R = this.physics.rapier;
    const rot = rotation ?? new THREE.Quaternion();

    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
        .setLinearDamping(SPAWN.linearDamping)
        .setAngularDamping(def.angularDamping ?? SPAWN.angularDamping)
        .setCcdEnabled(def.ccd ?? false),
    );

    const id = this.nextId++;
    const object = new THREE.Group();
    object.add(itemMesh(defId, id % itemVariants(defId)));
    object.position.set(pos.x, pos.y, pos.z);
    object.quaternion.copy(rot);
    this.scene.add(object);

    const item: Item = { id, def, body, object, link: this.physics.link(body, object) };
    object.userData.itemId = item.id;

    for (const c of tpl.colliders) {
      const desc = colliderDesc(R, c.shape)
        .setTranslation(c.pos.x, c.pos.y, c.pos.z)
        .setRotation({ x: c.rot.x, y: c.rot.y, z: c.rot.z, w: c.rot.w })
        .setMass((def.massKg * c.volume) / tpl.totalVolume)
        .setFriction(SPAWN.friction)
        .setRestitution(SPAWN.restitution)
        .setContactSkin(PHYSICS.contactSkin)
        .setCollisionGroups(ITEM_GROUPS);
      const col = this.physics.world.createCollider(desc, body);
      this.byCollider.set(col.handle, item);
    }
    this.items.set(item.id, item);
    return item;
  }

  /** Whether an item put there would be inside another one. */
  overlaps(defId: ItemId, pos: { x: number; y: number; z: number }, rot: THREE.Quaternion): boolean {
    const R = this.physics.rapier, tpl = this.template(ITEMS[defId]);
    const mine = tpl.colliders.map((c) => ({
      shape: colliderDesc(R, c.shape).shape,
      p: c.pos.clone().applyQuaternion(rot).add(_at.set(pos.x, pos.y, pos.z)),
      q: rot.clone().multiply(c.rot),
    }));
    for (const it of this.items.values()) {
      const t = it.body.translation(), reach = tpl.radius + this.template(it.def).radius;
      if ((t.x - pos.x) ** 2 + (t.y - pos.y) ** 2 + (t.z - pos.z) ** 2 > reach * reach) continue;
      const o = it.body.rotation();
      _rot.set(o.x, o.y, o.z, o.w);
      for (const c of this.template(it.def).colliders) {
        const p = _at.copy(c.pos).applyQuaternion(_rot).add(_t.set(t.x, t.y, t.z));
        const q = _q.copy(_rot).multiply(c.rot);
        const shape = colliderDesc(R, c.shape).shape;
        if (mine.some((m) => m.shape.intersectsShape(m.p, m.q, shape, p, q))) return true;
      }
    }
    return false;
  }

  /** Whether an item put there would be inside another one, or inside anything fixed (ground, walls, bins). */
  blocked(defId: ItemId, pos: { x: number; y: number; z: number }, rot: THREE.Quaternion): boolean {
    const R = this.physics.rapier;
    for (const c of this.template(ITEMS[defId]).colliders) {
      const p = _at.copy(c.pos).applyQuaternion(rot).add(_t.set(pos.x, pos.y, pos.z));
      if (this.physics.world.intersectionWithShape(p, _q.copy(rot).multiply(c.rot), colliderDesc(R, c.shape).shape, R.QueryFilterFlags.EXCLUDE_DYNAMIC, ITEM_GROUPS)) return true;
    }
    return this.overlaps(defId, pos, rot);
  }

  /** Whether something fixed (ground, wall, bin, machine) stands between two points. */
  wallBetween(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    const R = this.physics.rapier, d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    return !!this.physics.world.castRay(new R.Ray(a, d), 1, false, R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC, ITEM_GROUPS);
  }

  /** Shows a composite item cracked (1) or nearly broken (2). */
  setDamage(item: Item, damage: number): void {
    (item.object.children[0] as THREE.Mesh).geometry = itemGeometry(item.def.id, item.id % itemVariants(item.def.id), damage);
  }

  /** A copy of an item's model alone, not in the world (display case, pictures). */
  model(id: ItemId): THREE.Object3D {
    return itemMesh(id, 0);
  }

  despawn(item: Item): void {
    for (let i = 0; i < item.body.numColliders(); i++) this.byCollider.delete(item.body.collider(i).handle);
    this.physics.unlink(item.link);
    this.physics.world.removeRigidBody(item.body);
    this.scene.remove(item.object);
    this.items.delete(item.id);
  }

  /** Snapshot of all items, for the save (GDD § 3: unsorted items stay for the next day). */
  snapshot(): LooseItem[] {
    return [...this.items.values()].map((it) => {
      const t = it.body.translation(), r = it.body.rotation();
      return { def: it.def.id, p: [t.x, t.y, t.z], q: [r.x, r.y, r.z, r.w] };
    });
  }

  restore(list: LooseItem[]): void {
    for (const l of list) {
      if (!(l.def in ITEMS)) continue;
      this.spawn(l.def as ItemId, { x: l.p[0], y: l.p[1], z: l.p[2] }, new THREE.Quaternion(...l.q));
    }
  }

  clear(): void {
    for (const it of [...this.items.values()]) this.despawn(it);
  }

  fromCollider(handle: number): Item | undefined {
    return this.byCollider.get(handle);
  }

  get(id: number): Item | undefined {
    return this.items.get(id);
  }

  all(): IterableIterator<Item> {
    return this.items.values();
  }

  get count(): number {
    return this.items.size;
  }

  private template(def: ItemDef): Template {
    let tpl = this.templates.get(def.id);
    if (tpl) return tpl;
    const colliders: Template['colliders'] = [];
    let totalVolume = 0;
    for (const part of def.parts) {
      const volume = shapeVolume(part.shape);
      totalVolume += volume;
      colliders.push({
        shape: part.shape, volume,
        pos: new THREE.Vector3(...(part.pos ?? [0, 0, 0])),
        rot: new THREE.Quaternion().setFromEuler(eulerDeg(part.rotDeg)),
      });
    }
    tpl = { colliders, totalVolume, radius: Math.max(...colliders.map((c) => c.pos.length() + shapeRadius(c.shape))) };
    this.templates.set(def.id, tpl);
    return tpl;
  }
}

function eulerDeg(r?: [number, number, number]): THREE.Euler {
  return r ? new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG) : new THREE.Euler();
}

function colliderDesc(R: typeof RAPIER, s: PartShape): RAPIER.ColliderDesc {
  switch (s.kind) {
    case 'box': {
      const t = PHYSICS.minColliderThickness / 2;
      return R.ColliderDesc.cuboid(Math.max(s.w / 2, t), Math.max(s.h / 2, t), Math.max(s.d / 2, t));
    }
    case 'cylinder': return R.ColliderDesc.cylinder(s.h / 2, s.r);
    case 'torus': return R.ColliderDesc.cylinder(s.tube, s.r + s.tube);
    case 'blob': return R.ColliderDesc.cuboid(s.rx * 0.85, s.ry * 0.85, s.rz * 0.85);
  }
}

function shapeRadius(s: PartShape): number {
  switch (s.kind) {
    case 'box': return Math.hypot(s.w, s.h, s.d) / 2;
    case 'cylinder': return Math.hypot(s.r, s.h / 2);
    case 'torus': return Math.hypot(s.r + s.tube, s.tube);
    case 'blob': return Math.hypot(s.rx, s.ry, s.rz);
  }
}

/** Approximate volume of the collider, used to split the item's mass between its parts. */
export function shapeVolume(s: PartShape): number {
  switch (s.kind) {
    case 'box': return s.w * s.h * s.d;
    case 'cylinder': return Math.PI * s.r * s.r * s.h;
    case 'torus': return 2 * Math.PI * Math.PI * s.r * s.tube * s.tube;
    case 'blob': return (4 / 3) * Math.PI * s.rx * s.ry * s.rz;
  }
}
