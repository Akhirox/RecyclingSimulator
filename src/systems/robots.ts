import { ROBOT } from '../data/robots';
import { WORLD } from '../data/world';
import type { ItemId } from '../data/items';
import type { MaterialId } from '../data/materials';
import type { GameState } from '../state/gameState';
import { binFootprint, type Rect } from './layout';
import { machineRects } from './machines';
import { MACHINES, LINE } from '../data/machines';
import { DOCKS } from '../data/docks';
import { TEAM, type TeamPriority } from '../data/team';
import { dockCount, robotNoGo } from './docks';
import { decorObstacles } from './decor';
import { canDeposit, LANDFILL_ID } from './containers';
import { crusherDrops, crusherRoom } from './crusher';

/**
 * Sorting robots' decisions (GDD § 8.7): pure, no three.js / Rapier. The yard as a grid of free and blocked cells,
 * routes on it, which item to pick up next and where to take it.
 */

export interface P2 { x: number; z: number }

/** Grid over the yard: a cell is blocked if a robot's center there would touch an obstacle. */
export interface NavGrid {
  step: number;
  /** World x / z of the grid's corner. */
  x0: number;
  z0: number;
  n: number;
  blocked: Uint8Array;
}

/** Obstacles for a robot's body: the no-go areas, bins (and their pits), machines. */
export function robotObstacles(state: GameState): Rect[] {
  const rects: Rect[] = [...robotNoGo(state), ...decorObstacles(state)];
  for (const b of state.bins) rects.push(binFootprint(b.x, b.z, b.rot));
  const cart = state.factory.cart;
  if (cart) rects.push({ x0: cart.x - 0.6, z0: cart.z - 0.6, x1: cart.x + 0.6, z1: cart.z + 0.6 });
  for (const m of state.machines) {
    // Robots duck under the middle of a straight belt: only its legs, at both ends, stand in the way.
    if (m.kind === 'belt') rects.push(...beltLegs(m));
    else rects.push(...machineRects(m.kind, m.x, m.z, m.rot, m.mirror, true));
  }
  return rects;
}

/** Turns local (u along the thing's +X, v along +Z) into world coordinates, for `rot` quarter turns. */
function toYard(d: { x: number; z: number; rot: number }, u: number, v: number): P2 {
  const th = (d.rot * Math.PI) / 2;
  const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
  return { x: d.x + u * c + v * s, z: d.z - u * s + v * c };
}

/** The two ends of a straight belt, with its legs. */
function beltLegs(m: { x: number; z: number; rot: number }): Rect[] {
  const d = MACHINES.belt, L = d.length / 2;
  return [-1, 1].map((k) => {
    const a = toYard(m, k * L, -d.left), b = toYard(m, k * (L - ROBOT.belt.legs), d.right);
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
  });
}

/** Straight belts, with the margin where a robot keeps its mast down. */
export function duckAreas(state: GameState): Rect[] {
  const k = ROBOT.belt.duckM;
  return state.machines.filter((m) => m.kind === 'belt').map((m) => {
    const [r] = machineRects(m.kind, m.x, m.z, m.rot, m.mirror);
    return { x0: r.x0 - k, z0: r.z0 - k, x1: r.x1 + k, z1: r.z1 + k };
  });
}

// --- Garage ---

/** Robot `i`'s bay: where it parks, and where it lines up in front before backing in. It faces the yard (+X). */
export function garageBay(i: number): { park: P2; front: P2 } {
  const G = ROBOT.garage;
  // Bay 1 at the south end: numbered from left to right, seen from the yard.
  const z = G.z0 + (G.bays - 0.5 - (i % G.bays)) * G.pitch;
  if (i < G.bays) return { park: { x: G.parkX, z }, front: { x: G.frontX, z } };
  // More robots than bays: in a row on the forecourt.
  const p = { x: G.spareX, z };
  return { park: p, front: p };
}

