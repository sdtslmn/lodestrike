import { SUB, TICK_RATE } from '../config';
import type { Game } from '../game';
import { entityIcon as iconSvg } from '../render/icons';
import { queueIconSvg } from '../render/shapes';
import { BUILDINGS, FACTIONS, MINE_TICKS, UNITS, UPGRADES, displayName, isUpgrade, isWorker } from '../sim/defs';
import { buildingArmor, carryAmount, itemTime, level, turretRange, unitArmor, unitDamage, unitRange, unitSpeed, unitSplash } from '../sim/stats';
import type { BuildingType, Entity, GameState, QueueItem, UnitType } from '../sim/types';
import { getCommands, type CmdButton } from './commands';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function fmtTime(ticks: number): string {
  const s = Math.floor(ticks / TICK_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function itemName(state: GameState, owner: number, item: QueueItem): string {
  if (!isUpgrade(item)) return UNITS[item].name;
  const u = UPGRADES[item];
  return u.levels > 1 ? `${u.name} ${Math.min(u.levels, level(state, owner, item) + 1)}` : u.name;
}

/** "12 (+2)" when an upgrade changes a stat. */
function withBonus(v: string, base: number, now: number): string {
  return now > base ? `${v} <span class="bonus">(+${+(now - base).toFixed(1)})</span>` : v;
}

function statusOf(state: GameState, e: Entity): string {
  if (e.kind === 'resource') return `${e.amount} ore remaining`;
  if (e.kind === 'building') {
    if (!e.built) return `Under construction: ${Math.floor((e.progress / BUILDINGS[e.type as BuildingType].time) * 100)}%`;
    if (e.prod.length) return `${isUpgrade(e.prod[0]!) ? 'Researching' : 'Training'} ${itemName(state, e.owner, e.prod[0]!)}`;
    if (BUILDINGS[e.type as BuildingType].damage > 0) return e.target ? 'Firing' : 'Watching';
    return 'Idle';
  }
  const o = e.order;
  let s: string;
  if (!o) s = e.target ? 'Fighting' : 'Idle';
  else if (o.k === 'move') s = 'Moving';
  else if (o.k === 'attackMove') s = e.target ? 'Fighting' : 'Attack-moving';
  else if (o.k === 'attack') s = 'Attacking';
  else if (o.k === 'hold') s = 'Holding position';
  else if (o.k === 'build') s = `Going to build ${BUILDINGS[o.b].name}`;
  else if (o.k === 'return') s = 'Returning ore';
  else if (o.k === 'repair') {
    const b = state.entities.get(o.target);
    s = e.phase === 1 ? (b && !b.built ? `Building ${displayName(b.type)}` : 'Repairing') : 'Heading to repair';
  }
  else s = e.phase === 1 ? 'Mining' : e.phase === 2 ? 'Returning ore' : 'Heading to ore';
  if (e.carrying) s += ` (carrying ${e.carrying})`;
  return s;
}

/** HTML heads-up display: resources, selection panel, command card, messages. */
export class Hud {
  private game: Game | null = null;
  private lastPanel = 0;
  private panelSig = '';
  private cardSig = '';
  private buttons: CmdButton[] = [];
  private msgs: { text: string; t: number; kind: string; name?: string; color?: string }[] = [];
  private lastRoster = 0;
  private rosterSig = '';
  private top = { ore: -1, sup: '', time: '' };

  constructor() {
    $('cmdcard').addEventListener('mouseleave', () => ($('tooltip').style.display = 'none'));
  }

  bind(game: Game): void {
    this.game = game;
    this.rosterSig = '';
    this.panelSig = '';
    this.cardSig = '';
    this.msgs = [];
    $('messages').innerHTML = '';
    this.top = { ore: -1, sup: '', time: '' };
  }

  message(text: string, kind = 'info'): void {
    const now = performance.now();
    if (this.msgs.some((m) => m.text === text && now - m.t < 1500)) return;
    this.msgs.push({ text, t: now, kind });
    if (this.msgs.length > 4) this.msgs.shift();
    this.renderMessages(now);
  }

  /** A chat line from another player (name empty for system lines). */
  chat(name: string, color: string, text: string): void {
    if (!name) {
      this.message(text);
      return;
    }
    this.msgs.push({ text, t: performance.now() + 4000, kind: 'chat', name, color });
    if (this.msgs.length > 6) this.msgs.shift();
    this.renderMessages(performance.now());
  }

  private renderMessages(now: number): void {
    this.msgs = this.msgs.filter((m) => now - m.t < 4000);
    $('messages').innerHTML = this.msgs
      .map((m) => {
        const op = Math.min(1, (4000 - (now - m.t)) / 800);
        const who = m.name ? `<b style="color:${m.color}">${esc(m.name)}:</b> ` : '';
        return `<div class="msg ${m.kind}" style="opacity:${op}">${who}${esc(m.text)}</div>`;
      })
      .join('');
  }

  private renderRoster(now: number): void {
    const g = this.game!;
    if (now - this.lastRoster < 400) return;
    this.lastRoster = now;
    const rows = g.config.players.map((p, i) => {
      const st = g.state.players[i]!;
      const status = !st.alive ? 'out' : g.match.isBot(i) && p.kind === 'human' ? 'left, bot playing' : p.kind === 'bot' ? 'bot' : i === g.local ? 'you' : '';
      return { name: p.name, color: g.css[i]!, team: st.team + 1, status, out: !st.alive, faction: FACTIONS[st.faction].name };
    });
    const teams = new Set(rows.map((r) => r.team)).size;
    const ffa = teams === rows.length;
    const sig = JSON.stringify(rows);
    if (sig === this.rosterSig) return;
    this.rosterSig = sig;
    $('roster').innerHTML = rows
      .map((r) => `<div class="rrow${r.out ? ' out' : ''}"><i style="background:${r.color}"></i><span class="rname">${esc(r.name)}</span><span class="rfac">${r.faction}</span>` +
        `${ffa ? '' : `<span class="rteam">T${r.team}</span>`}${r.status ? `<span class="rstat">${esc(r.status)}</span>` : ''}</div>`)
      .join('');
  }

  private renderWaiting(now: number): void {
    const g = this.game!;
    const el = $('waiting');
    if (g.waiting.length && now - g.waitingSince > 400) {
      el.textContent = `Waiting for ${g.waiting.map((p) => g.nameOf(p)).join(', ')}...`;
      el.style.display = 'block';
    } else el.style.display = 'none';
  }

  update(now: number): void {
    const g = this.game;
    if (!g) return;
    const me = g.state.players[g.view.player]!;
    if (me.ore !== this.top.ore) {
      $('ore').textContent = String(me.ore);
      this.top.ore = me.ore;
    }
    const sup = `${me.supplyUsed}/${me.supplyCap}`;
    if (sup !== this.top.sup) {
      $('supply').textContent = sup;
      $('supply-box').classList.toggle('blocked', me.supplyUsed >= me.supplyCap && me.supplyCap < 100);
      this.top.sup = sup;
    }
    const time = fmtTime(g.state.tick);
    if (time !== this.top.time) {
      $('clock').textContent = time;
      this.top.time = time;
    }
    if (this.msgs.length) this.renderMessages(now);
    this.renderRoster(now);
    this.renderWaiting(now);

    const dbg = $('debug');
    if (g.view.debug) {
      dbg.style.display = 'block';
      const tx = Math.floor(g.view.worldX / 32);
      const ty = Math.floor(g.view.worldY / 32);
      dbg.textContent = `FPS ${g.fps.toFixed(0)}  tick ${g.state.tick}  sim ${g.simMs.toFixed(2)} ms/tick\n` +
        `entities ${g.state.entities.size}  camera ${g.camera.x.toFixed(0)},${g.camera.y.toFixed(0)} x${g.camera.zoom.toFixed(2)}\n` +
        `tile ${tx},${ty}  seed ${g.state.seed}`;
    } else dbg.style.display = 'none';

    if (now - this.lastPanel < 100) {
      this.updateProgress();
      return;
    }
    this.lastPanel = now;
    this.renderPanel();
    this.renderCard();
  }

  private selected(): Entity[] {
    const g = this.game!;
    return g.view.selection.map((id) => g.state.entities.get(id)).filter((e): e is Entity => !!e && !e.dead);
  }

  private renderPanel(): void {
    const g = this.game!;
    const sel = this.selected();
    const panel = $('selpanel');
    let sig: string;
    if (sel.length === 1) {
      const e = sel[0]!;
      sig = `1|${e.id}|${e.hp}|${e.shield}|${statusOf(g.state, e)}|${e.prod.join(',')}|${e.amount}`;
    } else {
      sig = `n|${sel.map((e) => `${e.id}:${Math.ceil((e.hp / e.maxHp) * 8)}`).join(',')}`;
    }
    if (sig === this.panelSig) return;
    this.panelSig = sig;
    if (!sel.length) {
      panel.innerHTML = `<div class="empty">Nothing selected<br><span>Left-click or drag to select. Right-click to command.</span></div>`;
      return;
    }
    const color = (e: Entity): string => (e.owner >= 0 ? (g.css[e.owner] ?? '#fff') : '#4fe3ff');
    if (sel.length === 1) {
      const e = sel[0]!;
      let stats = '';
      if (e.kind === 'unit') {
        const d = UNITS[e.type as UnitType];
        const st = g.state;
        const dmg = unitDamage(st, e);
        const rng = unitRange(st, e);
        const arm = unitArmor(st, e);
        const spd = unitSpeed(st, e);
        const tps = (v: number): number => (v * TICK_RATE) / SUB;
        const bits = [
          `Damage ${withBonus(String(dmg), d.damage, dmg)}${d.splash ? ` (splash ${(unitSplash(st, e) / SUB).toFixed(1)})` : ''}`,
          `Range ${withBonus((rng / SUB).toFixed(1), d.range / SUB, rng / SUB)}`,
          `Armor ${withBonus(String(arm), d.armor, arm)}`,
          `Speed ${withBonus(tps(spd).toFixed(1), tps(d.speed), tps(spd))}`,
        ];
        if (isWorker(e.type)) bits.push(`Carries ${carryAmount(st, e)}`);
        stats = `<div class="stats">${bits.join(' · ')}</div>`;
      } else if (e.kind === 'building') {
        const d = BUILDINGS[e.type as BuildingType];
        const arm = buildingArmor(g.state, e);
        const bits = [`Armor ${withBonus(String(arm), d.armor, arm)}`];
        if (d.supply) bits.push(`Supply +${d.supply}`);
        if (d.damage) {
          const r = turretRange(g.state, e);
          bits.push(`Damage ${d.damage} · Range ${withBonus((r / SUB).toFixed(0), d.range / SUB, r / SUB)}`);
        }
        stats = `<div class="stats">${bits.join(' · ')}</div>`;
      } else {
        stats = `<div class="stats">Workers carry 5 ore per trip, 6 with the carry upgrade (${(MINE_TICKS / TICK_RATE).toFixed(0)}s mining)</div>`;
      }
      const shield = e.maxShield > 0 ? `<div class="hpline shieldline"><div class="hpbar"><div style="width:${(e.shield / e.maxShield) * 100}%"></div></div><span>${e.shield} / ${e.maxShield} shield</span></div>` : '';
      const hp = e.kind === 'resource' ? '' : `${shield}<div class="hpline"><div class="hpbar"><div style="width:${(e.hp / e.maxHp) * 100}%"></div></div><span>${e.hp} / ${e.maxHp}</span></div>`;
      let queue = '';
      if (e.kind === 'building' && e.owner === g.view.player && e.prod.length) {
        queue = `<div class="queue">${e.prod
          .map((u, i) => `<button class="qitem" data-i="${i}" title="Cancel ${esc(itemName(g.state, e.owner, u))}">${queueIconSvg(u, color(e), 30)}${i === 0 ? '<div class="qprog"><div id="qprog-fill"></div></div>' : ''}</button>`)
          .join('')}</div>`;
      }
      panel.innerHTML = `<div class="single">
        <div class="portrait">${iconSvg(e.type, color(e), 72)}</div>
        <div class="info"><div class="name">${esc(displayName(e.type))}${this.ownerLabel(e)}</div>
        ${hp}<div class="status">${esc(statusOf(g.state, e))}</div>${stats}${queue}</div></div>`;
      panel.querySelectorAll<HTMLButtonElement>('.qitem').forEach((b) => {
        b.onclick = () => g.issue({ t: 'cancelTrain', player: g.view.player, id: e.id, index: Number(b.dataset.i) });
      });
      this.updateProgress();
      return;
    }
    const shown = sel.slice(0, 32);
    panel.innerHTML = `<div class="multi">${shown
      .map((e) => {
        const f = e.hp / e.maxHp;
        const col = f > 0.6 ? '#4dd96b' : f > 0.3 ? '#f0c040' : '#f05040';
        return `<button class="mini" data-id="${e.id}">${iconSvg(e.type, color(e), 34)}<div class="minibar"><div style="width:${f * 100}%;background:${col}"></div></div></button>`;
      })
      .join('')}${sel.length > shown.length ? `<div class="more">+${sel.length - shown.length}</div>` : ''}</div>`;
    panel.querySelectorAll<HTMLButtonElement>('.mini').forEach((b) => {
      b.onclick = (ev) => {
        const id = Number(b.dataset.id);
        g.view.selection = ev.shiftKey ? g.view.selection.filter((x) => x !== id) : [id];
      };
    });
  }

  private ownerLabel(e: Entity): string {
    const g = this.game!;
    if (e.owner < 0) return '';
    const mine = e.owner === g.view.player;
    if (mine && g.config.players.length === 2 && !g.online) return '';
    const ally = g.state.players[e.owner]!.team === g.state.players[g.view.player]!.team;
    const tag = mine ? '' : ally ? ' <span class="ally">(ally)</span>' : ' <span class="enemy">(enemy)</span>';
    return ` <span class="owner" style="color:${g.css[e.owner]}">${esc(g.nameOf(e.owner))}</span>${tag}`;
  }

  private updateProgress(): void {
    const g = this.game!;
    const fill = document.getElementById('qprog-fill');
    if (!fill || g.view.selection.length !== 1) return;
    const e = g.state.entities.get(g.view.selection[0]!);
    if (!e || !e.prod.length) return;
    fill.style.width = `${(e.prodTime / itemTime(g.state, e.owner, e.prod[0]!)) * 100}%`;
  }

  private renderCard(): void {
    const g = this.game!;
    this.buttons = getCommands(g);
    const sig = this.buttons.map((b) => `${b.key}${b.enabled ? 1 : 0}${b.active ? 1 : 0}${b.pips?.have ?? ''}${b.cost ?? ''}`).join('|') + `|${g.view.selection.join(',')}`;
    if (sig === this.cardSig) return;
    this.cardSig = sig;
    const card = $('cmdcard');
    card.innerHTML = this.buttons
      .map((b, i) => {
        const pips = b.pips ? `<span class="pips">${Array.from({ length: b.pips.max }, (_, k) => `<i class="${k < b.pips!.have ? 'on' : ''}"></i>`).join('')}</span>` : '';
        return `<button class="cmd${b.enabled ? '' : ' disabled'}${b.active ? ' active' : ''}" data-i="${i}">${b.icon}<span class="hk">${b.key}</span>${pips}</button>`;
      })
      .join('');
    card.querySelectorAll<HTMLButtonElement>('.cmd').forEach((el) => {
      const b = this.buttons[Number(el.dataset.i)]!;
      el.onclick = () => {
        if (b.enabled) b.run();
      };
      el.onmouseenter = () => {
        const tip = $('tooltip');
        const cost = b.cost ? `<span class="cost"><i class="ore-ico"></i>${b.cost}</span>` : '';
        const supply = b.supply ? `<span class="cost"><i class="sup-ico"></i>${b.supply}</span>` : '';
        tip.innerHTML = `<div class="tt-title">${esc(b.label)} <span class="tt-key">[${b.key}]</span> ${cost}${supply}</div><div>${esc(b.tip)}</div>`;
        tip.style.display = 'block';
      };
    });
  }
}
