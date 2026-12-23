import * as THREE from 'three';
import { PAINTS, SCULPT, type Paint, type PaintId } from '../data/materials';
import { bevelBox, rng, rod, tube, type V3 } from './geometry';

/**
 * Sculpted models (GDD § 10). A model is one mesh made of many parts merged together: each vertex carries its paint
 * (color, roughness, metalness, light, wear) and one shared material draws them all. Wear, grime and grain come from the
 * shader, from the position on the model: no UVs, no texture per object.
 */

const DEG = Math.PI / 180;
export type Ink = PaintId | Paint;

/** A paint of the palette with another color or wear. */
export function tint(base: PaintId, color: number, o: Partial<Paint> = {}): Paint {
  return { ...PAINTS[base], color, ...o };
}
/** The same paint, darker (< 1) or lighter (> 1). */
export function shade(ink: Ink, k: number): Paint {
  const p: Paint = typeof ink === 'string' ? PAINTS[ink] : ink;
  return { ...p, color: new THREE.Color(p.color).multiplyScalar(k).getHex() };
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();

export class Sculpt {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private surf: number[] = [];
  private idx: number[] = [];
  private frame = new THREE.Matrix4();

  /** Adds a part: its paint, position, rotation (degrees, XYZ) and scale in the current frame. */
  add(geo: THREE.BufferGeometry, ink: Ink, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const p: Paint = typeof ink === 'string' ? PAINTS[ink] : ink;
    const s = typeof scale === 'number' ? _v.setScalar(scale).clone() : new THREE.Vector3(...scale);
    _m.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG)), s);
    _m.premultiply(this.frame);
    _nm.getNormalMatrix(_m);
    const P = geo.attributes.position as THREE.BufferAttribute, N = geo.attributes.normal as THREE.BufferAttribute;
    const base = this.pos.length / 3;
    _c.set(p.color);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m);
      _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      this.pos.push(_v.x, _v.y, _v.z);
      this.nor.push(_n.x, _n.y, _n.z);
      const k = 1 - SCULPT.underside * Math.max(0, -_n.y);
      this.col.push(_c.r * k, _c.g * k, _c.b * k);
      this.surf.push(p.rough, p.metal, p.glow ?? 0, p.wear ?? 0);
    }
    const flip = _m.determinant() < 0;
    const I = geo.index;
    const n = I ? I.count : P.count;
    const at3 = (i: number) => base + (I ? I.getX(i) : i);
    for (let i = 0; i < n; i += 3) {
      if (flip) this.idx.push(at3(i), at3(i + 2), at3(i + 1));
      else this.idx.push(at3(i), at3(i + 1), at3(i + 2));
    }
    return this;
  }

  /** A finished model, with its own paints, as one more part. */
  graft(geo: THREE.BufferGeometry, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale = 1): this {
    const base = this.pos.length / 3;
    this.add(geo, 'white', at, rot, scale);
    const C = geo.attributes.color, S = geo.attributes.surf;
    for (let i = 0; i < C.count; i++) {
      for (let k = 0; k < 3; k++) this.col[(base + i) * 3 + k] = C.array[i * 3 + k];
      for (let k = 0; k < 4; k++) this.surf[(base + i) * 4 + k] = S.array[i * 4 + k];
    }
    return this;
  }

  box(ink: Ink, w: number, h: number, d: number, at?: V3, rot?: V3, bevel?: number): this {
    return this.add(bevelBox(w, h, d, bevel), ink, at, rot);
  }
  /** Cylinder along Y. */
  rod(ink: Ink, r: number, h: number, at?: V3, rot?: V3, seg = 12, bevel?: number): this {
    return this.add(rod(r, h, seg, bevel), ink, at, rot);
  }
  /** Straight bar between two points. */
  bar(ink: Ink, a: V3, b: V3, r: number, seg = 7): this {
    return this.add(tube([a, b], r, seg), ink);
  }

  /** Parts added by `fn` are placed in a frame of their own. */
  group(at: V3, rot: V3, fn: () => void, scale: V3 = [1, 1, 1]): this {
    const old = this.frame.clone();
    this.frame.multiply(new THREE.Matrix4().compose(
      new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG)), new THREE.Vector3(...scale),
    ));
    fn();
    this.frame.copy(old);
    return this;
  }
  /** The frame parts are placed in right now (for a part that moves on its own). */
  get matrix(): THREE.Matrix4 {
    return this.frame.clone();
  }
  /** Runs `fn` for both sides of an axis: s = −1, then 1. */
  sides(fn: (s: number) => void): this {
    fn(-1);
    fn(1);
    return this;
  }

  get triangles(): number {
    return this.idx.length / 3;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(this.surf, 4));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  mesh(material: THREE.Material = sculptMaterial()): THREE.Mesh {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

/** Model built by `fn`, as one mesh. */
export function sculpt(fn: (s: Sculpt) => void): THREE.Mesh {
  const s = new Sculpt();
  fn(s);
  return s.mesh();
}

let shared: THREE.MeshStandardMaterial | null = null;

/** The one material of all the sculpted models. */
export function sculptMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  const detail = detailMap();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detailTex = { value: detail };
    sh.uniforms.rustColor = { value: new THREE.Color(SCULPT.rustColor) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 surf; varying vec4 vSurf; varying vec3 vObjP; varying vec3 vObjN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = surf; vObjP = position; vObjN = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D detailTex; uniform vec3 rustColor;
        varying vec4 vSurf; varying vec3 vObjP; varying vec3 vObjN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 on = abs(vObjN);
        vec2 duv = on.y > max(on.x, on.z) ? vObjP.xz : (on.x > on.z ? vObjP.zy : vObjP.xy);
        vec4 big = texture2D(detailTex, duv * ${SCULPT.detailScale.toFixed(3)});
        float fine = texture2D(detailTex, duv * ${SCULPT.grainScale.toFixed(3)}).r - 0.5;
        float blotch = (big.g - 0.5) * (0.3 + 0.7 * vSurf.x);
        float wear = max(vSurf.w, 0.0), grime = max(-vSurf.w, 0.0);
        diffuseColor.rgb *= 1.0 + fine * ${SCULPT.grain.toFixed(3)} * (1.0 + grime) + blotch * (${SCULPT.blotch.toFixed(3)} + grime * 0.6);
        float chip = wear > 0.0 ? smoothstep(0.0, 0.05, big.b - (1.0 - wear * 0.2)) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, rustColor * (0.8 + big.r * 0.5), chip * 0.85);`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = clamp(mix(vSurf.x + blotch * 0.12 + fine * 0.08, 0.95, chip), 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y * (1.0 - chip);')
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += diffuseColor.rgb * (${SCULPT.lift.toFixed(3)} + vSurf.z * 2.5);`);
  };
  shared = m;
  return m;
}

