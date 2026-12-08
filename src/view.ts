import type { BuildingType } from './sim/types';

export type Mode =
  | null
  | { k: 'build'; b: BuildingType }
  | { k: 'target'; cmd: TargetCmd };

export type TargetCmd = 'attackMove' | 'move' | 'rally' | 'gather' | 'repair';

/** UI state shared by input, renderer and HUD. Never part of the simulation. */
export interface ViewState {
  player: number;
  selection: number[];
  hover: number;
  mode: Mode;
  placement: { b: BuildingType; tx: number; ty: number; ok: boolean } | null;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  showGrid: boolean;
  debug: boolean;
  groups: number[][];
  mouseX: number;
  mouseY: number;
  worldX: number;
  worldY: number;
}

export function newViewState(player: number): ViewState {
  return {
    player, selection: [], hover: 0, mode: null, placement: null, box: null,
    showGrid: false, debug: false, groups: Array.from({ length: 10 }, () => []),
    mouseX: 0, mouseY: 0, worldX: 0, worldY: 0,
  };
}
