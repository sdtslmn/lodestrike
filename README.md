# Riftclash

A real-time strategy game that runs in the browser, written in TypeScript.

Pick one of three factions that play nothing alike, mine ore, build a base and break the enemy's. Fight on land, at sea or in the air. Play against bots, against other people online, or both: up to four players per match in 1v1, 2v2 or free-for-all, on six kinds of map.

**Play it now:** https://sdtslmn.github.io/riftclash/

![Riftclash: a Synod army meets the Directorate at a river crossing](docs/screenshot.png)

## Play

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173). Every push to `main` also deploys the game to GitHub Pages.

## Three factions

Each faction has its own workers, army, structures and rules. They are not equal unit for unit, but they are balanced as a whole: in bot-vs-bot testing over 32 games per pairing, overall win rates came out at 52% Directorate, 51% Horde and 47% Synod.

![The twelve units, one row per faction](docs/units.png)

### Directorate: disciplined infantry and artillery

- **Rigs** are tracked loader-dozers. A Rig stays on site while it builds, and construction stops if it leaves. Rigs also repair damaged structures (right-click one, or press F).
- **Medics:** infantry heals while resting near a Command Core or Garrison.
- Lancer artillery outranges every defense in the game.

| Unit | Cost | Supply | Role |
| --- | --- | --- | --- |
| Rig | 50 | 1 | Mines, builds, repairs |
| Trooper | 50 | 1 | Ranged infantry, range 5 |
| Warden | 100 | 2 | Armored melee, holds the front |
| Lancer | 125 | 3 | Artillery, range 8, splash, fragile |

Structures: Command Core (400), Habitat (100, +8 supply), Garrison (150), Turret (100), Forge (125).

### Horde: cheap, fast and many

- **Crawlers** are scrap-built wheel loaders. A Crawler turns itself into the building it makes, so every structure costs a worker, but Horde structures are cheap.
- **Patchwork:** Horde units and structures patch themselves up when out of combat.
- Warrens train Raiders as well as Crawlers.

| Unit | Cost | Supply | Role |
| --- | --- | --- | --- |
| Crawler | 40 | 1 | Mines, becomes buildings |
| Raider | 30 | 1 | Fast, cheap melee |
| Slinger | 45 | 1 | Quick skirmisher, range 4.5 |
| Torcher | 100 | 2 | Armored flamethrower, burns groups |

Structures: Warren (300), Den (60, +8 supply), Fight Pit (115), Spike Nest (75), Scrapyard (100).

### Synod: few, costly and shielded

- **Lifters** are hover loaders. A Lifter starts a warp-in and leaves at once; the structure builds itself.
- **Shields** soak damage before hull points and recharge out of combat.
- **Power:** Gates, Bastions and Archives must be placed inside a Conduit's power field (shown while placing).

| Unit | Cost | Supply | Role |
| --- | --- | --- | --- |
| Lifter | 50 | 1 | Mines, warps in buildings |
| Sentinel | 100 | 2 | Beam rifle walker, range 6 |
| Vindicator | 100 | 2 | Melee knight with twin energy blades |
| Harbinger | 175 | 4 | Heavy beam platform, range 7.5, splash |

Structures: Sanctum (400), Conduit (100, +8 supply, power), Gate (150), Bastion (125), Archive (150).

![Structures of the three factions](docs/buildings.png)

## Maps

Every map is mirrored four ways, so all starts are fair. Pick one in the lobby, with a live preview, or leave it on Random. Naval War always uses the Archipelago.

| Map | What it plays like |
| --- | --- |
| Frontier | Mixed ground with lakes and rock outcrops |
| Open Plains | Wide open ground. Big armies and flanks |
| Twin Rivers | Two rivers split the map. Cross at the fords or the middle |
| Canyons | Rock walls and narrow passes. Easy to defend |
| Crater Lake | A great lake fills the middle. Fight around the rim |
| Archipelago | One island per player in open sea. Naval War only |

## Game modes

Pick a mode in the lobby. Workers, ore, supply, defenses and upgrades work the same way in all three; what changes is the army and where it fights.

