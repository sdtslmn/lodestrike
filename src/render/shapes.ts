import type { Graphics } from 'pixi.js';
import type { EntityType } from '../sim/types';

/** Colours for the four lobby slots: blue, red, green, yellow. */
export const PLAYER_COLORS = [0x3d8bff, 0xff4a3d, 0x3fcf6a, 0xf2c12e];
export const PLAYER_CSS = ['#3d8bff', '#ff4a3d', '#3fcf6a', '#f2c12e'];
export const ORE_COLOR = 0x4fe3ff;

export function shade(color: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((color & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

const OUTLINE = 0x0b0e12;

/** Unit bodies are drawn facing +x (rotation 0) and centered on (0,0). Sizes in pixels. */
export function drawUnit(g: Graphics, type: EntityType, color: number, r: number): void {
  g.clear();
  const dark = shade(color, 0.55);
  const light = shade(color, 1.35);
  switch (type) {
    case 'harvester': {
      g.roundRect(-r, -r * 0.8, r * 1.7, r * 1.6, r * 0.4).fill(dark).stroke({ width: 1.5, color: OUTLINE });
      g.circle(-r * 0.15, 0, r * 0.55).fill(color);
      g.rect(r * 0.6, -r * 0.55, r * 0.55, r * 1.1).fill(0x9aa3ad).stroke({ width: 1, color: OUTLINE });
      break;
    }
    case 'trooper': {
      g.poly([r * 1.15, 0, -r * 0.8, -r * 0.85, -r * 0.45, 0, -r * 0.8, r * 0.85], true)
        .fill(color).stroke({ width: 1.5, color: OUTLINE });
      g.circle(-r * 0.1, 0, r * 0.32).fill(light);
      g.rect(r * 0.2, -r * 0.12, r * 1.05, r * 0.24).fill(0x1d232b);
      break;
    }
    case 'warden': {
      const pts: number[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.poly(pts, true).fill(dark).stroke({ width: 2, color: OUTLINE });
      g.poly(pts.map((v) => v * 0.62), true).fill(color);
      g.rect(r * 0.55, -r * 0.5, r * 0.5, r * 1.0).fill(light).stroke({ width: 1, color: OUTLINE });
      break;
    }
    case 'lancer': {
      g.poly([r, 0, 0, -r * 0.8, -r, 0, 0, r * 0.8], true).fill(dark).stroke({ width: 1.5, color: OUTLINE });
      g.circle(0, 0, r * 0.45).fill(color);
      g.rect(0, -r * 0.13, r * 1.5, r * 0.26).fill(0x1d232b).stroke({ width: 1, color: shade(color, 0.8) });
      break;
    }
    default:
      g.circle(0, 0, r).fill(color);
  }
}

/** Buildings are drawn centered on (0,0) with pixel width w and height h. */
export function drawBuilding(g: Graphics, type: EntityType, color: number, w: number, h: number, built: boolean): void {
  g.clear();
  const hw = w / 2 - 2;
  const hh = h / 2 - 2;
  const base = built ? 0x2b3139 : 0x252a31;
  g.roundRect(-hw, -hh, hw * 2, hh * 2, 6).fill(base).stroke({ width: 2, color: OUTLINE });
  g.roundRect(-hw + 3, -hh + 3, hw * 2 - 6, hh * 2 - 6, 4).stroke({ width: 1, color: 0x3d4550 });
  const c = built ? color : shade(color, 0.6);
  switch (type) {
    case 'core': {
      g.roundRect(-hw * 0.55, -hh * 0.6, hw * 1.1, hh * 1.2, 6).fill(shade(c, 0.6)).stroke({ width: 2, color: OUTLINE });
      g.roundRect(-hw * 0.32, -hh * 0.35, hw * 0.64, hh * 0.7, 4).fill(c);
      g.circle(0, 0, Math.min(hw, hh) * 0.18).fill(0xdfe8f2);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.rect(sx! * hw * 0.85 - 5, sy! * hh * 0.78 - 5, 10, 10).fill(c).stroke({ width: 1, color: OUTLINE });
      }
      break;
    }
    case 'habitat': {
      g.circle(-hw * 0.4, -hh * 0.3, hw * 0.38).fill(shade(c, 0.7)).stroke({ width: 1.5, color: OUTLINE });
      g.circle(hw * 0.35, hh * 0.3, hw * 0.42).fill(c).stroke({ width: 1.5, color: OUTLINE });
      g.circle(hw * 0.35, hh * 0.3, hw * 0.16).fill(0xdfe8f2);
      break;
    }
    case 'garrison': {
      g.rect(-hw * 0.7, -hh * 0.7, hw * 1.4, hh * 0.35).fill(c);
      g.roundRect(-hw * 0.35, -hh * 0.15, hw * 0.7, hh * 0.85, 3).fill(0x161a1f).stroke({ width: 1.5, color: shade(c, 0.8) });
      for (let i = 0; i < 3; i++) {
        const y = hh * (0.05 + i * 0.22);
        g.moveTo(-hw * 0.2, y).lineTo(0, y + hh * 0.1).lineTo(hw * 0.2, y).stroke({ width: 2, color: c });
      }
      break;
    }
    case 'turret': {
      g.circle(0, 0, Math.min(hw, hh) * 0.75).fill(shade(c, 0.55)).stroke({ width: 2, color: OUTLINE });
      g.circle(0, 0, Math.min(hw, hh) * 0.45).fill(c);
      break;
    }
  }
  if (!built) {
    // Scaffolding stripes
    for (let x = -hw; x < hw; x += 10) {
      g.moveTo(x, -hh).lineTo(Math.min(hw, x + hh * 2), Math.min(hh, -hh + (Math.min(hw, x + hh * 2) - x))).stroke({ width: 1, color: 0xc8a640, alpha: 0.45 });
    }
  }
}

export function drawTurretBarrel(g: Graphics, color: number, len: number): void {
  g.clear();
  g.rect(0, -3, len, 6).fill(0x1d232b).stroke({ width: 1, color: shade(color, 0.8) });
  g.circle(0, 0, 5).fill(shade(color, 1.3));
}

export function drawOre(g: Graphics, px: number): void {
  g.clear();
  const s = px / 2;
  const crystal = (cx: number, cy: number, hgt: number, wid: number, col: number): void => {
    g.poly([cx, cy - hgt, cx + wid, cy - hgt * 0.3, cx + wid * 0.7, cy + hgt * 0.4, cx - wid * 0.7, cy + hgt * 0.4, cx - wid, cy - hgt * 0.3], true)
      .fill(col).stroke({ width: 1, color: 0x0d3b47 });
    g.poly([cx, cy - hgt, cx + wid * 0.35, cy - hgt * 0.3, cx, cy + hgt * 0.3], true).fill({ color: 0xffffff, alpha: 0.35 });
  };
  g.ellipse(0, s * 0.45, s * 0.85, s * 0.35).fill({ color: 0x000000, alpha: 0.3 });
  crystal(-s * 0.35, s * 0.1, s * 0.6, s * 0.3, 0x2fb7d6);
  crystal(s * 0.38, s * 0.15, s * 0.5, s * 0.28, 0x39c9e6);
  crystal(0, -s * 0.05, s * 0.85, s * 0.36, ORE_COLOR);
}

/** Small SVG icons for the HUD, roughly matching the in-game shapes. */
export function iconSvg(type: EntityType, color: string, size = 40): string {
  const s = size;
  const body = (() => {
    switch (type) {
      case 'harvester':
        return `<rect x="9" y="12" width="20" height="16" rx="4" fill="${color}" opacity=".6"/><circle cx="17" cy="20" r="6" fill="${color}"/><rect x="27" y="14" width="6" height="12" fill="#9aa3ad"/>`;
      case 'trooper':
        return `<polygon points="33,20 10,10 14,20 10,30" fill="${color}" stroke="#0b0e12" stroke-width="1.5"/><rect x="20" y="18.5" width="13" height="3" fill="#1d232b"/>`;
      case 'warden':
        return `<polygon points="32,20 26,30 14,30 8,20 14,10 26,10" fill="${color}" opacity=".6" stroke="#0b0e12" stroke-width="1.5"/><polygon points="27,20 23,26 17,26 13,20 17,14 23,14" fill="${color}"/>`;
      case 'lancer':
        return `<polygon points="30,20 20,12 10,20 20,28" fill="${color}" opacity=".6"/><circle cx="20" cy="20" r="5" fill="${color}"/><rect x="20" y="18.5" width="16" height="3" fill="#1d232b"/>`;
      case 'core':
        return `<rect x="5" y="9" width="30" height="22" rx="3" fill="#2b3139" stroke="#0b0e12"/><rect x="12" y="13" width="16" height="14" rx="3" fill="${color}"/><circle cx="20" cy="20" r="3" fill="#dfe8f2"/>`;
      case 'habitat':
        return `<rect x="7" y="7" width="26" height="26" rx="3" fill="#2b3139" stroke="#0b0e12"/><circle cx="16" cy="16" r="6" fill="${color}" opacity=".7"/><circle cx="24" cy="24" r="7" fill="${color}"/>`;
      case 'garrison':
        return `<rect x="6" y="6" width="28" height="28" rx="3" fill="#2b3139" stroke="#0b0e12"/><rect x="10" y="10" width="20" height="5" fill="${color}"/><rect x="15" y="18" width="10" height="13" fill="#161a1f" stroke="${color}"/>`;
      case 'turret':
        return `<rect x="7" y="7" width="26" height="26" rx="3" fill="#2b3139" stroke="#0b0e12"/><circle cx="20" cy="20" r="8" fill="${color}"/><rect x="20" y="18" width="14" height="4" fill="#1d232b"/>`;
      case 'ore':
        return `<polygon points="20,6 27,15 25,30 15,30 13,15" fill="#4fe3ff" stroke="#0d3b47"/><polygon points="11,16 16,20 14,31 8,31 7,20" fill="#2fb7d6"/><polygon points="29,16 33,21 32,31 26,31 25,21" fill="#39c9e6"/>`;
    }
  })();
  return `<svg width="${s}" height="${s}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

export function actionIconSvg(kind: 'move' | 'stop' | 'hold' | 'attack' | 'gather' | 'return' | 'cancel', size = 40): string {
  const c = '#cfd8e3';
  const body = {
    move: `<path d="M8 20h18M20 12l8 8-8 8" stroke="${c}" stroke-width="3" fill="none"/>`,
    stop: `<rect x="11" y="11" width="18" height="18" rx="2" fill="#d9534f"/>`,
    hold: `<rect x="11" y="10" width="6" height="20" fill="${c}"/><rect x="23" y="10" width="6" height="20" fill="${c}"/>`,
    attack: `<path d="M10 30L28 12M22 10h8v8" stroke="#ff8a5c" stroke-width="3" fill="none"/><path d="M9 25l6 6" stroke="#ff8a5c" stroke-width="3"/>`,
    gather: `<polygon points="20,8 26,16 24,28 16,28 14,16" fill="#4fe3ff"/>`,
    return: `<path d="M28 14H14l5-5M14 14l5 5" stroke="${c}" stroke-width="3" fill="none"/><polygon points="22,22 26,27 24,33 18,33 17,27" fill="#4fe3ff"/>`,
    cancel: `<path d="M12 12l16 16M28 12L12 28" stroke="#d9534f" stroke-width="4"/>`,
  }[kind];
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}