export function buildNavGrid(state: GameState): NavGrid {
  const step = ROBOT.gridStep, B = WORLD.layout.bound;
  const n = Math.ceil((2 * B) / step);
  const blocked = new Uint8Array(n * n);
  const pad = ROBOT.radius + ROBOT.clearance;
  const x0 = -B, z0 = -B;
  for (const r of robotObstacles(state)) {
    const i0 = Math.max(0, Math.floor((r.x0 - pad - x0) / step)), i1 = Math.min(n - 1, Math.floor((r.x1 + pad - x0) / step));
    const j0 = Math.max(0, Math.floor((r.z0 - pad - z0) / step)), j1 = Math.min(n - 1, Math.floor((r.z1 + pad - z0) / step));
    for (let i = i0; i <= i1; i++) {
      const cx = x0 + (i + 0.5) * step;
      for (let j = j0; j <= j1; j++) {
        const cz = z0 + (j + 0.5) * step;
        // Distance from the cell's center to the rectangle.
        const dx = Math.max(r.x0 - cx, 0, cx - r.x1), dz = Math.max(r.z0 - cz, 0, cz - r.z1);
        if (dx * dx + dz * dz < pad * pad) blocked[i * n + j] = 1;
      }
    }
  }
  // The yard's edge.
  const edge = Math.ceil(pad / step);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) if (i < edge || j < edge || i >= n - edge || j >= n - edge) blocked[i * n + j] = 1;
  }
  return { step, x0, z0, n, blocked };
}

const cellOf = (g: NavGrid, p: P2): [number, number] => [Math.floor((p.x - g.x0) / g.step), Math.floor((p.z - g.z0) / g.step)];
const centerOf = (g: NavGrid, i: number, j: number): P2 => ({ x: g.x0 + (i + 0.5) * g.step, z: g.z0 + (j + 0.5) * g.step });
const free = (g: NavGrid, i: number, j: number) => i >= 0 && j >= 0 && i < g.n && j < g.n && g.blocked[i * g.n + j] === 0;

export function isFree(g: NavGrid, p: P2): boolean {
  const [i, j] = cellOf(g, p);
  return free(g, i, j);
}

/** The free cell's center nearest to `p`, within `maxM` (m), or null. */
export function nearestFree(g: NavGrid, p: P2, maxM = 3): P2 | null {
  const [ci, cj] = cellOf(g, p);
  const R = Math.ceil(maxM / g.step);
  let best: P2 | null = null, bd = Infinity;
  for (let i = ci - R; i <= ci + R; i++) {
    for (let j = cj - R; j <= cj + R; j++) {
      if (!free(g, i, j)) continue;
      const c = centerOf(g, i, j);
      const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
      if (d < bd && d <= maxM * maxM) { bd = d; best = c; }
    }
  }
  return best;
}

/** Whether the straight segment a → b only crosses free cells. */
export function lineOfSight(g: NavGrid, a: P2, b: P2): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / (g.step * 0.35)));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (!isFree(g, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
  }
  return true;
}

/**
 * Connected areas of the grid's free cells (a label per cell, −1 for blocked cells), computed once per grid. Two
 * points are connected if their (nearest free) cells share a label: a line of machines can cut the yard in two.
 */
const regionCache = new WeakMap<NavGrid, Int32Array>();
function regions(g: NavGrid): Int32Array {
  let r = regionCache.get(g);
  if (r) return r;
  const n = g.n;
  r = new Int32Array(n * n).fill(-1);
  const stack: number[] = [];
  let label = 0;
  for (let k = 0; k < n * n; k++) {
    if (g.blocked[k] || r[k] >= 0) continue;
    r[k] = label;
    stack.push(k);
    while (stack.length > 0) {
      const c = stack.pop()!;
      const i = Math.floor(c / n), j = c % n;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const m = a * n + b;
        if (g.blocked[m] || r[m] >= 0) continue;
        r[m] = label;
        stack.push(m);
      }
    }
    label++;
  }
  regionCache.set(g, r);
  return r;
}