| Mode | What it plays like |
| --- | --- |
| Classic | Land war with the full ground armies described above |
| Naval War | Each player holds an island on the Archipelago map. Armies are ships, built at a dock that has to sit on the coast. Ships cannot land, so long-range ships shell the coast and defenses hold the shore |
| Air War | Armies are aircraft, built at an airfield. They fly straight over water and rock. Bombers and airships hit only the ground, fighters hit both, and defenses shoot back |

Each faction keeps its own character at sea and in the air: the Directorate is solid and well armed, the Horde is cheap and fast, the Synod is shielded and costly. Balanced the same way as Classic. Over 64 bot games per pairing, overall win rates came out at 53 / 45 / 52% (Directorate / Horde / Synod) in Naval War and 53 / 50 / 47% in Air War.

![Ships off the coast in Naval War](docs/naval.png)

| Faction | Dock | Ships | Airfield | Aircraft |
| --- | --- | --- | --- | --- |
| Directorate | Shipyard (150) | Cutter (60), Destroyer (125), Monitor (150, range 11) | Airfield (150) | Interceptor (65), Gunship (125), Bomber (150) |
| Horde | Wharf (115) | Ram Skiff (35, melee), Junk Gunboat (50), Mortar Barge (110, range 11) | Roost (115) | Buzzer (40), Junk Copter (55), Fire Blimp (110) |
| Synod | Tide Gate (150) | Skimmer (90), Tidewall (110), Leviathan (175, range 11) | Sky Gate (150) | Wisp (80), Seraph (110), Sky Arbiter (175) |

![Aircraft of the three factions in Air War](docs/air.png)

A player who has lost every unit and has no way left to build more is out, so a base stranded on an island cannot hold a naval game up forever.

## Bots and rivals

![The lobby: mode, factions, teams and map](docs/lobby.png)

Every match has four slots. Each slot can be you, a bot (Easy, Normal or Hard), an open seat for another player, or closed, and each player picks a faction or Random. Put players on teams for 2v2 or 3v1, or leave everyone on their own team for a free-for-all. Teammates share vision.

**Play vs bots** sets up a match on your own computer.

**Online:** one player chooses **Host online game** and gets a 5-letter room code. Rivals type the code next to **Join** and pick their own faction. The host fills the other slots with bots or leaves them open, picks teams and the map, and starts. Use Enter to chat during the match.

- Connections are peer to peer (WebRTC). The free PeerJS cloud service is used only to introduce players to each other.
- If a player disconnects, a bot takes over their side and the match carries on.
- Everyone needs to open the same build of the game, so share the GitHub Pages link (or a local network address, see below).
- A few very strict corporate or mobile networks block peer-to-peer traffic. If players cannot connect, try another network.
- To use your own signaling server instead of the PeerJS cloud: run `npm run peer` (or any PeerJS server) and open the game with `?peer=host:port`.

Bots play all three factions in all three modes. Easy builds slowly, attacks late and never upgrades. Normal expands, sends waves from about four minutes in and researches from around six minutes. Hard builds more production, attacks early, expands twice and researches sooner. Bots go after the nearest enemy and help defend allied bases.

## How to play

You start with a main base and six workers that go straight to work on the nearest ore. Keep training workers, add supply buildings, then a production building for your army. A player with no structures left is out. The last team standing wins.

### Controls

| Input | Action |
| --- | --- |
| Left-click or drag | Select units or a building |
| Double-click or Ctrl+click | Select all units of that type on screen |
| Right-click | Move, attack, mine ore, return cargo, repair (Rigs), set rally point |
| Shift + order | Queue the order |
| A, then click | Attack-move: walk there and fight anything on the way |
| M / S / H | Move / Stop / Hold position |
| Q W E R T (workers selected) | Build main, supply, production, defense, tech building |
| F (Rigs selected) | Repair |
| Q W E ... (building selected) | Train units or research, in card order. X cancels the last item, Y sets a rally point |
| Ctrl+1..9, then 1..9 | Assign and recall control groups. Double-tap to jump the camera |
| F1 / F2 | Next idle worker / select the whole army |
| Space / Backspace | Jump to the last alert / cycle main bases |
| Arrow keys, screen edge, middle-drag | Scroll the map. Mouse wheel zooms |
| Enter (online) | Chat with everyone |
| Esc / P | Cancel or deselect / pause menu (online matches keep running) |
| F3 / F4 | Debug overlay / tile grid |

