import { SUB } from '../config';
import { BUILDINGS, UNITS, isBuildingType } from './defs';
import type { Entity, GameState, UnitType } from './types';

const circleCache = new Map<number, Int16Array>();

/** Tile offsets (dx,dy pairs) within radius r. */
export function circleOffsets(r: number): Int16Array {
  let c = circleCache.get(r);
  if (c) return c;
  const pts: number[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r + r) pts.push(dx, dy);
    }
  }
  c = new Int16Array(pts);
  circleCache.set(r, c);
  return c;
}

export function sightOf(e: Entity): number {
  if (e.kind === 'unit') return UNITS[e.type as UnitType].sight;
  if (isBuildingType(e.type)) return e.built ? BUILDINGS[e.type].sight : 3;
  return 0;
}

export function updateFog(state: GameState): void {
  const { w, h } = state.map;
  for (const f of state.fog) f.visible.fill(0);
  for (const e of state.entities.values()) {
    if (e.dead || e.owner < 0) continue;
    const vis = state.fog[e.owner]!.visible;
    const r = sightOf(e);
    const cx = Math.floor(e.x / SUB);
    const cy = Math.floor(e.y / SUB);
    const offs = circleOffsets(r);
    for (let k = 0; k < offs.length; k += 2) {
      const x = cx + offs[k]!;
      const y = cy + offs[k + 1]!;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      vis[y * w + x] = 1;
    }
  }
  for (const f of state.fog) {
    const v = f.visible;
    const ex = f.explored;
    for (let i = 0; i < v.length; i++) if (v[i]) ex[i] = 1;
  }
}
