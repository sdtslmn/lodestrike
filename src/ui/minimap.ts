import { SUB, TILE_PX } from '../config';
import type { Game } from '../game';
import { terrainMiniColors } from '../render/terrain';
import { entityExploredBy, entityVisibleTo } from '../sim/world';

/** 2D-canvas minimap with fog, units, camera frame and alert pings. */
export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private base: HTMLCanvasElement | null = null;
  private fogLayer: HTMLCanvasElement | null = null;
  private fogImg: ImageData | null = null;
  private game: Game | null = null;
  private last = 0;
  private pings: { x: number; y: number; t: number }[] = [];
  private dragging = false;
  onCenter: (wx: number, wy: number) => void = () => {};
  onCommand: (wx: number, wy: number, shift: boolean) => void = () => {};
  onTarget: (wx: number, wy: number, shift: boolean) => boolean = () => false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.game) return;
      const [wx, wy] = this.toWorld(e);
      if (e.button === 2) {
        this.onCommand(wx, wy, e.shiftKey);
        return;
      }
      if (e.button === 0) {
        if (this.onTarget(wx, wy, e.shiftKey)) return;
        this.dragging = true;
        this.onCenter(wx, wy);
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.dragging || !this.game) return;
      const [wx, wy] = this.toWorld(e);
      this.onCenter(wx, wy);
    });
    window.addEventListener('mouseup', () => (this.dragging = false));
  }

  private toWorld(e: MouseEvent): [number, number] {
    const g = this.game!;
    const r = this.canvas.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return [fx * g.state.map.w * TILE_PX, fy * g.state.map.h * TILE_PX];
  }

  bind(game: Game): void {
    this.game = game;
    this.pings = [];
    const { map } = game.state;
    const base = document.createElement('canvas');
    base.width = map.w;
    base.height = map.h;
    base.getContext('2d')!.putImageData(terrainMiniColors(map), 0, 0);
    this.base = base;
    this.fogLayer = document.createElement('canvas');
    this.fogLayer.width = map.w;
    this.fogLayer.height = map.h;
    this.fogImg = new ImageData(map.w, map.h);
  }

  ping(x: number, y: number): void {
    this.pings.push({ x, y, t: performance.now() });
  }

  draw(now: number): void {
    const g = this.game;
    if (!g || !this.base) return;
    if (now - this.last < 66) return;
    this.last = now;
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { map } = g.state;
    const sx = W / map.w;
    const sy = H / map.h;
    const p = g.view.player;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.base, 0, 0, W, H);

    // Fog
    const fog = g.state.fog[p]!;
    if (!g.spectating) {
      const fd = this.fogImg!.data;
      for (let i = 0; i < fog.visible.length; i++) fd[i * 4 + 3] = fog.visible[i] ? 0 : fog.explored[i] ? 128 : 235;
      this.fogLayer!.getContext('2d')!.putImageData(this.fogImg!, 0, 0);
      ctx.drawImage(this.fogLayer!, 0, 0, W, H);
    }

    for (const e of g.state.entities.values()) {
      if (e.dead) continue;
      if (e.kind === 'resource') {
        if (!g.spectating && !entityExploredBy(g.state, p, e)) continue;
        ctx.fillStyle = '#4fe3ff';
        ctx.fillRect(e.tx * sx, e.ty * sy, Math.max(2, sx), Math.max(2, sy));
        continue;
      }
      if (!g.spectating && e.owner !== p && !entityVisibleTo(g.state, p, e)) continue;
      ctx.fillStyle = g.css[e.owner] ?? '#fff';
      if (e.kind === 'building') {
        ctx.fillRect(e.tx * sx, e.ty * sy, e.w * sx, e.h * sy);
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.strokeRect(e.tx * sx + 0.5, e.ty * sy + 0.5, e.w * sx - 1, e.h * sy - 1);
      } else {
        const x = (e.x / SUB) * sx;
        const y = (e.y / SUB) * sy;
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }

    // Alert pings
    this.pings = this.pings.filter((pg) => now - pg.t < 3000);
    for (const pg of this.pings) {
      const t = ((now - pg.t) % 1000) / 1000;
      ctx.strokeStyle = `rgba(255,70,60,${1 - t})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc((pg.x / SUB) * sx, (pg.y / SUB) * sy, 4 + t * 14, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Camera frame
    const cam = g.camera;
    const k = sx / TILE_PX;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.strokeRect(cam.x * k + 0.5, cam.y * k + 0.5, (cam.viewW / cam.zoom) * k, (cam.viewH / cam.zoom) * k);
  }
}
