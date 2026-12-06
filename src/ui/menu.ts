import type { Difficulty } from '../ai/ai';
import { VERSION } from '../config';
import type { MatchOptions } from '../game';
import type { GameState } from '../sim/types';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export const CONTROLS_HTML = `
<table class="controls">
<tr><td>Left-click / drag</td><td>Select units or a building</td></tr>
<tr><td>Double-click / Ctrl+click</td><td>Select all of that type on screen</td></tr>
<tr><td>Right-click</td><td>Move, attack, mine ore, set rally point</td></tr>
<tr><td>Shift + command</td><td>Queue the order</td></tr>
<tr><td>A, then click</td><td>Attack-move (fight anything on the way)</td></tr>
<tr><td>S / H / M</td><td>Stop / Hold position / Move</td></tr>
<tr><td>Q W E R (Harvester)</td><td>Build Core, Habitat, Garrison, Turret</td></tr>
<tr><td>Q W E (building)</td><td>Train units. X cancels, Y sets rally</td></tr>
<tr><td>Ctrl+1..9 / 1..9</td><td>Assign / recall control group (double-tap to jump)</td></tr>
<tr><td>F1 / F2</td><td>Next idle Harvester / select whole army</td></tr>
<tr><td>Space / Backspace</td><td>Jump to last alert / cycle Command Cores</td></tr>
<tr><td>Arrows, screen edge, middle-drag</td><td>Scroll. Mouse wheel zooms</td></tr>
<tr><td>Esc / P</td><td>Cancel or deselect / pause menu</td></tr>
</table>`;

export class Menus {
  onStart: (o: MatchOptions) => void = () => {};
  onResume: () => void = () => {};
  onRestart: () => void = () => {};
  onQuit: () => void = () => {};
  private difficulty: Difficulty = 'normal';
  private speed = 1;

  constructor() {
    $('version').textContent = `v${VERSION}`;
    $('controls-main').innerHTML = CONTROLS_HTML;
    $('controls-pause').innerHTML = CONTROLS_HTML;
    $('seed').setAttribute('value', String(this.randomSeed()));
    document.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.onclick = () => {
        this.difficulty = b.dataset.diff as Difficulty;
        document.querySelectorAll('[data-diff]').forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) => {
      b.onclick = () => {
        this.speed = Number(b.dataset.speed);
        document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    $('reseed').onclick = () => (($('seed') as HTMLInputElement).value = String(this.randomSeed()));
    $('start').onclick = () => this.onStart(this.options());
    $('resume').onclick = () => this.onResume();
    $('restart').onclick = () => this.onRestart();
    $('quit').onclick = () => this.onQuit();
    $('again').onclick = () => {
      (($('seed') as HTMLInputElement).value = String(this.randomSeed()));
      this.onStart(this.options());
    };
    $('tomenu').onclick = () => this.onQuit();
  }

  private randomSeed(): number {
    return Math.floor(Math.random() * 1_000_000);
  }

  options(): MatchOptions {
    const seed = Math.abs(Math.floor(Number(($('seed') as HTMLInputElement).value))) || this.randomSeed();
    return { seed, difficulty: this.difficulty, speed: this.speed };
  }

  show(which: 'main' | 'pause' | 'end' | null): void {
    $('menu').classList.toggle('hidden', which !== 'main');
    $('pause').classList.toggle('hidden', which !== 'pause');
    $('end').classList.toggle('hidden', which !== 'end');
  }

  showEnd(state: GameState, player: number, difficulty: Difficulty): void {
    const won = state.winner === player;
    const draw = state.winner === 2;
    $('end-title').textContent = draw ? 'Draw' : won ? 'Victory' : 'Defeat';
    $('end-title').className = draw ? '' : won ? 'win' : 'lose';
    const s = Math.floor(state.tick / 20);
    const [a, b] = [state.players[player]!.stats, state.players[1 - player]!.stats];
    const row = (label: string, x: number, y: number): string => `<tr><td>${label}</td><td>${x}</td><td>${y}</td></tr>`;
    $('end-stats').innerHTML = `<p>Game length ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · Opponent: ${difficulty}</p>
      <table class="stats-table"><tr><th></th><th>You</th><th>Opponent</th></tr>
      ${row('Ore mined', a.oreMined, b.oreMined)}${row('Ore spent', a.oreSpent, b.oreSpent)}
      ${row('Units trained', a.unitsTrained, b.unitsTrained)}${row('Units lost', a.unitsLost, b.unitsLost)}
      ${row('Structures built', a.buildingsBuilt, b.buildingsBuilt)}${row('Structures lost', a.buildingsLost, b.buildingsLost)}
      ${row('Kills', a.kills, b.kills)}</table>`;
    this.show('end');
  }
}