### Upgrades

Each faction researches at its tech building (Forge, Scrapyard, Archive), plus a carry upgrade at its main base. Each building researches one thing at a time. Upgrades apply to every unit you own, including ones already on the field.

| Directorate (Forge) | Horde (Scrapyard) | Synod (Archive) |
| --- | --- | --- |
| Infantry Weapons 1-3 | Jagged Scrap 1-3 | Beam Focus 1-3 |
| Infantry Armor 1-3 | Bolted Plating 1-3 | Alloy Frames 1-3 |
| Reinforced Structures | Patchwork (regenerate twice as fast) | Shield Lattice 1-2 (shield armor) |
| Long Barrels (Trooper range) | Long Slings (Slinger range) | Focusing Lens (Harbinger range) |
| Charge Servos (Warden speed) | Overdrive (Raider speed) | Phase Step (Vindicator speed) |
| Cluster Shells (Lancer splash) | Napalm (Torcher splash) | Rapid Recharge (faster shields) |
| Heavy Haul (Command Core) | Deep Scoops (Warren) | Grav Clamps (Sanctum) |

## Development

To play online with someone on your local network without GitHub Pages, run `npm run dev -- --host` and have them open the network address Vite prints.

```bash
npm run dev        # dev server with hot reload
npm run peer       # local PeerJS signaling server on port 9000 (open the game with ?peer=127.0.0.1:9000)
npm test           # unit and simulation tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run build      # production build into dist/
npm run preview    # serve the production build
npx tsx scripts/balance.ts 8 25   # bot round-robin across faction pairings (8 seeds, 25 minute cap)
npx tsx scripts/arena.ts 1600     # equal-cost army fights between factions
MODE=naval npx tsx scripts/balance.ts 8 30   # the same for Naval War (or MODE=air)
```

### Project layout

```
src/
  sim/       Deterministic game simulation. No DOM, no rendering. defs.ts holds every faction, unit, building and upgrade.
  ai/        Bots. They play through the same Command interface as human players.
  net/       Online sessions: room codes, lobby sync and lockstep relay over PeerJS.
  match.ts   Headless match core: lockstep input buffer, bots, takeovers. Shared by the game and tests.
  render/    PixiJS (WebGL) renderer: terrain, units, fog, effects. HUD icons are rendered from the same drawings.
  input/     Mouse and keyboard handling. Turns input into Commands.
  ui/        HTML HUD, lobby, minimap and menus.
  game.ts    One match: fixed-timestep loop tying sim, AI, renderer and HUD together.
scripts/     Balance tools (bot round-robin, army arena).
tests/       Vitest suites, including full AI-vs-AI matches for every faction.
```

### How the simulation works

- The simulation runs at a fixed 20 ticks per second, separate from rendering. The renderer interpolates between ticks.
- Positions are integers in sub-tile units (256 per tile). Simulation code uses only integer-safe arithmetic, a seeded RNG and no trigonometry, so the same seed and the same command stream always produce the same game on every machine.
- All changes to the game go through `Command` objects. Online, every player runs the full simulation and only commands travel over the network (deterministic lockstep). Commands are scheduled four ticks ahead to hide latency, the host relays them, and state hashes are compared every five seconds to catch desyncs.
- Damage is resolved simultaneously at the end of each tick, so update order never decides a fight.
- Pathfinding is grid A* with an octile heuristic and line-of-sight path smoothing. Ships use the same search on a water grid, and aircraft fly straight. Groups keep their formation and travel at the pace of their slowest member until they engage, and units push each other apart with soft collisions.

## Roadmap

- Sound effects
- Replays (the deterministic sim already supports this)
- Rejoin after a disconnect, and host migration
- Map editor
- Mobile version with touch controls

## License

MIT. See [LICENSE](LICENSE).
