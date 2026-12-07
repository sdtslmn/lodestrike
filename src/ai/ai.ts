import { MAX_SUPPLY, SUB, TICK_RATE } from '../config';
import { BUILDINGS, UNITS, UPGRADES } from '../sim/defs';
import { dist, dist2, isqrt } from '../sim/math';
import { Rng } from '../sim/rng';
import { itemCost, level, researching } from '../sim/stats';
import type { BuildingType, Command, Entity, GameState, UnitType, UpgradeId } from '../sim/types';
import { canPlace, entityVisibleTo, findResourceNear, isHostile } from '../sim/world';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface AIConfig {
  thinkEvery: number;
  workerTarget: number;
  garrisons: number;
  turrets: number;
  firstAttack: number;
  waveStart: number;
  waveGrow: number;
  mix: Record<'trooper' | 'warden' | 'lancer', number>;
  supplyBuffer: number;
  expandAt: number;
  /** Tick after which the bot builds a Forge (never for Easy). */
  forgeAt: number;
  /** Research order. Repeats mean the next level. */
  research: UpgradeId[];
}

const MIN = 60 * TICK_RATE;

export const AI_CONFIGS: Record<Difficulty, AIConfig> = {
  easy: {
    thinkEvery: 30, workerTarget: 12, garrisons: 1, turrets: 0, firstAttack: 6 * MIN,
    waveStart: 6, waveGrow: 2, mix: { trooper: 3, warden: 1, lancer: 0 }, supplyBuffer: 2, expandAt: 99 * MIN,
    forgeAt: 99 * MIN, research: [],
  },
  normal: {
    thinkEvery: 15, workerTarget: 16, garrisons: 2, turrets: 1, firstAttack: 4 * MIN,
    waveStart: 9, waveGrow: 3, mix: { trooper: 5, warden: 3, lancer: 2 }, supplyBuffer: 4, expandAt: 9 * MIN,
    forgeAt: 6 * MIN, research: ['weapons', 'armor', 'barrels', 'weapons', 'cluster', 'armor', 'servos', 'structures', 'weapons', 'armor'],
  },
  hard: {
    thinkEvery: 8, workerTarget: 20, garrisons: 3, turrets: 2, firstAttack: 3 * MIN,
    waveStart: 10, waveGrow: 4, mix: { trooper: 5, warden: 3, lancer: 2 }, supplyBuffer: 6, expandAt: 6 * MIN,
    forgeAt: 4 * MIN + 30 * TICK_RATE, research: ['weapons', 'barrels', 'armor', 'weapons', 'cluster', 'servos', 'armor', 'weapons', 'structures', 'armor'],
  },
};

interface Intel {
  workers: Entity[];
  army: Entity[];
  buildings: Entity[];
  cores: Entity[];
  count: Record<string, number>;
  pending: Record<string, number>;
}

/**
 * Scripted opponent. It only acts through the same Command interface as the player,
 * so it obeys every game rule. It does see the map start locations, like a player would.
 */
export class AIController {
  readonly player: number;
  readonly difficulty: Difficulty;
  private cfg: AIConfig;
  private rng: Rng;
  private waves = 0;
  private waveSize: number;
  private known = new Map<number, { x: number; y: number }>();
  private scoutIdx = 0;
  private workerTarget: number;

  constructor(player: number, difficulty: Difficulty, seed: number) {
    this.player = player;
    this.difficulty = difficulty;
    this.cfg = AI_CONFIGS[difficulty];
    this.rng = new Rng((seed * 7919 + player * 104729) | 0);
    this.waveSize = this.cfg.waveStart;
    this.workerTarget = this.cfg.workerTarget;
  }

