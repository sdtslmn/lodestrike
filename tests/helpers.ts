import { AIController, type Difficulty } from '../src/ai/ai';
import { step } from '../src/sim/step';
import type { Command, GameState } from '../src/sim/types';
import { createGame } from '../src/sim/world';

export function units(state: GameState, owner: number, type?: string) {
  return [...state.entities.values()].filter((e) => !e.dead && e.owner === owner && e.kind === 'unit' && (!type || e.type === type));
}

export function buildings(state: GameState, owner: number, type?: string) {
  return [...state.entities.values()].filter((e) => !e.dead && e.owner === owner && e.kind === 'building' && (!type || e.type === type));
}

export function run(state: GameState, ticks: number, cmds: (s: GameState) => Command[] = () => []): void {
  for (let i = 0; i < ticks && state.winner === -1; i++) step(state, cmds(state));
}

/** Two AIs playing each other. */
export function aiMatch(seed: number, d0: Difficulty, d1: Difficulty) {
  const state = createGame({ seed });
  const a = new AIController(0, d0, seed);
  const b = new AIController(1, d1, seed);
  return {
    state,
    run(ticks: number) {
      run(state, ticks, (s) => [...a.update(s), ...b.update(s)]);
    },
  };
}
