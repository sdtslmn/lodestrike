# Lodestrike

A real-time strategy game that runs in the browser, written in TypeScript.

Mine ore, build a base, train an army and break the enemy's base. Play against bots, against other people online, or both: up to four players per match in 1v1, 2v2 or free-for-all.

![Lodestrike screenshot](docs/screenshot.png)

## Play

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

Once the repository is public, every push to `main` also deploys the game to GitHub Pages at https://sdtslmn.github.io/lodestrike/.

## Bots and rivals

Every match has four slots. Each slot can be you, a bot (Easy, Normal or Hard), an open seat for another player, or closed. Put players on teams for 2v2 or 3v1, or leave everyone on their own team for a free-for-all. Teammates share vision.

**Play vs bots** sets up a match on your own computer.

**Online:** one player chooses **Host online game** and gets a 5-letter room code. Rivals type the code next to **Join**. The host fills the other slots with bots or leaves them open, picks teams and starts. Use Enter to chat during the match.

- Connections are peer to peer (WebRTC). The free PeerJS cloud service is used only to introduce players to each other.
- If a player disconnects, a bot takes over their side and the match carries on.
- Everyone needs to open the same build of the game, so share the GitHub Pages link (or a local network address, see below).
- A few very strict corporate or mobile networks block peer-to-peer traffic. If players cannot connect, try another network.
- To use your own signaling server instead of the PeerJS cloud: run `npm run peer` (or any PeerJS server) and open the game with `?peer=host:port`.

## How to play

You start with a Command Core and six Harvesters that go straight to work on the nearest ore. Keep training Harvesters, build Habitats to raise your supply cap, then build a Garrison and train an army. A player with no structures left is out. The last team standing wins.

### Controls

| Input | Action |
| --- | --- |
| Left-click or drag | Select units or a building |
| Double-click or Ctrl+click | Select all units of that type on screen |
| Right-click | Move, attack, mine ore, return cargo, set rally point |
| Shift + order | Queue the order |
| A, then click | Attack-move: walk there and fight anything on the way |
| M / S / H | Move / Stop / Hold position |
| Q W E R T (Harvesters selected) | Build Command Core, Habitat, Garrison, Turret, Forge |
| Q W E (building selected) | Train units. X cancels the last one, Y sets a rally point |
| Q W E A S D (Forge selected) | Research upgrades |
| Ctrl+1..9, then 1..9 | Assign and recall control groups. Double-tap to jump the camera |
| F1 / F2 | Next idle Harvester / select the whole army |
| Space / Backspace | Jump to the last alert / cycle Command Cores |
| Arrow keys, screen edge, middle-drag | Scroll the map. Mouse wheel zooms |
| Enter (online) | Chat with everyone |
| Esc / P | Cancel or deselect / pause menu (online matches keep running) |
| F3 / F4 | Debug overlay / tile grid |

### Units

![Units in the four player colours](docs/units.png)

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
| Forge | 125 | Researches upgrades. Needs a Garrison |

### Upgrades

Research happens at the Forge (and Heavy Haul at the Command Core). Each building researches one thing at a time; build a second Forge to research two at once. Upgrades apply to every unit you own, including ones already on the field.

| Upgrade | Cost | Effect |
| --- | --- | --- |
| Infantry Weapons 1-3 | 100 / 175 / 250 | Damage per level: Trooper +1, Warden +2, Lancer +3 |
| Infantry Armor 1-3 | 100 / 175 / 250 | +1 armor per level for Troopers, Wardens and Lancers |
| Reinforced Structures | 150 | +2 armor for all structures, +1 Turret range |
| Long Barrels | 100 | Troopers +1 range |
| Charge Servos | 125 | Wardens move 25% faster |
| Cluster Shells | 150 | Lancer splash radius +50% |
| Heavy Haul (Command Core) | 150 | Harvesters carry 6 ore per trip instead of 5 |

Bots come in three levels. Easy builds slowly, attacks late and never upgrades. Normal expands, sends waves from about four minutes in and starts researching around six minutes. Hard macros harder, builds three Garrisons, attacks early and gets its Forge up sooner. Bots go after the nearest enemy and help defend allied bases.

## Development

To play online with someone on your local network without GitHub Pages, run `npm run dev -- --host` and have them open the network address Vite prints.

```bash
npm run dev        # dev server with hot reload
npm run peer       # local PeerJS signaling server on port 9000 (open the game with ?peer=127.0.0.1:9000)
npm test           # unit and simulation tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
```

### Project layout

```
src/
  sim/       Deterministic game simulation. No DOM, no rendering.
  ai/        Bots. They play through the same Command interface as human players.
  net/       Online sessions: room codes, lobby sync and lockstep relay over PeerJS.
  match.ts   Headless match core: lockstep input buffer, bots, takeovers. Shared by the game and tests.
  render/    PixiJS (WebGL) renderer: terrain, units, fog, effects.
  input/     Mouse and keyboard handling. Turns input into Commands.
  ui/        HTML HUD, minimap and menus.
  game.ts    One match: fixed-timestep loop tying sim, AI, renderer and HUD together.
tests/       Vitest suites, including full AI-vs-AI matches.
```

### How the simulation works

- The simulation runs at a fixed 20 ticks per second, separate from rendering. The renderer interpolates between ticks.
- Positions are integers in sub-tile units (256 per tile). Simulation code uses only integer-safe arithmetic, a seeded RNG and no trigonometry, so the same seed and the same command stream always produce the same game on every machine.
- All changes to the game go through `Command` objects. Online, every player runs the full simulation and only commands travel over the network (deterministic lockstep). Commands are scheduled four ticks ahead to hide latency, the host relays them, and state hashes are compared every five seconds to catch desyncs.
- Damage is resolved simultaneously at the end of each tick, so update order never decides a fight.
- Pathfinding is grid A* with an octile heuristic and line-of-sight path smoothing. Groups keep their formation, and units push each other apart with soft collisions.

## Roadmap

- Second faction with different units
- Upgrades and a small tech tree
- Sound effects
- Replays (the deterministic sim already supports this)
- Rejoin after a disconnect, and host migration
- Map editor

## License

MIT. See [LICENSE](LICENSE).
