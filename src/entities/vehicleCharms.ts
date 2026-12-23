import type * as THREE from 'three';
import { VEHICLE_LOOK } from '../data/vehicles';
import type { ItemId } from '../data/items';
import { shade, tint, type Sculpt } from '../render/sculpt';
import type { V2, V3 } from '../render/geometry';
import { itemGeometry, itemVariants } from './itemModels';
import { ball, extrude, lathe, pick, rod, softBox, torus, tube } from './vehicleParts';

/** Small things that make a vehicle somebody's (GDD § 10): on the dashboard, at the mirror, on the roof, stickers. */

const glowing = (c: number) => tint('cream', c, { wear: -0.3, glow: VEHICLE_LOOK.people.glow });

function teddy(s: Sculpt, at: V3, k: number, turn: number): void {
  const fur = glowing(pick([0xc08a50, 0x8a5a40, 0xe8d0a8])), pale = glowing(0xf3e2c2);
  s.group(at, [0, turn, 0], () => {
    s.add(ball(0.05, 1), fur, [0, 0.045, 0], [0, 0, 0], [1, 1.1, 0.9]);
    s.add(ball(0.046, 1), fur, [0, 0.12, 0.004]);
    s.add(ball(0.02, 0), pale, [0, 0.11, 0.042]);
    s.sides((e) => {
      s.add(ball(0.018, 0), fur, [e * 0.036, 0.157, 0]);
      s.add(ball(0.02, 0), fur, [e * 0.05, 0.06, 0.02], [0, 0, 0], [0.9, 1.4, 0.9]);
      s.add(ball(0.022, 0), fur, [e * 0.034, 0.018, 0.048]);
      s.rod('black', 0.006, 0.006, [e * 0.017, 0.13, 0.045], [90, 0, 0], 5);
    });
  }, [k, k, k]);
}

/** A dog in the passenger's seat, its hips on the origin, looking at the road. */
function dog(s: Sculpt): void {
  const coat = glowing(pick([0xc98a4a, 0x5a4334, 0xe6d6b8, 0x8a8078])), dark = shade(coat, 0.7);
  s.add(softBox(0.24, 0.42, 0.24, 0.1, [1, 2, 1]), coat, [0, 0.2, 0.02], [14, 0, 0]);
  s.sides((e) => s.add(tube([[e * 0.07, 0.24, 0.12], [e * 0.075, 0.02, 0.2]], 0.035, 6), coat));
  s.group([0, 0.47, 0.1], [4, (Math.random() - 0.3) * 40, 0], () => {
    s.add(ball(0.105, 2), coat, [0, 0, 0], [0, 0, 0], [0.95, 0.95, 1]);
    s.add(softBox(0.09, 0.075, 0.13, 0.03), glowing(0xf0e4cc), [0, -0.03, 0.12]);
    s.add(ball(0.022, 1), 'black', [0, -0.002, 0.185]);
    s.box(tint('cream', 0xe87a80), 0.035, 0.01, 0.06, [0, -0.07, 0.165], [24, 0, 0]);
    s.sides((e) => {
      s.add(softBox(0.035, 0.14, 0.075, 0.015), dark, [e * 0.1, -0.01, -0.01], [0, 0, e * 12]);
      s.rod('black', 0.011, 0.01, [e * 0.045, 0.03, 0.093], [90, 0, 0], 7);
    });
  });
  s.add(torus(0.1, 0.014, 14, 5), tint('white', 0xd9342b), [0, 0.37, 0.07], [22, 0, 0]);
}

export interface CabinSpots {
  /** On the dashboard, passenger's side. */
  dash: V3;
  /** Under the mirror. */
  mirror: V3;
  /** Passenger's seat, or null if somebody is in it. */
  seat: V3 | null;
}