  update(state: GameState): Command[] {
    if (state.winner !== -1) return [];
    if (state.tick % this.cfg.thinkEvery !== (this.player * 5) % this.cfg.thinkEvery) return [];
    const cmds: Command[] = [];
    const me = state.players[this.player]!;
    const intel = this.gather(state);
    if (intel.buildings.length === 0) return cmds;
    let budget = me.ore;
    let supplyFree = me.supplyCap - me.supplyUsed;
    const main = intel.cores[0] ?? intel.buildings[0]!;

    this.rememberEnemies(state);

    // ---- economy: keep harvesters busy
    for (const w of intel.workers) {
      if (w.order) continue;
      const r = this.pickResource(state, intel, w);
      if (r) cmds.push({ t: 'gather', player: this.player, ids: [w.id], target: r.id });
    }

    // ---- harvesters
    const workerGoal = Math.min(this.workerTarget, 12 + 8 * intel.cores.filter((c) => c.built).length);
    for (const core of intel.cores) {
      if (!core.built || core.prod.length >= 2) continue;
      const total = intel.workers.length + (intel.pending.harvester ?? 0);
      if (total >= workerGoal || budget < 50 || supplyFree < 1) break;
      cmds.push({ t: 'train', player: this.player, id: core.id, u: 'harvester' });
      intel.pending.harvester = (intel.pending.harvester ?? 0) + 1;
      budget -= 50;
      supplyFree -= 1;
    }

    // ---- supply
    const garrisonsBuilt = intel.buildings.filter((b) => b.type === 'garrison' && b.built).length;
    const habitatPending = intel.pending.habitat ?? 0;
    if (me.supplyCap < MAX_SUPPLY && habitatPending === 0 && me.supplyCap - me.supplyUsed <= this.cfg.supplyBuffer + 2 * garrisonsBuilt) {
      if (budget >= BUILDINGS.habitat.cost && this.tryBuild(state, intel, main, 'habitat', cmds)) budget -= BUILDINGS.habitat.cost;
    }

    // ---- production buildings
    const garrisons = (intel.count.garrison ?? 0) + (intel.pending.garrison ?? 0);
    if (
      garrisons < this.cfg.garrisons &&
      (intel.pending.garrison ?? 0) === 0 &&
      intel.workers.length >= 9 + 3 * garrisons &&
      budget >= BUILDINGS.garrison.cost
    ) {
      if (this.tryBuild(state, intel, main, 'garrison', cmds)) budget -= BUILDINGS.garrison.cost;
    }

    // ---- static defense
    const turrets = (intel.count.turret ?? 0) + (intel.pending.turret ?? 0);
    if (garrisonsBuilt > 0 && turrets < this.cfg.turrets && (intel.pending.turret ?? 0) === 0 && budget >= 150) {
      if (this.tryBuild(state, intel, main, 'turret', cmds)) budget -= BUILDINGS.turret.cost;
    }

    // ---- expansion
    if (
      state.tick >= this.cfg.expandAt &&
      intel.cores.length === 1 &&
      (intel.pending.core ?? 0) === 0 &&
      intel.workers.length >= workerGoal - 2 &&
      budget >= BUILDINGS.core.cost + 50
    ) {
      const spot = this.expansionSpot(state, main);
      const builder = this.pickBuilder(intel, spot ? spot.tx * SUB : main.x, spot ? spot.ty * SUB : main.y);
      if (spot && builder) {
        cmds.push({ t: 'build', player: this.player, id: builder.id, b: 'core', tx: spot.tx, ty: spot.ty });
        budget -= BUILDINGS.core.cost;
        this.workerTarget = this.cfg.workerTarget + 8;
      }
    }

    // ---- upgrades
    budget = this.upgrades(state, intel, main, garrisonsBuilt, budget, cmds);

    // ---- army production
    const armyCount: Record<string, number> = { trooper: 0, warden: 0, lancer: 0 };
    for (const u of intel.army) armyCount[u.type] = (armyCount[u.type] ?? 0) + 1;
    for (const b of intel.buildings) for (const p of b.prod) if (p === 'trooper' || p === 'warden' || p === 'lancer') armyCount[p] = (armyCount[p] ?? 0) + 1;
    for (const g of intel.buildings) {
      if (g.type !== 'garrison' || !g.built || g.prod.length >= 2) continue;
      const choice = this.pickUnit(armyCount);
      const def = UNITS[choice];
      if (budget < def.cost || supplyFree < def.supply) continue;
      cmds.push({ t: 'train', player: this.player, id: g.id, u: choice });
      budget -= def.cost;
      supplyFree -= def.supply;
      armyCount[choice] = (armyCount[choice] ?? 0) + 1;
    }

    // ---- army control
    this.controlArmy(state, intel, main, cmds);
    return cmds;
  }