/** Whether a robot can drive from one point to the other (each snapped to its nearest free cell). */
export function connected(g: NavGrid, a: P2, b: P2): boolean {
  const s = isFree(g, a) ? a : nearestFree(g, a);
  const e = isFree(g, b) ? b : nearestFree(g, b, 1.2);
  if (!s || !e) return false;
  const r = regions(g);
  const [si, sj] = cellOf(g, s), [ei, ej] = cellOf(g, e);
  return r[si * g.n + sj] === r[ei * g.n + ej];
}

/**
 * Route from `from` to `to` (A* on the grid, 8 directions, no cutting corners), smoothed into straight legs. Either
 * end may stand on a blocked cell (a robot at a bin's edge, a stand point by the landfill): the route then starts or
 * ends at the nearest free cell, and the leg to the exact point is a short straight move. Null if there is no way.
 */
export function findPath(g: NavGrid, from: P2, to: P2, avoid: P2[] = []): P2[] | null {
  if (avoid.length > 0) g = withDisks(g, avoid, ROBOT.radius * 2 + ROBOT.clearance);
  const s = isFree(g, from) ? from : nearestFree(g, from);
  const e = isFree(g, to) ? to : nearestFree(g, to, 1.2);
  if (!s || !e) return null;
  const [si, sj] = cellOf(g, s), [ei, ej] = cellOf(g, e);
  const n = g.n, N = n * n;
  const start = si * n + sj, goal = ei * n + ej;
  const gScore = new Float32Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  // Binary heap of [f, node].
  const heap: number[] = [];
  const fOf: number[] = [];
  const push = (node: number, f: number) => {
    heap.push(node);
    fOf.push(f);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (fOf[p] <= fOf[k]) break;
      [heap[p], heap[k]] = [heap[k], heap[p]];
      [fOf[p], fOf[k]] = [fOf[k], fOf[p]];
      k = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const lastN = heap.pop()!, lastF = fOf.pop()!;
    if (heap.length > 0) {
      heap[0] = lastN;
      fOf[0] = lastF;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && fOf[l] < fOf[m]) m = l;
        if (r < heap.length && fOf[r] < fOf[m]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        [fOf[m], fOf[k]] = [fOf[k], fOf[m]];
        k = m;
      }
    }
    return top;
  };
  const h = (i: number, j: number) => {
    const dx = Math.abs(i - ei), dz = Math.abs(j - ej);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };
  gScore[start] = 0;
  push(start, h(si, sj));
  let found = start === goal;
  while (heap.length > 0 && !found) {
    const cur = pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    const ci = Math.floor(cur / n), cj = cur % n;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (!free(g, ni, nj)) continue;
        if (di && dj && (!free(g, ci + di, cj) || !free(g, ci, cj + dj))) continue;
        const nb = ni * n + nj;
        if (closed[nb]) continue;
        const t = gScore[cur] + (di && dj ? Math.SQRT2 : 1);
        if (t < gScore[nb]) {
          gScore[nb] = t;
          came[nb] = cur;
          push(nb, t + h(ni, nj));
        }
      }
    }
  }
  if (!found) return null;
  const cells: P2[] = [];
  for (let c = goal; c !== -1; c = came[c]) {
    cells.push(centerOf(g, Math.floor(c / n), c % n));
    if (c === start) break;
  }
  cells.reverse();
  // From the exact start to the exact end, through the cells.
  const raw = [from, ...cells.slice(1, -1), to];
  if (cells.length === 1 && raw.length === 2) return [from, to];
  // Smoothing: skip every corner the robot can see past.
  const out: P2[] = [raw[0]];
  let k = 0;
  while (k < raw.length - 1) {
    let far = k + 1;
    for (let m = raw.length - 1; m > k + 1; m--) {
      if (lineOfSight(g, raw[k], raw[m])) { far = m; break; }
    }
    out.push(raw[far]);
    k = far;
  }
  return out;
}

