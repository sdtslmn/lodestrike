import { ORE_EXPANSION, ORE_MAIN } from './defs';
import { Rng } from './rng';
import { T_GROUND, T_GROUND2, T_ROCK, T_SAND, T_WATER, type MapData, type MapType } from './types';

export interface Spot {
  tx: number;
  ty: number;
}

export interface GeneratedMap {
  map: MapData;
  /** Top-left tile of the main core spot in each corner: top-left, top-right, bottom-left, bottom-right. */
  starts: Spot[];
  /** Top-left tiles of expansion core spots (not including the corner mains). */
  expansions: Spot[];
  ore: { tx: number; ty: number; amount: number }[];
}

type OreSide = 'left' | 'up';

interface Site {
  tx: number;
  ty: number;
  side: OreSide;
  amount: number;
  patches: number;
  main: boolean;
}

const CORE_W = 4;
const CORE_H = 3;

export interface MapStyle {
  name: string;
  desc: string;
}

export const MAP_TYPES: Record<MapType, MapStyle> = {
  frontier: { name: 'Frontier', desc: 'Mixed ground with lakes and rock outcrops.' },
  plains: { name: 'Open Plains', desc: 'Wide open ground. Big armies and flanks.' },
  rivers: { name: 'Twin Rivers', desc: 'Two rivers split the map. Cross at the fords or the middle.' },
  canyons: { name: 'Canyons', desc: 'Rock walls and narrow passes. Easy to defend.' },
  crater: { name: 'Crater Lake', desc: 'A great lake fills the middle. Fight around the rim.' },
};

export const MAP_IDS = Object.keys(MAP_TYPES) as MapType[];

interface Thresholds {
  water: number;
  sand: number;
  rock: number;
}

const THRESHOLDS: Record<MapType, Thresholds> = {
  frontier: { water: 0.3, sand: 0.35, rock: 0.69 },
  plains: { water: 0.15, sand: 0.2, rock: 0.8 },
  rivers: { water: 0.12, sand: 0.17, rock: 0.77 },
  canyons: { water: 0.13, sand: 0.19, rock: 0.53 },
  crater: { water: 0.16, sand: 0.21, rock: 0.75 },
};

/** Map edge length for a player count. Two players get a smaller map. */
export function mapSizeFor(players: number): number {
  return players <= 2 ? 96 : 128;
}

/** Sites in the top-left quadrant; the other three quadrants are mirror images. */
function quadrantSites(q: number): Site[] {
  const far = Math.round(q * 0.62);
  return [
    { tx: 8, ty: 9, side: 'left', amount: ORE_MAIN, patches: 8, main: true },
    { tx: 8, ty: far, side: 'left', amount: ORE_EXPANSION, patches: 6, main: false },
    { tx: far, ty: 8, side: 'up', amount: ORE_EXPANSION, patches: 6, main: false },
  ];
}

function orePatches(s: Site): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < s.patches; i++) {
    const stagger = i % 2;
    if (s.side === 'left') out.push({ tx: s.tx - 4 - stagger, ty: s.ty + 2 - s.patches / 2 + i });
    else out.push({ tx: s.tx + 2 - s.patches / 2 + i, ty: s.ty - 4 - stagger });
  }
  return out;
}

/** The four mirror images of a rect (w x h tiles) placed at (tx, ty) in the top-left quadrant. */
function mirrorRect(tx: number, ty: number, rw: number, rh: number, w: number, h: number): Spot[] {
  const mx = w - tx - rw;
  const my = h - ty - rh;
  return [
    { tx, ty },
    { tx: mx, ty },
    { tx, ty: my },
    { tx: mx, ty: my },
  ];
}

function valueNoise(rng: Rng, w: number, h: number, cell: number): Float64Array {
  const gw = Math.floor(w / cell) + 2;
  const gh = Math.floor(h / cell) + 2;
  const grid = new Float64Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rng.float();
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell;
    const iy = Math.floor(fy);
    let ty = fy - iy;
    ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell;
      const ix = Math.floor(fx);
      let tx = fx - ix;
      tx = tx * tx * (3 - 2 * tx);
      const a = grid[iy * gw + ix]!;
      const b = grid[iy * gw + ix + 1]!;
      const c = grid[(iy + 1) * gw + ix]!;
      const d = grid[(iy + 1) * gw + ix + 1]!;
      const top = a + (b - a) * tx;
      const bot = c + (d - c) * tx;
      out[y * w + x] = top + (bot - top) * ty;
    }
  }
  return out;
}

function isWalkTile(t: number): boolean {
  return t !== T_WATER && t !== T_ROCK;
}

function clearCircle(tiles: Uint8Array, w: number, h: number, cx: number, cy: number, r: number): void {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r + r) continue;
      const i = y * w + x;
      if (!isWalkTile(tiles[i]!)) tiles[i] = T_GROUND;
    }
  }
}

function carveLine(tiles: Uint8Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    clearCircle(tiles, w, h, x + 0.5, y + 0.5, 1.2);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

/** Copy the top-left quadrant onto the other three, mirrored. */
function mirrorQuadrants(tiles: Uint8Array, w: number, h: number): void {
  const hw = w / 2;
  const hh = h / 2;
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const t = tiles[y * w + x]!;
      tiles[y * w + (w - 1 - x)] = t;
      tiles[(h - 1 - y) * w + x] = t;
      tiles[(h - 1 - y) * w + (w - 1 - x)] = t;
    }
  }
}

function flood(tiles: Uint8Array, w: number, h: number, sx: number, sy: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [sy * w + sx];
  seen[sy * w + sx] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i / w) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of nb) {
      if (j < 0 || seen[j] || !isWalkTile(tiles[j]!)) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return seen;
}