  /** Build a Forge when it is time, research in the configured order, and Heavy Haul at the Core. Returns the budget left. */
  private upgrades(state: GameState, intel: Intel, main: Entity, garrisonsBuilt: number, budget: number, cmds: Command[]): number {
    if (state.tick < this.cfg.forgeAt) return budget;
    const forges = intel.buildings.filter((b) => b.type === 'forge');
    if (!forges.length && garrisonsBuilt > 0 && (intel.pending.forge ?? 0) === 0 && budget >= BUILDINGS.forge.cost + 50) {
      if (this.tryBuild(state, intel, main, 'forge', cmds)) budget -= BUILDINGS.forge.cost;
    }
    const reserve = 100;
    const forge = forges.find((f) => f.built && f.prod.length === 0);
    if (forge) {
      const seen: Partial<Record<UpgradeId, number>> = {};
      for (const id of this.cfg.research) {
        seen[id] = (seen[id] ?? 0) + 1;
        if (level(state, this.player, id) >= seen[id]! || researching(state, this.player, id)) continue;
        if (level(state, this.player, id) >= UPGRADES[id].levels) continue;
        if ((id === 'cluster' && this.cfg.mix.lancer === 0) || (id === 'servos' && this.cfg.mix.warden === 0)) continue;
        const cost = itemCost(state, this.player, id);
        if (budget >= cost + reserve) {
          cmds.push({ t: 'research', player: this.player, id: forge.id, up: id });
          budget -= cost;
        }
        break;
      }
    }
    const core = intel.cores.find((c) => c.built && c.prod.length === 0);
    if (core && intel.workers.length >= 14 && level(state, this.player, 'haul') === 0 && !researching(state, this.player, 'haul')) {
      const cost = itemCost(state, this.player, 'haul');
      if (budget >= cost + reserve) {
        cmds.push({ t: 'research', player: this.player, id: core.id, up: 'haul' });
        budget -= cost;
      }
    }
    return budget;
  }

  private gather(state: GameState): Intel {
    const intel: Intel = { workers: [], army: [], buildings: [], cores: [], count: {}, pending: {} };
    for (const e of state.entities.values()) {
      if (e.dead || e.owner !== this.player) continue;
      if (e.kind === 'unit') {
        if (e.type === 'harvester') {
          intel.workers.push(e);
          const all = e.order ? [e.order, ...e.queue] : [];
          for (const o of all) if (o.k === 'build') intel.pending[o.b] = (intel.pending[o.b] ?? 0) + 1;
        } else intel.army.push(e);
      } else if (e.kind === 'building') {
        intel.buildings.push(e);
        if (e.type === 'core') intel.cores.push(e);
        if (e.built) intel.count[e.type] = (intel.count[e.type] ?? 0) + 1;
        else intel.pending[e.type] = (intel.pending[e.type] ?? 0) + 1;
        for (const u of e.prod) intel.pending[u] = (intel.pending[u] ?? 0) + 1;
      }
    }
    return intel;
  }

  private rememberEnemies(state: GameState): void {
    for (const [id] of this.known) {
      const e = state.entities.get(id);
      if (!e || e.dead) this.known.delete(id);
    }
    for (const e of state.entities.values()) {
      if (e.dead || e.kind !== 'building' || !isHostile(state, this.player, e)) continue;
      if (entityVisibleTo(state, this.player, e)) this.known.set(e.id, { x: e.x, y: e.y });
    }
  }

  private pickResource(state: GameState, intel: Intel, w: Entity): Entity | null {
    const assigned = new Map<number, number>();
    for (const o of intel.workers) {
      if (o.order?.k === 'gather') assigned.set(o.order.target, (assigned.get(o.order.target) ?? 0) + 1);
    }
    let best: Entity | null = null;
    let bestScore = Infinity;
    for (const core of intel.cores) {
      if (!core.built) continue;
      for (const r of state.entities.values()) {
        if (r.dead || r.kind !== 'resource') continue;
        const d = dist2(r.x, r.y, core.x, core.y);
        if (d > (10 * SUB) ** 2) continue;
        const score = (assigned.get(r.id) ?? 0) * 1e9 + dist2(r.x, r.y, w.x, w.y);
        if (score < bestScore) {
          bestScore = score;
          best = r;
        }
      }
    }
    return best ?? findResourceNear(state, w.x, w.y, 30 * SUB, true);
  }

