import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Building blocks of the sculpted models (render/sculpt.ts): indexed geometries with positions and normals only (their
 * surface detail comes from the shader, so no UVs). Y is up, sizes in meters, everything centered on the origin.
 */

export type V3 = [number, number, number];
export type V2 = [number, number];

function geometry(pos: number[], nor: number[] | null, idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  return g;
}

/** Position and normal only, sharing vertices; normals smoothed below `creaseDeg`, sharp above. */
export function creased(g: THREE.BufferGeometry, creaseDeg = 35): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.attributes.position as THREE.BufferAttribute;
  const n = p.count / 3;
  const face: THREE.Vector3[] = [];
  const at = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < n; f++) {
    a.fromBufferAttribute(p, f * 3); b.fromBufferAttribute(p, f * 3 + 1); c.fromBufferAttribute(p, f * 3 + 2);
    // Area-weighted: big faces keep their flat look next to small bevels.
    face.push(b.clone().sub(a).cross(c.clone().sub(a)));
    for (let k = 0; k < 3; k++) {
      const s = key(f * 3 + k), l = at.get(s);
      if (l) l.push(f); else at.set(s, [f]);
    }
  }
  const unit = face.map((v) => v.clone().normalize());
  const lim = Math.cos((creaseDeg * Math.PI) / 180);
  const nor = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const f = Math.floor(i / 3);
    a.set(0, 0, 0);
    for (const o of at.get(key(i))!) if (o === f || unit[f].dot(unit[o]) >= lim) a.add(face[o]);
    a.normalize().toArray(nor, i * 3);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', p.clone());
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return mergeVertices(out, 1e-5);
}

/** Moves every vertex of a geometry, then recomputes its normals (`creaseDeg` null: fully smooth, 0: faceted). */
export function warp(g: THREE.BufferGeometry, fn: (v: THREE.Vector3) => void, creaseDeg: number | null = null): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    fn(v.fromBufferAttribute(p, i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  if (creaseDeg !== null) return creased(g, creaseDeg);
  g.deleteAttribute('normal');
  const w = mergeVertices(g, 1e-5);
  w.computeVertexNormals();
  return w;
}

/** Box with chamfered edges (44 triangles, 12 with `bevel` 0): flat faces, light catching on the edges. */
export function bevelBox(w: number, h: number, d: number, bevel?: number): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const b = Math.min(bevel ?? 0.18 * Math.min(w, h, d), 0.48 * Math.min(w, h, d), 0.03 + (bevel ?? 0));
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const id = (axis: number, s: number[]) => axis * 8 + (s[0] > 0 ? 4 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 1 : 0);
  for (let axis = 0; axis < 3; axis++) {
    for (let c = 0; c < 8; c++) {
      const s = [c & 4 ? 1 : -1, c & 2 ? 1 : -1, c & 1 ? 1 : -1];
      for (let i = 0; i < 3; i++) {
        pos.push(s[i] * (half[i] - (i === axis ? 0 : b)));
        nor.push(i === axis ? s[i] : 0);
      }
    }
  }
  const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (i: number, j: number, k: number) => {
    const a = P(i), b1 = P(j), c = P(k);
    const out = b1.clone().sub(a).cross(c.clone().sub(a)).dot(a.add(b1).add(c)) > 0;
    idx.push(...(out ? [i, j, k] : [i, k, j]));
  };
  const quad = (i: number, j: number, k: number, l: number) => { tri(i, j, k); tri(i, k, l); };
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, v = (a + 2) % 3;
    const s = (sa: number, su: number, sv: number) => { const o = [0, 0, 0]; o[a] = sa; o[u] = su; o[v] = sv; return o; };
    for (const sa of [-1, 1]) quad(id(a, s(sa, -1, -1)), id(a, s(sa, 1, -1)), id(a, s(sa, 1, 1)), id(a, s(sa, -1, 1)));
    if (b === 0) continue;
    // Chamfers along axis v, between the faces of a and u.
    for (const sa of [-1, 1]) for (const su of [-1, 1]) {
      quad(id(a, s(sa, su, -1)), id(a, s(sa, su, 1)), id(u, s(sa, su, 1)), id(u, s(sa, su, -1)));
    }
  }
  if (b > 0) for (let c = 0; c < 8; c++) tri(c, 8 + c, 16 + c);
  return geometry(pos, nor, idx);
}