/**
 * Generate a four-way mirrored map with a main base in every corner and two
 * expansions per quadrant. Corners nobody starts in become extra expansions.
 */
export function generateMap(seed: number, players = 2, type: MapType = 'frontier'): GeneratedMap {
  const w = mapSizeFor(players);
  const h = w;
  const q = w / 2;
  const rng = new Rng((seed ^ 0x5bd1e995) | 0);
  const n1 = valueNoise(rng, w, h, 14);
  const n2 = valueNoise(rng, w, h, 6);
  const n3 = valueNoise(rng, w, h, 4);
  const th = THRESHOLDS[type];
  const tiles = new Uint8Array(w * h);
  for (let i = 0; i < tiles.length; i++) {
    const n = 0.62 * n1[i]! + 0.38 * n2[i]!;
    tiles[i] = n < th.water ? T_WATER : n < th.sand ? T_SAND : n > th.rock ? T_ROCK : n3[i]! > 0.64 ? T_GROUND2 : T_GROUND;
  }

  // Map-type features, drawn in the top-left quadrant only.
  const set = (x: number, y: number, t: number): void => {
    if (x >= 0 && y >= 0 && x < q && y < q) tiles[y * w + x] = t;
  };
  // Points in the top-left quadrant that must be reachable from the main base.
  const hubs: [number, number][] = [];
  if (type === 'rivers') {
    const ford = Math.round(q * 0.45);
    for (let i = 0; i < q; i++) {
      for (const k of [q - 2, q - 1]) {
        set(k, i, T_WATER);
        set(i, k, T_WATER);
      }
      if (i < q - 2) {
        if (isWalkTile(tiles[i * w + q - 3]!)) set(q - 3, i, T_SAND);
        if (isWalkTile(tiles[(q - 3) * w + i]!)) set(i, q - 3, T_SAND);
      }
    }
    for (let d = -1; d <= 1; d++) {
      for (const k of [q - 3, q - 2, q - 1]) {
        set(k, ford + d, T_SAND);
        set(ford + d, k, T_SAND);
      }
    }
    hubs.push([q - 1, ford], [ford, q - 1]);
  } else if (type === 'crater') {
    const r = q * 0.42;
    for (let y = 0; y < q; y++) {
      for (let x = 0; x < q; x++) {
        const dx = x + 0.5 - q;
        const dy = y + 0.5 - q;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < r) set(x, y, T_WATER);
        else if (d < r + 2) set(x, y, T_SAND);
      }
    }
    const edge = Math.round(q * 0.3);
    hubs.push([q - 1, edge], [edge, q - 1]);
  } else if (type === 'plains') {
    const edge = Math.round(q * 0.4);
    hubs.push([q - 1, edge], [edge, q - 1]);
  } else if (type === 'canyons') {
    hubs.push([q - 1, Math.round(q * 0.42)]);
  }

  const sites = quadrantSites(q);
  const center = (s: Site): [number, number] => [s.tx + CORE_W / 2, s.ty + CORE_H / 2];
  // Work on the top-left quadrant only; mirroring makes the rest.
  for (const s of sites) {
    const [cx, cy] = center(s);
    clearCircle(tiles, w, h, cx, cy, type === 'canyons' ? 8 : 9);
    for (const p of orePatches(s)) clearCircle(tiles, w, h, p.tx + 0.5, p.ty + 0.5, 1.5);
  }
  if (type !== 'crater') {
    clearCircle(tiles, w, h, q, q, type === 'rivers' ? 4 : 3);
    hubs.push([q - 1, q - 1]);
  }
  for (const [hx, hy] of hubs) clearCircle(tiles, w, h, hx + 0.5, hy + 0.5, 1.5);
  mirrorQuadrants(tiles, w, h);

  const main = sites[0]!;
  const mx = main.tx + 2;
  const my = main.ty + 1;
  for (let attempt = 0; attempt < 4; attempt++) {
    const reach = flood(tiles, w, h, mx, my);
    let changed = false;
    for (const s of sites) {
      const sx = s.tx + 2;
      const sy = s.ty + 1;
      if (!reach[sy * w + sx]) {
        carveLine(tiles, w, h, mx, my, sx, sy);
        changed = true;
      }
    }
    for (const [hx, hy] of hubs) {
      if (!reach[hy * w + hx]) {
        carveLine(tiles, w, h, mx, my, hx, hy);
        changed = true;
      }
    }
    if (!changed) break;
    mirrorQuadrants(tiles, w, h);
  }
  // Fill unreachable pockets so units never get trapped.
  const reach = flood(tiles, w, h, mx, my);
  for (let i = 0; i < tiles.length; i++) if (isWalkTile(tiles[i]!) && !reach[i]) tiles[i] = T_ROCK;

  const ore: GeneratedMap['ore'] = [];
  for (const s of sites) {
    for (const p of orePatches(s)) {
      for (const m of mirrorRect(p.tx, p.ty, 1, 1, w, h)) {
        tiles[m.ty * w + m.tx] = T_GROUND;
        ore.push({ tx: m.tx, ty: m.ty, amount: s.amount });
      }
    }
  }

  const walk = new Uint8Array(w * h);
  for (let i = 0; i < tiles.length; i++) walk[i] = isWalkTile(tiles[i]!) ? 1 : 0;

  const expansions: Spot[] = [];
  for (const s of sites) if (!s.main) expansions.push(...mirrorRect(s.tx, s.ty, CORE_W, CORE_H, w, h));
  return {
    map: { w, h, tiles, walk },
    starts: mirrorRect(main.tx, main.ty, CORE_W, CORE_H, w, h),
    expansions,
    ore,
  };
}