  private pickBuilder(intel: Intel, x: number, y: number): Entity | null {
    let best: Entity | null = null;
    let bestD = Infinity;
    for (const w of intel.workers) {
      if (w.order?.k === 'build') continue;
      if (w.order?.k === 'gather' && w.carrying > 0) continue;
      const d = dist2(w.x, w.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best ?? intel.workers.find((w) => w.order?.k !== 'build') ?? null;
  }

  private tryBuild(state: GameState, intel: Intel, main: Entity, type: BuildingType, cmds: Command[]): boolean {
    const spot = this.findSpot(state, main, type);
    if (!spot) return false;
    const builder = this.pickBuilder(intel, spot.tx * SUB, spot.ty * SUB);
    if (!builder) return false;
    cmds.push({ t: 'build', player: this.player, id: builder.id, b: type, tx: spot.tx, ty: spot.ty });
    const res = builder.order?.k === 'gather' ? builder.order.target : 0;
    if (res) cmds.push({ t: 'gather', player: this.player, ids: [builder.id], target: res, queue: true });
    intel.pending[type] = (intel.pending[type] ?? 0) + 1;
    return true;
  }

  /** Spiral out from a point on the far side of the core from its ore line. */
  private findSpot(state: GameState, main: Entity, type: BuildingType): { tx: number; ty: number } | null {
    const def = BUILDINGS[type];
    let ox = 0;
    let oy = 0;
    let n = 0;
    for (const r of state.entities.values()) {
      if (r.kind === 'resource' && !r.dead && dist2(r.x, r.y, main.x, main.y) < (10 * SUB) ** 2) {
        ox += r.x;
        oy += r.y;
        n++;
      }
    }
    let ax = main.x;
    let ay = main.y;
    if (n > 0) {
      const vx = main.x - Math.trunc(ox / n);
      const vy = main.y - Math.trunc(oy / n);
      const len = isqrt(vx * vx + vy * vy) || 1;
      const reach = type === 'turret' ? -3 * SUB : 5 * SUB;
      ax += Math.trunc((vx * reach) / len);
      ay += Math.trunc((vy * reach) / len);
    }
    const cx = Math.floor(ax / SUB);
    const cy = Math.floor(ay / SUB);
    const { w } = state.map;
    for (let r = 0; r <= 16; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = cx + dx - Math.floor(def.w / 2);
          const ty = cy + dy - Math.floor(def.h / 2);
          if (!canPlace(state, this.player, type, tx, ty).ok) continue;
          if (!this.hasMargin(state, tx, ty, def.w, def.h, w, type !== 'turret')) continue;
          return { tx, ty };
        }
      }
    }
    return null;
  }

  /** Keep a walking lane around buildings and keep ore lines clear. */
  private hasMargin(state: GameState, tx: number, ty: number, bw: number, bh: number, w: number, avoidOre: boolean): boolean {
    for (let y = ty - 1; y <= ty + bh; y++) {
      for (let x = tx - 1; x <= tx + bw; x++) {
        if (x < 0 || y < 0 || x >= w || y >= state.map.h) return false;
        if (state.occ[y * w + x] !== 0) return false;
      }
    }
    if (avoidOre) {
      for (const r of state.entities.values()) {
        if (r.kind !== 'resource' || r.dead) continue;
        if (r.tx >= tx - 3 && r.tx < tx + bw + 3 && r.ty >= ty - 3 && r.ty < ty + bh + 3) return false;
      }
    }
    return true;
  }