/** Box with round edges and subdivided faces, for cushions and pressed panels; `fn` can then push the surface around. */
export function softBox(w: number, h: number, d: number, r: number, n: V3 = [1, 1, 1], fn?: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const rr = Math.min(r, half[0], half[1], half[2]);
  const ticks = half.map((hh, i) => {
    const inner = hh - rr, t = [-hh];
    for (let k = 0; k <= n[i]; k++) t.push(-inner + (2 * inner * k) / n[i]);
    t.push(hh);
    return t.filter((x, k) => k === 0 || x - t[k - 1] > 1e-5);
  });
  const pos: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, w2 = (a + 2) % 3;
    for (const s of [-1, 1]) {
      const base = pos.length / 3, nu = ticks[u].length, nw = ticks[w2].length;
      for (const tu of ticks[u]) for (const tw of ticks[w2]) {
        v.setComponent(a, s * half[a]); v.setComponent(u, tu); v.setComponent(w2, tw);
        for (let i = 0; i < 3; i++) q.setComponent(i, THREE.MathUtils.clamp(v.getComponent(i), -(half[i] - rr), half[i] - rr));
        v.sub(q).setLength(rr).add(q);
        pos.push(v.x, v.y, v.z);
      }
      for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nw - 1; j++) {
        const p0 = base + i * nw + j, p1 = p0 + nw;
        if (s > 0) idx.push(p0, p1, p1 + 1, p0, p1 + 1, p0 + 1);
        else idx.push(p0, p1 + 1, p1, p0, p0 + 1, p1 + 1);
      }
    }
  }
  return warp(geometry(pos, null, idx), fn ?? (() => {}));
}

/**
 * Turned profile around Y. `pts` are [radius, y]; walk them bottom to top on the outside (then down on the inside for an
 * open vessel): the surface faces the right-hand side of the walk. Corners sharper than 38° stay crisp.
 */
export function lathe(pts: V2[], seg = 16, arc = Math.PI * 2): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  // Normals weighted by length: a long wall stays straight next to a small rounding.
  const segL = pts.slice(1).map((p, i) => new THREE.Vector2(p[1] - pts[i][1], -(p[0] - pts[i][0])));
  const segN = segL.map((v) => v.clone().normalize());
  const ring = (p: V2, n: THREE.Vector2) => {
    const base = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * arc, c = Math.cos(a), s = Math.sin(a);
      pos.push(p[0] * c, p[1], p[0] * s);
      nor.push(n.x * c, n.y, n.x * s);
    }
    return base;
  };
  const smooth = (i: number) => (i >= 0 && i < segN.length - 1 && segN[i].dot(segN[i + 1]) > 0.79 ? segL[i].clone().add(segL[i + 1]).normalize() : null);
  for (let i = 0; i < segN.length; i++) {
    const n = segN[i];
    const n0 = smooth(i - 1) ?? n, n1 = smooth(i) ?? n;
    const a = ring(pts[i], n0), b = ring(pts[i + 1], n1);
    for (let j = 0; j < seg; j++) {
      if (pts[i][0] > 1e-6) idx.push(a + j, b + j, a + j + 1);
      if (pts[i + 1][0] > 1e-6) idx.push(a + j + 1, b + j, b + j + 1);
    }
  }
  return geometry(pos, nor, idx);
}

/** Solid cylinder along Y, its rims chamfered (left sharp on the thinnest ones, where nobody would see it). */
export function rod(r: number, h: number, seg = 12, bevel?: number, r2 = r): THREE.BufferGeometry {
  if (bevel === undefined && r < 0.035) return lathe([[0, -h / 2], [r, -h / 2], [r2, h / 2], [0, h / 2]], seg);
  const b = Math.min(bevel ?? r * 0.15, h * 0.4);
  return lathe([[0, -h / 2], [r - b, -h / 2], [r, -h / 2 + b], [r2, h / 2 - b], [r2 - b, h / 2], [0, h / 2]], seg);
}

/** Ring lying in the XZ plane (or an arc of it). */
export function torus(r: number, tube: number, seg = 20, around = 7, arc = Math.PI * 2): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, tube, around, seg, arc).rotateX(Math.PI / 2);
  g.deleteAttribute('uv');
  return g;
}

