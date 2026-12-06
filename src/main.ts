import './ui/style.css';
import { SUB, TILE_PX } from './config';
import { Game, type MatchOptions } from './game';
import { Input } from './input/input';
import { Renderer } from './render/renderer';
import { Hud } from './ui/hud';
import { Menus } from './ui/menu';
import { Minimap } from './ui/minimap';
import { addUnit } from './sim/world';
import type { UnitType } from './sim/types';

const HUD_HEIGHT = 200;
const TOP_HEIGHT = 36;

async function boot(): Promise<void> {
  const stage = document.getElementById('stage')!;
  const renderer = new Renderer();
  await renderer.init(stage);

  const hud = new Hud();
  const minimap = new Minimap(document.getElementById('minimap') as HTMLCanvasElement);
  const menus = new Menus();
  const input = new Input(renderer.canvas);
  let game: Game | null = null;
  let lastOpts: MatchOptions | null = null;

  const listener = {
    onEvents(g: Game, events: Game['state']['events']) {
      for (const ev of events) {
        if (ev.k === 'msg' && ev.player === g.view.player) hud.message(ev.text);
        else if (ev.k === 'alert' && ev.player === g.view.player) {
          hud.message('We are under attack', 'alert');
          minimap.ping(ev.x, ev.y);
        }
      }
    },
    onEnd(g: Game) {
      setTimeout(() => menus.showEnd(g.state, g.view.player, g.opts.difficulty), 1200);
    },
  };

  const start = (opts: MatchOptions): void => {
    lastOpts = opts;
    game = new Game(opts, renderer, listener);
    game.camera.bottomInset = HUD_HEIGHT;
    game.camera.topInset = TOP_HEIGHT;
    const me = game.state.players[0]!;
    game.camera.centerOn((me.startX / SUB) * TILE_PX, (me.startY / SUB) * TILE_PX + 2 * TILE_PX);
    input.game = game;
    hud.bind(game);
    minimap.bind(game);
    menus.show(null);
    document.body.classList.add('playing');
    hud.message('Mine ore, build a Garrison, and destroy every enemy structure.');
  };

  const setPaused = (p: boolean): void => {
    if (!game || game.ended) return;
    game.paused = p;
    menus.show(p ? 'pause' : null);
  };

  menus.onStart = start;
  menus.onResume = () => setPaused(false);
  menus.onRestart = () => lastOpts && start(lastOpts);
  menus.onQuit = () => {
    game = null;
    input.game = null;
    document.body.classList.remove('playing');
    menus.show('main');
  };
  input.onPause = () => game && setPaused(!game.paused);
  document.getElementById('menu-btn')!.addEventListener('click', () => game && setPaused(true));
  input.onMarker = (wx, wy, color) => renderer.addMarker(wx, wy, color, performance.now());
  input.onMessage = (t) => hud.message(t);

  minimap.onCenter = (wx, wy) => game?.camera.centerOn(wx, wy);
  minimap.onCommand = (wx, wy, shift) => input.minimapCommand(wx, wy, shift);
  minimap.onTarget = (wx, wy, shift) => {
    const m = game?.view.mode;
    if (!game || !m || m.k !== 'target') return false;
    input.targetCommand(m.cmd, wx, wy, shift, false);
    if (!shift) game.view.mode = null;
    return true;
  };

  window.addEventListener('resize', () => {
    if (!game) return;
    game.camera.viewW = window.innerWidth;
    game.camera.viewH = window.innerHeight;
    game.camera.clamp();
  });

  renderer.app.ticker.add((ticker) => {
    const now = performance.now();
    if (!game) return;
    game.camera.viewW = renderer.canvas.clientWidth;
    game.camera.viewH = renderer.canvas.clientHeight;
    input.update(ticker.deltaMS);
    game.frame(ticker.deltaMS, now);
    hud.update(now);
    minimap.draw(now);
  });

  // Expose for debugging and automated checks.
  (window as unknown as { lodestrike: unknown }).lodestrike = {
    get game() {
      return game;
    },
    start,
    /** Debug helper: spawn a unit at a tile. */
    spawn(type: UnitType, owner: number, tx: number, ty: number) {
      if (game) return addUnit(game.state, type, owner, tx * SUB + SUB / 2, ty * SUB + SUB / 2).id;
      return 0;
    },
  };

  menus.show('main');
}

void boot();
