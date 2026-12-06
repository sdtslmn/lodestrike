import { SUB } from '../config';
import { BUILDINGS, UNITS } from './defs';
import { gap } from './math';
import { acquire, damage, issueOrder, validTarget } from './orders';
import type { BuildingType, Entity, GameState } from './types';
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

  if (e.prod.length > 0) {
    const ut = e.prod[0]!;
    e.prodTime++;
    if (e.prodTime >= UNITS[ut].time) {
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
    if (t && (!validTarget(state, e, t) || gap(e, t) > def.range)) {
      t = undefined;
      e.target = 0;
    }
    if (!t && (state.tick + e.id) % 4 === 0) {
      t = acquire(state, e, def.range) ?? undefined;
      if (t) e.target = t.id;
    }
    if (t && e.cooldown === 0) {
      e.cooldown = def.cooldown;
      state.events.push({ k: 'shot', weapon: 'beam', x1: e.x, y1: e.y, x2: t.x, y2: t.y, owner: e.owner });
      damage(state, e, t, def.damage);
    }
  }
}
