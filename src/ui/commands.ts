import type { Game } from '../game';
import { entityIcon } from '../render/icons';
import { actionIconSvg, upgradeIconSvg } from '../render/shapes';
import { BUILDINGS, FACTIONS, UNITS, UPGRADES, isWorker, modeBuilds, requirementFor, upgradeInMode } from '../sim/defs';
import { hasBuilt } from '../sim/orders';
import { itemCost, level, researching } from '../sim/stats';
import type { BuildingType, Entity, UnitType } from '../sim/types';

/** Hotkeys for production and research buttons, in card order. */
const SLOT_KEYS = 'QWERTASDFG';

export interface CmdButton {
  key: string;
  label: string;
  icon: string;
  tip: string;
  cost?: number;
  supply?: number;
  enabled: boolean;
  active?: boolean;
  /** Upgrade levels: filled pips for levels researched. */
  pips?: { have: number; max: number };
  run: () => void;
}

function selectedEntities(game: Game): Entity[] {
  const out: Entity[] = [];
  for (const id of game.view.selection) {
    const e = game.state.entities.get(id);
    if (e && !e.dead && e.owner === game.view.player) out.push(e);
  }
  return out;
}

/** Command card for the current selection. Also drives keyboard hotkeys. */
export function getCommands(game: Game): CmdButton[] {
  const sel = selectedEntities(game);
  if (!sel.length) return [];
  const p = game.view.player;
  const me = game.state.players[p]!;
  const fac = FACTIONS[me.faction];
  const color = game.css[p] ?? '#3d8bff';
  const units = sel.filter((e) => e.kind === 'unit');
  const view = game.view;
  const btns: CmdButton[] = [];

  if (units.length) {
    const ids = units.map((u) => u.id);
    btns.push(
      { key: 'M', label: 'Move', icon: actionIconSvg('move'), tip: 'Move to a location, ignoring enemies.', enabled: true,
        active: view.mode?.k === 'target' && view.mode.cmd === 'move', run: () => (view.mode = { k: 'target', cmd: 'move' }) },
      { key: 'S', label: 'Stop', icon: actionIconSvg('stop'), tip: 'Stop all orders.', enabled: true,
        run: () => game.issue({ t: 'stop', player: p, ids }) },
      { key: 'H', label: 'Hold', icon: actionIconSvg('hold'), tip: 'Hold position. Attack enemies in range without moving.', enabled: true,
        run: () => game.issue({ t: 'hold', player: p, ids }) },
      { key: 'A', label: 'Attack', icon: actionIconSvg('attack'), tip: 'Attack a target, or attack-move to a location and fight anything on the way.', enabled: true,
        active: view.mode?.k === 'target' && view.mode.cmd === 'attackMove', run: () => (view.mode = { k: 'target', cmd: 'attackMove' }) },
    );
    const workers = units.filter((u) => isWorker(u.type));
    if (workers.length === units.length) {
      btns.push(
        { key: 'G', label: 'Gather', icon: actionIconSvg('gather'), tip: 'Mine an ore deposit.', enabled: true,
          active: view.mode?.k === 'target' && view.mode.cmd === 'gather', run: () => (view.mode = { k: 'target', cmd: 'gather' }) },
        { key: 'C', label: 'Return', icon: actionIconSvg('return'), tip: `Return carried ore to the nearest ${BUILDINGS[fac.main].name}.`,
          enabled: workers.some((w) => w.carrying > 0), run: () => game.issue({ t: 'return', player: p, ids }) },
      );
      if (fac.repair) {
        btns.push({ key: 'F', label: 'Repair', icon: actionIconSvg('repair'), tip: 'Repair a damaged structure, or finish one that nobody is building.',
          enabled: true, active: view.mode?.k === 'target' && view.mode.cmd === 'repair', run: () => (view.mode = { k: 'target', cmd: 'repair' }) });
      }
      const how = fac.build === 'stay' ? ' The Rig stays until it is done.' : fac.build === 'consume' ? ' The Crawler turns into it.' : ' Builds itself.';
      modeBuilds(fac, game.state.mode).forEach((b: BuildingType, i) => {
        const def = BUILDINGS[b];
        const req = requirementFor(b, game.state.mode);
        const reqOk = !req || hasBuilt(game.state, p, req);
        btns.push({
          key: SLOT_KEYS[i]!, label: def.name, icon: entityIcon(b, color), cost: def.cost,
          tip: `${def.desc}${how}${reqOk ? '' : ` Requires a ${BUILDINGS[req!].name}.`}`,
          enabled: reqOk && me.ore >= def.cost,
          active: view.mode?.k === 'build' && view.mode.b === b,
          run: () => {
            if (!reqOk) return;
            view.mode = { k: 'build', b };
          },
        });
      });
    }
    return btns;
  }

  // Buildings: use the first selected building's type.
  const first = sel[0]!;
  if (!first.built) {
    const ids = sel.filter((b) => !b.built).map((b) => b.id);
    btns.push({ key: 'X', label: 'Cancel', icon: actionIconSvg('cancel'), tip: 'Cancel construction (75% refund).', enabled: true,
      run: () => ids.forEach((id) => game.issue({ t: 'cancelBuilding', player: p, id })) });
    return btns;
  }
  const same = sel.filter((b) => b.type === first.type && b.built);
  const def = BUILDINGS[first.type as BuildingType];
  let slot = 0;
  for (const ut of def.trains) {
    const u = UNITS[ut as UnitType];
    btns.push({
      key: SLOT_KEYS[slot++]!, label: u.name, icon: entityIcon(ut, color), cost: u.cost, supply: u.supply, tip: u.desc,
      enabled: me.ore >= u.cost && me.supplyUsed + u.supply <= me.supplyCap,
      run: () => {
        const target = same.reduce((a, b) => (b.prod.length < a.prod.length ? b : a), same[0]!);
        game.issue({ t: 'train', player: p, id: target.id, u: ut });
      },
    });
  }
  for (const id of def.researches.filter((u) => upgradeInMode(u, game.state.mode))) {
    const up = UPGRADES[id];
    const lv = level(game.state, p, id);
    const maxed = lv >= up.levels;
    const busy = researching(game.state, p, id);
    const cost = maxed ? undefined : itemCost(game.state, p, id);
    const label = up.levels > 1 ? `${up.name} ${Math.min(up.levels, lv + 1)}` : up.name;
    const state = maxed ? ' Fully researched.' : busy ? ' Researching now.' : up.levels > 1 ? ` Level ${lv} of ${up.levels}.` : '';
    btns.push({
      key: SLOT_KEYS[slot++]!, label, icon: upgradeIconSvg(id), cost, tip: `${up.desc}${state}`,
      enabled: !maxed && !busy && cost !== undefined && me.ore >= cost,
      pips: up.levels > 1 ? { have: lv, max: up.levels } : maxed ? { have: 1, max: 1 } : undefined,
      run: () => {
        const target = same.reduce((a, b) => (b.prod.length < a.prod.length ? b : a), same[0]!);
        game.issue({ t: 'research', player: p, id: target.id, up: id });
      },
    });
  }
  if (def.trains.length) {
    btns.push({ key: 'Y', label: 'Rally', icon: actionIconSvg('move'), tip: 'Set where new units go. Right-click also sets the rally point.', enabled: true,
      active: view.mode?.k === 'target' && view.mode.cmd === 'rally', run: () => (view.mode = { k: 'target', cmd: 'rally' }) });
  }
  if (def.trains.length || def.researches.length) {
    btns.push(
      { key: 'X', label: 'Cancel', icon: actionIconSvg('cancel'), tip: 'Cancel the last item in the queue (full refund).',
        enabled: same.some((b) => b.prod.length > 0),
        run: () => {
          const b = same.find((s) => s.prod.length > 0);
          if (b) game.issue({ t: 'cancelTrain', player: p, id: b.id, index: -1 });
        } },
    );
  }
  return btns;
}
