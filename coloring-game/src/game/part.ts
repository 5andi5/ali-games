import * as THREE from 'three';
import { CONFIG } from './config';
import type { Surface } from './surfaces';

/** Splits a part into separately fillable areas: returns an area number (0–254) for a local point. */
export type Pattern = (local: THREE.Vector3) => number;

export type RGB = [number, number, number];

const INK = toRGB(CONFIG.ink);
const outlineMaterial = new THREE.MeshBasicMaterial({ color: CONFIG.ink, side: THREE.BackSide });

export function toRGB(hex: number): RGB {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

/**
 * One paintable piece of a cat. Knows the position and normal of every texel of its own texture, so a
 * brush stroke is simply "color all texels near this point", with no seams between parts.
 */
export class Part {
  readonly mesh: THREE.Mesh;
  readonly outline: THREE.Mesh;
  readonly bounds: THREE.Sphere;
  /** Paint layer; printed lines are kept apart so they can never be painted over. */
  paint: Uint8Array;

  private readonly positions: Float32Array;
  private readonly normals: Int8Array;
  private readonly areas: Uint8Array;
  private readonly lines: Uint8Array;
  private readonly pixels: Uint8Array;
  private readonly texture: THREE.DataTexture;

  constructor(
    surface: Surface,
    private readonly width: number,
    private readonly height: number,
    pattern: Pattern = () => 0,
  ) {
    const count = width * height;
    this.positions = new Float32Array(count * 3);
    this.areas = new Uint8Array(count);
    const point = new THREE.Vector3();
    const local = new THREE.Vector3();
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        surface((x + 0.5) / width, (y + 0.5) / height, point, local);
        point.toArray(this.positions, i * 3);
        this.areas[i] = pattern(local);
      }
    }
    this.normals = this.computeNormals();
    this.lines = this.computeLines();
    this.paint = new Uint8Array(count * 3);
    this.pixels = new Uint8Array(count * 4).fill(255);

    this.texture = new THREE.DataTexture(this.pixels, width, height);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 4;
    this.clear();

    const geometry = buildGeometry(surface, width >= 384 ? 72 : 36, width >= 384 ? 48 : 28);
    geometry.computeBoundingSphere();
    this.bounds = geometry.boundingSphere!;
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.9 }));
    this.outline = new THREE.Mesh(inflate(geometry, CONFIG.outlineWidth), outlineMaterial);
  }

  clear(): void {
    const [r, g, b] = toRGB(CONFIG.blank);
    for (let i = 0; i < this.paint.length; i += 3) {
      this.paint[i] = r;
      this.paint[i + 1] = g;
      this.paint[i + 2] = b;
    }
    this.refresh();
  }

  restore(paint: Uint8Array): void {
    this.paint = paint;
    this.refresh();
  }

  /** Colors the whole area (between printed lines) under a texture coordinate. */
  fill(uv: THREE.Vector2, color: RGB): void {
    const x = Math.min(this.width - 1, Math.floor(THREE.MathUtils.euclideanModulo(uv.x, 1) * this.width));
    const y = THREE.MathUtils.clamp(Math.floor(uv.y * this.height), 0, this.height - 1);
    const area = this.areas[y * this.width + x];
    for (let i = 0; i < this.areas.length; i++) {
      if (this.areas[i] !== area) continue;
      this.paint.set(color, i * 3);
      this.compose(i);
    }
    this.texture.needsUpdate = true;
  }

  touches(center: THREE.Vector3, radius: number): boolean {
    return this.bounds.center.distanceTo(center) <= this.bounds.radius + radius;
  }

  /** Paints a soft-edged round dab. Texels facing away are skipped, so thin parts don't bleed through. */
  dab(center: THREE.Vector3, normal: THREE.Vector3, radius: number, color: RGB): void {
    const { positions, normals, paint } = this;
    const outer = radius * radius;
    const inner = radius * 0.82;
    let changed = false;
    for (let i = 0, k = 0; k < positions.length; i++, k += 3) {
      const dx = positions[k] - center.x;
      const dy = positions[k + 1] - center.y;
      const dz = positions[k + 2] - center.z;
      const squared = dx * dx + dy * dy + dz * dz;
      if (squared > outer) continue;
      if (normals[k] * normal.x + normals[k + 1] * normal.y + normals[k + 2] * normal.z < -25) continue;
      const distance = Math.sqrt(squared);
      const strength = distance <= inner ? 1 : (radius - distance) / (radius - inner);
      for (let c = 0; c < 3; c++) paint[k + c] += Math.round((color[c] - paint[k + c]) * strength);
      this.compose(i);
      changed = true;
    }
    if (changed) this.texture.needsUpdate = true;
  }

  private refresh(): void {
    for (let i = 0; i < this.areas.length; i++) this.compose(i);
    this.texture.needsUpdate = true;
  }

  private compose(i: number): void {
    const line = this.lines[i] / 255;
    for (let c = 0; c < 3; c++) this.pixels[i * 4 + c] = this.paint[i * 3 + c] * (1 - line) + INK[c] * line;
  }

  private computeNormals(): Int8Array {
    const { width, height, positions } = this;
    const normals = new Int8Array(positions.length);
    const du = new THREE.Vector3();
    const dv = new THREE.Vector3();
    const other = new THREE.Vector3();
    for (let y = 0, i = 0; y < height; y++) {
      const above = Math.max(0, y - 1) * width;
      const below = Math.min(height - 1, y + 1) * width;
      for (let x = 0; x < width; x++, i++) {
        const row = y * width;
        du.fromArray(positions, (row + ((x + 1) % width)) * 3);
        du.sub(other.fromArray(positions, (row + ((x + width - 1) % width)) * 3));
        dv.fromArray(positions, (below + x) * 3).sub(other.fromArray(positions, (above + x) * 3));
        dv.cross(du).normalize().multiplyScalar(127);
        normals[i * 3] = dv.x;
        normals[i * 3 + 1] = dv.y;
        normals[i * 3 + 2] = dv.z;
      }
    }
    return normals;
  }

  /** Ink coverage: dark where neighboring areas meet, softened to avoid jagged lines. */
  private computeLines(): Uint8Array {
    const { width, height, areas } = this;
    const edges = new Uint8Array(areas.length);
    const lines = new Uint8Array(areas.length);
    const at = (x: number, y: number) => clampRow(y, height) * width + ((x + width) % width);
    let any = false;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const area = areas[at(x, y)];
        if (area !== areas[at(x + 1, y)] || area !== areas[at(x, y + 1)] || area !== areas[at(x - 1, y)] || area !== areas[at(x, y - 1)]) {
          edges[at(x, y)] = 1;
          any = true;
        }
      }
    }
    if (!any) return lines;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            sum += edges[at(x + ox, y + oy)] * (ox === 0 ? 2 : 1) * (oy === 0 ? 2 : 1);
          }
        }
        lines[at(x, y)] = Math.min(255, (sum / 16) * 380);
      }
    }
    return lines;
  }
}

