import { Container, Graphics } from 'pixi.js';
import type { EntityType } from '../sim/types';
import { shade } from './shapes';

/**
 * Top-down unit figures built from vector parts so they stay crisp at any zoom.
 * Every unit faces +x. Parts that animate (boots, tracks, weapon, muzzle flash)
 * are separate children so animation only moves them instead of redrawing.
 */
export interface UnitSprite {
  root: Container;
  /** Rotated container holding everything but the shadow. */
  body: Container;
  legs: [Graphics, Graphics] | null;
  treads: [Graphics, Graphics] | null;
  weapon: Graphics | null;
  flash: Graphics | null;
  cargo: Graphics | null;
  /** How far boots swing (px) and how far the weapon kicks back (px). */
  stride: number;
  recoil: number;
  /** Melee units swing their weapon instead of recoiling. */
  swing: boolean;
}

const INK = 0x0b0e12;
const BOOT = 0x262b31;
const GUN = 0x1c2127;
const METAL = 0x8a96a3;
const VISOR = 0x9fe8ff;

function boot(g: Graphics, len: number, wid: number): void {
  g.roundRect(-len / 2, -wid / 2, len, wid, wid * 0.45).fill(BOOT).stroke({ width: 1, color: INK });
}

function helmet(g: Graphics, color: number, r: number, cx: number): void {
  g.circle(cx, 0, r).fill(shade(color, 0.72)).stroke({ width: 1.2, color: INK });
  g.circle(cx - r * 0.2, -r * 0.25, r * 0.5).fill({ color: 0xffffff, alpha: 0.16 });
  g.roundRect(cx + r * 0.45, -r * 0.55, r * 0.38, r * 1.1, r * 0.18).fill({ color: VISOR, alpha: 0.85 });
}

function flashShape(g: Graphics, x: number, y: number, size: number, color: number): void {
  const pts: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const rr = i % 2 === 0 ? size : size * 0.45;
    pts.push(x + Math.cos(a) * rr * (i === 0 ? 1.6 : 1), y + Math.sin(a) * rr);
  }
  g.poly(pts, true).fill({ color, alpha: 0.95 });
  g.circle(x, y, size * 0.4).fill(0xffffff);
}

