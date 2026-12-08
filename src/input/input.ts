import { SUB, TILE_PX } from '../config';
import type { Game } from '../game';
import { BUILDINGS, FACTIONS, isWorker } from '../sim/defs';
import { rectDistRaw } from '../sim/math';
import type { BuildingType, Entity } from '../sim/types';
import { canPlace, entityExploredBy, entityVisibleTo, isHostile } from '../sim/world';
import { getCommands } from '../ui/commands';
import type { TargetCmd } from '../view';

const EDGE = 14;
const EDGE_SPEED = 900; // screen px per second
const KEY_SPEED = 900;

/**
 * Mouse and keyboard handling. Turns input into selection changes and Commands.
 * Never changes simulation state directly.
 */
export class Input {
  game: Game | null = null;
  private canvas: HTMLCanvasElement;
  private keys = new Set<string>();
  private dragStart: { x: number; y: number } | null = null;
  private panDrag: { x: number; y: number } | null = null;
  private mouseIn = false;
  /** Last pointer position in canvas pixels, tracked even between matches (-1 until known). */
  private px = -1;
  private py = -1;
  private lastClick = { id: 0, t: 0 };
  private lastGroupKey = { k: -1, t: 0 };
  private coreCycle = 0;
  onPause: () => void = () => {};
  onMarker: (wx: number, wy: number, color: number) => void = () => {};
  onMessage: (text: string) => void = () => {};
  onChatKey: () => void = () => {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mouseleave', () => (this.mouseIn = false));
    document.addEventListener('mouseenter', () => (this.mouseIn = true));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseIn = false;
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key));
  }

  attach(game: Game): void {
    this.game = game;
    this.dragStart = null;
    this.panDrag = null;
    if (this.px >= 0) {
      game.view.mouseX = this.px;
      game.view.mouseY = this.py;
    }
  }

  /** Per-frame camera scrolling from keys and screen edges. */
  update(dtMs: number): void {
    const g = this.game;
    if (!g || g.paused) return;
    const dt = Math.min(dtMs, 50) / 1000;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('ArrowLeft')) dx -= KEY_SPEED * dt;
    if (this.keys.has('ArrowRight')) dx += KEY_SPEED * dt;
    if (this.keys.has('ArrowUp')) dy -= KEY_SPEED * dt;
    if (this.keys.has('ArrowDown')) dy += KEY_SPEED * dt;
    if (this.mouseIn && this.px >= 0 && !this.panDrag && !this.dragStart) {
      const mx = this.px;
      const my = this.py;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (mx <= EDGE) dx -= EDGE_SPEED * dt;
      if (mx >= w - EDGE) dx += EDGE_SPEED * dt;
      if (my <= EDGE) dy -= EDGE_SPEED * dt;
      if (my >= h - EDGE) dy += EDGE_SPEED * dt;
    }
    if (dx || dy) {
      g.camera.pan(dx, dy);
      this.refreshPointer();
    }
  }

  private refreshPointer(): void {
    const g = this.game;
    if (!g) return;
    const [wx, wy] = g.camera.screenToWorld(g.view.mouseX, g.view.mouseY);
    g.view.worldX = wx;
    g.view.worldY = wy;
    g.view.hover = this.entityAt(wx, wy)?.id ?? 0;
    this.updatePlacement();
  }

  private local(e: MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  /** World px to sub-units. */
  private toSub(v: number): number {
    return Math.round((v / TILE_PX) * SUB);
  }

  entityAt(wx: number, wy: number): Entity | null {
    const g = this.game;
    if (!g) return null;
    const sx = this.toSub(wx);
    const sy = this.toSub(wy);
    const p = g.view.player;
    let best: Entity | null = null;
    let bestScore = Infinity;
    for (const e of g.state.entities.values()) {
      if (e.dead) continue;
      const visible = g.spectating || e.owner === p || (e.kind === 'resource' ? entityExploredBy(g.state, p, e) : entityVisibleTo(g.state, p, e));
      if (!visible) continue;
      let d: number;
      if (e.kind === 'unit') {
        d = Math.hypot(e.x - sx, e.y - sy) - e.r - 40;
        if (d > 0) continue;
        d -= 1000; // units win over buildings
      } else {
        d = rectDistRaw(e.tx * SUB, e.ty * SUB, (e.tx + e.w) * SUB, (e.ty + e.h) * SUB, sx, sy);
        if (d > 0) continue;
      }
      if (d < bestScore) {
        bestScore = d;
        best = e;
      }
    }
    return best;
  }

  private updatePlacement(): void {
    const g = this.game;
    if (!g) return;
    const m = g.view.mode;
    if (!m || m.k !== 'build') {
      g.view.placement = null;
      return;
    }
    const def = BUILDINGS[m.b];
    const tx = Math.round(g.view.worldX / TILE_PX - def.w / 2);
    const ty = Math.round(g.view.worldY / TILE_PX - def.h / 2);
    g.view.placement = { b: m.b, tx, ty, ok: this.placementOk(m.b, tx, ty) };
  }

  private placementOk(b: BuildingType, tx: number, ty: number): boolean {
    const g = this.game!;
    const def = BUILDINGS[b];
    if (!canPlace(g.state, g.view.player, b, tx, ty).ok) return false;
    const ex = g.state.fog[g.view.player]!.explored;
    for (let y = ty; y < ty + def.h; y++) {
      for (let x = tx; x < tx + def.w; x++) if (!ex[y * g.state.map.w + x]) return false;
    }
    return true;
  }

  private ownSelected(): Entity[] {
    const g = this.game!;
    return g.view.selection
      .map((id) => g.state.entities.get(id))
      .filter((e): e is Entity => !!e && !e.dead && e.owner === g.view.player);
  }

  // ------------------------------------------------------------------ mouse

  private onDown(e: MouseEvent): void {
    const g = this.game;
    if (!g || g.paused || g.ended) return;
    const [mx, my] = this.local(e);
    g.view.mouseX = mx;
    g.view.mouseY = my;
    this.refreshPointer();
    if (e.button === 1) {
      e.preventDefault();
      this.panDrag = { x: mx, y: my };
      return;
    }
    if (e.button === 2) {
      if (g.view.mode) {
        g.view.mode = null;
        g.view.placement = null;
        return;
      }
      this.smartCommand(e.shiftKey);
      return;
    }
    if (e.button !== 0) return;
    const mode = g.view.mode;
    if (mode?.k === 'build') {
      this.placeBuilding(mode.b, e.shiftKey);
      return;
    }
    if (mode?.k === 'target') {
      this.targetCommand(mode.cmd, g.view.worldX, g.view.worldY, e.shiftKey);
      if (!e.shiftKey) g.view.mode = null;
      return;
    }
    this.dragStart = { x: mx, y: my };
    g.view.box = { x0: mx, y0: my, x1: mx, y1: my };
  }

  private onMove(e: MouseEvent): void {
    const [mx, my] = this.local(e);
    this.px = mx;
    this.py = my;
    this.mouseIn = true;
    const g = this.game;
    if (!g) return;
    if (this.panDrag) {
      g.camera.pan(this.panDrag.x - mx, this.panDrag.y - my);
      this.panDrag = { x: mx, y: my };
    }
    g.view.mouseX = mx;
    g.view.mouseY = my;
    if (this.dragStart && g.view.box) {
      g.view.box.x1 = mx;
      g.view.box.y1 = my;
    }
    this.refreshPointer();
  }

  private onUp(e: MouseEvent): void {
    const g = this.game;
    if (!g) return;
    if (e.button === 1) {
      this.panDrag = null;
      return;
    }
    if (e.button !== 0 || !this.dragStart) return;
    const b = g.view.box!;
    this.dragStart = null;
    g.view.box = null;
    if (Math.abs(b.x1 - b.x0) > 6 || Math.abs(b.y1 - b.y0) > 6) this.boxSelect(b, e.shiftKey);
    else this.clickSelect(e.shiftKey, e.ctrlKey || e.metaKey);
  }

  private onWheel(e: WheelEvent): void {
    const g = this.game;
    if (!g) return;
    e.preventDefault();
    const [mx, my] = this.local(e);
    g.camera.zoomAt(mx, my, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    this.refreshPointer();
  }

  // ------------------------------------------------------------------ selection

  private boxSelect(b: { x0: number; y0: number; x1: number; y1: number }, add: boolean): void {
    const g = this.game!;
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1);
    const y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    const inBox = (e: Entity): boolean => {
      const [sx, sy] = g.camera.worldToScreen((e.x / SUB) * TILE_PX, (e.y / SUB) * TILE_PX);
      const pad = e.kind === 'unit' ? (e.r / SUB) * TILE_PX * g.camera.zoom : 0;
      return sx + pad >= x0 && sx - pad <= x1 && sy + pad >= y0 && sy - pad <= y1;
    };
    const mine = [...g.state.entities.values()].filter((e) => !e.dead && e.owner === g.view.player && inBox(e));
    let pick = mine.filter((e) => e.kind === 'unit');
    if (!pick.length) pick = mine.filter((e) => e.kind === 'building');
    const ids = pick.map((e) => e.id);
    if (add) {
      const set = new Set(this.ownSelected().map((e) => e.id));
      for (const id of ids) set.add(id);
      g.view.selection = [...set];
    } else if (ids.length) {
      g.view.selection = ids;
    } else {
      g.view.selection = [];
    }
  }

  private clickSelect(add: boolean, sameType: boolean): void {
    const g = this.game!;
    const t = this.entityAt(g.view.worldX, g.view.worldY);
    const now = performance.now();
    if (!t) {
      if (!add) g.view.selection = [];
      return;
    }
    if (t.owner !== g.view.player) {
      g.view.selection = [t.id];
      return;
    }
    const dbl = this.lastClick.id === t.id && now - this.lastClick.t < 350;
    this.lastClick = { id: t.id, t: now };
    if (dbl || sameType) {
      const onScreen = [...g.state.entities.values()].filter((e) => {
        if (e.dead || e.owner !== g.view.player || e.type !== t.type) return false;
        const [sx, sy] = g.camera.worldToScreen((e.x / SUB) * TILE_PX, (e.y / SUB) * TILE_PX);
        return sx >= 0 && sy >= 0 && sx <= g.camera.viewW && sy <= g.camera.viewH;
      });
      g.view.selection = onScreen.map((e) => e.id);
      return;
    }
    if (add) {
      const cur = this.ownSelected().map((e) => e.id);
      g.view.selection = cur.includes(t.id) ? cur.filter((id) => id !== t.id) : [...cur, t.id];
    } else {
      g.view.selection = [t.id];
    }
  }

  // ------------------------------------------------------------------ commands

  private smartCommand(queue: boolean): void {
    const g = this.game!;
    const p = g.view.player;
    const sel = this.ownSelected();
    if (!sel.length) return;
    const units = sel.filter((e) => e.kind === 'unit');
    const wx = g.view.worldX;
    const wy = g.view.worldY;
    const x = this.toSub(wx);
    const y = this.toSub(wy);
    const target = this.entityAt(wx, wy);
    if (!units.length) {
      g.issue({ t: 'rally', player: p, ids: sel.map((b) => b.id), x, y, target: target?.kind === 'resource' ? target.id : 0 });
      this.onMarker(wx, wy, 0x4dff88);
      return;
    }
    const ids = units.map((u) => u.id);
    if (target && isHostile(g.state, p, target)) {
      g.issue({ t: 'attack', player: p, ids, target: target.id, queue });
      this.onMarker(wx, wy, 0xff5050);
      return;
    }
    if (target && target.kind === 'resource') {
      g.issue({ t: 'gather', player: p, ids, target: target.id, queue });
      this.onMarker(wx, wy, 0x4fe3ff);
      return;
    }
    // Directorate Rigs: right-click an unfinished or damaged own structure to work on it.
    if (target && target.owner === p && target.kind === 'building' && (!target.built || target.hp < target.maxHp)) {
      const fixers = units.filter((u) => isWorker(u.type) && FACTIONS[g.state.players[p]!.faction].repair).map((u) => u.id);
      if (fixers.length) {
        g.issue({ t: 'repair', player: p, ids: fixers, target: target.id, queue });
        const rest = ids.filter((id) => !fixers.includes(id));
        if (rest.length) g.issue({ t: 'move', player: p, ids: rest, x, y, queue });
        this.onMarker(wx, wy, 0xf0b429);
        return;
      }
    }
    if (target && target.owner === p && target.kind === 'building' && BUILDINGS[target.type as BuildingType].dropoff && target.built) {
      const carriers = units.filter((u) => isWorker(u.type) && u.carrying > 0).map((u) => u.id);
      if (carriers.length) g.issue({ t: 'return', player: p, ids: carriers, queue });
      const rest = ids.filter((id) => !carriers.includes(id));
      if (rest.length) g.issue({ t: 'move', player: p, ids: rest, x, y, queue });
      this.onMarker(wx, wy, 0x4dff88);
      return;
    }
    g.issue({ t: 'move', player: p, ids, x, y, queue });
    this.onMarker(wx, wy, 0x4dff88);
  }

  /** Issue a targeted command at a world-pixel position (also used by the minimap). */
  targetCommand(cmd: TargetCmd, wx: number, wy: number, queue: boolean, allowEntity = true): void {
    const g = this.game!;
    const p = g.view.player;
    const sel = this.ownSelected();
    const ids = sel.filter((e) => e.kind === 'unit').map((e) => e.id);
    const x = this.toSub(wx);
    const y = this.toSub(wy);
    const target = allowEntity ? this.entityAt(wx, wy) : null;
    if (cmd === 'rally') {
      const bids = sel.filter((e) => e.kind === 'building').map((e) => e.id);
      g.issue({ t: 'rally', player: p, ids: bids, x, y, target: target?.kind === 'resource' ? target.id : 0 });
      this.onMarker(wx, wy, 0x4dff88);
      return;
    }
    if (!ids.length) return;
    if (cmd === 'gather') {
      if (target?.kind === 'resource') g.issue({ t: 'gather', player: p, ids, target: target.id, queue });
      this.onMarker(wx, wy, 0x4fe3ff);
      return;
    }
    if (cmd === 'repair') {
      if (target && target.owner === p && target.kind === 'building') g.issue({ t: 'repair', player: p, ids, target: target.id, queue });
      else this.onMessage('Pick one of your structures to repair');
      this.onMarker(wx, wy, 0xf0b429);
      return;
    }
    if (cmd === 'attackMove') {
      if (target && isHostile(g.state, p, target)) g.issue({ t: 'attack', player: p, ids, target: target.id, queue });
      else g.issue({ t: 'attackMove', player: p, ids, x, y, queue });
      this.onMarker(wx, wy, 0xff5050);
      return;
    }
    g.issue({ t: 'move', player: p, ids, x, y, queue });
    this.onMarker(wx, wy, 0x4dff88);
  }

  /** Right-click on the minimap. */
  minimapCommand(wx: number, wy: number, queue: boolean): void {
    const g = this.game;
    if (!g) return;
    const sel = this.ownSelected();
    if (!sel.length) return;
    if (sel.some((e) => e.kind === 'unit')) this.targetCommand('move', wx, wy, queue, false);
    else this.targetCommand('rally', wx, wy, queue, false);
  }

  private placeBuilding(b: BuildingType, keep: boolean): void {
    const g = this.game!;
    const pl = g.view.placement;
    if (!pl) return;
    if (!pl.ok) {
      this.onMessage("Can't build there");
      return;
    }
    const workers = this.ownSelected().filter((e) => isWorker(e.type));
    if (!workers.length) {
      g.view.mode = null;
      return;
    }
    const cx = (pl.tx + BUILDINGS[b].w / 2) * SUB;
    const cy = (pl.ty + BUILDINGS[b].h / 2) * SUB;
    const w = workers.reduce((a, c) => (Math.hypot(c.x - cx, c.y - cy) < Math.hypot(a.x - cx, a.y - cy) ? c : a));
    // Send the builder back to work afterwards.
    const res = w.order?.k === 'gather' ? w.order.target : 0;
    g.issue({ t: 'build', player: g.view.player, id: w.id, b, tx: pl.tx, ty: pl.ty, queue: keep });
    if (res && !keep) g.issue({ t: 'gather', player: g.view.player, ids: [w.id], target: res, queue: true });
    if (!keep) {
      g.view.mode = null;
      g.view.placement = null;
    }
  }

  // ------------------------------------------------------------------ keyboard

  private onKey(e: KeyboardEvent): void {
    const g = this.game;
    if (!g) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    this.keys.add(e.key);
    if (e.key === 'F10' || e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      this.onPause();
      return;
    }
    if (e.key === 'Enter' && g.online) {
      e.preventDefault();
      this.onChatKey();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (g.view.mode) {
        g.view.mode = null;
        g.view.placement = null;
      } else if (g.view.selection.length) g.view.selection = [];
      else this.onPause();
      return;
    }
    if (g.paused || g.ended) return;
    if (e.key === 'F3') {
      e.preventDefault();
      g.view.debug = !g.view.debug;
      return;
    }
    if (e.key === 'F4') {
      e.preventDefault();
      g.view.showGrid = !g.view.showGrid;
      return;
    }
    if (e.key === 'F1') {
      e.preventDefault();
      this.selectIdleWorker();
      return;
    }
    if (e.key === 'F2') {
      e.preventDefault();
      const army = [...g.state.entities.values()].filter((u) => !u.dead && u.owner === g.view.player && u.kind === 'unit' && !isWorker(u.type));
      g.view.selection = army.map((u) => u.id);
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      if (g.lastAlert) g.camera.centerOn((g.lastAlert.x / SUB) * TILE_PX, (g.lastAlert.y / SUB) * TILE_PX);
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      const cores = [...g.state.entities.values()].filter((c) => !c.dead && c.owner === g.view.player && c.kind === 'building' && BUILDINGS[c.type as BuildingType].main);
      if (cores.length) {
        const c = cores[this.coreCycle++ % cores.length]!;
        g.view.selection = [c.id];
        g.camera.centerOn((c.x / SUB) * TILE_PX, (c.y / SUB) * TILE_PX);
      }
      return;
    }
    const digit = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : -1;
    if (digit >= 0 && digit <= 9) {
      e.preventDefault();
      this.controlGroup(digit, e.ctrlKey || e.metaKey, e.shiftKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toUpperCase() : '';
    if (!k) return;
    const btn = getCommands(g).find((b) => b.key === k);
    if (btn && btn.enabled) {
      e.preventDefault();
      btn.run();
      this.updatePlacement();
    }
  }

  private controlGroup(n: number, assign: boolean, add: boolean): void {
    const g = this.game!;
    const v = g.view;
    const own = this.ownSelected().map((e) => e.id);
    if (assign) {
      v.groups[n] = own;
      return;
    }
    if (add) {
      v.groups[n] = [...new Set([...v.groups[n]!, ...own])];
      return;
    }
    const alive = v.groups[n]!.filter((id) => {
      const e = g.state.entities.get(id);
      return e && !e.dead;
    });
    v.groups[n] = alive;
    if (!alive.length) return;
    const now = performance.now();
    if (this.lastGroupKey.k === n && now - this.lastGroupKey.t < 350) {
      const e = g.state.entities.get(alive[0]!)!;
      g.camera.centerOn((e.x / SUB) * TILE_PX, (e.y / SUB) * TILE_PX);
    }
    this.lastGroupKey = { k: n, t: now };
    v.selection = [...alive];
  }

  private selectIdleWorker(): void {
    const g = this.game!;
    const idle = [...g.state.entities.values()].filter((e) => !e.dead && e.owner === g.view.player && isWorker(e.type) && !e.order);
    if (!idle.length) return;
    const cur = g.view.selection.length === 1 ? g.view.selection[0] : 0;
    const i = idle.findIndex((w) => w.id === cur);
    const w = idle[(i + 1) % idle.length]!;
    g.view.selection = [w.id];
    g.camera.centerOn((w.x / SUB) * TILE_PX, (w.y / SUB) * TILE_PX);
  }
}