  private expansionSpot(state: GameState, main: Entity): { tx: number; ty: number } | null {
    let best: { tx: number; ty: number } | null = null;
    let bestD = Infinity;
    for (const s of state.expansions) {
      if (!canPlace(state, this.player, 'core', s.tx, s.ty).ok) continue;
      const x = (s.tx + 2) * SUB;
      const y = (s.ty + 1) * SUB;
      // Prefer spots near home and away from the closest enemy.
      let enemyD = Infinity;
      for (const p of this.enemies(state)) enemyD = Math.min(enemyD, dist(x, y, p.startX, p.startY));
      const d = dist(x, y, main.x, main.y) * 2 - (enemyD === Infinity ? 0 : enemyD);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private pickUnit(count: Record<string, number>): UnitType {
    const mix = this.cfg.mix;
    let best: UnitType = 'trooper';
    let bestRatio = Infinity;
    for (const t of ['trooper', 'warden', 'lancer'] as const) {
      if (mix[t] <= 0) continue;
      const ratio = (count[t] ?? 0) / mix[t];
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = t;
      }
    }
    return best;
  }

  /** Living players on other teams. */
  private enemies(state: GameState): GameState['players'] {
    const me = state.players[this.player]!;
    return state.players.filter((p) => p.alive && p.team !== me.team);
  }

  private controlArmy(state: GameState, intel: Intel, main: Entity, cmds: Command[]): void {
    const me = state.players[this.player]!;
    // Threats near our buildings, or (at longer odds) near an ally's.
    const teamBuildings: Entity[] = [];
    for (const e of state.entities.values()) {
      if (e.dead || e.kind !== 'building' || e.owner < 0) continue;
      if (state.players[e.owner]!.team === me.team) teamBuildings.push(e);
    }
    let threat: Entity | null = null;
    let threatD = Infinity;
    for (const e of state.entities.values()) {
      if (e.dead || e.kind !== 'unit' || !isHostile(state, this.player, e)) continue;
      if (!entityVisibleTo(state, this.player, e)) continue;
      for (const b of teamBuildings) {
        const own = b.owner === this.player;
        const d = dist2(e.x, e.y, b.x, b.y) * (own ? 1 : 2);
        if (d < (14 * SUB) ** 2 && d < threatD) {
          threatD = d;
          threat = e;
        }
      }
    }

    // Rally point between our main and the map center.
    const mcx = (state.map.w * SUB) / 2;
    const mcy = (state.map.h * SUB) / 2;
    const vx = mcx - main.x;
    const vy = mcy - main.y;
    const len = isqrt(vx * vx + vy * vy) || 1;
    const rallyX = main.x + Math.trunc((vx * 7 * SUB) / len);
    const rallyY = main.y + Math.trunc((vy * 7 * SUB) / len);

    const home: Entity[] = [];
    const field: Entity[] = [];
    for (const u of intel.army) {
      if (u.order?.k === 'attackMove' && dist(u.x, u.y, main.x, main.y) > 20 * SUB) field.push(u);
      else home.push(u);
    }

    if (threat) {
      const defenders = home.filter((u) => !u.target && u.order?.k !== 'attackMove').map((u) => u.id);
      if (defenders.length) cmds.push({ t: 'attackMove', player: this.player, ids: defenders, x: threat.x, y: threat.y });
      // Pull back nearby field units if the base is under real pressure.
      const nearField = field.filter((u) => dist(u.x, u.y, main.x, main.y) < 35 * SUB && !u.target).map((u) => u.id);
      if (nearField.length && home.length < 4) cmds.push({ t: 'attackMove', player: this.player, ids: nearField, x: threat.x, y: threat.y });
      return;
    }

    const homeSupply = home.reduce((s, u) => s + UNITS[u.type as UnitType].supply, 0);
    if (state.tick >= this.cfg.firstAttack && homeSupply >= this.waveSize) {
      const target = this.attackTarget(state, main);
      cmds.push({ t: 'attackMove', player: this.player, ids: home.map((u) => u.id), x: target.x, y: target.y });
      this.waves++;
      this.waveSize = Math.min(40, this.waveSize + this.cfg.waveGrow);
      return;
    }

    // Field units that finished their sweep move on to the next target.
    const idleField = intel.army.filter((u) => !u.order && !u.target && dist(u.x, u.y, main.x, main.y) > 20 * SUB);
    if (idleField.length) {
      const t = this.attackTarget(state, idleField[0]!);
      cmds.push({ t: 'attackMove', player: this.player, ids: idleField.map((u) => u.id), x: t.x, y: t.y });
    }

    // Idle home units gather at the rally point.
    const loiter = home.filter((u) => !u.order && !u.target && dist(u.x, u.y, rallyX, rallyY) > 4 * SUB).map((u) => u.id);
    if (loiter.length) cmds.push({ t: 'move', player: this.player, ids: loiter, x: rallyX, y: rallyY });
  }

  private attackTarget(state: GameState, from: Entity): { x: number; y: number } {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const k of this.known.values()) {
      const d = dist2(k.x, k.y, from.x, from.y);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best) return best;
    // Nothing known: head for the closest enemy start location first, then sweep expansion spots.
    const starts = this.enemies(state)
      .map((p) => ({ x: p.startX, y: p.startY }))
      .sort((a, b) => dist2(a.x, a.y, from.x, from.y) - dist2(b.x, b.y, from.x, from.y));
    const spots = [...starts, ...state.expansions.map((s) => ({ x: (s.tx + 2) * SUB, y: (s.ty + 1) * SUB }))];
    if (!spots.length) return { x: from.x, y: from.y };
    const first = spots[0]!;
    if (this.scoutIdx === 0 && dist(from.x, from.y, first.x, first.y) >= 6 * SUB) return first;
    this.scoutIdx = (this.scoutIdx + 1 + this.rng.int(2)) % spots.length;
    return spots[this.scoutIdx]!;
  }
}
