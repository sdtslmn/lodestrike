import { updateBuilding } from './buildings';
import { applyCommand } from './commands';
import { updateFog } from './fog';
import { movementSystem } from './movement';
import { clearOrders, resolveHits, updateUnit } from './orders';
import type { Command, Entity, GameState } from './types';
import { computeSupply, removeEntity } from './world';

/** Advance the simulation by exactly one tick. Deterministic for a given state and command list. */
export function step(state: GameState, commands: readonly Command[]): void {
  if (state.winner !== -1) return;
  state.events.length = 0;

  const all: Entity[] = [];
  for (const e of state.entities.values()) {
    e.px = e.x;
    e.py = e.y;
    all.push(e);
  }

  for (const c of commands) applyCommand(state, c);

  const grid = state.spatial;
  grid.clear();
  for (const e of state.entities.values()) if (!e.dead && e.kind !== 'resource') grid.insert(e);

  for (const e of all) if (!e.dead && e.kind === 'building') updateBuilding(state, e);

  const units: Entity[] = [];
  for (const e of state.entities.values()) if (e.kind === 'unit' && !e.dead) units.push(e);
  for (const e of units) if (!e.dead) updateUnit(state, e);
  resolveHits(state);

  movementSystem(state, units);

  // Remove the dead. Harvesters that die with unplaced build orders get a refund.
  const dead: Entity[] = [];
  for (const e of state.entities.values()) if (e.dead) dead.push(e);
  for (const e of dead) {
    if (e.kind === 'unit') clearOrders(state, e);
    removeEntity(state, e);
  }

  for (let p = 0; p < state.players.length; p++) {
    const s = computeSupply(state, p);
    state.players[p]!.supplyUsed = s.used;
    state.players[p]!.supplyCap = s.cap;
  }

  updateFog(state);
  checkVictory(state);
  state.tick++;
}

function checkVictory(state: GameState): void {
  const alive = [false, false];
  for (const e of state.entities.values()) {
    if (!e.dead && e.kind === 'building' && e.owner >= 0) alive[e.owner] = true;
  }
  if (!alive[0] && !alive[1]) state.winner = 2;
  else if (!alive[0]) state.winner = 1;
  else if (!alive[1]) state.winner = 0;
}