/** A copy of the grid with round obstacles added (other robots standing in the way). */
export function withDisks(g: NavGrid, disks: P2[], r: number): NavGrid {
  const blocked = g.blocked.slice();
  const R = Math.ceil(r / g.step);
  for (const d of disks) {
    const [ci, cj] = cellOf(g, d);
    for (let i = ci - R; i <= ci + R; i++) {
      for (let j = cj - R; j <= cj + R; j++) {
        if (i < 0 || j < 0 || i >= g.n || j >= g.n) continue;
        const c = centerOf(g, i, j);
        if ((c.x - d.x) ** 2 + (c.z - d.z) ** 2 < r * r) blocked[i * g.n + j] = 1;
      }
    }
  }
  return { ...g, blocked };
}

/** Length of a route (m). */
export function pathLength(p: P2[]): number {
  let L = 0;
  for (let i = 1; i < p.length; i++) L += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z);
  return L;
}

// --- Containers ---

/** A place to drop an item: where the robot stands, and where its gripper lets go. */
export interface DropSpot {
  containerId: string;
  stand: P2;
  drop: P2;
  /** Its rim, when it is higher than a container's (m): what is dropped must pass above it. */
  rimY?: number;
}

/** Stand and drop points around a bin: along both long sides and at its front end (its back carries a panel). */
export function binSpots(bin: { id: string; x: number; z: number; rot: number }): DropSpot[] {
  const b = WORLD.bins;
  const standW = b.width / 2 + b.kerb + ROBOT.standOff;
  const dropW = b.width / 2 - b.wallThickness - ROBOT.binInset;
  const spots: DropSpot[] = [];
  const at = (u: number, v: number) => toYard(bin, u, v);
  for (const side of [-1, 1]) {
    for (const u of ROBOT.binStandsAlong) {
      spots.push({ containerId: bin.id, stand: at(u, side * standW), drop: at(u, side * dropW) });
    }
  }
  const standL = b.length / 2 + b.kerb + ROBOT.standOff;
  const dropL = b.length / 2 - b.wallThickness - ROBOT.binInset;
  spots.push({ containerId: bin.id, stand: at(-standL, 0), drop: at(-dropL, 0) });
  return spots;
}

/** Stand and drop points along the landfill's opening (on its yard side, +X). */
export function landfillSpots(): DropSpot[] {
  const lf = WORLD.landfill;
  const rail = lf.x + lf.w / 2;
  return ROBOT.landfillStandsAlong.map((dz) => ({
    containerId: LANDFILL_ID,
    stand: { x: rail + ROBOT.landfillStand, z: lf.z + dz },
    drop: { x: rail - ROBOT.landfillDrop, z: lf.z + dz },
  }));
}

/**
 * Where robots may bring composite items (GDD § 5.6), which no bin takes whole: the crushers that run and have room.
 * Without one, they leave them to the player.
 */
export function compositeSpots(state: GameState): DropSpot[] {
  return crusherDrops(state).map(({ machineId, x, z, stand }) => {
    // Over the near half of the hopper: an arm's length away.
    const k = Math.min(1, ROBOT.crusherReach / Math.hypot(x - stand.x, z - stand.z));
    return { containerId: machineId, stand, drop: { x: stand.x + (x - stand.x) * k, z: stand.z + (z - stand.z) * k }, rimY: LINE.crusher.rimHeight };
  });
}

/** Containers that take this material: its bins (the right material only), and the landfill for waste. */
export function dropSpotsFor(state: GameState, material: MaterialId, massKg: number, composite = false): DropSpot[] {
  if (composite) return compositeSpots(state);
  const bins = state.bins.filter((b) => b.accepts === material && canDeposit(state, b.id, massKg)).flatMap((b) => binSpots(b));
  return material === 'waste' && canDeposit(state, LANDFILL_ID, massKg) ? [...landfillSpots(), ...bins] : bins;
}

/**
 * The drop spot to use: the nearest one (straight line from `from`) that the robot can drive to. A spot next to one
 * where another robot goes (`claimed`) counts as farther: they spread along the bin, or go to another one.
 */
