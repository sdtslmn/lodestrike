import { MAX_SUPPLY, SUB, TICK_RATE } from '../config';
import { BUILDINGS, FACTIONS, UNITS, UPGRADES, isWorker, type FactionDef } from '../sim/defs';
import { dist, dist2, isqrt } from '../sim/math';
import { Rng } from '../sim/rng';
import { itemCost, level, researching } from '../sim/stats';
import type { BuildingType, Command, Entity, FactionId, GameState, UnitType, UpgradeId } from '../sim/types';
import { canPlace, entityVisibleTo, findResourceNear, isHostile } from '../sim/world';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface AIConfig {
  thinkEvery: number;
  workerTarget: number;
  /** Production buildings (Garrison, Fight Pit, Gate). */
  production: number;
  /** Static defenses. */
  defenses: number;
  firstAttack: number;
  waveStart: number;
  waveGrow: number;
  supplyBuffer: number;
  expandAt: number;
  /** Tick after which the bot builds its tech building (never for Easy). */
  techAt: number;
}

const MIN = 60 * TICK_RATE;

export const AI_CONFIGS: Record<Difficulty, AIConfig> = {
  easy: {
    thinkEvery: 30, workerTarget: 12, production: 1, defenses: 0, firstAttack: 6 * MIN,
    waveStart: 6, waveGrow: 2, supplyBuffer: 2, expandAt: 99 * MIN, techAt: 99 * MIN,
  },
  normal: {
    thinkEvery: 15, workerTarget: 16, production: 2, defenses: 1, firstAttack: 4 * MIN,
    waveStart: 9, waveGrow: 3, supplyBuffer: 4, expandAt: 9 * MIN, techAt: 6 * MIN,
  },
  hard: {
    thinkEvery: 8, workerTarget: 20, production: 3, defenses: 2, firstAttack: 3 * MIN,
    waveStart: 10, waveGrow: 4, supplyBuffer: 6, expandAt: 6 * MIN, techAt: 4 * MIN + 30 * TICK_RATE,
  },
};

interface FactionPlan {
  /** Army mix weights for Easy, and for Normal and Hard. */
  easyMix: Partial<Record<UnitType, number>>;
  mix: Partial<Record<UnitType, number>>;
  /** Research order. Repeats mean the next level. */
  research: UpgradeId[];
  /** Extra production buildings over the difficulty's count. */
  extraProduction: number;
}

