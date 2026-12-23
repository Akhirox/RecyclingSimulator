import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { ItemManager } from './items';
import type { GameState } from '../state/gameState';
import { ITEMS, type ItemId } from '../data/items';
import { FINDS, RARITIES } from '../data/finds';
import { SHOWCASE } from '../data/showcase';
import { ScaleDisplay } from './scaleDisplay';
import { surface } from '../render/textures';
import { fr } from '../i18n/fr';

const _box = new THREE.Box3(), _size = new THREE.Vector3(), _center = new THREE.Vector3();

/** The display case by the office (GDD § 5.5): one lit compartment per rare find, filled as they are found. */
export class Showcase {
  private readonly group = new THREE.Group();
  private readonly shown = new Map<string, THREE.Object3D>();
  private readonly bases = new Map<string, THREE.MeshBasicMaterial>();
  private readonly pictures = new Map<string, string>();
  private readonly sign: ScaleDisplay;

  constructor(scene: THREE.Scene, physics: PhysicsWorld, private readonly items: ItemManager) {
    const S = SHOWCASE;
    const W = S.cols * S.cellW, H = S.rows * S.cellH, y0 = S.bottom;
    this.group.position.set(S.x, 0, S.z);
    this.group.rotation.y = S.yaw;
    const wood = surface('wood', { color: 0x9a6a3c, roughness: 0.7 }), dark = surface('paint', { color: 0x2c3a46, roughness: 0.6, metalness: 0.1 });
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    const t = S.board;
    // Plinth, back, sides, shelves, cornice. Local +Z faces the visitor.
    add(W + 0.3, y0, S.depth + 0.12, 0, y0 / 2, 0, dark);
    add(W + 2 * t, H + t, t, 0, y0 + H / 2, -S.depth / 2, dark);
    for (let c = 0; c <= S.cols; c++) add(t, H, S.depth, -W / 2 + c * S.cellW, y0 + H / 2, 0, wood);
    for (let r = 0; r <= S.rows; r++) add(W + 2 * t, t, S.depth + 0.04, 0, y0 + r * S.cellH, 0, wood);
    add(W + 0.4, 0.14, S.depth + 0.3, 0, y0 + H + 0.09, 0.04, dark);
    this.sign = new ScaleDisplay(W * 0.8, 0.34, '#ffc93c');
    this.sign.mesh.position.set(0, y0 + H + 0.36, 0.1);
    this.group.add(this.sign.mesh);
    // A colored light strip under each find: grey until found.
    FINDS.forEach((f, i) => {
      const p = this.cell(i);
      const m = new THREE.MeshBasicMaterial({ color: 0x39424a });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(S.cellW - t - 0.04, 0.02, 0.03), m);
      strip.position.set(p.x, p.y + 0.012, S.depth / 2 - 0.03);
      this.group.add(strip);
      this.bases.set(f.id, m);
    });
    scene.add(this.group);
    const R = physics.rapier;
    const body = physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(S.x, (y0 + H) / 2, S.z)
      .setRotation({ x: 0, y: Math.sin(S.yaw / 2), z: 0, w: Math.cos(S.yaw / 2) }));
    physics.world.createCollider(R.ColliderDesc.cuboid(W / 2 + 0.15, (y0 + H) / 2, S.depth / 2 + 0.08), body);
  }

  /** Floor center of a compartment, best rarities at eye level on top. */
  private cell(i: number): THREE.Vector3 {
    const S = SHOWCASE;
    const c = i % S.cols, r = Math.floor(i / S.cols);
    return new THREE.Vector3((c - (S.cols - 1) / 2) * S.cellW, S.bottom + r * S.cellH + S.board / 2, 0);
  }

  sync(state: GameState): void {
    let n = 0;
    FINDS.forEach((f, i) => {
      const owned = (state.finds.owned[f.id] ?? 0) > 0;
      if (owned) n++;
      this.bases.get(f.id)!.color.setHex(owned ? RARITIES[f.rarity].color : 0x39424a);
      const has = this.shown.get(f.id);
      if (!owned && has) {
        this.group.remove(has);
        this.shown.delete(f.id);
      } else if (owned && !has) {
        const o = this.model(f.id, SHOWCASE.cellW * 0.74, SHOWCASE.cellH * 0.8);
        if (!o) return;
        o.position.add(this.cell(i));
        this.group.add(o);
        this.shown.set(f.id, o);
      }
    });
    this.sign.draw([{ text: `${fr.finds.sign}  ${n} / ${FINDS.length}`, size: 46, bold: true, color: '#ffd257' }]);
  }

  /** The find's model, scaled to fit and standing on its base (origin at its foot). */
  private model(id: string, maxW: number, maxH: number): THREE.Object3D | null {
    const def = ITEMS[id as ItemId];
    if (!def) return null;
    const o = this.items.model(def.id);
    _box.setFromObject(o);
    _box.getSize(_size);
    _box.getCenter(_center);
    const k = Math.min(1, maxW / Math.max(_size.x, _size.z), maxH / _size.y);
    o.position.set(-_center.x, -_box.min.y, -_center.z);
    const g = new THREE.Group();
    g.add(o);
    g.scale.setScalar(k);
    return g;
  }

  /** A small picture of a find (rendered once), for the collection screen. */
  picture(id: string): string | null {
    const known = this.pictures.get(id);
    if (known) return known;
    const m = this.model(id, 1, 1);
    if (!m) return null;
    const url = renderPicture(m);
    this.pictures.set(id, url);
    return url;
  }
}

let studio: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;

function renderPicture(o: THREE.Object3D): string {
  if (!studio) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(160, 160);
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xfff1d8, 3.2);
    key.position.set(2, 3, 3);
    const rim = new THREE.DirectionalLight(0x9fc6ff, 2);
    rim.position.set(-3, 2, -2);
    scene.add(key, rim, new THREE.HemisphereLight(0xdfe9f5, 0x6a5a48, 1.8));
    studio = { r, scene, cam: new THREE.PerspectiveCamera(30, 1, 0.05, 20) };
  }
  const { r, scene, cam } = studio;
  o.updateMatrixWorld(true);
  _box.setFromObject(o);
  _box.getSize(_size);
  _box.getCenter(_center);
  const d = Math.max(_size.x, _size.y, _size.z) * 2.6;
  cam.position.set(_center.x + d * 0.45, _center.y + d * 0.3, _center.z + d * 0.85);
  cam.lookAt(_center);
  scene.add(o);
  r.render(scene, cam);
  scene.remove(o);
  return r.domElement.toDataURL();
}