export function buildUnitSprite(type: EntityType, color: number, r: number): UnitSprite {
  const root = new Container();
  const shadow = new Graphics();
  shadow.ellipse(2.5, 3.5, r * 1.05, r * 0.85).fill({ color: 0x000000, alpha: 0.28 });
  root.addChild(shadow);
  const body = new Container();
  root.addChild(body);
  const dark = shade(color, 0.6);
  const mid = shade(color, 0.85);
  const light = shade(color, 1.3);
  const s: UnitSprite = { root, body, legs: null, treads: null, weapon: null, flash: null, cargo: null, stride: 0, recoil: 0, swing: false };

  const addLegs = (len: number, wid: number, sep: number, stride: number): void => {
    const l = new Graphics();
    const rr = new Graphics();
    boot(l, len, wid);
    boot(rr, len, wid);
    l.position.set(0, -sep);
    rr.position.set(0, sep);
    body.addChild(l, rr);
    s.legs = [l, rr];
    s.stride = stride;
  };

  switch (type) {
    case 'trooper': {
      addLegs(r * 0.46, r * 0.26, r * 0.28, r * 0.42);
      const torso = new Graphics();
      torso.roundRect(-r * 0.78, -r * 0.4, r * 0.42, r * 0.8, r * 0.12).fill(0x3a4048).stroke({ width: 1, color: INK });
      // Shoulders: one broad rounded shape, darker at the edges like armour plates.
      torso.roundRect(-r * 0.42, -r * 0.78, r * 0.8, r * 1.56, r * 0.4).fill(mid).stroke({ width: 1.2, color: INK });
      torso.roundRect(-r * 0.22, -r * 0.5, r * 0.5, r * 1.0, r * 0.22).fill(color);
      for (const side of [-1, 1]) torso.roundRect(-r * 0.3, side > 0 ? r * 0.46 : -r * 0.74, r * 0.46, r * 0.28, r * 0.12).fill(light);
      body.addChild(torso);
      const w = new Graphics();
      w.moveTo(r * 0.02, r * 0.58).lineTo(r * 0.5, r * 0.16).stroke({ width: r * 0.27, color: dark, cap: 'round' });
      w.moveTo(r * 0.02, -r * 0.58).lineTo(r * 0.88, -r * 0.02).stroke({ width: r * 0.27, color: dark, cap: 'round' });
      w.roundRect(r * 0.22, -r * 0.1, r * 1.3, r * 0.2, r * 0.06).fill(GUN).stroke({ width: 1, color: INK });
      w.rect(r * 0.62, r * 0.08, r * 0.16, r * 0.24).fill(GUN);
      w.circle(r * 0.5, r * 0.16, r * 0.13).fill(BOOT);
      w.circle(r * 0.88, -r * 0.02, r * 0.13).fill(BOOT);
      body.addChild(w);
      s.weapon = w;
      s.recoil = r * 0.22;
      const head = new Graphics();
      helmet(head, color, r * 0.4, -r * 0.02);
      body.addChild(head);
      const f = new Graphics();
      flashShape(f, r * 1.62, 0, r * 0.32, 0xffe28a);
      f.visible = false;
      body.addChild(f);
      s.flash = f;
      break;
    }
    case 'warden': {
      addLegs(r * 0.5, r * 0.3, r * 0.38, r * 0.3);
      const torso = new Graphics();
      torso.circle(-r * 0.62, -r * 0.25, r * 0.13).fill(0xff9b4a);
      torso.circle(-r * 0.62, r * 0.25, r * 0.13).fill(0xff9b4a);
      torso.roundRect(-r * 0.55, -r * 0.8, r * 1.0, r * 1.6, r * 0.38).fill(dark).stroke({ width: 1.5, color: INK });
      torso.roundRect(-r * 0.3, -r * 0.5, r * 0.65, r * 1.0, r * 0.25).fill(color);
      for (const side of [-1, 1]) {
        torso.roundRect(-r * 0.4, side > 0 ? r * 0.38 : -r * 0.86, r * 0.62, r * 0.48, r * 0.18).fill(light).stroke({ width: 1, color: INK });
      }
      body.addChild(torso);
      // Shield on the left arm: a curved plate in front.
      const shield = new Graphics();
      const pts: number[] = [];
      const R0 = r * 0.82;
      const R1 = r * 1.05;
      for (let a = -100; a <= -5; a += 8) pts.push(Math.cos((a * Math.PI) / 180) * R1, Math.sin((a * Math.PI) / 180) * R1);
      for (let a = -5; a >= -100; a -= 8) pts.push(Math.cos((a * Math.PI) / 180) * R0, Math.sin((a * Math.PI) / 180) * R0);
      shield.poly(pts, true).fill(METAL).stroke({ width: 1.2, color: INK });
      shield.moveTo(Math.cos(-1.35) * r * 0.94, Math.sin(-1.35) * r * 0.94);
      for (let a = -75; a <= -10; a += 8) shield.lineTo(Math.cos((a * Math.PI) / 180) * r * 0.94, Math.sin((a * Math.PI) / 180) * r * 0.94);
      shield.stroke({ width: 2, color });
      body.addChild(shield);
      // Power maul on the right arm, pivoting at the shoulder.
      const w = new Graphics();
      w.moveTo(0, 0).lineTo(r * 0.9, -r * 0.05).stroke({ width: r * 0.12, color: 0x4a525c, cap: 'round' });
      w.roundRect(r * 0.75, -r * 0.3, r * 0.34, r * 0.5, r * 0.08).fill(0x5d6670).stroke({ width: 1.2, color: INK });
      w.rect(r * 1.06, -r * 0.26, r * 0.06, r * 0.42).fill(light);
      w.position.set(r * 0.1, r * 0.62);
      body.addChild(w);
      s.weapon = w;
      s.swing = true;
      const head = new Graphics();
      head.circle(r * 0.05, 0, r * 0.33).fill(shade(color, 0.55)).stroke({ width: 1.2, color: INK });
      head.rect(r * 0.24, -r * 0.2, r * 0.07, r * 0.4).fill(VISOR);
      body.addChild(head);
      break;
    }
    case 'lancer': {
      addLegs(r * 0.48, r * 0.26, r * 0.34, r * 0.34);
      const torso = new Graphics();
      torso.roundRect(-r * 0.98, -r * 0.46, r * 0.52, r * 0.92, r * 0.14).fill(0x343a42).stroke({ width: 1, color: INK });
      torso.circle(-r * 0.72, 0, r * 0.2).fill(0xffa040);
      torso.circle(-r * 0.72, 0, r * 0.1).fill(0xfff0c0);
      torso.ellipse(0, 0, r * 0.5, r * 0.72).fill(mid).stroke({ width: 1.2, color: INK });
      torso.ellipse(r * 0.08, -r * 0.08, r * 0.28, r * 0.42).fill(color);
      torso.circle(-r * 0.05, -r * 0.6, r * 0.24).fill(light).stroke({ width: 1, color: INK });
      body.addChild(torso);
      const w = new Graphics();
      w.moveTo(0, -r * 0.58).lineTo(r * 0.55, r * 0.22).stroke({ width: r * 0.2, color: dark, cap: 'round' });
      w.roundRect(-r * 0.55, r * 0.18, r * 2.15, r * 0.32, r * 0.08).fill(0x262b32).stroke({ width: 1.2, color: INK });
      for (const x of [0.15, 0.55, 0.95]) w.rect(r * x, r * 0.14, r * 0.12, r * 0.4).fill(light);
      w.rect(r * 1.45, r * 0.22, r * 0.15, r * 0.24).fill(0xffa040);
      body.addChild(w);
      s.weapon = w;
      s.recoil = r * 0.35;
      const head = new Graphics();
      helmet(head, color, r * 0.34, -r * 0.02);
      body.addChild(head);
      const f = new Graphics();
      flashShape(f, r * 1.75, r * 0.34, r * 0.42, 0xffa040);
      f.visible = false;
      body.addChild(f);
      s.flash = f;
      break;
    }
    case 'harvester':
    default: {
      const treads: Graphics[] = [];
      for (let frame = 0; frame < 2; frame++) {
        const t = new Graphics();
        for (const side of [-1, 1]) {
          const y0 = side > 0 ? r * 0.5 : -r * 0.95;
          t.roundRect(-r * 0.95, y0, r * 1.9, r * 0.45, r * 0.15).fill(0x22262c).stroke({ width: 1, color: INK });
          for (let x = -r * 0.85 + frame * r * 0.12; x < r * 0.9; x += r * 0.24) t.rect(x, y0 + r * 0.04, r * 0.07, r * 0.37).fill(0x3b4048);
        }
        t.visible = frame === 0;
        body.addChild(t);
        treads.push(t);
      }
      s.treads = [treads[0]!, treads[1]!];
      s.stride = 1;
      const chassis = new Graphics();
      chassis.roundRect(-r * 0.82, -r * 0.55, r * 1.55, r * 1.1, r * 0.2).fill(mid).stroke({ width: 1.2, color: INK });
      chassis.roundRect(-r * 0.76, -r * 0.42, r * 0.66, r * 0.84, r * 0.08).fill(0x2b3036).stroke({ width: 1, color: INK });
      chassis.rect(-r * 0.68, -r * 0.32, r * 0.5, r * 0.64).fill(0x1a1e23);
      chassis.roundRect(r * 0.02, -r * 0.42, r * 0.6, r * 0.84, r * 0.2).fill(color).stroke({ width: 1, color: INK });
      chassis.roundRect(r * 0.34, -r * 0.3, r * 0.2, r * 0.6, r * 0.08).fill({ color: VISOR, alpha: 0.85 });
      chassis.circle(-r * 0.05, 0, r * 0.1).fill(0xffd34a);
      body.addChild(chassis);
      const cargo = new Graphics();
      cargo.poly([-r * 0.62, r * 0.18, -r * 0.5, -r * 0.24, -r * 0.36, r * 0.2], true).fill(0x4fe3ff).stroke({ width: 0.8, color: 0x0d3b47 });
      cargo.poly([-r * 0.42, r * 0.22, -r * 0.3, -r * 0.12, -r * 0.18, r * 0.24], true).fill(0x39c9e6).stroke({ width: 0.8, color: 0x0d3b47 });
      cargo.visible = false;
      body.addChild(cargo);
      s.cargo = cargo;
      const w = new Graphics();
      w.poly([r * 0.66, -r * 0.24, r * 1.25, -r * 0.1, r * 1.25, r * 0.1, r * 0.66, r * 0.24], true).fill(0x9aa3ad).stroke({ width: 1, color: INK });
      for (const x of [0.85, 1.05]) w.moveTo(r * x, -r * 0.16).lineTo(r * (x + 0.08), r * 0.16).stroke({ width: 1, color: 0x5d6670 });
      w.circle(r * 1.27, 0, r * 0.1).fill(0xc8d0d8);
      body.addChild(w);
      s.weapon = w;
      s.recoil = r * 0.15;
      break;
    }
  }
  return s;
}
