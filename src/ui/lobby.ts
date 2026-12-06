import type { Difficulty } from '../ai/ai';
import type { LobbySlot, LobbyState } from '../net/session';
import { lobbyProblem } from '../net/session';
import { PLAYER_CSS } from '../render/shapes';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export type LobbyMode = 'local' | 'host' | 'client';

const DIFFS: Difficulty[] = ['easy', 'normal', 'hard'];
const cap = (d: string): string => d[0]!.toUpperCase() + d.slice(1);

export function localLobby(name: string, seed: number): LobbyState {
  return {
    seed,
    speed: 1,
    slots: [
      { kind: 'human', name, team: 0, difficulty: 'normal', peerId: '' },
      { kind: 'bot', name: '', team: 1, difficulty: 'normal', peerId: '' },
      { kind: 'closed', name: '', team: 2, difficulty: 'normal', peerId: '' },
      { kind: 'closed', name: '', team: 3, difficulty: 'normal', peerId: '' },
    ],
  };
}

/** Lobby screen: four slots (human, bot, open, closed), teams, map seed and speed. */
export class LobbyUI {
  mode: LobbyMode = 'local';
  state: LobbyState = localLobby('You', 1);
  /** Slot index of the local player. */
  you = 0;
  onChange: (s: LobbyState) => void = () => {};
  onStart: () => void = () => {};
  onLeave: () => void = () => {};
  onChat: (text: string) => void = () => {};

