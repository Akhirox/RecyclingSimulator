import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxGeo, planarUV, scaleUV, surface, type SurfaceKind } from './textures';

/**
 * Builds static decor out of colored primitives, merged into one mesh per surface: the colors are in the vertices,
 * so a whole building costs one or two draw calls. Parts are placed in the current frame (see `at`).
 */
const materials = new Map<string, THREE.MeshStandardMaterial>();

function vertexColored(kind: SurfaceKind, metalness?: number): THREE.MeshStandardMaterial {
  const key = `${kind}|${metalness ?? ''}`;
  let m = materials.get(key);
  if (!m) {
    m = surface(kind, { metalness }).clone();
    m.vertexColors = true;
    materials.set(key, m);
  }
  return m;
}

export class Kit {
  private readonly parts = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private frame = new THREE.Matrix4();

  /** `foot`: darken what is near the ground. */
  constructor(private readonly foot = true) {}

  /** Runs `fn` with the parts placed relative to (x, y, z), turned by `ry` around Y. */
  at(x: number, y: number, z: number, ry: number, fn: () => void): void {
    const old = this.frame;
    this.frame = old.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
    fn();
    this.frame = old;
  }

  /**
   * Adds a geometry (UVs in meters). `foot` darkens the vertices near the ground, as if dirty and occluded.
   */
  geo(kind: SurfaceKind | THREE.Material, color: number, g: THREE.BufferGeometry, m?: THREE.Matrix4, foot = true): void {
    const mat = kind instanceof THREE.Material ? kind : vertexColored(kind);
    const geo = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    geo.clearGroups();
    geo.applyMatrix4(m ? this.frame.clone().multiply(m) : this.frame);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Color(color), col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = foot && this.foot ? 0.68 + 0.32 * Math.min(1, Math.max(0, pos.getY(i) / 0.8)) : 1;
      col[i * 3] = c.r * k;
      col[i * 3 + 1] = c.g * k;
      col[i * 3 + 2] = c.b * k;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let p = this.parts.get(mat.uuid);
    if (!p) this.parts.set(mat.uuid, (p = { mat, geos: [] }));
    p.geos.push(geo);
  }

  private pose(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
  }

  /** Box centered on (x, y, z). */
  box(kind: SurfaceKind, color: number, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rx = 0, rz = 0): void {
    this.geo(kind, color, boxGeo(w, h, d), this.pose(x, y, z, rx, ry, rz));
  }

  /** Vertical cylinder (or cone) centered on (x, y, z). */
  cyl(kind: SurfaceKind, color: number, x: number, y: number, z: number, r0: number, r1: number, h: number, sides = 16, rx = 0, ry = 0, rz = 0): void {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides);
    this.geo(kind, color, scaleUV(g, 2 * Math.PI * Math.max(r0, r1), h), this.pose(x, y, z, rx, ry, rz));
  }

  /** Bar of square section `t` from a to b. */
  bar(kind: SurfaceKind, color: number, a: readonly [number, number, number], b: readonly [number, number, number], t: number, t2 = t): void {
    const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va), len = d.length();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    m.setPosition(va.addScaledVector(d, 0.5));
    this.geo(kind, color, boxGeo(t, len, t2), m);
  }

  /** Prism: a polygon in the XY plane extruded along Z by `depth`, centered on z. */
  prism(kind: SurfaceKind, color: number, pts: readonly (readonly [number, number])[], x: number, y: number, z: number, depth: number, ry = 0): void {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))), { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    this.geo(kind, color, g, this.pose(x, y, z, 0, ry));
  }

  /** Flat panel facing +Z before rotation, with 0..1 UVs (for a painted material). */
  panel(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, ry = 0, rx = 0): void {
    this.geo(mat, 0xffffff, new THREE.PlaneGeometry(w, h), this.pose(x, y, z, rx, ry), false);
  }

  /** Lump of earth or scrap: a dome with an uneven surface. */
  mound(kind: SurfaceKind, color: number, x: number, z: number, r: number, h: number, bump: number, seed: number): void {
    const g = new THREE.SphereGeometry(1, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const a = Math.atan2(pz, px);
      const k = 1 + bump * (Math.sin(a * 3 + seed) * 0.5 + Math.sin(a * 7 + seed * 2 + py * 5) * 0.5);
      pos.setXYZ(i, px * r * k, Math.pow(py, 1.35) * h * k, pz * r * k);
    }
    planarUV(g);
    g.computeVertexNormals();
    this.geo(kind, color, g, this.pose(x, 0, z));
  }

  /** Adds the merged meshes to `root`. */
  build(root: THREE.Object3D, cast: boolean): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const { mat, geos } of this.parts.values()) {
      const merged = mergeGeometries(geos);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

/** Material painted on a canvas of w × h pixels. */
export function paintedMaterial(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, opts: { transparent?: boolean; roughness?: number } = {}): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: opts.roughness ?? 0.7, alphaTest: opts.transparent ? 0.5 : 0, side: opts.transparent ? THREE.DoubleSide : THREE.FrontSide });
}

/** The three chasing arrows, drawn in a circle of radius r. */
export function drawRecycleMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = r * 0.3;
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, -0.35, 1.02);
    ctx.stroke();
    // Arrow head at the end of the arc.
    ctx.save();
    ctx.rotate(1.02);
    ctx.translate(r * 0.68, 0);
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, 0);
    ctx.lineTo(r * 0.32, 0);
    ctx.lineTo(0, r * 0.42);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
