# Changelog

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
