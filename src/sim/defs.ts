import { SUB, TICK_RATE } from '../config';
import type { BuildingType, EntityType, QueueItem, UnitType, UpgradeId } from './types';

const tiles = (t: number): number => Math.round(t * SUB);
const secs = (s: number): number => Math.round(s * TICK_RATE);
/** Tiles per second to sub-units per tick. */
const speed = (tps: number): number => Math.round((tps * SUB) / TICK_RATE);

export interface UnitDef {
  name: string;
  cost: number;
  supply: number;
  /** Build time in ticks. */
  time: number;
  hp: number;
  armor: number;
  /** Sub-units per tick. */
  speed: number;
  /** Sub-units. */
  radius: number;
  /** Tiles. */
  sight: number;
  damage: number;
  /** Sub-units, measured edge to edge. */
  range: number;
  /** Ticks between attacks. */
  cooldown: number;
  /** Splash radius in sub-units (half damage to other enemies near the target). */
  splash: number;
  /** Extra damage per Infantry Weapons level. */
  dmgPerLevel: number;
  weapon: 'bullet' | 'melee' | 'shell';
  hotkey: string;
  desc: string;
}

export interface BuildingDef {
  name: string;
  cost: number;
  time: number;
  hp: number;
  armor: number;
  w: number;
  h: number;
  sight: number;
  supply: number;
  trains: UnitType[];
  researches: UpgradeId[];
  dropoff: boolean;
  requires: BuildingType | null;
  damage: number;
  range: number;
  cooldown: number;
  hotkey: string;
  desc: string;
}

export const UNITS: Record<UnitType, UnitDef> = {
  harvester: {
    name: 'Harvester', cost: 50, supply: 1, time: secs(12), hp: 40, armor: 0,
    speed: speed(2.8), radius: tiles(0.3), sight: 7,
    damage: 5, range: tiles(0.25), cooldown: secs(1.5), splash: 0, dmgPerLevel: 0, weapon: 'melee',
    hotkey: 'Q', desc: 'Mines ore and builds structures.',
  },
  trooper: {
    name: 'Trooper', cost: 50, supply: 1, time: secs(18), hp: 45, armor: 0,
    speed: speed(2.6), radius: tiles(0.35), sight: 8,
    damage: 6, range: tiles(5), cooldown: secs(0.75), splash: 0, dmgPerLevel: 1, weapon: 'bullet',
    hotkey: 'Q', desc: 'Ranged infantry. Cheap and versatile.',
  },
  warden: {
    name: 'Warden', cost: 100, supply: 2, time: secs(24), hp: 160, armor: 1,
    speed: speed(2.5), radius: tiles(0.48), sight: 7,
    damage: 15, range: tiles(0.3), cooldown: secs(1.1), splash: 0, dmgPerLevel: 2, weapon: 'melee',
    hotkey: 'W', desc: 'Armored melee unit. Soaks damage up front.',
  },
  lancer: {
    name: 'Lancer', cost: 125, supply: 3, time: secs(30), hp: 80, armor: 0,
    speed: speed(2.0), radius: tiles(0.45), sight: 10,
    damage: 24, range: tiles(8), cooldown: secs(2.5), splash: tiles(0.9), dmgPerLevel: 3, weapon: 'shell',
    hotkey: 'E', desc: 'Long-range artillery with splash damage. Fragile.',
  },
};

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  core: {
    name: 'Command Core', cost: 400, time: secs(60), hp: 1500, armor: 1, w: 4, h: 3, sight: 10,
    supply: 10, trains: ['harvester'], researches: ['haul'], dropoff: true, requires: null,
    damage: 0, range: 0, cooldown: 0,
    hotkey: 'Q', desc: 'Trains Harvesters. Ore drop-off point. Provides 10 supply.',
  },
  habitat: {
    name: 'Habitat', cost: 100, time: secs(20), hp: 400, armor: 1, w: 2, h: 2, sight: 5,
    supply: 8, trains: [], researches: [], dropoff: false, requires: null,
    damage: 0, range: 0, cooldown: 0,
    hotkey: 'W', desc: 'Provides 8 supply.',
  },
  garrison: {
    name: 'Garrison', cost: 150, time: secs(40), hp: 1000, armor: 1, w: 3, h: 3, sight: 7,
    supply: 0, trains: ['trooper', 'warden', 'lancer'], researches: [], dropoff: false, requires: null,
    damage: 0, range: 0, cooldown: 0,
    hotkey: 'E', desc: 'Trains Troopers, Wardens and Lancers.',
  },
  turret: {
    name: 'Turret', cost: 100, time: secs(25), hp: 300, armor: 1, w: 2, h: 2, sight: 9,
    supply: 0, trains: [], researches: [], dropoff: false, requires: 'garrison',
    damage: 12, range: tiles(7), cooldown: secs(0.8),
    hotkey: 'R', desc: 'Static defense. Requires a Garrison.',
  },
  forge: {
    name: 'Forge', cost: 125, time: secs(35), hp: 750, armor: 1, w: 3, h: 2, sight: 6,
    supply: 0, trains: [], researches: ['weapons', 'armor', 'structures', 'barrels', 'servos', 'cluster'],
    dropoff: false, requires: 'garrison', damage: 0, range: 0, cooldown: 0,
    hotkey: 'T', desc: 'Researches weapon, armor and unit upgrades. Requires a Garrison.',
  },
};

