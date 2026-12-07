import { SUB } from '../config';
import { BUILDINGS, CARRY_AMOUNT, UNITS, UPGRADES, isUpgrade } from './defs';
import type { BuildingType, Entity, GameState, QueueItem, UnitType, UpgradeId } from './types';

/** Upgrade level of a player (0 for neutral or unknown players). */
export function level(state: GameState, owner: number, id: UpgradeId): number {
  return owner >= 0 ? (state.players[owner]?.upgrades[id] ?? 0) : 0;
}

export function unitDamage(state: GameState, e: Entity): number {
  const d = UNITS[e.type as UnitType];
  return d.damage + d.dmgPerLevel * level(state, e.owner, 'weapons');
}

export function unitArmor(state: GameState, e: Entity): number {
  const d = UNITS[e.type as UnitType];
  return d.armor + (e.type === 'harvester' ? 0 : level(state, e.owner, 'armor'));
}

export function unitRange(state: GameState, e: Entity): number {
  const d = UNITS[e.type as UnitType];
  return d.range + (e.type === 'trooper' ? level(state, e.owner, 'barrels') * SUB : 0);
}

export function unitSpeed(state: GameState, e: Entity): number {
  const d = UNITS[e.type as UnitType];
  return e.type === 'warden' && level(state, e.owner, 'servos') > 0 ? Math.trunc((d.speed * 5) / 4) : d.speed;
}

export function unitSplash(state: GameState, e: Entity): number {
  const d = UNITS[e.type as UnitType];
  return e.type === 'lancer' && level(state, e.owner, 'cluster') > 0 ? Math.trunc((d.splash * 3) / 2) : d.splash;
}

export function carryAmount(state: GameState, e: Entity): number {
  return CARRY_AMOUNT + level(state, e.owner, 'haul');
}

export function buildingArmor(state: GameState, e: Entity): number {
  return BUILDINGS[e.type as BuildingType].armor + 2 * level(state, e.owner, 'structures');
}

export function turretRange(state: GameState, e: Entity): number {
  return BUILDINGS[e.type as BuildingType].range + level(state, e.owner, 'structures') * SUB;
}

/** Ticks a queue item takes for this player (research time depends on the level being researched). */
export function itemTime(state: GameState, owner: number, item: QueueItem): number {
  if (isUpgrade(item)) {
    const u = UPGRADES[item];
    return u.time[Math.min(level(state, owner, item), u.levels - 1)]!;
  }
  return UNITS[item].time;
}

export function itemCost(state: GameState, owner: number, item: QueueItem): number {
  if (isUpgrade(item)) {
    const u = UPGRADES[item];
    return u.cost[Math.min(level(state, owner, item), u.levels - 1)]!;
  }
  return UNITS[item].cost;
}

/** True if any of the player's buildings is researching this upgrade. */
export function researching(state: GameState, owner: number, id: UpgradeId): boolean {
  for (const e of state.entities.values()) {
    if (!e.dead && e.owner === owner && e.kind === 'building' && e.prod.includes(id)) return true;
  }
  return false;
}
