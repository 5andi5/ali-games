import * as THREE from 'three';
import { CONFIG } from './config';
import { Part, type Pattern, type RGB } from './part';
import type { Surface } from './surfaces';

type Snapshot = Map<Part, Uint8Array>;

export type Detail = 'small' | 'medium' | 'large' | 'long';
const TEXTURE_SIZE: Record<Detail, [number, number]> = {
  small: [128, 64],
  medium: [256, 160],
  large: [640, 384],
  long: [160, 512], // tails: lines run across, so detail is needed along the length
};

const inkMaterial = new THREE.MeshStandardMaterial({ color: CONFIG.ink, roughness: 0.35 });
const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

/** A cat to color: paintable parts, fixed details (pupils, whiskers) and undo history. */
export class Cat {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  /** What the picker portrait shows. */
  readonly portrait = { center: new THREE.Vector3(), size: 1 };
  readonly bounds = new THREE.Sphere();

  private readonly partOf = new Map<THREE.Object3D, Part>();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly history: Snapshot[] = [];
  private current: Snapshot | null = null;

  add(surface: Surface, detail: Detail = 'small', pattern?: Pattern): void {
    const [width, height] = TEXTURE_SIZE[detail];
    const part = new Part(surface, width, height, pattern);
    this.parts.push(part);
    this.partOf.set(part.mesh, part);
    this.meshes.push(part.mesh);
    this.group.add(part.mesh, part.outline);
  }

  addFixed(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, kind: 'ink' | 'glint'): void {
    const mesh = new THREE.Mesh(geometry, kind === 'ink' ? inkMaterial : glintMaterial);
    mesh.applyMatrix4(matrix);
    this.group.add(mesh);
  }

  finish(): this {
    const box = new THREE.Box3();
    for (const { mesh } of this.parts) box.expandByObject(mesh);
    box.getBoundingSphere(this.bounds);
    return this;
  }

  hit(raycaster: THREE.Raycaster): THREE.Intersection | undefined {
    return raycaster.intersectObjects(this.meshes, false)[0];
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  /** Everything painted between `begin` and `end` is undone in one step. */
  begin(): void {
    this.current = new Map();
  }

  end(): void {
    if (this.current?.size) {
      this.history.push(this.current);
      if (this.history.length > CONFIG.maxUndo) this.history.shift();
    }
    this.current = null;
  }

  /** Drops the unfinished action, for example when a second finger turns it into a pinch. */
  cancel(): void {
    this.current?.forEach((paint, part) => part.restore(paint));
    this.current = null;
  }

  undo(): void {
    this.history.pop()?.forEach((paint, part) => part.restore(paint));
  }

  fill(hit: THREE.Intersection, color: RGB): void {
    const part = this.partOf.get(hit.object)!;
    this.remember(part);
    part.fill(hit.uv!, color);
  }

  dab(point: THREE.Vector3, normal: THREE.Vector3, radius: number, color: RGB): void {
    for (const part of this.parts) {
      if (!part.touches(point, radius)) continue;
      this.remember(part);
      part.dab(point, normal, radius, color);
    }
  }

  clear(): void {
    this.begin();
    for (const part of this.parts) {
      this.remember(part);
      part.clear();
    }
    this.end();
  }

  private remember(part: Part): void {
    if (this.current && !this.current.has(part)) this.current.set(part, part.paint.slice());
  }
}
