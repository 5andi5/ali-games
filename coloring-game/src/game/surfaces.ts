import * as THREE from 'three';

/**
 * A closed surface described by a function of (u, v), both 0..1. `u` runs around and wraps, `v` runs
 * from one end to the other. The same function builds the mesh and tells which point in space each
 * texel covers, which is what makes seamless painting possible (see `part.ts`).
 *
 * `out` receives the point in cat space; `local` the point in the shape's own simple coordinates,
 * which coloring patterns are written in.
 */
export type Surface = (u: number, v: number, out: THREE.Vector3, local: THREE.Vector3) => void;

type Vec3 = [number, number, number];
type Deform = (p: THREE.Vector3) => void;

const TAU = Math.PI * 2;

/** Position, scale and rotation in one matrix. Scales must be positive. */
export function place(position: Vec3, scale: Vec3 | number = 1, rotation: Vec3 = [0, 0, 0]): THREE.Matrix4 {
  const s: Vec3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    new THREE.Vector3(...s),
  );
}

/** Unit sphere; the seam is at the back (-Z). `deform` reshapes it before placing. */
export function ball(matrix: THREE.Matrix4, deform?: Deform): Surface {
  return (u, v, out, local) => {
    const theta = (u - 0.5) * TAU;
    const phi = v * Math.PI;
    local.set(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta));
    out.copy(local);
    deform?.(out);
    out.applyMatrix4(matrix);
  };
}

/** Pointed ear standing on y = 0 with its tip at y = 1. */
export function ear(matrix: THREE.Matrix4): Surface {
  return (u, v, out, local) => {
    const theta = (u - 0.5) * TAU;
    const radius = Math.sqrt(v * (v + 0.12)) / Math.sqrt(1.12);
    local.set(Math.sin(theta) * radius, 1 - v, Math.cos(theta) * radius);
    out.copy(local).applyMatrix4(matrix);
  };
}

/** Tube with rounded ends along a smooth curve. `flat` must never be parallel to the curve. */
export function tube(points: Vec3[], radius: number | ((t: number) => number), flat: Vec3 = [1, 0, 0]): Surface {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const length = curve.getLength();
  const reference = new THREE.Vector3(...flat);
  const tangent = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let cachedV = -1;
  let ringRadius = 0;
  const center = new THREE.Vector3();
  return (u, v, out, local) => {
    const t = (1 - Math.cos(v * Math.PI)) / 2; // denser near the rounded ends
    if (v !== cachedV) {
      cachedV = v;
      curve.getPointAt(t, center);
      curve.getTangentAt(t, tangent);
      a.crossVectors(reference, tangent).normalize();
      b.crossVectors(a, tangent);
      const full = typeof radius === 'number' ? radius : radius(t);
      const toEnd = Math.min(t, 1 - t) * length;
      ringRadius = toEnd < full ? Math.sqrt(full ** 2 - (full - toEnd) ** 2) : full;
    }
    const theta = u * TAU;
    out.copy(center).addScaledVector(a, Math.cos(theta) * ringRadius).addScaledVector(b, Math.sin(theta) * ringRadius);
    local.set(Math.cos(theta), t, Math.sin(theta));
  };
}

/** Ring lying in the XZ plane with radius 1 and the given thickness. */
export function ring(matrix: THREE.Matrix4, thickness: number): Surface {
  return (u, v, out, local) => {
    const theta = (u - 0.5) * TAU;
    const alpha = Math.PI - v * TAU; // seam on the inside
    const radius = 1 + Math.cos(alpha) * thickness;
    local.set(Math.sin(theta) * radius, Math.sin(alpha) * thickness, Math.cos(theta) * radius);
    out.copy(local).applyMatrix4(matrix);
  };
}

/** Outline of [radius, height] points, top to bottom, spun around the Y axis. */
export function lathe(matrix: THREE.Matrix4, profile: [number, number][]): Surface {
  const curve = new THREE.CatmullRomCurve3(
    profile.map(([r, y]) => new THREE.Vector3(r, y, 0)),
    false,
    'catmullrom',
    0.15,
  );
  const point = new THREE.Vector3();
  let cachedV = -1;
  return (u, v, out, local) => {
    if (v !== cachedV) {
      cachedV = v;
      curve.getPointAt(v, point);
    }
    const theta = (u - 0.5) * TAU;
    const radius = Math.max(0, point.x);
    local.set(Math.sin(theta) * radius, point.y, Math.cos(theta) * radius);
    out.copy(local).applyMatrix4(matrix);
  };
}
