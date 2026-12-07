import { SUB } from '../config';
import { BUILDINGS, UPGRADES, isUpgrade } from './defs';
import { gap } from './math';
import { acquire, damage, issueOrder, validTarget } from './orders';
import { itemTime, turretRange } from './stats';
import type { BuildingType, Entity, GameState, UnitType } from './types';
import { addUnit, findResourceNear, pushMessage, spawnPoint } from './world';

export function updateBuilding(state: GameState, e: Entity): void {
  const def = BUILDINGS[e.type as BuildingType];
  if (!e.built) {
    e.progress++;
    e.hpAcc += e.maxHp * 9;
    const denom = def.time * 10;
    while (e.hpAcc >= denom) {
      e.hpAcc -= denom;
      if (e.hp < e.maxHp) e.hp++;
    }
    if (e.progress >= def.time) {
      e.built = true;
      e.progress = def.time;
      state.events.push({ k: 'done', player: e.owner, id: e.id, type: e.type });
      pushMessage(state, e.owner, `${def.name} complete`);
    }
    return;
  }

  if (e.prod.length > 0 && isUpgrade(e.prod[0]!)) {
    const up = e.prod[0];
    e.prodTime++;
    if (e.prodTime >= itemTime(state, e.owner, up)) {
      const pl = state.players[e.owner]!;
      pl.upgrades[up] = Math.min(UPGRADES[up].levels, pl.upgrades[up] + 1);
      e.prod.shift();
      e.prodTime = 0;
      state.events.push({ k: 'done', player: e.owner, id: e.id, type: up });
      const lv = UPGRADES[up].levels > 1 ? ` level ${pl.upgrades[up]}` : '';
      pushMessage(state, e.owner, `${UPGRADES[up].name}${lv} complete`);
    }
  } else if (e.prod.length > 0) {
    const ut = e.prod[0] as UnitType;
    e.prodTime++;
    if (e.prodTime >= itemTime(state, e.owner, ut)) {
      const toward = e.hasRally ? { x: e.rallyX, y: e.rallyY } : { x: e.x, y: e.y + 8 * SUB };
      const p = spawnPoint(state, e, toward.x, toward.y);
      const u = addUnit(state, ut, e.owner, p.x, p.y);
      state.players[e.owner]!.stats.unitsTrained++;
      state.events.push({ k: 'done', player: e.owner, id: u.id, type: ut });
      e.prod.shift();
      e.prodTime = 0;
      const rallyRes = e.rallyId ? state.entities.get(e.rallyId) : undefined;
      if (ut === 'harvester' && rallyRes && !rallyRes.dead && rallyRes.kind === 'resource') {
        issueOrder(state, u, { k: 'gather', target: rallyRes.id }, false);
      } else if (e.hasRally) {
        issueOrder(state, u, { k: 'move', x: e.rallyX, y: e.rallyY }, false);
      } else if (ut === 'harvester') {
        // Without a rally point, new harvesters go straight to work.
        const r = findResourceNear(state, e.x, e.y, 12 * SUB, true);
        if (r) issueOrder(state, u, { k: 'gather', target: r.id }, false);
      }
    }
  }

  if (def.damage > 0) {
    if (e.cooldown > 0) e.cooldown--;
    let t = e.target ? state.entities.get(e.target) : undefined;
    const range = turretRange(state, e);
    if (t && (!validTarget(state, e, t) || gap(e, t) > range)) {
      t = undefined;
      e.target = 0;
    }
    if (!t && (state.tick + e.id) % 4 === 0) {
      t = acquire(state, e, range) ?? undefined;
      if (t) e.target = t.id;
    }
    if (t && e.cooldown === 0) {
      e.cooldown = def.cooldown;
      state.events.push({ k: 'shot', src: e.id, weapon: 'beam', x1: e.x, y1: e.y, x2: t.x, y2: t.y, owner: e.owner });
      damage(state, e, t, def.damage);
    }
  }
}
