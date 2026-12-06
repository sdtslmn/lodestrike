import { MAP_H, MAP_W } from '../config';
import { ORE_EXPANSION, ORE_MAIN } from './defs';
import { Rng } from './rng';
import { T_GROUND, T_GROUND2, T_ROCK, T_SAND, T_WATER, type MapData } from './types';

export interface Spot {
  tx: number;
  ty: number;
}

export interface GeneratedMap {
  map: MapData;
  /** Top-left tile of each starting core (index 0 = top-left base, 1 = bottom-right base). */
  starts: Spot[];
  /** Top-left tiles of expansion core spots. */
  expansions: Spot[];
  ore: { tx: number; ty: number; amount: number }[];
}

type OreSide = 'left' | 'up' | 'right' | 'down';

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

/** Sites for the top-left player. The map is 180-degree rotationally symmetric. */
const SITES_A: Site[] = [
  { tx: 8, ty: 9, side: 'left', amount: ORE_MAIN, patches: 8, main: true },
  { tx: 8, ty: 38, side: 'left', amount: ORE_EXPANSION, patches: 6, main: false },
  { tx: 38, ty: 8, side: 'up', amount: ORE_EXPANSION, patches: 6, main: false },
];

const MIRROR_SIDE: Record<OreSide, OreSide> = { left: 'right', right: 'left', up: 'down', down: 'up' };

export function mirrorSite(s: Site, w: number, h: number): Site {
  return {
    ...s,
    tx: w - 1 - (s.tx + CORE_W - 1),
    ty: h - 1 - (s.ty + CORE_H - 1),
    side: MIRROR_SIDE[s.side],
  };
}

function siteCenter(s: Site): [number, number] {
  return [s.tx + 1 + (s.side === 'right' || s.side === 'down' ? 1 : 0), s.ty + 1];
}

function orePatches(s: Site): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < s.patches; i++) {
    const stagger = i % 2;
    switch (s.side) {
      case 'left':
        out.push({ tx: s.tx - 4 - stagger, ty: s.ty + 2 - s.patches / 2 + i });
        break;
      default:
        out.push({ tx: s.tx + 2 - s.patches / 2 + i, ty: s.ty - 4 - stagger });
        break;
    }
  }
  return out;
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
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const dx = x - cx;
      const dy = y - cy;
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
    clearCircle(tiles, w, h, x, y, 1);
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

/** Make the map 180-degree rotationally symmetric by copying the first half onto the second. */
function symmetrize(tiles: Uint8Array): void {
  const n = tiles.length;
  for (let i = 0; i < n; i++) {
    const m = n - 1 - i;
    if (i > m) tiles[i] = tiles[m]!;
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

export function generateMap(seed: number, w = MAP_W, h = MAP_H): GeneratedMap {
  const rng = new Rng((seed ^ 0x5bd1e995) | 0);
  const n1 = valueNoise(rng, w, h, 14);
  const n2 = valueNoise(rng, w, h, 6);
  const n3 = valueNoise(rng, w, h, 4);
  const tiles = new Uint8Array(w * h);
  for (let i = 0; i < tiles.length; i++) {
    const n = 0.62 * n1[i]! + 0.38 * n2[i]!;
    tiles[i] =
      n < 0.3 ? T_WATER : n < 0.35 ? T_SAND : n > 0.69 ? T_ROCK : n3[i]! > 0.64 ? T_GROUND2 : T_GROUND;
  }

  const sitesB = SITES_A.map((s) => mirrorSite(s, w, h));
  const allSites = [...SITES_A, ...sitesB];

  // Ore for the second player is the exact mirror of the first player's ore.
  const patches: { tx: number; ty: number; amount: number }[] = [];
  for (const s of SITES_A) {
    for (const p of orePatches(s)) {
      patches.push({ tx: p.tx, ty: p.ty, amount: s.amount });
      patches.push({ tx: w - 1 - p.tx, ty: h - 1 - p.ty, amount: s.amount });
    }
  }

  // Clear base areas and ore lines on both sides before symmetrizing.
  for (const s of allSites) {
    const [cx, cy] = siteCenter(s);
    clearCircle(tiles, w, h, cx, cy, 9);
  }
  for (const p of patches) clearCircle(tiles, w, h, p.tx, p.ty, 1);
  symmetrize(tiles);

  // Make sure every site is reachable from the first main base.
  const mainA = SITES_A[0]!;
  const [ax, ay] = siteCenter(mainA);
  for (let attempt = 0; attempt < 4; attempt++) {
    const reach = flood(tiles, w, h, ax, ay);
    let changed = false;
    for (const s of allSites) {
      const [cx, cy] = siteCenter(s);
      if (!reach[cy * w + cx]) {
        carveLine(tiles, w, h, ax, ay, cx, cy);
        changed = true;
      }
    }
    if (!changed) break;
    symmetrize(tiles);
  }
  // Fill any unreachable pockets so units never get trapped.
  const reach = flood(tiles, w, h, ax, ay);
  for (let i = 0; i < tiles.length; i++) {
    if (isWalkTile(tiles[i]!) && !reach[i]) tiles[i] = T_ROCK;
  }

  for (const p of patches) tiles[p.ty * w + p.tx] = T_GROUND;
  const ore = patches;

  const walk = new Uint8Array(w * h);
  for (let i = 0; i < tiles.length; i++) walk[i] = isWalkTile(tiles[i]!) ? 1 : 0;

  return {
    map: { w, h, tiles, walk },
    starts: [
      { tx: mainA.tx, ty: mainA.ty },
      { tx: sitesB[0]!.tx, ty: sitesB[0]!.ty },
    ],
    expansions: allSites.filter((s) => !s.main).map((s) => ({ tx: s.tx, ty: s.ty })),
    ore,
  };
}
