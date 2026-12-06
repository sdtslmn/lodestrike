# Lodestrike

A real-time strategy game that runs in the browser, written in TypeScript.

Mine ore, build a base, train an army and break the enemy's base. Version 0.1 is a single-player skirmish against a computer opponent on generated maps.

![Lodestrike screenshot](docs/screenshot.png)

## Play

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

Once the repository is public, every push to `main` also deploys the game to GitHub Pages at https://sdtslmn.github.io/lodestrike/.

## How to play

You start with a Command Core and six Harvesters that go straight to work on the nearest ore. Keep training Harvesters, build Habitats to raise your supply cap, then build a Garrison and train an army. Destroy every enemy structure to win. You lose when you have no structures left.

### Controls

| Input | Action |
| --- | --- |
| Left-click or drag | Select units or a building |
| Double-click or Ctrl+click | Select all units of that type on screen |
| Right-click | Move, attack, mine ore, return cargo, set rally point |
| Shift + order | Queue the order |
| A, then click | Attack-move: walk there and fight anything on the way |
| M / S / H | Move / Stop / Hold position |
| Q W E R (Harvesters selected) | Build Command Core, Habitat, Garrison, Turret |
| Q W E (building selected) | Train units. X cancels the last one, Y sets a rally point |
| Ctrl+1..9, then 1..9 | Assign and recall control groups. Double-tap to jump the camera |
| F1 / F2 | Next idle Harvester / select the whole army |
| Space / Backspace | Jump to the last alert / cycle Command Cores |
| Arrow keys, screen edge, middle-drag | Scroll the map. Mouse wheel zooms |
| Esc / P | Cancel or deselect / pause menu |
| F3 / F4 | Debug overlay / tile grid |

### Units

| Unit | Cost | Supply | Role |
| --- | --- | --- | --- |
| Harvester | 50 | 1 | Mines ore (5 per trip) and builds structures |
| Trooper | 50 | 1 | Ranged infantry, range 5 |
| Warden | 100 | 2 | Armored melee unit that holds the front line |
| Lancer | 125 | 3 | Long-range artillery (range 8) with splash damage, fragile |

### Structures

| Structure | Cost | Notes |
| --- | --- | --- |
| Command Core | 400 | Trains Harvesters, ore drop-off, +10 supply |
| Habitat | 100 | +8 supply |
| Garrison | 150 | Trains Troopers, Wardens and Lancers |
| Turret | 100 | Static defense, range 7. Needs a Garrison |

The computer opponent comes in three levels. Easy builds slowly and attacks late. Normal expands and sends waves from about four minutes in. Hard macros harder, builds three Garrisons and attacks early.

## Development

```bash
npm run dev        # dev server with hot reload
npm test           # unit and simulation tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
```

### Project layout

```
src/
  sim/       Deterministic game simulation. No DOM, no rendering.
  ai/        Computer opponent. Plays through the same Command interface as the player.
  render/    PixiJS (WebGL) renderer: terrain, units, fog, effects.
  input/     Mouse and keyboard handling. Turns input into Commands.
  ui/        HTML HUD, minimap and menus.
  game.ts    One match: fixed-timestep loop tying sim, AI, renderer and HUD together.
tests/       Vitest suites, including full AI-vs-AI matches.
```

### How the simulation works

- The simulation runs at a fixed 20 ticks per second, separate from rendering. The renderer interpolates between ticks.
- Positions are integers in sub-tile units (256 per tile). Simulation code uses only integer-safe arithmetic, a seeded RNG and no trigonometry, so the same seed and the same command stream always produce the same game on every machine.
- All changes to the game go through `Command` objects. That makes replays and lockstep multiplayer possible later without rewriting the core.
- Damage is resolved simultaneously at the end of each tick, so update order never decides a fight.
- Pathfinding is grid A* with an octile heuristic and line-of-sight path smoothing. Groups keep their formation, and units push each other apart with soft collisions.

## Roadmap

- Second faction with different units
- Upgrades and a small tech tree
- Sound effects
- Replays (the deterministic sim already supports this)
- Online 1v1 over WebRTC using deterministic lockstep
- Map editor

## License

MIT. See [LICENSE](LICENSE).
