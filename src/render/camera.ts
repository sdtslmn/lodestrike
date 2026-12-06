export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2;

/** Camera in CSS pixels. (x, y) is the world pixel at the top-left of the screen. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  viewW = 800;
  viewH = 600;
  /** Screen pixels covered by the HUD at the bottom; the map may scroll under it. */
  bottomInset = 0;
  topInset = 0;

  constructor(public mapW: number, public mapH: number) {}

  get visibleW(): number {
    return this.viewW / this.zoom;
  }

  get visibleH(): number {
    return (this.viewH - this.bottomInset - this.topInset) / this.zoom;
  }

  clamp(): void {
    const vw = this.visibleW;
    const vh = this.visibleH;
    const top = this.topInset / this.zoom;
    if (vw >= this.mapW) this.x = (this.mapW - vw) / 2;
    else this.x = Math.min(Math.max(this.x, 0), this.mapW - vw);
    if (vh >= this.mapH) this.y = (this.mapH - vh) / 2 - top;
    else this.y = Math.min(Math.max(this.y, -top), this.mapH - vh - top);
  }

  screenToWorld(sx: number, sy: number): [number, number] {
    return [sx / this.zoom + this.x, sy / this.zoom + this.y];
  }

  worldToScreen(wx: number, wy: number): [number, number] {
    return [(wx - this.x) * this.zoom, (wy - this.y) * this.zoom];
  }

  centerOn(wx: number, wy: number): void {
    this.x = wx - this.visibleW / 2;
    this.y = wy - this.visibleH / 2 - this.topInset / this.zoom;
    this.clamp();
  }

  zoomAt(sx: number, sy: number, factor: number): void {
    const [wx, wy] = this.screenToWorld(sx, sy);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    this.x = wx - sx / this.zoom;
    this.y = wy - sy / this.zoom;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.x += dx / this.zoom;
    this.y += dy / this.zoom;
    this.clamp();
  }
}
