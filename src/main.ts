import './ui/style.css';
import { SUB, TILE_PX } from './config';
import { Game, type GameListener } from './game';
import { Input } from './input/input';
import type { MatchConfig } from './match';
import { ClientSession, HostSession, configFromLobby, normalizeCode, type LobbyState, type MatchLink } from './net/session';
import { Renderer } from './render/renderer';
import { BUILDINGS, FACTIONS, MODES, modeProduction } from './sim/defs';
import { MAP_TYPES } from './sim/map';
import { PLAYER_CSS } from './render/shapes';
import type { BuildingType, UnitType } from './sim/types';
import { addBuilding, addUnit } from './sim/world';
import { Hud } from './ui/hud';
import { LobbyUI, localLobby } from './ui/lobby';
import { Menus } from './ui/menu';
import { Minimap } from './ui/minimap';

const HUD_HEIGHT = 200;
const TOP_HEIGHT = 36;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const randomSeed = (): number => Math.floor(Math.random() * 1_000_000);

async function boot(): Promise<void> {
  const renderer = new Renderer();
  await renderer.init($('stage'));

  const hud = new Hud();
  const minimap = new Minimap($('minimap') as HTMLCanvasElement);
  const menus = new Menus();
  const lobby = new LobbyUI();
  const input = new Input(renderer.canvas);
  let game: Game | null = null;
  let session: HostSession | ClientSession | null = null;
  let localState: LobbyState | null = null;

  const listener: GameListener = {
    onEvents(g, events) {
      for (const ev of events) {
        if (ev.k === 'msg' && ev.player === g.local) hud.message(ev.text);
        else if (ev.k === 'alert' && ev.player === g.local) {
          hud.message('We are under attack', 'alert');
          minimap.ping(ev.x, ev.y);
        } else if (ev.k === 'eliminated' && ev.player !== g.local) {
          hud.message(`${g.nameOf(ev.player)} has been eliminated`, 'alert');
        }
      }
    },
    onEnd(g) {
      setTimeout(() => {
        if (game === g) menus.showEnd(g, false);
      }, 1200);
    },
    onEliminated(g) {
      setTimeout(() => {
        if (game === g && !g.ended) menus.showEnd(g, true);
      }, 1000);
    },
    onNotice: (t, k) => hud.message(t, k),
    onChat: (n, c, t) => hud.chat(n, PLAYER_CSS[c] ?? '#ccc', t),
    onClosed(reason) {
      if (game) menus.showEnd(game, false, reason);
    },
  };

  const chatBox = $('chatbox');
  const chatInput = $<HTMLInputElement>('chat-input');
  const hideChat = (): void => {
    chatBox.style.display = 'none';
    chatInput.value = '';
    chatInput.blur();
  };

  const startGame = (config: MatchConfig, local: number, link: MatchLink | null): void => {
    game?.leave();
    game = new Game(config, local, renderer, listener, link);
    game.camera.bottomInset = HUD_HEIGHT;
    game.camera.topInset = TOP_HEIGHT;
    const me = game.state.players[local]!;
    game.camera.centerOn((me.startX / SUB) * TILE_PX, (me.startY / SUB) * TILE_PX + 2 * TILE_PX);
    input.attach(game);
    hud.bind(game);
    minimap.bind(game);
    menus.show(null);
    hideChat();
    document.body.classList.add('playing');
    const fac = FACTIONS[me.faction];
    const mode = game.state.mode;
    const where = mode === 'classic' ? MAP_TYPES[game.state.mapType].name : `${MODES[mode].name} on ${MAP_TYPES[game.state.mapType].name}`;
    hud.message(`You lead the ${fac.name} in ${where}. Mine ore, build a ${BUILDINGS[modeProduction(fac, mode)].name}, and destroy every enemy structure.`);
    if (config.online) hud.message('Press Enter to chat.');
  };

  const toMenu = (status = ''): void => {
    game?.leave();
    game = null;
    input.game = null;
    session?.leave();
    session = null;
    hideChat();
    document.body.classList.remove('playing');
    menus.show('main');
    menus.busy(false);
    menus.status(status);
  };

  // ---------------------------------------------------------------- single player
  const startLocal = (): void => {
    if (localState) startGame(configFromLobby(localState, false), 0, null);
  };

  menus.onPlayBots = () => {
    localState = localState ?? localLobby(menus.name, randomSeed());
    localState.slots[0]!.name = menus.name;
    lobby.onChange = (s) => (localState = s);
    lobby.onStart = startLocal;
    lobby.onLeave = () => menus.show('main');
    lobby.onChat = () => {};
    lobby.show('local', localState, 0);
    menus.show('lobby');
  };

  // ---------------------------------------------------------------- hosting
  menus.onHost = async () => {
    menus.busy(true);
    menus.status('Creating a room...');
    const host = new HostSession(menus.name);
    let code: string;
    try {
      code = await host.open();
    } catch (err) {
      menus.status((err as Error).message);
      menus.busy(false);
      return;
    }
    session = host;
    menus.status('');
    host.onLobby = (s) => lobby.update(s, 0);
    host.onChat = (n, c, t) => lobby.addChat(n, c, t);
    host.onNotice = (t) => lobby.setStatus(t);
    lobby.onChange = (s) => host.setLobby(s);
    lobby.onStart = () => {
      const { config, local } = host.start();
      startGame(config, local, host);
    };
    lobby.onLeave = () => toMenu();
    lobby.onChat = (t) => host.sendChat(t);
    lobby.show('host', host.lobby, 0, code);
    lobby.addChat('', -1, 'Room created. Waiting for players.');
    menus.show('lobby');
  };

  // ---------------------------------------------------------------- joining
  menus.onJoin = async (raw) => {
    const code = normalizeCode(raw);
    if (code.length !== 5) {
      menus.status('Room codes are 5 letters.');
      return;
    }
    menus.busy(true);
    menus.status('Connecting...');
    const client = new ClientSession();
    const you = (s: LobbyState): number => s.slots.findIndex((sl) => sl.peerId === client.id);
    client.onLobby = (s) => lobby.update(s, you(s));
    client.onChat = (n, c, t) => lobby.addChat(n, c, t);
    client.onClosed = (reason) => {
      if (!game) toMenu(reason);
    };
    client.onStart = (config, local) => startGame(config, local, client);
    try {
      await client.join(code, menus.name);
    } catch (err) {
      menus.status((err as Error).message);
      menus.busy(false);
      return;
    }
    session = client;
    menus.status('');
    lobby.onChange = () => {};
    lobby.onStart = () => {};
    lobby.onLeave = () => toMenu();
    lobby.onChat = (t) => client.sendChat(t);
    lobby.onFaction = (f) => client.pickFaction(f);
    lobby.show('client', client.lobby!, you(client.lobby!), code);
    menus.show('lobby');
  };

  // ---------------------------------------------------------------- in-game menus
  const togglePause = (): void => {
    if (!game || game.ended) return;
    if (game.online) {
      const open = !$('pause').classList.contains('hidden');
      if (open) menus.show(null);
      else menus.showPause(true);
      return;
    }
    game.paused = !game.paused;
    if (game.paused) menus.showPause(false);
    else menus.show(null);
  };
  input.onPause = togglePause;
  $('menu-btn').addEventListener('click', () => {
    if (game && !game.ended && $('pause').classList.contains('hidden')) togglePause();
  });
  menus.onResume = () => {
    if (!game) return;
    game.paused = false;
    menus.show(null);
  };
  menus.onRestart = () => {
    if (game && !game.online) startGame(game.config, game.local, null);
  };
  menus.onQuit = () => toMenu();
  menus.onAgain = () => {
    if (!localState) return;
    localState.seed = randomSeed();
    startLocal();
  };
  menus.onWatch = () => {
    if (!game) return;
    game.spectating = true;
    renderer.revealAll = true;
    menus.show(null);
    hud.message('Spectating. The whole map is revealed.');
  };

  // ---------------------------------------------------------------- chat
  input.onChatKey = () => {
    if (!game?.link) return;
    chatBox.style.display = 'block';
    chatInput.focus();
  };
  chatInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const text = chatInput.value.trim();
      if (text) game?.link?.sendChat(text);
      hideChat();
    } else if (e.key === 'Escape') hideChat();
  });

  // ---------------------------------------------------------------- input, minimap, loop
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

  renderer.app.ticker.add((ticker) => {
    const now = performance.now();
    if (!game) return;
    const cw = renderer.canvas.clientWidth;
    const ch = renderer.canvas.clientHeight;
    if (cw > 0 && ch > 0) game.camera.resize(cw, ch);
    input.update(ticker.deltaMS);
    game.frame(ticker.deltaMS, now);
    hud.update(now);
    minimap.draw(now);
  });

  // Browsers stop animation frames in hidden tabs. Online matches keep simulating on a
  // timer so one player switching tabs does not freeze the game for everyone.
  let hiddenTimer: ReturnType<typeof setInterval> | null = null;
  let hiddenLast = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game?.online) {
      hiddenLast = performance.now();
      hiddenTimer = setInterval(() => {
        const now = performance.now();
        game?.frame(now - hiddenLast, now, 60, false);
        hiddenLast = now;
      }, 200);
    } else if (hiddenTimer) {
      clearInterval(hiddenTimer);
      hiddenTimer = null;
    }
  });

  // Debug and automated-check hooks.
  (window as unknown as { riftclash: unknown }).riftclash = {
    get game() {
      return game;
    },
    get session() {
      return session;
    },
    spawn(type: UnitType, owner: number, tx: number, ty: number) {
      if (game && !game.online) return addUnit(game.state, type, owner, tx * SUB + SUB / 2, ty * SUB + SUB / 2).id;
      return 0;
    },
    /** Debug helper: reveal the whole map (single player only). */
    reveal() {
      if (game && !game.online) renderer.revealAll = true;
    },
    /** Debug helper: place a finished structure (single player only). */
    build(type: BuildingType, owner: number, tx: number, ty: number) {
      if (game && !game.online) return addBuilding(game.state, type, owner, tx, ty, true).id;
      return 0;
    },
  };

  menus.show('main');
}

void boot();
