import * as THREE from 'three';
import type { Cat } from './cat';
import { CONFIG } from './config';
import type { Orbit } from './orbit';
import type { RGB } from './part';

export type Tool = 'fill' | 'brush';

interface Pointer {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

/**
 * Turns pointer gestures into painting or camera movement:
 * tap with the fill tool colors an area, dragging the brush over the cat paints, and dragging
 * anywhere else (or with two fingers, or the right mouse button) turns the cat.
 */
export class Painter {
  tool: Tool = 'fill';
  color: RGB = [255, 140, 46];
  brushRadius: number = CONFIG.brushes[CONFIG.defaultBrush].radius;
  cat: Cat | null = null;

  private readonly pointers = new Map<number, Pointer>();
  private mode: 'idle' | 'turn' | 'paint' | 'pinch' = 'idle';
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly normal = new THREE.Vector3();
  private readonly lastDab = new THREE.Vector3();
  private hasLastDab = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly orbit: Orbit,
    private readonly onChange: () => void,
  ) {
    element.addEventListener('pointerdown', this.onDown);
    element.addEventListener('pointermove', this.onMove);
    element.addEventListener('pointerup', this.onUp);
    element.addEventListener('pointercancel', this.onCancel);
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        orbit.zoomBy(Math.exp(THREE.MathUtils.clamp(e.deltaY, -80, 80) * 0.002));
      },
      { passive: false },
    );
  }

  private onDown = (e: PointerEvent) => {
    if (!this.cat) return;
    this.element.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
    if (this.pointers.size > 1) {
      if (this.mode === 'paint') this.cat.cancel();
      this.mode = 'pinch';
      return;
    }
    if (this.tool === 'brush' && e.button === 0 && this.pick(e.clientX, e.clientY)) {
      this.mode = 'paint';
      this.hasLastDab = false;
      this.cat.begin();
      this.paintAt(e.clientX, e.clientY);
    } else {
      this.mode = 'turn';
    }
  };

  private onMove = (e: PointerEvent) => {
    const pointer = this.pointers.get(e.pointerId);
    if (!pointer) {
      const over = e.pointerType === 'mouse' && this.pick(e.clientX, e.clientY);
      this.element.style.cursor = over ? (this.tool === 'fill' ? 'pointer' : 'crosshair') : 'grab';
      return;
    }
    const { x, y } = pointer;
    if (this.mode === 'paint') {
      this.paintLine(x, y, e.clientX, e.clientY);
    } else if (this.mode === 'turn') {
      this.orbit.rotate(e.clientX - x, e.clientY - y);
    } else if (this.mode === 'pinch') {
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(x - other.x, y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (after > 1) this.orbit.zoomBy(before / after);
        this.orbit.rotate((e.clientX - x) / 2, (e.clientY - y) / 2);
      }
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  };

  private onUp = (e: PointerEvent) => {
    const pointer = this.pointers.get(e.pointerId);
    if (!pointer) return;
    this.pointers.delete(e.pointerId);
    if (this.mode === 'paint') {
      this.cat?.end();
      this.onChange();
    } else if (this.mode === 'turn' && this.tool === 'fill' && e.button === 0) {
      const moved = Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY);
      const hit = moved < CONFIG.tapDistance && this.pick(e.clientX, e.clientY);
      if (hit && this.cat) {
        this.cat.begin();
        this.cat.fill(hit, this.color);
        this.cat.end();
        this.onChange();
      }
    }
    // After a pinch, wait until every finger is up so the last one doesn't paint.
    if (this.pointers.size === 0) this.mode = 'idle';
  };

  private onCancel = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.mode === 'paint') this.cat?.cancel();
    if (this.pointers.size === 0) this.mode = 'idle';
  };

  private pick(x: number, y: number): THREE.Intersection | undefined {
    const { width, height, left, top } = this.element.getBoundingClientRect();
    this.ndc.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
    this.raycaster.setFromCamera(this.ndc, this.orbit.camera);
    return this.cat?.hit(this.raycaster);
  }

  /** Fills the gap between two pointer events so fast strokes stay continuous. */
  private paintLine(fromX: number, fromY: number, toX: number, toY: number): void {
    const steps = THREE.MathUtils.clamp(Math.ceil(Math.hypot(toX - fromX, toY - fromY) / 5), 1, 40);
    for (let i = 1; i <= steps; i++) {
      this.paintAt(fromX + ((toX - fromX) * i) / steps, fromY + ((toY - fromY) * i) / steps);
    }
  }

  private paintAt(x: number, y: number): void {
    const hit = this.pick(x, y);
    if (!hit?.normal || !this.cat) {
      this.hasLastDab = false;
      return;
    }
    if (this.hasLastDab && this.lastDab.distanceTo(hit.point) < this.brushRadius * 0.25) return;
    this.lastDab.copy(hit.point);
    this.hasLastDab = true;
    this.cat.dab(hit.point, this.normal.copy(hit.normal), this.brushRadius, this.color);
  }
}