function clampRow(y: number, height: number): number {
  return y < 0 ? 0 : y >= height ? height - 1 : y;
}

function buildGeometry(surface: Surface, columns: number, rows: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const local = new THREE.Vector3();
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  const e = 0.002;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const u = c / columns;
      const v = r / rows;
      surface(u, v, point, local);
      positions.push(point.x, point.y, point.z);
      uvs.push(u, v);
      // Slightly inside the ends, where all points of a row coincide.
      const inner = THREE.MathUtils.clamp(v, e * 2, 1 - e * 2);
      surface(u + e, inner, du, local);
      surface(u - e, inner, point, local);
      du.sub(point);
      surface(u, inner + e, dv, local);
      surface(u, inner - e, point, local);
      dv.sub(point).cross(du).normalize();
      normals.push(dv.x, dv.y, dv.z);
      if (r === rows || c === columns) continue;
      const a = r * (columns + 1) + c;
      const below = a + columns + 1;
      indices.push(a, below, a + 1, a + 1, below, below + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** Slightly larger copy; drawn inside out it forms the ink outline. */
function inflate(source: THREE.BufferGeometry, amount: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = source.attributes.position.clone();
  const normals = source.attributes.normal;
  for (let i = 0; i < positions.count; i++) {
    positions.setXYZ(
      i,
      positions.getX(i) + normals.getX(i) * amount,
      positions.getY(i) + normals.getY(i) * amount,
      positions.getZ(i) + normals.getZ(i) * amount,
    );
  }
  geometry.setAttribute('position', positions);
  geometry.setIndex(source.index);
  return geometry;
}
