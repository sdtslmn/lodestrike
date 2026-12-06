import { AIController, type Difficulty } from './ai/ai';
import { MAP_H, MAP_W, SUB, TICK_MS, TILE_PX } from './config';
import { advance } from './loop';
import { Camera } from './render/camera';
import type { Renderer } from './render/renderer';
import { step } from './sim/step';
import type { Command, GameEvent, GameState } from './sim/types';
import { createGame, entityVisibleTo } from './sim/world';
import { newViewState, type ViewState } from './view';

export interface MatchOptions {
  seed: number;
  difficulty: Difficulty;
  speed: number;
}

export interface GameListener {
  onEvents(game: Game, events: readonly GameEvent[]): void;
  onEnd(game: Game): void;
}

/** One match: owns the simulation, the AI and the per-match view state. */
export class Game {
  readonly state: GameState;
  readonly view: ViewState;
  readonly camera: Camera;
  readonly ai: AIController;
  readonly opts: MatchOptions;
  paused = false;
  ended = false;
  private pending: Command[] = [];
  private acc = 0;
  simMs = 0;
  fps = 60;
  lastAlert: { x: number; y: number } | null = null;

  constructor(opts: MatchOptions, private renderer: Renderer, private listener: GameListener) {
    this.opts = opts;
    this.state = createGame({ seed: opts.seed });
    this.view = newViewState(0);
    this.camera = new Camera(MAP_W * TILE_PX, MAP_H * TILE_PX);
    this.ai = new AIController(1, opts.difficulty, opts.seed);
    renderer.setup(this.state, 0);
    const me = this.state.players[0]!;
    this.camera.viewW = renderer.canvas.clientWidth || window.innerWidth;
    this.camera.viewH = renderer.canvas.clientHeight || window.innerHeight;
    this.camera.centerOn((me.startX / SUB) * TILE_PX, (me.startY / SUB) * TILE_PX + 2 * TILE_PX);
  }

  issue(cmd: Command): void {
    if (!this.paused && !this.ended) this.pending.push(cmd);
  }

  /** Run n ticks immediately (debug and automated testing). */
  fastForward(n: number): void {
    for (let i = 0; i < n && !this.ended; i++) this.tick(performance.now());
  }

  private tick(now: number): void {
    const t0 = performance.now();
    const cmds = this.pending;
    this.pending = [];
    step(this.state, [...cmds, ...this.ai.update(this.state)]);
    this.simMs = this.simMs * 0.9 + (performance.now() - t0) * 0.1;
    const events = this.state.events;
    for (const ev of events) if (ev.k === 'alert' && ev.player === this.view.player) this.lastAlert = { x: ev.x, y: ev.y };
    this.renderer.onEvents(this.state, events, now);
    this.listener.onEvents(this, events);
    if (this.state.winner !== -1) {
      this.ended = true;
      this.listener.onEnd(this);
    }
  }

  frame(dtMs: number, now: number): void {
    this.fps = this.fps * 0.95 + (1000 / Math.max(1, dtMs)) * 0.05;
    if (!this.paused && !this.ended) {
      const r = advance(this.acc, dtMs * this.opts.speed, TICK_MS, 6);
      this.acc = r.acc;
      for (let i = 0; i < r.ticks && !this.ended; i++) this.tick(now);
    }
    this.pruneSelection();
    const alpha = this.paused || this.ended ? 1 : Math.min(1, this.acc / TICK_MS);
    this.renderer.render(this.state, alpha, this.camera, this.view, now);
  }

  private pruneSelection(): void {
    const v = this.view;
    if (!v.selection.length) return;
    const keep = v.selection.filter((id) => {
      const e = this.state.entities.get(id);
      return !!e && !e.dead && (e.owner === v.player || entityVisibleTo(this.state, v.player, e));
    });
    if (keep.length !== v.selection.length) v.selection = keep;
  }
}
