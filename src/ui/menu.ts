import { VERSION } from '../config';
import type { Game } from '../game';
import { webrtcSupported } from '../net/session';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const CONTROLS_HTML = `
<table class="controls">
<tr><td>Left-click / drag</td><td>Select units or a building</td></tr>
<tr><td>Double-click / Ctrl+click</td><td>Select all of that type on screen</td></tr>
<tr><td>Right-click</td><td>Move, attack, mine ore, repair (Rigs), set rally point</td></tr>
<tr><td>Shift + command</td><td>Queue the order</td></tr>
<tr><td>A, then click</td><td>Attack-move (fight anything on the way)</td></tr>
<tr><td>S / H / M</td><td>Stop / Hold position / Move</td></tr>
<tr><td>Q W E R T (worker)</td><td>Build main, supply, production, defense, tech. F repairs (Rigs)</td></tr>
<tr><td>Q W E ... (building)</td><td>Train units or research. X cancels, Y sets rally</td></tr>
<tr><td>Ctrl+1..9 / 1..9</td><td>Assign / recall control group (double-tap to jump)</td></tr>
<tr><td>F1 / F2</td><td>Next idle worker / select whole army</td></tr>
<tr><td>Space / Backspace</td><td>Jump to last alert / cycle main bases</td></tr>
<tr><td>Enter (online)</td><td>Chat with everyone</td></tr>
<tr><td>Arrows, screen edge, middle-drag</td><td>Scroll. Mouse wheel zooms</td></tr>
<tr><td>Esc / P</td><td>Cancel or deselect / menu</td></tr>
</table>`;

export type Screen = 'main' | 'lobby' | 'pause' | 'end' | null;

/** Main menu, pause menu and end screen. */
export class Menus {
  onPlayBots: () => void = () => {};
  onHost: () => void = () => {};
  onJoin: (code: string) => void = () => {};
  onResume: () => void = () => {};
  onRestart: () => void = () => {};
  onQuit: () => void = () => {};
  onAgain: () => void = () => {};
  onWatch: () => void = () => {};

  constructor() {
    $('version').textContent = `v${VERSION}`;
    $('controls-main').innerHTML = CONTROLS_HTML;
    $('controls-pause').innerHTML = CONTROLS_HTML;
    const name = $<HTMLInputElement>('player-name');
    name.value = this.storedName();
    name.onchange = () => this.saveName(name.value);
    $('play-bots').onclick = () => this.onPlayBots();
    $('host-game').onclick = () => this.onHost();
    const code = $<HTMLInputElement>('join-code');
    code.oninput = () => (code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''));
    code.onkeydown = (e) => {
      if (e.key === 'Enter') this.onJoin(code.value);
    };
    $('join-game').onclick = () => this.onJoin(code.value);
    $('resume').onclick = () => this.onResume();
    $('restart').onclick = () => this.onRestart();
    $('quit').onclick = () => this.onQuit();
    $('again').onclick = () => this.onAgain();
    $('tomenu').onclick = () => this.onQuit();
    $('watch').onclick = () => this.onWatch();
    if (!webrtcSupported()) {
      $<HTMLButtonElement>('host-game').disabled = true;
      $<HTMLButtonElement>('join-game').disabled = true;
      this.status('Online play is not available in this browser.');
    }
  }

  get name(): string {
    const v = $<HTMLInputElement>('player-name').value.trim().slice(0, 20);
    return v || 'Commander';
  }

  private storedName(): string {
    try {
      return localStorage.getItem('riftclash.name') ?? localStorage.getItem('lodestrike.name') ?? '';
    } catch {
      return '';
    }
  }

  private saveName(v: string): void {
    try {
      localStorage.setItem('riftclash.name', v.trim().slice(0, 20));
    } catch {
      /* storage unavailable */
    }
  }

  status(text: string): void {
    $('menu-status').textContent = text;
  }

  busy(on: boolean): void {
    for (const id of ['play-bots', 'host-game', 'join-game']) $<HTMLButtonElement>(id).disabled = on || (id !== 'play-bots' && !webrtcSupported());
  }

  show(which: Screen): void {
    $('menu').classList.toggle('hidden', which !== 'main');
    $('lobby').classList.toggle('hidden', which !== 'lobby');
    $('pause').classList.toggle('hidden', which !== 'pause');
    $('end').classList.toggle('hidden', which !== 'end');
  }

  showPause(online: boolean): void {
    $('pause-title').textContent = online ? 'Menu' : 'Paused';
    $('pause-note').textContent = online ? 'The game keeps running while this menu is open.' : '';
    $('resume').textContent = online ? 'Back to game' : 'Resume';
    $('restart').classList.toggle('hidden', online);
    $('quit').textContent = online ? 'Leave game' : 'Quit to menu';
    this.show('pause');
  }

  /** End of the match, or the local player's elimination while it continues (`ongoing`). */
  showEnd(game: Game, ongoing: boolean, closedReason = ''): void {
    const s = game.state;
    const myTeam = s.players[game.local]!.team;
    const title = $('end-title');
    if (closedReason) {
      title.textContent = 'Disconnected';
      title.className = 'lose';
    } else if (ongoing) {
      title.textContent = 'You were eliminated';
      title.className = 'lose';
    } else if (s.winner === -2) {
      title.textContent = 'Draw';
      title.className = '';
    } else {
      const won = s.winner === myTeam;
      title.textContent = won ? 'Victory' : 'Defeat';
      title.className = won ? 'win' : 'lose';
    }
    const secs = Math.floor(s.tick / 20);
    const time = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const ps = game.config.players;
    const head = ps.map((p, i) => `<th style="color:${game.css[i]}">${esc(p.name)}${i === game.local ? ' (you)' : ''}</th>`).join('');
    const row = (label: string, f: (i: number) => number): string =>
      `<tr><td>${label}</td>${ps.map((_, i) => `<td>${f(i)}</td>`).join('')}</tr>`;
    const st = (i: number) => s.players[i]!.stats;
    const teams = new Set(ps.map((p) => p.team)).size;
    $('end-stats').innerHTML = `${closedReason ? `<p>${esc(closedReason)}</p>` : ''}
      <p>Game time ${time}${teams < ps.length ? ' · Teams' : ' · Free-for-all'}</p>
      <div class="scroll"><table class="stats-table"><tr><th></th>${head}</tr>
      ${teams < ps.length ? `<tr><td>Team</td>${ps.map((p) => `<td>${p.team + 1}</td>`).join('')}</tr>` : ''}
      ${row('Ore mined', (i) => st(i).oreMined)}${row('Ore spent', (i) => st(i).oreSpent)}
      ${row('Units trained', (i) => st(i).unitsTrained)}${row('Units lost', (i) => st(i).unitsLost)}
      ${row('Structures built', (i) => st(i).buildingsBuilt)}${row('Structures lost', (i) => st(i).buildingsLost)}
      ${row('Kills', (i) => st(i).kills)}</table></div>`;
    $('watch').classList.toggle('hidden', !ongoing || !!closedReason);
    $('again').classList.toggle('hidden', ongoing || game.online || !!closedReason);
    $('tomenu').textContent = game.online && ongoing ? 'Leave game' : 'Main menu';
    this.show('end');
  }
}
