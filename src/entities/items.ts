import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld, BodyLink } from '../physics/physicsWorld';
import { ITEMS, type ItemDef, type ItemId, type ItemPart, type PartShape } from '../data/items';
import { MATERIALS } from '../data/materials';
import { SPAWN } from '../data/carry';
import { PHYSICS } from '../data/physics';
import { ITEM_GROUPS } from '../physics/groups';
import { boxGeo, scaleUV, surface, type SurfaceKind } from '../render/textures';
import type { LooseItem } from '../state/gameState';

/** A physical item in the world. */
export interface Item {
  /** Unique instance id (stable for the session; used by commands). */
  id: number;
  def: ItemDef;
  body: RAPIER.RigidBody;
  object: THREE.Object3D;
  link: BodyLink;
}

interface Template {
  object: THREE.Group;
  colliders: { shape: PartShape; pos: THREE.Vector3; rot: THREE.Quaternion; volume: number }[];
  totalVolume: number;
}

const DEG = Math.PI / 180;

/** Spawns and tracks items. Meshes and colliders are built from the primitive parts in `data/items.ts`. */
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

    const object = tpl.object.clone();
    object.position.set(pos.x, pos.y, pos.z);
    object.quaternion.copy(rot);
    this.scene.add(object);

    const item: Item = { id: this.nextId++, def, body, object, link: this.physics.link(body, object) };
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

  /** A copy of an item's model alone, not in the world (display case, pictures). */
  model(id: ItemId): THREE.Object3D {
    return this.template(ITEMS[id]).object.clone();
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
    const base = new THREE.Color(def.color ?? MATERIALS[def.material].color);
    const object = new THREE.Group();
    const colliders: Template['colliders'] = [];
    let totalVolume = 0;
    for (const part of def.visual ?? []) {
      const mesh = partMesh(part, base, def);
      mesh.position.set(...(part.pos ?? [0, 0, 0]));
      mesh.quaternion.setFromEuler(eulerDeg(part.rotDeg));
      mesh.castShadow = false;
      object.add(mesh);
    }
    for (const part of def.parts) {
      const pos = new THREE.Vector3(...(part.pos ?? [0, 0, 0]));
      const rot = new THREE.Quaternion().setFromEuler(eulerDeg(part.rotDeg));
      if (!part.hidden) {
        const mesh = partMesh(part, base, def);
        object.add(mesh);
        mesh.position.copy(pos);
        mesh.quaternion.copy(rot);
      }
      const volume = shapeVolume(part.shape);
      totalVolume += volume;
      colliders.push({ shape: part.shape, pos, rot, volume });
    }
    tpl = { object, colliders, totalVolume };
    this.templates.set(def.id, tpl);
    return tpl;
  }
}

function eulerDeg(r?: [number, number, number]): THREE.Euler {
  return r ? new THREE.Euler(r[0] * DEG, r[1] * DEG, r[2] * DEG) : new THREE.Euler();
}

/** Texture of an item: worn paint for steel, fine grain for bare metals, and per-item for waste. */
function itemSurface(def: ItemDef): SurfaceKind {
  if (def.id === 'tire') return 'rubber';
  if (def.id === 'plank') return 'wood';
  return MATERIALS[def.material].finish.worn ? 'paint' : 'grain';
}

function partMesh(part: ItemPart, base: THREE.Color, def: ItemDef): THREE.Mesh {
  const color = (part.color !== undefined ? new THREE.Color(part.color) : base.clone()).multiplyScalar(part.shade ?? 1);
  const hex = color.getHex();
  const s = part.shape;
  let geo: THREE.BufferGeometry;
  let doubleSide = false;
  switch (s.kind) {
    case 'box':
      geo = boxGeo(s.w, s.h, s.d);
      break;
    case 'cylinder':
      geo = scaleUV(new THREE.CylinderGeometry(s.r, s.r, s.h, Math.max(20, (s.segments ?? 10) * 2), 1, s.open ?? false), 2 * Math.PI * s.r, s.h);
      doubleSide = s.open ?? false;
      break;
    case 'torus':
      geo = scaleUV(new THREE.TorusGeometry(s.r, s.tube, 10, 32), 2 * Math.PI * s.r, 2 * Math.PI * s.tube).rotateX(Math.PI / 2);
      break;
    case 'blob':
      geo = lumpy(new THREE.IcosahedronGeometry(1, 2)).scale(s.rx, s.ry, s.rz);
      break;
  }
  const mesh = new THREE.Mesh(geo, partMaterial(part, def, hex, doubleSide));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Material of a part: its own look if it has one, otherwise the item's material finish. */
function partMaterial(part: ItemPart, def: ItemDef, hex: number, doubleSide: boolean): THREE.Material {
  switch (part.look) {
    case 'rubber': return surface('rubber', { color: part.color ?? 0xffffff, doubleSide });
    case 'wood': return surface('wood', { color: hex, roughness: 0.8, doubleSide });
    case 'fabric': return surface('fabric', { color: hex, doubleSide });
    case 'plastic': return surface('plastic', { color: hex, roughness: 0.45, doubleSide });
    case 'cardboard': return surface('cardboard', { color: hex, doubleSide });
    case 'dark': return surface('paint', { color: 0x2a2c30, roughness: 0.6, metalness: 0.2, doubleSide });
  }
  const f = MATERIALS[def.material].finish;
  const bag = def.id === 'trashBag' || part.shape.kind === 'blob';
  return surface(itemSurface(def), {
    color: hex, doubleSide,
    roughness: bag ? 0.35 : def.color !== undefined ? 0.85 : f.roughness,
    metalness: def.color !== undefined || bag ? 0 : f.metalness,
  });
}

/** Folds and bumps on a sphere (bags). */
function lumpy(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + 0.08 * Math.sin(v.x * 7) * Math.sin(v.y * 6 + v.z * 5) + 0.05 * Math.sin(v.z * 11 + v.x * 3);
    pos.setXYZ(i, v.x * n, v.y * n, v.z * n);
  }
  g.computeVertexNormals();
  return g;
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

/** Approximate volume of the collider, used to split the item's mass between its parts. */
export function shapeVolume(s: PartShape): number {
  switch (s.kind) {
    case 'box': return s.w * s.h * s.d;
    case 'cylinder': return Math.PI * s.r * s.r * s.h;
    case 'torus': return 2 * Math.PI * Math.PI * s.r * s.tube * s.tube;
    case 'blob': return (4 / 3) * Math.PI * s.rx * s.ry * s.rz;
  }
}
