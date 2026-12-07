import type { Graphics } from 'pixi.js';
import type { EntityType, QueueItem, UpgradeId } from '../sim/types';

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

/** Buildings are drawn centered on (0,0) with pixel width w and height h. */
export function drawBuilding(g: Graphics, type: EntityType, color: number, w: number, h: number, built: boolean): void {
  g.clear();
  const hw = w / 2 - 2;
  const hh = h / 2 - 2;
  const base = built ? 0x2b3139 : 0x252a31;
  g.roundRect(-hw + 4, -hh + 5, hw * 2, hh * 2, 7).fill({ color: 0x000000, alpha: 0.3 });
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
    case 'forge': {
      // Furnace on the left, anvil in the middle, chimneys on the right.
      g.roundRect(-hw * 0.82, -hh * 0.62, hw * 0.62, hh * 1.24, 5).fill(0x1d2228).stroke({ width: 1.5, color: OUTLINE });
      g.roundRect(-hw * 0.72, -hh * 0.38, hw * 0.42, hh * 0.76, 4).fill(built ? 0xff8a30 : 0x6b4a2a);
      g.roundRect(-hw * 0.64, -hh * 0.2, hw * 0.26, hh * 0.4, 3).fill(built ? 0xffd27a : 0x6b4a2a);
      g.poly([-hw * 0.1, -hh * 0.35, hw * 0.4, -hh * 0.35, hw * 0.3, -hh * 0.05, hw * 0.18, hh * 0.05, hw * 0.18, hh * 0.4,
        -hw * 0.02, hh * 0.4, -hw * 0.02, hh * 0.05, -hw * 0.14, -hh * 0.05], true).fill(c).stroke({ width: 1.5, color: OUTLINE });
      for (const cy of [-0.4, 0.4]) {
        g.circle(hw * 0.7, hh * cy, Math.min(hw, hh) * 0.22).fill(0x3a4048).stroke({ width: 1.5, color: OUTLINE });
        g.circle(hw * 0.7, hh * cy, Math.min(hw, hh) * 0.11).fill(0x101317);
      }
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

function shadeCss(hex: string, f: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `#${shade(n, f).toString(16).padStart(6, '0')}`;
}

/** Small SVG icons for the HUD, drawn like the in-game figures (seen from above, facing right). */
export function iconSvg(type: EntityType, color: string, size = 40): string {
  const s = size;
  const dark = shadeCss(color, 0.6);
  const mid = shadeCss(color, 0.85);
  const light = shadeCss(color, 1.3);
  const ink = '#0b0e12';
  const body = (() => {
    switch (type) {
      case 'harvester':
        return `<g stroke="${ink}" stroke-width="1"><rect x="5" y="6" width="28" height="7" rx="2.5" fill="#22262c"/><rect x="5" y="27" width="28" height="7" rx="2.5" fill="#22262c"/>
          <path d="M8 8v3M12 8v3M16 8v3M20 8v3M24 8v3M28 8v3M8 29v3M12 29v3M16 29v3M20 29v3M24 29v3M28 29v3" stroke="#3b4048" stroke-width="1.6"/>
          <rect x="7" y="12" width="24" height="16" rx="3" fill="${mid}"/><rect x="8" y="14" width="10" height="12" rx="1.5" fill="#2b3036"/>
          <polygon points="9,24 11,16 13,24" fill="#4fe3ff" stroke-width=".6"/><rect x="19" y="14" width="10" height="12" rx="3" fill="${color}"/>
          <rect x="24" y="16" width="3.4" height="8" rx="1.2" fill="#9fe8ff" stroke="none"/><polygon points="30,16.5 38,18.5 38,21.5 30,23.5" fill="#9aa3ad"/></g>`;
      case 'trooper':
        return `<g stroke="${ink}" stroke-width="1"><rect x="16" y="10.5" width="7.5" height="4.5" rx="2" fill="#262b31"/><rect x="9" y="25" width="7.5" height="4.5" rx="2" fill="#262b31"/>
          <rect x="6.5" y="14" width="6.5" height="12" rx="1.6" fill="#3a4048"/><rect x="11" y="8.5" width="12" height="23" rx="6" fill="${mid}"/>
          <rect x="14" y="12.5" width="7.5" height="15" rx="3.3" fill="${color}" stroke="none"/>
          <path d="M17 28.5L24.5 22.4M17 11.5L30 19.7" stroke="${dark}" stroke-width="3.8" stroke-linecap="round"/>
          <rect x="20" y="18.6" width="18" height="2.8" rx="1" fill="#1c2127"/><circle cx="16.7" cy="20" r="5.6" fill="${dark}"/>
          <rect x="19.2" y="16.9" width="2" height="6.2" rx=".8" fill="#9fe8ff" stroke="none"/></g>`;
      case 'warden':
        return `<g stroke="${ink}" stroke-width="1"><rect x="14" y="7" width="8" height="5" rx="2" fill="#262b31"/><rect x="14" y="28" width="8" height="5" rx="2" fill="#262b31"/>
          <rect x="8" y="7" width="15" height="26" rx="6" fill="${dark}"/><rect x="11.5" y="12" width="10" height="16" rx="4" fill="${color}" stroke="none"/>
          <rect x="10" y="5.5" width="10" height="8" rx="3" fill="${light}"/><rect x="10" y="26.5" width="10" height="8" rx="3" fill="${light}"/>
          <path d="M20 4.5A16 16 0 0 1 36 19" stroke="#8a96a3" stroke-width="4.5" fill="none" stroke-linecap="round"/>
          <path d="M22 26.5L33 26" stroke="#4a525c" stroke-width="2.2" stroke-linecap="round"/><rect x="31" y="22.5" width="5.5" height="8" rx="1.2" fill="#5d6670"/>
          <circle cx="17" cy="20" r="5" fill="${shadeCss(color, 0.55)}"/><rect x="20" y="17" width="1.3" height="6" fill="#9fe8ff" stroke="none"/></g>`;
      case 'lancer':
        return `<g stroke="${ink}" stroke-width="1"><rect x="14" y="8" width="7.5" height="4.5" rx="2" fill="#262b31"/><rect x="14" y="27.5" width="7.5" height="4.5" rx="2" fill="#262b31"/>
          <rect x="4" y="13" width="8" height="14" rx="2" fill="#343a42"/><circle cx="8" cy="20" r="3" fill="#ffa040"/>
          <ellipse cx="16.5" cy="20" rx="7" ry="10" fill="${mid}"/><ellipse cx="17.5" cy="18.5" rx="4" ry="6" fill="${color}" stroke="none"/>
          <rect x="9" y="22.5" width="30" height="4.6" rx="1.2" fill="#262b31"/><rect x="18" y="22" width="1.8" height="5.6" fill="${light}" stroke="none"/>
          <rect x="24" y="22" width="1.8" height="5.6" fill="${light}" stroke="none"/><rect x="30" y="22" width="1.8" height="5.6" fill="${light}" stroke="none"/>
          <circle cx="16" cy="20" r="4.8" fill="${dark}"/><rect x="18.4" y="17.3" width="1.8" height="5.2" rx=".8" fill="#9fe8ff" stroke="none"/></g>`;
      case 'core':
        return `<rect x="5" y="9" width="30" height="22" rx="3" fill="#2b3139" stroke="#0b0e12"/><rect x="12" y="13" width="16" height="14" rx="3" fill="${color}"/><circle cx="20" cy="20" r="3" fill="#dfe8f2"/>`;
      case 'habitat':
        return `<rect x="7" y="7" width="26" height="26" rx="3" fill="#2b3139" stroke="#0b0e12"/><circle cx="16" cy="16" r="6" fill="${color}" opacity=".7"/><circle cx="24" cy="24" r="7" fill="${color}"/>`;
      case 'garrison':
        return `<rect x="6" y="6" width="28" height="28" rx="3" fill="#2b3139" stroke="#0b0e12"/><rect x="10" y="10" width="20" height="5" fill="${color}"/><rect x="15" y="18" width="10" height="13" fill="#161a1f" stroke="${color}"/>`;
      case 'turret':
        return `<rect x="7" y="7" width="26" height="26" rx="3" fill="#2b3139" stroke="#0b0e12"/><circle cx="20" cy="20" r="8" fill="${color}"/><rect x="20" y="18" width="14" height="4" fill="#1d232b"/>`;
      case 'forge':
        return `<rect x="4" y="10" width="32" height="20" rx="3" fill="#2b3139" stroke="#0b0e12"/><rect x="7" y="13" width="9" height="14" rx="2" fill="#ff8a30"/>
          <polygon points="18,15 27,15 25.5,19 23,20 23,26 20,26 20,20 17.5,19" fill="${color}" stroke="#0b0e12"/><circle cx="31" cy="15" r="2.6" fill="#3a4048"/><circle cx="31" cy="25" r="2.6" fill="#3a4048"/>`;
      case 'ore':
        return `<polygon points="20,6 27,15 25,30 15,30 13,15" fill="#4fe3ff" stroke="#0d3b47"/><polygon points="11,16 16,20 14,31 8,31 7,20" fill="#2fb7d6"/><polygon points="29,16 33,21 32,31 26,31 25,21" fill="#39c9e6"/>`;
    }
  })();
  return `<svg width="${s}" height="${s}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/** Icons for upgrades (command card and research queue). */
export function upgradeIconSvg(id: UpgradeId, size = 40): string {
  const ink = '#0b0e12';
  const body: Record<UpgradeId, string> = {
    weapons: `<rect x="6" y="18" width="24" height="5" rx="1.5" fill="#cfd8e3" stroke="${ink}"/><rect x="12" y="22" width="4" height="7" fill="#cfd8e3" stroke="${ink}"/>
      <path d="M26 14l5-5 5 5M26 20l5-5 5 5" stroke="#f2c12e" stroke-width="2.4" fill="none"/>`,
    armor: `<path d="M20 5l12 4v9c0 8-5.5 13-12 16C13.5 31 8 26 8 18V9z" fill="#8a96a3" stroke="${ink}" stroke-width="1.4"/><path d="M20 10v19" stroke="#cfd8e3" stroke-width="2"/>`,
    structures: `<rect x="5" y="16" width="22" height="16" fill="#5d6670" stroke="${ink}"/><path d="M5 21h22M5 26h22M11 16v5M19 21v5M11 26v6" stroke="${ink}"/>
      <path d="M29 9l7 2.4v5.4c0 4.6-3 7.6-7 9.2-4-1.6-7-4.6-7-9.2v-5.4z" fill="#8a96a3" stroke="${ink}"/>`,
    barrels: `<rect x="4" y="17" width="18" height="6" rx="1.5" fill="#cfd8e3" stroke="${ink}"/><rect x="22" y="18.5" width="12" height="3" fill="#9aa3ad" stroke="${ink}"/>
      <path d="M30 12l5 8-5 8" stroke="#3fcf6a" stroke-width="2.4" fill="none"/>`,
    servos: `<rect x="12" y="10" width="10" height="20" rx="4" fill="#5d6670" stroke="${ink}"/><circle cx="17" cy="20" r="3" fill="#7fd4ff"/>
      <path d="M26 13h9M24 20h11M26 27h9" stroke="#cfd8e3" stroke-width="2.2" stroke-linecap="round"/>`,
    cluster: `<circle cx="16" cy="22" r="7" fill="#ffa040" stroke="${ink}"/><circle cx="29" cy="12" r="3" fill="#ffe28a"/><circle cx="32" cy="22" r="2.5" fill="#ffe28a"/>
      <circle cx="26" cy="31" r="2.5" fill="#ffe28a"/><circle cx="8" cy="10" r="2" fill="#ffe28a"/>`,
    haul: `<rect x="6" y="15" width="24" height="17" rx="2" fill="#5d4a30" stroke="${ink}"/><path d="M6 21h24" stroke="${ink}"/>
      <polygon points="14,15 18,6 22,15" fill="#4fe3ff" stroke="#0d3b47"/><polygon points="20,15 25,8 28,15" fill="#39c9e6" stroke="#0d3b47"/>
      <path d="M33 22v-9M30 16l3-3 3 3" stroke="#3fcf6a" stroke-width="2" fill="none"/>`,
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">${body[id]}</svg>`;
}

/** Icon for a production queue item. */
export function queueIconSvg(item: QueueItem, color: string, size = 40): string {
  return item in UPGRADE_KEYS ? upgradeIconSvg(item as UpgradeId, size) : iconSvg(item as EntityType, color, size);
}

const UPGRADE_KEYS: Record<UpgradeId, true> = { weapons: true, armor: true, structures: true, barrels: true, servos: true, cluster: true, haul: true };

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