  constructor() {
    $('lobby-start').onclick = () => this.onStart();
    $('lobby-leave').onclick = () => this.onLeave();
    $('lobby-reseed').onclick = () => this.edit((s) => (s.seed = Math.floor(Math.random() * 1_000_000)));
    $<HTMLInputElement>('lobby-seed').onchange = (e) => {
      const v = Math.abs(Math.floor(Number((e.target as HTMLInputElement).value))) || 1;
      this.edit((s) => (s.seed = v));
    };
    document.querySelectorAll<HTMLButtonElement>('#lobby-speed [data-speed]').forEach((b) => {
      b.onclick = () => this.edit((s) => (s.speed = Number(b.dataset.speed)));
    });
    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.onclick = () => this.preset(b.dataset.preset!);
    });
    $('copy-code').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('room-code').textContent ?? '');
        $('copy-code').textContent = 'Copied';
        setTimeout(() => ($('copy-code').textContent = 'Copy'), 1500);
      } catch {
        $('copy-code').textContent = 'Select and copy';
      }
    };
    $<HTMLInputElement>('lobby-input').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const input = e.target as HTMLInputElement;
      const text = input.value.trim();
      input.value = '';
      if (text) this.onChat(text);
    });
  }

  get editable(): boolean {
    return this.mode !== 'client';
  }

  show(mode: LobbyMode, state: LobbyState, you: number, code = ''): void {
    this.mode = mode;
    this.you = you;
    $('lobby-title').textContent = mode === 'local' ? 'Skirmish vs bots' : mode === 'host' ? 'Online lobby (you are the host)' : 'Online lobby';
    $('room').classList.toggle('hidden', mode === 'local');
    $('room-code').textContent = code;
    $('copy-code').classList.toggle('hidden', mode !== 'host');
    $('presets').classList.toggle('hidden', !this.editable);
    $('lobby-chat').classList.toggle('hidden', mode === 'local');
    $('lobby-log').innerHTML = '';
    $('lobby-start').classList.toggle('hidden', !this.editable);
    $('lobby-leave').textContent = mode === 'local' ? 'Back' : 'Leave lobby';
    this.update(state);
  }

  update(state: LobbyState, you = this.you): void {
    this.state = state;
    this.you = you;
    this.render();
  }

  addChat(name: string, color: number, text: string): void {
    const log = $('lobby-log');
    const who = name ? `<b style="color:${PLAYER_CSS[color] ?? '#ccc'}">${esc(name)}:</b> ` : '';
    log.insertAdjacentHTML('beforeend', `<div class="${name ? '' : 'sys'}">${who}${esc(text)}</div>`);
    log.scrollTop = log.scrollHeight;
  }

  setStatus(text: string): void {
    $('lobby-status').textContent = text;
  }

  private edit(fn: (s: LobbyState) => void): void {
    if (!this.editable) return;
    const next: LobbyState = JSON.parse(JSON.stringify(this.state));
    fn(next);
    this.state = next;
    this.render();
    this.onChange(next);
  }

  private preset(name: string): void {
    this.edit((s) => {
      const others = s.slots.map((sl, i) => ({ sl, i })).filter(({ i }) => i !== this.you);
      const want = name === '1v1' ? 2 : name === 'ffa3' ? 3 : 4;
      // Players who already joined keep their seats.
      let filled = 1 + others.filter(({ sl }) => sl.kind === 'human').length;
      for (const { sl } of others) {
        if (sl.kind === 'human') continue;
        if (filled < want) {
          // Online, leave seats open for rivals (switch them to bots if nobody comes). Offline, use bots.
          sl.kind = this.mode === 'host' ? 'open' : 'bot';
          filled++;
        } else sl.kind = 'closed';
      }
      // Teams: 2v2 pairs blue+green against red+yellow, otherwise everyone on their own team.
      const occupied = s.slots.map((sl, i) => ({ sl, i })).filter(({ sl }) => sl.kind === 'human' || sl.kind === 'bot');
      occupied.forEach(({ sl, i }, k) => {
        sl.team = name === '2v2' ? i % 2 : k;
      });
    });
  }

  private slotLabel(sl: LobbySlot, i: number): string {
    if (i === this.you) return `${esc(sl.name || 'You')} (you)`;
    switch (sl.kind) {
      case 'human':
        return esc(sl.name || 'Player');
      case 'bot':
        return `Bot (${cap(sl.difficulty)})`;
      case 'open':
        return '<span class="dim">Open, waiting for a player</span>';
      default:
        return '<span class="dim">Closed</span>';
    }
  }

  private render(): void {
    const s = this.state;
    const ed = this.editable;
    $<HTMLInputElement>('lobby-seed').value = String(s.seed);
    $<HTMLInputElement>('lobby-seed').disabled = !ed;
    $<HTMLButtonElement>('lobby-reseed').disabled = !ed;
    document.querySelectorAll<HTMLButtonElement>('#lobby-speed [data-speed]').forEach((b) => {
      b.classList.toggle('on', Number(b.dataset.speed) === s.speed);
      b.disabled = !ed;
    });
    const rows = s.slots.map((sl, i) => {
      const swatch = `<i class="sw" style="background:${PLAYER_CSS[i]}"></i>`;
      let who: string;
      if (ed && i !== this.you && sl.kind !== 'human') {
        const opts: [string, string][] = [];
        if (this.mode === 'host') opts.push(['open', 'Open (for a player)']);
        opts.push(['closed', 'Closed']);
        for (const d of DIFFS) opts.push([`bot:${d}`, `Bot (${cap(d)})`]);
        const cur = sl.kind === 'bot' ? `bot:${sl.difficulty}` : sl.kind;
        who = `<select data-slot="${i}" class="kind">${opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
      } else {
        who = this.slotLabel(sl, i);
        if (ed && this.mode === 'host' && sl.kind === 'human' && i !== this.you) who += ` <button class="kick" data-kick="${i}">Remove</button>`;
      }
      const occupied = sl.kind === 'human' || sl.kind === 'bot';
      const team = occupied
        ? ed
          ? `<select data-team="${i}">${[0, 1, 2, 3].map((t) => `<option value="${t}"${t === sl.team ? ' selected' : ''}>Team ${t + 1}</option>`).join('')}</select>`
          : `Team ${sl.team + 1}`
        : '';
      return `<tr><td>${swatch}</td><td class="who">${who}</td><td class="team">${team}</td></tr>`;
    });
    $('slots').innerHTML = rows.join('');
    document.querySelectorAll<HTMLSelectElement>('#slots select.kind').forEach((sel) => {
      sel.onchange = () => {
        const i = Number(sel.dataset.slot);
        const [kind, diff] = sel.value.split(':');
        this.edit((st) => {
          const sl = st.slots[i]!;
          sl.kind = kind as LobbySlot['kind'];
          if (diff) sl.difficulty = diff as Difficulty;
          sl.name = '';
          sl.peerId = '';
        });
      };
    });
    document.querySelectorAll<HTMLSelectElement>('#slots select[data-team]').forEach((sel) => {
      sel.onchange = () => {
        const i = Number(sel.dataset.team);
        this.edit((st) => (st.slots[i]!.team = Number(sel.value)));
      };
    });
    document.querySelectorAll<HTMLButtonElement>('#slots [data-kick]').forEach((b) => {
      b.onclick = () => {
        const i = Number(b.dataset.kick);
        this.edit((st) => {
          st.slots[i] = { kind: 'open', name: '', team: st.slots[i]!.team, difficulty: 'normal', peerId: '' };
        });
      };
    });
    const problem = lobbyProblem(s);
    const start = $<HTMLButtonElement>('lobby-start');
    start.disabled = !!problem;
    if (this.mode === 'client') this.setStatus('Waiting for the host to start the game.');
    else if (problem) this.setStatus(problem);
    else {
      const open = s.slots.some((sl) => sl.kind === 'open');
      this.setStatus(open ? 'Open slots are left out when the game starts.' : '');
    }
  }
}