/** Tiling noise: R fine grain, G soft blotches, B chips (spread evenly over 0..1). */
function detailMap(): THREE.DataTexture {
  const S = 256, rnd = rng(7);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const ease = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number) => {
      const fx = (x / S) * cells, fy = (y / S) * cells, i = Math.floor(fx), j = Math.floor(fy);
      const u = ease(fx - i), v = ease(fy - j);
      const at = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
  };
  const g1 = layer(5), g2 = layer(11), c1 = layer(8), c2 = layer(24), c3 = layer(64);
  const n = S * S;
  const blotch = new Float32Array(n), chip = new Float32Array(n);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    blotch[y * S + x] = g1(x, y) * 0.65 + g2(x, y) * 0.35;
    chip[y * S + x] = c1(x, y) * 0.55 + c2(x, y) * 0.3 + c3(x, y) * 0.15;
  }
  // Chips by rank: a threshold of 0.9 covers 10 % of the surface.
  const order = Array.from(chip.keys()).sort((a, b) => chip[a] - chip[b]);
  const rank = new Float32Array(n);
  order.forEach((i, k) => { rank[i] = k / n; });
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    data[i * 4] = rnd() * 255;
    data[i * 4 + 1] = blotch[i] * 255;
    data[i * 4 + 2] = rank[i] * 255;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
