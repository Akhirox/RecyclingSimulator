import * as THREE from 'three';
import type { PhysicsWorld } from './physicsWorld';
import { flatMaterial } from '../render/materials';
import { boxGeo, surface, type SurfaceKind } from '../render/textures';

export interface BoxSpec {
  /** Center position. */
  x: number; y: number; z: number;
  /** Full size. */
  w: number; h: number; d: number;
  color: number;
  rotY?: number;
  /** false = visual only, no collider. */
  collider?: boolean;
  castShadow?: boolean;
  friction?: number;
  /** Textured surface (tinted by color); UVs in meters. */
  surface?: SurfaceKind;
  /** Explicit material(s), overrides color and surface. */
  material?: THREE.Material | THREE.Material[];
}

/** Creates a static box: a mesh in the scene and a fixed collider in the physics world. */
export function addStaticBox(scene: THREE.Object3D, physics: PhysicsWorld, s: BoxSpec): THREE.Mesh {
  const mat = s.material ?? (s.surface ? surface(s.surface, { color: s.color }) : flatMaterial(s.color));
  const mesh = new THREE.Mesh(s.surface || s.material ? boxGeo(s.w, s.h, s.d) : new THREE.BoxGeometry(s.w, s.h, s.d), mat);
  mesh.position.set(s.x, s.y, s.z);
  if (s.rotY) mesh.rotation.y = s.rotY;
  mesh.castShadow = s.castShadow ?? true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  if (s.collider !== false) {
    const R = physics.rapier;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s.rotY ?? 0, 0));
    const desc = R.ColliderDesc.cuboid(s.w / 2, s.h / 2, s.d / 2)
      .setTranslation(s.x, s.y, s.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setFriction(s.friction ?? 0.8);
    physics.world.createCollider(desc);
  }
  return mesh;
}
