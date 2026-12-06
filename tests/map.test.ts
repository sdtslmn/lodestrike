import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';

function reachable(walk: Uint8Array, w: number, h: number, sx: number, sy: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const st = [sy * w + sx];
  seen[sy * w + sx] = 1;
  while (st.length) {
    const i = st.pop()!;
    const x = i % w, y = (i / w) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j] || !walk[j]) continue;
      seen[j] = 1;
      st.push(j);
    }
  }
  return seen;
}

describe('map generation', () => {
  it('is identical for the same seed', () => {
    const a = generateMap(42);
    const b = generateMap(42);
    expect(Array.from(a.map.tiles)).toEqual(Array.from(b.map.tiles));
    expect(a.ore).toEqual(b.ore);
  });
  it('differs between seeds', () => {
    expect(Array.from(generateMap(1).map.tiles)).not.toEqual(Array.from(generateMap(2).map.tiles));
  });
  it('is rotationally symmetric and fully connected', () => {
    for (const seed of [1, 7, 42, 1337, 98765]) {
      const g = generateMap(seed);
      const { w, h, tiles, walk } = g.map;
      for (let i = 0; i < tiles.length; i++) expect(tiles[i]).toBe(tiles[tiles.length - 1 - i]);
      const s = g.starts[0]!;
      const seen = reachable(walk, w, h, s.tx + 2, s.ty + 1);
      for (const st of [...g.starts, ...g.expansions]) expect(seen[(st.ty + 1) * w + st.tx + 2]).toBe(1);
      for (let i = 0; i < walk.length; i++) if (walk[i]) expect(seen[i]).toBe(1);
      expect(g.ore.length).toBe(2 * (8 + 6 + 6));
    }
  });
});