export function cabinCharms(s: Sculpt, at: CabinSpots): void {
  const C = VEHICLE_LOOK.charms;
  if (Math.random() < C.dash) {
    const kind = pick(['teddy', 'dancer', 'cactus', 'papers'] as const);
    if (kind === 'teddy') teddy(s, at.dash, 1.1, 160);
    else if (kind === 'dancer') s.group(at.dash, [0, 170, 0], () => {
      s.rod('woodDark', 0.03, 0.012, [0, 0.006, 0], [0, 0, 0], 10);
      s.add(lathe([[0.045, 0.012], [0.034, 0.05], [0.014, 0.062], [0, 0.062]], 10), glowing(0x9acb5a));
      s.add(lathe([[0.014, 0.06], [0.022, 0.1], [0.01, 0.112], [0, 0.112]], 8), glowing(0xc68a5e));
      s.add(ball(0.019, 1), glowing(0xc68a5e), [0, 0.127, 0]);
      s.add(torus(0.021, 0.007, 10, 4), glowing(0xe8553a), [0, 0.106, 0]);
      s.add(ball(0.021, 0), 'black', [0, 0.134, -0.006]);
    });
    else if (kind === 'cactus') s.group(at.dash, [0, 0, 0], () => {
      s.add(lathe([[0, 0], [0.028, 0], [0.036, 0.05], [0, 0.05]], 10), glowing(0xd9744a));
      s.add(softBox(0.036, 0.1, 0.036, 0.016), glowing(0x5a9a56), [0, 0.095, 0]);
      s.sides((e) => s.add(tube([[e * 0.014, 0.08, 0], [e * 0.038, 0.085, 0], [e * 0.038, 0.118, 0]], 0.009, 5), glowing(0x6aab62)));
      s.add(ball(0.012, 0), glowing(0xf07a9a), [0, 0.15, 0]);
    });
    else s.group(at.dash, [0, 12, 0], () => { s.box('cream', 0.2, 0.008, 0.14, [0, 0.006, 0]); s.box('cardboard', 0.18, 0.01, 0.13, [0.02, 0.014, 0.01], [0, 14, 0]); s.rod('white', 0.03, 0.09, [-0.13, 0.05, 0], [0, 0, 0], 10); });
  }
  if (Math.random() < C.mirror) {
    // Hanging from the mirror: two dice, a little pine tree, or a charm.
    const [x, y, z] = at.mirror, kind = pick(['dice', 'tree', 'star'] as const);
    s.bar('black', [x, y, z], [x, y - 0.075, z], 0.002, 3);
    if (kind === 'dice') s.sides((e) => { s.add(softBox(0.04, 0.04, 0.04, 0.008), glowing(e > 0 ? 0xf6f4ee : 0xd9442f), [x + e * 0.024, y - 0.09 - e * 0.012, z], [12, e * 25, e * 8]); });
    else if (kind === 'tree') s.add(extrude([[-0.03, -0.045], [0.03, -0.045], [0.014, -0.012], [0.022, -0.012], [0, 0.045], [-0.022, -0.012], [-0.014, -0.012]], 0.004, 0), glowing(pick([0x3f9a5a, 0xf0b429, 0x4f8fd0])), [x, y - 0.115, z]);
    else s.add(extrude(starShape(0.032), 0.006, 0), 'brass', [x, y - 0.1, z]);
  }
  if (at.seat && Math.random() < C.dog) s.group(at.seat, [0, 0, 0], () => dog(s));
}

const starShape = (r: number): V2[] => Array.from({ length: 10 }, (_, i): V2 => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, k = i % 2 ? r * 0.45 : r; return [Math.cos(a) * k, Math.sin(a) * k]; });

/** Stickers on a rear panel facing −Z, around (x, y) at `z`. */
export function rearStickers(s: Sculpt, x: number, y: number, z: number, spread: number): void {
  if (Math.random() >= VEHICLE_LOOK.charms.stickers) return;
  const n = 1 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const kind = pick(['oval', 'heart', 'star', 'sun', 'stripes'] as const), ink = tint('white', pick([0xd9442f, 0x2f8fd0, 0xf0b429, 0x3f9a6d]));
    s.group([x + (i - (n - 1) / 2) * spread, y + (Math.random() - 0.5) * 0.03, z], [0, 180, (Math.random() - 0.5) * 24], () => {
      if (kind === 'oval') { s.add(rod(0.05, 0.004, 14), 'cream', [0, 0, 0], [90, 0, 0], [1.4, 1, 1]); s.box('black', 0.05, 0.03, 0.006); s.box('cream', 0.012, 0.018, 0.008); }
      else if (kind === 'heart') { s.sides((e) => s.rod(ink, 0.024, 0.005, [e * 0.017, 0.012, 0], [90, 0, 0], 10)); s.add(extrude([[-0.039, 0.004], [0, -0.045], [0.039, 0.004]], 0.005, 0), ink); }
      else if (kind === 'star') s.add(extrude(starShape(0.05), 0.005, 0), ink);
      else if (kind === 'sun') { s.rod('cream', 0.055, 0.004, [0, 0, 0], [90, 0, 0], 16); s.add(extrude(starShape(0.045), 0.005, 0), 'amber'); s.rod('amber', 0.026, 0.007, [0, 0, 0], [90, 0, 0], 12); }
      else for (let k = 0; k < 3; k++) s.box(k === 1 ? 'cream' : ink, 0.13, 0.018, 0.004, [0, 0.018 - k * 0.018, 0]);
    });
  }
}

/** A truck's mascot, tied to the grille. */
export function frontCharm(s: Sculpt, at: V3): void {
  if (Math.random() >= VEHICLE_LOOK.charms.mascot) return;
  teddy(s, at, 2.1, 0);
  s.bar(tint('white', 0xf0b429), [at[0] - 0.13, at[1] + 0.11, at[2] + 0.02], [at[0] + 0.13, at[1] + 0.11, at[2] + 0.02], 0.012, 5);
}

/** One of the client's things on the roof bars (top at `y`), strapped down. Returns false if it is too big. */
export function roofLoad(s: Sculpt, id: ItemId, y: number, z: number, hw: number): boolean {
  const g: THREE.BufferGeometry = itemGeometry(id, Math.floor(Math.random() * itemVariants(id))), b = g.boundingBox!;
  const x = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z, turn = x > d;
  const [w, l] = turn ? [d, x] : [x, d];
  if (h > 0.95 || w > hw * 2 + 0.25 || l > 2.05 || w * l < 0.12) return false;
  const cx = (b.max.x + b.min.x) / 2, cz = (b.max.z + b.min.z) / 2;
  s.graft(g, turn ? [-cz, y - b.min.y, z + cx] : [-cx, y - b.min.y, z - cz], [0, turn ? 90 : 0, 0]);
  for (const k of [-0.28, 0.28]) {
    const e = Math.min(w / 2, hw - 0.05) + 0.02;
    s.add(tube([[-hw, y, z + k * l], [-e, y + h + 0.012, z + k * l], [e, y + h + 0.012, z + k * l], [hw, y, z + k * l]], 0.011, 4), 'amber');
  }
  return true;
}
