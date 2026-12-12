# Changelog

## 0.5.0 (2026-12-12)

Naval War and Air War.

- Two new game modes, picked in the lobby next to Classic:
  - Naval War: each player starts on an island of the new Archipelago map and builds a fleet at a dock on the coast
  - Air War: armies are aircraft built at an airfield, flying straight over water and rock
- Each faction gets three ships, three aircraft, a dock and an airfield, with new art: hulls with wakes, jets, helicopters with spinning rotors, airships and Synod drones
- Targeting rules for the new units: ships cannot hit aircraft, bombers and airships only hit the ground, melee cannot reach other layers, splash stays in its layer
- Ships path on water and stop at the shore; aircraft fly over everything, cast shadows and are drawn above ground units
- Docks must be built on the coast
- A player with no units and no way to build more is eliminated, so stranded island bases cannot stall a game
- Bots play both new modes: they keep their fleets offshore, sweep the coasts of enemy islands when they lose track of the enemy, and build mode-specific production
- Balanced with bot round-robins over two seed sets: 53 / 45 / 52% (Directorate / Horde / Synod) in Naval War, 53 / 50 / 47% in Air War
- New tests for the modes: rosters, island connectivity, coast placement, targeting, movement, determinism and full bot games

## 0.4.0 (2026-12-08)

Riftclash: three factions, new maps, new art. The game was called Lodestrike up to 0.3.

- Renamed to Riftclash. The game now lives at https://sdtslmn.github.io/riftclash/
- Three asymmetric factions, picked per player in the lobby (or Random):
  - Directorate: Rigs stay on site to build and can repair structures; medics heal infantry near the Command Core and Garrisons
  - Horde: Crawlers turn into the buildings they make; cheap, fast units; units and structures regenerate out of combat
  - Synod: Lifters warp in structures that build themselves; shields that recharge; structures need a Conduit power field
- Each faction has its own worker, three combat units, five structures and seven upgrades
- Balanced with bot round-robins and equal-cost army fights (see scripts/): overall win rates 52 / 51 / 47%
- Five map types: Frontier, Open Plains, Twin Rivers, Canyons, Crater Lake, with a live preview in the lobby
- Workers redrawn as construction machines: a tracked loader-dozer, a scrap wheel loader with a dump bed, a hover forklift
- New art for the Horde and Synod units and all ten of their structures; flamethrower and beam effects, shield bars and shimmer
- HUD icons are now rendered from the in-game drawings; new upgrade icons for every faction
- Groups move at the speed of their slowest unit until they engage, so mixed armies arrive together
- Bots play every faction, save up for expansions, expand a second time and add production when ore piles up
- Online guests pick their own faction; the host picks the map

## 0.3.0 (2026-12-07)

Upgrades and new unit art.

- New structure: Forge (125 ore, needs a Garrison) for research
- Infantry Weapons 1-3: Troopers +1, Wardens +2, Lancers +3 damage per level
- Infantry Armor 1-3: +1 armor per level for combat units
- Reinforced Structures: +2 armor for structures, +1 Turret range
- Long Barrels (Trooper +1 range), Charge Servos (Warden +25% speed), Cluster Shells (Lancer splash +50%)
- Heavy Haul at the Command Core: Harvesters carry 6 ore instead of 5
- Command card shows upgrade levels as pips; the selection panel shows upgraded stats in green
- Bots build a Forge and research (Normal and Hard)
- Units redrawn as top-down soldiers and vehicles: helmets, shoulders, arms and weapons, boots that step while walking,
  weapon recoil and muzzle flashes, a Warden with shield and maul, a Lancer with power pack and cannon, a tracked Harvester
- Drop shadows for units and structures, scorch marks where units fall, matching HUD icons

## 0.2.0 (2026-12-06)

Bots and rivals.

- Matches for up to four players, any mix of humans and bots: 1v1, 2v2, free-for-all
- Lobby with four slots (you, open, closed, bot Easy/Normal/Hard), teams, quick setups, map seed and speed
- Online play with 5-letter room codes, peer to peer over WebRTC (PeerJS for signaling)
- Deterministic lockstep networking with input delay, host relay and desync detection
- A bot takes over when a player disconnects; heartbeats detect dropped connections
- Lobby chat and in-game chat (Enter)
- Teams share vision; allied units and structures are marked
- Players are eliminated when they lose all structures; the last team standing wins
- Eliminated players can keep watching with the whole map revealed
- Four-way mirrored maps: 96x96 for two players, 128x128 for three or four, with a base in every corner
- Bots now handle several enemies, scout enemy starts and help defend allies
- Player roster, "waiting for player" notice, end screen with stats for every player
- Online matches keep running when a player switches browser tabs

## 0.1.0 (2026-12-06)

First playable version.

- Single-player skirmish against a computer opponent (Easy, Normal, Hard)
- Generated two-player maps from a seed, rotationally symmetric, with main bases and expansions
- Economy: Harvesters mine ore, supply cap from Command Cores and Habitats
- Four structures: Command Core, Habitat, Garrison, Turret
- Four units: Harvester, Trooper, Warden, Lancer (splash damage)
- A* pathfinding with path smoothing, group formations and unit separation
- Attack-move, hold position, shift-queued orders, rally points, control groups
- Fog of war with explored areas and remembered enemy structures
- Minimap with alerts, command card with hotkeys and tooltips
- Deterministic fixed-tick simulation (20 ticks per second, integer positions), ready for replays and lockstep multiplayer later
- Test suite covering map generation, pathfinding, economy, combat, determinism and full AI-vs-AI matches