/** Round tube along a path. `smooth` > 0: curve through the points with that many steps per span; 0: straight pieces. */
export function tube(path: V3[], r: number | ((t: number) => number), seg = 7, smooth = 0, closed = false): THREE.BufferGeometry {
  let pts = path.map((p) => new THREE.Vector3(...p));
  if (smooth > 0) {
    const spans = closed ? pts.length : pts.length - 1;
    pts = new THREE.CatmullRomCurve3(pts, closed, 'centripetal').getPoints(spans * smooth);
    if (closed) pts.pop();
  }
  const n = pts.length;
  const dir = (i: number) => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    return b.clone().sub(a).normalize();
  };
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const rad = typeof r === 'number' ? () => r : r;
  let t0 = dir(0);
  let side = new THREE.Vector3(0, 1, 0).cross(t0);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const t = dir(i);
    side.applyQuaternion(q.setFromUnitVectors(t0, t));
    t0 = t;
    const up = t.clone().cross(side);
    // At a sharp corner the ring is widened so that the tube keeps its thickness.
    const prev = pts[Math.max(0, i - 1)], half = i > 0 && i < n - 1 ? Math.max(0.6, t.dot(pts[i].clone().sub(prev).normalize())) : 1;
    const rr = rad(n > 1 ? i / (n - 1) : 0);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      nor.push(d.x, d.y, d.z);
      d.multiplyScalar(rr / (smooth > 0 ? 1 : half)).add(pts[i]);
      pos.push(d.x, d.y, d.z);
    }
  }
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = ((i + 1) % n) * seg + j, d = ((i + 1) % n) * seg + ((j + 1) % seg);
    idx.push(a, b, c, b, d, c);
  }
  if (!closed) {
    for (const [i, s] of [[0, -1], [n - 1, 1]] as const) {
      const t = dir(i).multiplyScalar(s), base = pos.length / 3;
      pos.push(pts[i].x, pts[i].y, pts[i].z);
      nor.push(t.x, t.y, t.z);
      for (let j = 0; j < seg; j++) {
        pos.push(pos[(i * seg + j) * 3], pos[(i * seg + j) * 3 + 1], pos[(i * seg + j) * 3 + 2]);
        nor.push(t.x, t.y, t.z);
      }
      for (let j = 0; j < seg; j++) {
        const a = base + 1 + j, b = base + 1 + ((j + 1) % seg);
        idx.push(...(s > 0 ? [base, a, b] : [base, b, a]));
      }
    }
  }
  return geometry(pos, nor, idx);
}

/** Outline in the XY plane extruded along Z (centered), with rounded edges. */
export function extrude(outline: V2[] | THREE.Shape, depth: number, bevel = 0.01, steps = 1, curve = 8): THREE.BufferGeometry {
  const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelOffset: -bevel, bevelSegments: steps, curveSegments: curve,
  });
  g.translate(0, 0, -depth / 2 + bevel);
  g.deleteAttribute('uv');
  return creased(g, steps > 1 ? 40 : 30);
}

/** Flat plate given by its corners (convex, any plane), `t` thick around that plane: windows, pillars, brackets. */
export function plate(corners: V3[], t: number): THREE.BufferGeometry {
  const c = corners.map((p) => new THREE.Vector3(...p));
  const n = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0])).setLength(t / 2);
  const pos: number[] = [], idx: number[] = [], k = c.length;
  for (const s of [1, -1]) for (const p of c) pos.push(p.x + n.x * s, p.y + n.y * s, p.z + n.z * s);
  for (let i = 1; i < k - 1; i++) idx.push(0, i, i + 1, k, k + i + 1, k + i);
  for (let i = 0; i < k; i++) { const j = (i + 1) % k; idx.push(i, k + i, k + j, i, k + j, j); }
  return creased(geometry(pos, null, idx), 1);
}

/** Thin sheet in the XZ plane, `fn` giving the position of each grid point (u, v ∈ −0.5..0.5). Faceted by default. */
export function sheet(nx: number, nz: number, thick: number, fn: (u: number, v: number) => V3, creaseDeg = 0): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const row = nz + 1, off = (nx + 1) * row;
  for (const s of [0.5, -0.5]) for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const [x, y, z] = fn(i / nx - 0.5, j / nz - 0.5);
    pos.push(x, y + s * thick, z);
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
    // Alternating diagonals: creases run both ways.
    if ((i + j) % 2) idx.push(a, b, c, b, d, c, a + off, c + off, b + off, b + off, c + off, d + off);
    else idx.push(a, b, d, a, d, c, a + off, d + off, b + off, a + off, c + off, d + off);
  }
  const wall = (a: number, b: number) => idx.push(a, b, a + off, b, b + off, a + off);
  for (let i = 0; i < nx; i++) { wall(i * row, (i + 1) * row); wall((i + 1) * row + nz, i * row + nz); }
  for (let j = 0; j < nz; j++) { wall(j + 1, j); wall(nx * row + j, nx * row + j + 1); }
  return creased(geometry(pos, null, idx), creaseDeg);
}

/** Smooth ball; `fn` can dent it. Detail 1: 80 triangles, 2: 180, 3: 320. */
export function ball(r: number, detail = 2, fn?: (v: THREE.Vector3) => void): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('uv');
  return warp(g, fn ?? (() => {}));
}

/** Repeatable random numbers for the shapes (dents, folds). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