export const FACTION_PLANS: Record<FactionId, FactionPlan> = {
  directorate: {
    easyMix: { trooper: 3, warden: 1 },
    mix: { trooper: 5, warden: 3, lancer: 2 },
    research: ['weapons', 'barrels', 'armor', 'weapons', 'cluster', 'servos', 'armor', 'weapons', 'structures', 'armor'],
    extraProduction: 0,
  },
  horde: {
    easyMix: { raider: 3, slinger: 1 },
    mix: { raider: 4, slinger: 4, torcher: 2 },
    research: ['h_weapons', 'overdrive', 'h_armor', 'slings', 'h_weapons', 'napalm', 'patchwork', 'h_armor', 'h_weapons', 'h_armor'],
    extraProduction: 1,
  },
  synod: {
    easyMix: { sentinel: 2, vindicator: 1 },
    mix: { sentinel: 4, vindicator: 3, harbinger: 2 },
    research: ['s_weapons', 's_shields', 'phase', 's_armor', 'lens', 's_weapons', 'recharge', 's_armor', 's_shields', 's_weapons', 's_armor'],
    extraProduction: 0,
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
  private plan: FactionPlan | null = null;
  private fac: FactionDef | null = null;
  private rng: Rng;
  private waves = 0;
  private waveSize: number;
  private known = new Map<number, { x: number; y: number }>();
  private scoutIdx = 0;
  private workerTarget: number;
  private lastThreat = -99999;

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
    const fac = (this.fac ??= FACTIONS[me.faction]);
    const plan = (this.plan ??= FACTION_PLANS[me.faction]);
    const intel = this.gather(state);
    if (intel.buildings.length === 0) return cmds;
    let budget = me.ore;
    let supplyFree = me.supplyCap - me.supplyUsed;
    const main = intel.cores[0] ?? intel.buildings[0]!;

    this.rememberEnemies(state);

    // ---- Directorate: unfinished structures need a Rig on them
    if (fac.build === 'stay') this.resumeConstruction(state, intel, cmds);

    // ---- economy: keep workers busy
    for (const w of intel.workers) {
      if (w.order) continue;
      const r = this.pickResource(state, intel, w);
      if (r) cmds.push({ t: 'gather', player: this.player, ids: [w.id], target: r.id });
    }

    // ---- workers
    const workerGoal = Math.min(this.workerTarget, 12 + 8 * intel.cores.filter((c) => c.built).length);
    const workerCost = UNITS[fac.worker].cost;
    for (const core of intel.cores) {
      if (!core.built || core.prod.length >= 2) continue;
      const total = intel.workers.length + (intel.pending[fac.worker] ?? 0);
      if (total >= workerGoal || budget < workerCost || supplyFree < 1) break;
      cmds.push({ t: 'train', player: this.player, id: core.id, u: fac.worker });
      intel.pending[fac.worker] = (intel.pending[fac.worker] ?? 0) + 1;
      budget -= workerCost;
      supplyFree -= 1;
    }

    // ---- supply
    const prodBuilt = intel.buildings.filter((b) => b.type === fac.production && b.built).length;
    const supplyPending = intel.pending[fac.supply] ?? 0;
    const supplyDef = BUILDINGS[fac.supply];
    if (me.supplyCap < MAX_SUPPLY && supplyPending === 0 && me.supplyCap - me.supplyUsed <= this.cfg.supplyBuffer + 2 * prodBuilt) {
      if (budget >= supplyDef.cost && this.tryBuild(state, intel, main, fac.supply, cmds)) budget -= supplyDef.cost;
    }

    // ---- production buildings
    const prodDef = BUILDINGS[fac.production];
    const prodTarget = this.cfg.production + (this.difficulty === 'easy' ? 0 : plan.extraProduction);
    const prods = (intel.count[fac.production] ?? 0) + (intel.pending[fac.production] ?? 0);
    if (
      prods < prodTarget &&
      (intel.pending[fac.production] ?? 0) === 0 &&
      intel.workers.length >= 9 + 3 * Math.min(prods, 2) &&
      budget >= prodDef.cost
    ) {
      if (this.tryBuild(state, intel, main, fac.production, cmds)) budget -= prodDef.cost;
    }

    // ---- static defense
    const defDef = BUILDINGS[fac.defense];
    const defenses = (intel.count[fac.defense] ?? 0) + (intel.pending[fac.defense] ?? 0);
    if (prodBuilt > 0 && defenses < this.cfg.defenses && (intel.pending[fac.defense] ?? 0) === 0 && budget >= defDef.cost + 50) {
      if (this.tryBuild(state, intel, main, fac.defense, cmds)) budget -= defDef.cost;
    }

    // ---- expansion: save up for it unless the base is under attack
    const mainDef = BUILDINGS[fac.main];
    const builtMains = intel.cores.length;
    const expandTime = this.cfg.expandAt + Math.max(0, builtMains - 1) * 5 * MIN;
    let reserve = 0;
    if (
      state.tick >= expandTime &&
      builtMains < 3 &&
      (intel.pending[fac.main] ?? 0) === 0 &&
      intel.workers.length >= workerGoal - 2
    ) {
      if (budget >= mainDef.cost + 50) {
        const spot = this.expansionSpot(state, main);
        const builder = this.pickBuilder(intel, spot ? spot.tx * SUB : main.x, spot ? spot.ty * SUB : main.y);
        if (spot && builder) {
          cmds.push({ t: 'build', player: this.player, id: builder.id, b: fac.main, tx: spot.tx, ty: spot.ty });
          budget -= mainDef.cost;
          this.workerTarget = this.cfg.workerTarget + 8 * builtMains;
        }
      } else if (state.tick - this.lastThreat > 30 * TICK_RATE) {
        reserve = mainDef.cost + 50;
      }
    }

    // ---- more production when ore piles up
    if (this.difficulty !== 'easy' && budget > 600 && prods < prodTarget + 3 && (intel.pending[fac.production] ?? 0) === 0) {
      if (this.tryBuild(state, intel, main, fac.production, cmds)) budget -= prodDef.cost;
    }

    // ---- upgrades
    budget = this.upgrades(state, intel, main, prodBuilt, budget, cmds);

    // ---- army production
    const mix = this.mix();
    const armyCount: Record<string, number> = {};
    for (const u of intel.army) armyCount[u.type] = (armyCount[u.type] ?? 0) + 1;
    for (const b of intel.buildings) for (const p of b.prod) if (p in mix) armyCount[p] = (armyCount[p] ?? 0) + 1;
    for (const g of intel.buildings) {
      if (!g.built || g.prod.length >= 2) continue;
      const trains = BUILDINGS[g.type as BuildingType].trains;
      let choice: UnitType | null = null;
      if (g.type === fac.production) choice = this.pickUnit(armyCount, trains);
      else if (BUILDINGS[g.type as BuildingType].main && intel.workers.length >= workerGoal && budget >= 200) {
        // Horde Warrens chip in with Raiders once the economy is saturated.
        choice = trains.find((t) => !UNITS[t].worker && (mix[t] ?? 0) > 0) ?? null;
      }
      if (!choice) continue;
      const def = UNITS[choice];
      if (budget - reserve < def.cost || supplyFree < def.supply) continue;
      cmds.push({ t: 'train', player: this.player, id: g.id, u: choice });
      budget -= def.cost;
      supplyFree -= def.supply;
      armyCount[choice] = (armyCount[choice] ?? 0) + 1;
    }

    // ---- army control
    this.controlArmy(state, intel, main, cmds);
    return cmds;
  }

  private mix(): Partial<Record<UnitType, number>> {
    return this.difficulty === 'easy' ? this.plan!.easyMix : this.plan!.mix;
  }

  /** Build the tech building when it is time, research in the faction's order, and the carry upgrade at the main. Returns the budget left. */
  private upgrades(state: GameState, intel: Intel, main: Entity, prodBuilt: number, budget: number, cmds: Command[]): number {
    if (state.tick < this.cfg.techAt) return budget;
    const fac = this.fac!;
    const techDef = BUILDINGS[fac.tech];
    const techs = intel.buildings.filter((b) => b.type === fac.tech);
    if (!techs.length && prodBuilt > 0 && (intel.pending[fac.tech] ?? 0) === 0 && budget >= techDef.cost + 50) {
      if (this.tryBuild(state, intel, main, fac.tech, cmds)) budget -= techDef.cost;
    }
    const reserve = 100;
    const mix = this.mix();
    const tech = techs.find((f) => f.built && f.prod.length === 0);
    if (tech) {
      const seen: Partial<Record<UpgradeId, number>> = {};
      for (const id of this.plan!.research) {
        seen[id] = (seen[id] ?? 0) + 1;
        if (level(state, this.player, id) >= seen[id]! || researching(state, this.player, id)) continue;
        if (level(state, this.player, id) >= UPGRADES[id].levels) continue;
        const eff = UPGRADES[id].effect;
        if ('unit' in eff && !(mix[eff.unit] ?? 0)) continue;
        const cost = itemCost(state, this.player, id);
        if (budget >= cost + reserve) {
          cmds.push({ t: 'research', player: this.player, id: tech.id, up: id });
          budget -= cost;
        }
        break;
      }
    }
    const haul = BUILDINGS[fac.main].researches[0];
    const core = intel.cores.find((c) => c.built && c.prod.length === 0);
    if (haul && core && intel.workers.length >= 14 && level(state, this.player, haul) === 0 && !researching(state, this.player, haul)) {
      const cost = itemCost(state, this.player, haul);
      if (budget >= cost + reserve) {
        cmds.push({ t: 'research', player: this.player, id: core.id, up: haul });
        budget -= cost;
      }
    }
    return budget;
  }

  /** Send a Rig to any unfinished structure nobody is working on, and to badly damaged ones in quiet times. */
  private resumeConstruction(state: GameState, intel: Intel, cmds: Command[]): void {
    const busy = new Set<number>();
    for (const w of intel.workers) if (w.order?.k === 'repair') busy.add(w.order.target);
    for (const b of intel.buildings) {
      // Damaged structures get a Rig once nothing has hit them for ten seconds.
      const needs = !b.built || (b.hp * 2 < b.maxHp && state.tick - b.lastHit > 10 * TICK_RATE);
      if (!needs || busy.has(b.id)) continue;
      const w = this.pickBuilder(intel, b.x, b.y);
      if (!w) return;
      cmds.push({ t: 'repair', player: this.player, ids: [w.id], target: b.id });
      const res = w.order?.k === 'gather' ? w.order.target : 0;
      if (res) cmds.push({ t: 'gather', player: this.player, ids: [w.id], target: res, queue: true });
      busy.add(b.id);
      w.order = { k: 'repair', target: b.id };
    }
  }

  private gather(state: GameState): Intel {
    const intel: Intel = { workers: [], army: [], buildings: [], cores: [], count: {}, pending: {} };
    for (const e of state.entities.values()) {
      if (e.dead || e.owner !== this.player) continue;
      if (e.kind === 'unit') {
        if (isWorker(e.type)) {
          intel.workers.push(e);
          const all = e.order ? [e.order, ...e.queue] : [];
          for (const o of all) if (o.k === 'build') intel.pending[o.b] = (intel.pending[o.b] ?? 0) + 1;
        } else intel.army.push(e);
      } else if (e.kind === 'building') {
        intel.buildings.push(e);
        if (BUILDINGS[e.type as BuildingType].main) intel.cores.push(e);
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
      if (w.order?.k === 'build' || w.order?.k === 'repair') continue;
      if (w.order?.k === 'gather' && w.carrying > 0) continue;
      const d = dist2(w.x, w.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best ?? intel.workers.find((w) => w.order?.k !== 'build' && w.order?.k !== 'repair') ?? null;
  }

  private tryBuild(state: GameState, intel: Intel, main: Entity, type: BuildingType, cmds: Command[]): boolean {
    const spot = this.findSpot(state, main, type);
    if (!spot) {
      // Synod: no powered room left, so put down another Conduit.
      const fac = this.fac!;
      if (BUILDINGS[type].needsPower && type !== fac.supply && (intel.pending[fac.supply] ?? 0) === 0
        && state.players[this.player]!.ore >= BUILDINGS[fac.supply].cost + BUILDINGS[type].cost) {
        return this.tryBuild(state, intel, main, fac.supply, cmds) && false;
      }
      return false;
    }
    const builder = this.pickBuilder(intel, spot.tx * SUB, spot.ty * SUB);
    if (!builder) return false;
    cmds.push({ t: 'build', player: this.player, id: builder.id, b: type, tx: spot.tx, ty: spot.ty });
    const res = builder.order?.k === 'gather' ? builder.order.target : 0;
    if (res) cmds.push({ t: 'gather', player: this.player, ids: [builder.id], target: res, queue: true });
    intel.pending[type] = (intel.pending[type] ?? 0) + 1;
    return true;
  }

  /** Spiral out from a point on the far side of the core from its ore line (or from a Conduit, for powered Synod structures). */
  private findSpot(state: GameState, main: Entity, type: BuildingType): { tx: number; ty: number } | null {
    const def = BUILDINGS[type];
    if (def.needsPower) {
      const conduits = [...state.entities.values()]
        .filter((e) => !e.dead && e.owner === this.player && e.built && BUILDINGS[e.type as BuildingType]?.power > 0)
        .sort((a, b) => dist2(a.x, a.y, main.x, main.y) - dist2(b.x, b.y, main.x, main.y));
      for (const c of conduits) {
        const spot = this.spiral(state, Math.floor(c.x / SUB), Math.floor(c.y / SUB), type, 6);
        if (spot) return spot;
      }
      return null;
    }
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
      const reach = def.damage > 0 ? -3 * SUB : 5 * SUB;
      ax += Math.trunc((vx * reach) / len);
      ay += Math.trunc((vy * reach) / len);
    }
    return this.spiral(state, Math.floor(ax / SUB), Math.floor(ay / SUB), type, 16);
  }

  private spiral(state: GameState, cx: number, cy: number, type: BuildingType, maxR: number): { tx: number; ty: number } | null {
    const def = BUILDINGS[type];
    const { w } = state.map;
    for (let r = 0; r <= maxR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = cx + dx - Math.floor(def.w / 2);
          const ty = cy + dy - Math.floor(def.h / 2);
          if (!canPlace(state, this.player, type, tx, ty).ok) continue;
          if (!this.hasMargin(state, tx, ty, def.w, def.h, w, def.damage === 0)) continue;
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
      if (!canPlace(state, this.player, this.fac!.main, s.tx, s.ty).ok) continue;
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

  private pickUnit(count: Record<string, number>, trains: UnitType[]): UnitType | null {
    const mix = this.mix();
    let best: UnitType | null = null;
    let bestRatio = Infinity;
    for (const t of trains) {
      const m = mix[t] ?? 0;
      if (m <= 0) continue;
      const ratio = (count[t] ?? 0) / m;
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
      this.lastThreat = state.tick;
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