export interface UpgradeDef {
  name: string;
  levels: number;
  cost: number[];
  /** Research time in ticks, per level. */
  time: number[];
  at: BuildingType;
  hotkey: string;
  desc: string;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  weapons: {
    name: 'Infantry Weapons', levels: 3, cost: [100, 175, 250], time: [secs(45), secs(60), secs(75)], at: 'forge',
    hotkey: 'Q', desc: 'More damage per level: Troopers +1, Wardens +2, Lancers +3.',
  },
  armor: {
    name: 'Infantry Armor', levels: 3, cost: [100, 175, 250], time: [secs(45), secs(60), secs(75)], at: 'forge',
    hotkey: 'W', desc: '+1 armor per level for Troopers, Wardens and Lancers.',
  },
  structures: {
    name: 'Reinforced Structures', levels: 1, cost: [150], time: [secs(50)], at: 'forge',
    hotkey: 'E', desc: '+2 armor for all structures and +1 range for Turrets.',
  },
  barrels: {
    name: 'Long Barrels', levels: 1, cost: [100], time: [secs(45)], at: 'forge',
    hotkey: 'A', desc: 'Troopers get +1 range.',
  },
  servos: {
    name: 'Charge Servos', levels: 1, cost: [125], time: [secs(50)], at: 'forge',
    hotkey: 'S', desc: 'Wardens move 25% faster.',
  },
  cluster: {
    name: 'Cluster Shells', levels: 1, cost: [150], time: [secs(60)], at: 'forge',
    hotkey: 'D', desc: 'Lancer splash radius +50%.',
  },
  haul: {
    name: 'Heavy Haul', levels: 1, cost: [150], time: [secs(60)], at: 'core',
    hotkey: 'W', desc: 'Harvesters carry 6 ore per trip instead of 5.',
  },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];

export function isUpgrade(item: QueueItem | string): item is UpgradeId {
  return item in UPGRADES;
}

export const UNIT_TYPES: UnitType[] = ['harvester', 'trooper', 'warden', 'lancer'];
export const BUILDING_TYPES: BuildingType[] = ['core', 'habitat', 'garrison', 'turret', 'forge'];

export function isUnitType(t: EntityType | QueueItem): t is UnitType {
  return t in UNITS;
}

export function isBuildingType(t: EntityType): t is BuildingType {
  return t in BUILDINGS;
}

export function displayName(t: EntityType): string {
  if (t === 'ore') return 'Ore Deposit';
  return isUnitType(t) ? UNITS[t].name : BUILDINGS[t].name;
}

/** Ore carried per trip, mining time per trip. */
export const CARRY_AMOUNT = 5;
export const MINE_TICKS = secs(2);
export const ORE_MAIN = 1500;
export const ORE_EXPANSION = 1000;
/** Edge gap (sub-units) at which a worker can mine, drop off or start a building. */
export const INTERACT = 112;
/** How far idle units will chase before walking back (sub-units). */
export const LEASH = tiles(10);