export function chooseDrop(g: NavGrid, spots: DropSpot[], from: P2, claimed: P2[] = []): DropSpot | null {
  let best: DropSpot | null = null, bd = Infinity;
  for (const s of spots) {
    if (!isFree(g, s.stand) && !nearestFree(g, s.stand, 0.6)) continue;
    let d = Math.hypot(s.stand.x - from.x, s.stand.z - from.z);
    for (const c of claimed) if (Math.hypot(c.x - s.stand.x, c.z - s.stand.z) < ROBOT.radius * 2) d += ROBOT.claimedM;
    if (d < bd && connected(g, from, s.stand)) { bd = d; best = s; }
  }
  return best;
}

/**
 * Where to wait with nothing to do: near `from`, out of the way of the containers' stand points and of the other
 * robots (`others`), off the unloading zones. Null if there is no such spot close by.
 */
export function waitSpot(state: GameState, g: NavGrid, from: P2, others: P2[]): P2 | null {
  const stands = [...state.bins.flatMap((b) => binSpots(b)), ...landfillSpots()].map((s) => s.stand);
  const zones = DOCKS.slice(0, dockCount(state)).map((d) => d.zone);
  const far = (p: P2, list: P2[]) => list.every((o) => Math.hypot(o.x - p.x, o.z - p.z) >= ROBOT.waitClearM);
  const belts = duckAreas(state);
  for (let r = 0; r <= 9; r += 0.75) {
    const n = Math.max(1, Math.round(r * 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const p = { x: from.x + Math.cos(a) * r, z: from.z + Math.sin(a) * r };
      if (!isFree(g, p) || !far(p, others) || !far(p, stands)) continue;
      if (zones.some((z) => Math.abs(p.x - z.x) < z.w / 2 + 0.6 && Math.abs(p.z - z.z) < z.d / 2 + 0.6)) continue;
      if (belts.some((b) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1)) continue;
      if (connected(g, from, p)) return p;
    }
  }
  return null;
}

// --- Items ---

/** An item as the robots see it. */
export interface ItemView {
  id: number;
  x: number;
  y: number;
  z: number;
  speed: number;
  massKg: number;
  material: MaterialId;
  /** Which item it is (for the robots' focus). */
  def?: ItemId;
  /** Several materials in one (GDD § 5.6). */
  composite?: boolean;
}

/**
 * Whether a point lies where robots don't pick up: over a bin or a line machine (items riding a belt, or lying in a
 * full bin), or in a no-go area (a drop-off container on its pad, the landfill). The receiving floor is the exception:
 * robots reach over its side walls for what lies still on it (the floor stopped by its level sensor), but not into
 * its funnel or onto its incline.
 */
export function overStructure(state: GameState, p: P2): boolean {
  const inside = (r: Rect) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;
  if (robotNoGo(state).some(inside)) return true;
  if (state.bins.some((b) => inside(binFootprint(b.x, b.z, b.rot)))) return true;
  return state.machines.some((m) => {
    if (m.kind === 'receiver') return inside(receiverFloorRect(m)) ? !inside(receiverPickRect(m)) : machineRects(m.kind, m.x, m.z, m.rot, m.mirror, true).some(inside);
    return machineRects(m.kind, m.x, m.z, m.rot, m.mirror, true).some(inside);
  });
}

/** The receiving floor with its funnel (the first of its rectangles). */
function receiverFloorRect(m: Pick<GameState['machines'][number], 'x' | 'z' | 'rot' | 'mirror'>): Rect {
  return machineRects('receiver', m.x, m.z, m.rot, m.mirror)[0];
}

/** Where on the receiving floor robots may pick up: the moving floor itself, short of the funnel. */
function receiverPickRect(m: Parameters<typeof receiverFloorRect>[0]): Rect {
  const L = MACHINES.receiver.length, R = LINE.receiver;
  const th = (m.rot * Math.PI) / 2;
  const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
  const at = (u: number, v: number) => ({ x: m.x + u * c + v * s, z: m.z - u * s + v * c });
  const a = at(-L / 2, -R.floorWidth / 2), b = at(-L / 2 + R.floorLength, R.floorWidth / 2);
  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
}

/** Where to stand to pick an item up: the nearest free cell within the arm's reach, or null. */
export function pickStand(g: NavGrid, item: P2): P2 | null {
  const c = nearestFree(g, item, ROBOT.reach - 0.1);
  return c;
}

/** What a robot can do beyond the basics, and its orders. */
export interface RobotAbility {
  maxMassKg?: number;
  /** Whether its orders let it take this item (default: everything). */
  takes?: (it: ItemView) => boolean;
  priority?: TeamPriority;
  /** Has the telescopic arm that empties the clients' containers. */
  crane?: boolean;
  /** The clients' containers go before the rest. */
  containersFirst?: boolean;
  /** Composite items other robots are already taking to the crushers. */
  compositesOnTheWay?: number;
  /** This unloading dock (0, 1) goes before the rest. */
  dockFirst?: number;
}

/** Whether a point lies on an unloading dock's zone (with a margin for what rolled off). */
export function onDock(p: P2, dock: number): boolean {
  const z = DOCKS[dock].zone;
  return Math.abs(p.x - z.x) <= z.w / 2 + 1 && Math.abs(p.z - z.z) <= z.d / 2 + 1;
}

/** For an item lying in a client's container on its pad: where to stand to take it out (yard side), else null. */
export function padStandFor(state: GameState, p: P2): P2 | null {
  const c = WORLD.dropPads.container;
  for (const d of state.dropoffs) {
    if (d.status !== 'onPad' && d.status !== 'pickup') continue;
    const pad = WORLD.dropPads.pads[d.padIndex];
    if (Math.abs(p.x - pad.x) > c.width / 2 || Math.abs(p.z - pad.z) > c.length / 2) continue;
    return { x: pad.x, z: pad.z - c.length / 2 - TEAM.padStand };
  }
  return null;
}

/**
 * The next item for a robot, anywhere on the site: lying still on the ground, light enough, of a kind its orders allow,
 * with a container to go to, reachable, and not taken by another robot or ignored. The nearest to the robot wins,
 * after what its job and the crew's priority put first.
 */
export function chooseItem(
  state: GameState, g: NavGrid, items: ItemView[], robot: P2, skip: (id: number) => boolean,
  /** Where other robots work (their pick spots): no stand that close, so two robots don't share a pile's edge. */
  busy: P2[] = [],
  /** What this robot can do and its orders (default: a robot fresh from the shop). */
  can: RobotAbility = {},
): { item: ItemView; stand: P2 } | null {
  const maxMass = can.maxMassKg ?? ROBOT.maxMassKg;
  const near = ROBOT.radius * 2 + ROBOT.clearance + 0.2;
  let best: { item: ItemView; stand: P2 } | null = null, bd = Infinity, bestRank = 0;
  const crushable = crusherRoom(state) > (can.compositesOnTheWay ?? 0);
  for (const it of items) {
    if (skip(it.id) || (it.composite && !crushable)) continue;
    const inContainer = can.crane ? padStandFor(state, it) : null;
    if (it.massKg > maxMass || it.y > (inContainer ? TEAM.craneMaxY : ROBOT.maxItemY) || it.speed > ROBOT.stillSpeed) continue;
    if (can.takes && !can.takes(it)) continue;
    // What its job is about first, then the crew's priority material, then the nearest item.
    const first = (can.containersFirst && inContainer) || (can.dockFirst !== undefined && onDock(it, can.dockFirst));
    const rank = (first ? 2 : 0) + (it.material === can.priority ? 1 : 0);
    if (rank < bestRank) continue;
    const d = (it.x - robot.x) ** 2 + (it.z - robot.z) ** 2;
    if (d >= bd && rank === bestRank) continue;
    if (!inContainer && overStructure(state, it)) continue;
    const stand = inContainer ? nearestFree(g, inContainer, 1.2) : pickStand(g, it);
    if (!stand || !connected(g, robot, stand)) continue;
    if (busy.some((p) => Math.hypot(p.x - stand.x, p.z - stand.z) < near)) continue;
    // Somewhere to take it that the robot can drive to.
    if (!dropSpotsFor(state, it.material, it.massKg, it.composite).some((s) => connected(g, stand, s.stand))) continue;
    bd = d;
    bestRank = rank;
    best = { item: it, stand };
  }
  return best;
}
