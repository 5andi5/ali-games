import * as THREE from 'three';
import { Cat } from './cat';
import type { Pattern } from './part';
import { ball, ear, lathe, place, ring, tube } from './surfaces';

export interface CatDesign {
  name: string;
  /** Starting camera angle around the cat. */
  yaw: number;
  build(): Cat;
}

type Vec3 = [number, number, number];
const SIDES = [-1, 1] as const;
const sphere = new THREE.SphereGeometry(1, 20, 14);

// --- Patterns: printed areas, in each shape's local coordinates --------------

/** Equal bands along a tube, e.g. a ringed tail. */
const bands = (count: number): Pattern => (p) => Math.min(count - 1, Math.floor(p.y * count));

/** Round patches on a unit sphere: [x, y, z, size]. */
function patches(list: [number, number, number, number][]): Pattern {
  const spots = list.map(([x, y, z, size]) => ({ at: new THREE.Vector3(x, y, z).normalize(), size }));
  return (p) => {
    const wobble = 0.07 * Math.sin(p.x * 9 + p.y * 5) + 0.06 * Math.sin(p.z * 8 - p.y * 7);
    return spots.findIndex(({ at, size }) => at.distanceTo(p) < size + wobble) + 1;
  };
}

const innerEar: Pattern = (p) => (p.z > 0 && p.y > 0.12 && p.y < 0.8 && Math.abs(p.x) < (0.86 - p.y) * 0.72 ? 1 : 0);

/** Uses `first`, and where it leaves the base area (0), `second` with its own numbers. */
function layered(first: Pattern, second: Pattern): Pattern {
  return (p) => first(p) || (second(p) && second(p) + 100);
}

const belly: Pattern = (p) => (p.z > 0 && (p.x / 0.56) ** 2 + ((p.y + 0.1) / 0.78) ** 2 < 1 ? 1 : 0);

/** Wedge stripes on both flanks, across the given axis. */
function flankStripes(axis: 'y' | 'z', count: number): Pattern {
  return (p) => {
    const along = (p[axis] * 0.5 + 0.5) * count;
    const index = Math.floor(along);
    if (index < 1 || index >= count - 1) return 0;
    // Stripes start wide at the back and taper towards the belly.
    const depth = axis === 'y' ? (0.35 - p.z) / 1.35 : (p.y + 0.15) / 1.15;
    if (depth <= 0) return 0;
    return Math.abs(along - index - 0.5) < 0.3 * Math.min(1, depth * 1.6) ? 1 + index : 0;
  };
}

const tabbyFace: Pattern = (p) => {
  if (p.z > -0.35 && p.y > 0.42) {
    if (Math.abs(p.x) < 0.075) return 1;
    if (Math.abs(Math.abs(p.x) - 0.26) < 0.065 && p.y > 0.52) return p.x > 0 ? 2 : 3;
  }
  if (Math.abs(p.x) > 0.74 && p.z > -0.35) {
    for (const [i, y] of [0.12, -0.2].entries()) {
      if (Math.abs(p.y - y) < (Math.abs(p.x) - 0.74) * 0.42) return (p.x > 0 ? 4 : 6) + i;
    }
  }
  return 0;
};

const blaze: Pattern = (p) => (p.z > 0 && Math.abs(p.x) < 0.1 + Math.max(0, 0.25 - p.y) * 0.75 ? 1 : 0);

const heroMask: Pattern = (p) => {
  const edge = 0.34 - 0.12 * Math.abs(p.x) + (Math.abs(p.x) < 0.14 ? -0.14 : 0);
  return p.z > -0.25 && Math.abs(p.y - 0.1) < edge ? 1 : 0;
};

function star(x: number, y: number, size: number): boolean {
  const angle = Math.atan2(x, y);
  const step = (Math.PI * 2) / 5;
  const off = Math.abs(((angle % step) + step * 1.5) % step - step / 2);
  return Math.hypot(x, y) < size * (0.42 / Math.cos(Math.PI / 5 - off)) * (1 + 0.55 * (1 - off / (Math.PI / 5)));
}

// --- Shared anatomy -----------------------------------------------------------

interface HeadOptions {
  center: Vec3;
  scale: number;
  pattern?: Pattern;
  earPattern?: Pattern;
  earTilt?: number;
  earScale?: number;
  eyeScale?: number;
  fluffy?: boolean;
}

/** Adds a head and returns a function that places accessories in head coordinates (radius 1). */
function addHead(cat: Cat, options: HeadOptions): (matrix: THREE.Matrix4) => THREE.Matrix4 {
  const { center, scale, earTilt = 0.38, earScale = 1, eyeScale = 1, fluffy } = options;
  const head = place(center, scale);
  const inHead = (matrix: THREE.Matrix4) => head.clone().multiply(matrix);
  const at = (position: Vec3, size: Vec3 | number = 1, rotation?: Vec3) => inHead(place(position, size, rotation));

  cat.add(
    ball(at([0, 0, 0], [1.1, 0.94, 0.95]), (p) => {
      const cheeks = 1 + 0.07 * Math.max(0, 0.4 - Math.abs(p.y + 0.3)) * (fluffy ? 5 : 1.5);
      p.x *= cheeks;
      if (fluffy) p.multiplyScalar(1 + 0.03 * Math.cos(Math.atan2(p.x, p.y) * 16) * (1 - Math.max(0, p.z)));
    }),
    'large',
    options.pattern,
  );
  for (const side of SIDES) {
    cat.add(ear(at([side * 0.56, 0.56, -0.05], [0.44 * earScale, 0.88 * earScale, 0.2], [0, side * 0.2, -side * earTilt])), 'medium', options.earPattern ?? innerEar);
    cat.add(ball(at([side * 0.2, -0.32, 0.84], [0.28, 0.21, 0.2])));
    cat.add(ball(at([side * 0.42, 0.1, 0.8], [0.21 * eyeScale, 0.26 * eyeScale, 0.12], [0, side * 0.42, 0])));
    cat.addFixed(sphere, at([side * 0.44, 0.09, 0.9], [0.09 * eyeScale, 0.18 * eyeScale, 0.045], [0, side * 0.42, 0]), 'ink');
    cat.addFixed(sphere, at([side * 0.44 + 0.04, 0.18, 0.945], 0.035 * eyeScale), 'glint');
    for (const lift of [-0.13, 0, 0.13]) {
      const from = new THREE.Vector3(side * 0.36, -0.3 + lift * 0.4, 0.98);
      const to = new THREE.Vector3(side * 1.28, -0.24 + lift * 1.7, 0.8);
      const middle = from.clone().lerp(to, 0.5);
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      const matrix = new THREE.Matrix4().compose(middle, turn, new THREE.Vector3(0.011, from.distanceTo(to) / 2, 0.011));
      cat.addFixed(sphere, inHead(matrix), 'ink');
    }
  }
  cat.add(ball(at([0, -0.52, 0.72], [0.17, 0.14, 0.15])));
  cat.add(
    ball(at([0, -0.16, 1.0], [0.12, 0.085, 0.08]), (p) => {
      p.x *= 0.72 + 0.38 * p.y; // wide on top, narrow below
    }),
  );
  cat.portrait.center.set(...center).add(new THREE.Vector3(0, 0.12 * scale, 0));
  cat.portrait.size = 1.5 * scale;
  return inHead;
}

interface BodyOptions {
  body?: Pattern;
  tail?: Pattern;
  tailRadius?: number;
  fluffy?: boolean;
}

const ruffle = (p: THREE.Vector3) => p.multiplyScalar(1 + 0.03 * Math.cos(Math.atan2(p.x, p.z) * 14 + p.y * 3) * Math.sqrt(Math.max(0, 1 - p.y * p.y)));

function addSittingBody(cat: Cat, { body = belly, tail, tailRadius = 0.2, fluffy }: BodyOptions = {}): void {
  cat.add(
    ball(place([0, 1.25, -0.1], [1, 1.25, 0.95]), (p) => {
      const narrow = 1 - 0.27 * (p.y * 0.5 + 0.5);
      p.x *= narrow;
      p.z *= narrow;
      if (fluffy) ruffle(p);
    }),
    'large',
    body,
  );
  for (const side of SIDES) {
    cat.add(tube([[side * 0.36, 1.5, 0.56], [side * 0.38, 0.9, 0.78], [side * 0.38, 0.2, 0.88]], 0.23), 'medium');
    cat.add(ball(place([side * 0.38, 0.17, 1.05], [0.28, 0.19, 0.36])));
    cat.add(ball(place([side * 0.8, 0.6, 0.08], [0.42, 0.6, 0.68])), 'medium');
    cat.add(ball(place([side * 0.9, 0.16, 0.7], [0.25, 0.17, 0.42])));
  }
  const y = tailRadius + 0.02;
  cat.add(
    tube([[0, 0.35, -0.85], [0.75, y, -1.3], [1.5, y, -0.85], [1.75, y, 0.1], [1.45, y, 0.95]], tailRadius, [0, 1, 0]),
    'long',
    tail,
  );
}

function addLyingBody(cat: Cat, { body, tail, tailRadius = 0.19 }: BodyOptions = {}): void {
  cat.add(ball(place([0, 0.78, -0.35], [0.95, 0.8, 1.5])), 'large', body);
  for (const side of SIDES) {
    cat.add(tube([[side * 0.44, 0.35, 0.5], [side * 0.45, 0.22, 1.2], [side * 0.42, 0.2, 1.9]], 0.2), 'medium');
    cat.add(ball(place([side * 0.42, 0.18, 2.02], [0.26, 0.19, 0.34])));
    cat.add(ball(place([side * 0.7, 0.55, -1.0], [0.42, 0.55, 0.66])), 'medium');
    cat.add(ball(place([side * 0.88, 0.16, -0.45], [0.23, 0.17, 0.42])));
  }
  const y = tailRadius + 0.02;
  cat.add(
    tube([[0, 0.45, -1.65], [0.6, y, -2.15], [1.35, y, -1.75], [1.65, y, -0.8], [1.45, y, 0.1]], tailRadius, [0, 1, 0]),
    'long',
    tail,
  );
}

function addStandingBody(cat: Cat, { body, tail, tailRadius = 0.17 }: BodyOptions = {}): void {
  cat.add(ball(place([0, 1.45, -0.2], [0.78, 0.75, 1.4])), 'large', body);
  for (const side of SIDES) {
    for (const z of [0.62, -1.0]) {
      cat.add(tube([[side * 0.4, 1.35, z], [side * 0.41, 0.8, z], [side * 0.41, 0.2, z]], 0.23), 'medium');
      cat.add(ball(place([side * 0.41, 0.18, z + 0.1], [0.27, 0.19, 0.35])));
    }
  }
  cat.add(
    tube([[0, 1.65, -1.35], [0, 2.0, -1.9], [0, 2.7, -2.15], [0, 3.3, -1.95], [0, 3.75, -2.05]], tailRadius),
    'long',
    tail,
  );
}

function addCollar(cat: Cat, bell: boolean): void {
  cat.add(ring(place([0, 1.98, 0.02], [0.7, 0.7, 0.7], [0.12, 0, 0]), 0.14), 'medium');
  if (bell) cat.add(ball(place([0, 1.78, 0.8], 0.17)), 'small', (p) => (p.y < -0.05 ? 1 : 0));
}

// --- The cats -----------------------------------------------------------------

export const CATS: CatDesign[] = [
  {
    name: 'Muris',
    yaw: 0.35,
    build() {
      const cat = new Cat();
      addSittingBody(cat, { body: layered(belly, flankStripes('y', 8)), tail: bands(7) });
      addHead(cat, { center: [0, 2.95, 0.25], scale: 0.95, pattern: tabbyFace });
      addCollar(cat, true);
      return cat.finish();
    },
  },
  {
    name: 'Minka',
    yaw: 0.75,
    build() {
      const cat = new Cat();
      addLyingBody(cat, {
        body: patches([[1, 0.6, 0.35, 0.5], [0.6, 0.6, -0.7, 0.42], [-1, 0.5, 0.1, 0.5], [-0.2, 1, -0.3, 0.35], [-0.6, 0.5, -0.9, 0.36], [0.1, 0.9, 0.6, 0.27]]),
        tail: bands(3),
      });
      addHead(cat, {
        center: [0, 1.6, 1.15],
        scale: 0.88,
        pattern: patches([[0.65, 0.6, 0.45, 0.62], [-0.8, 0.5, -0.1, 0.5], [-0.75, -0.55, 0.4, 0.33], [0.2, 0.3, -1, 0.5]]),
      });
      return cat.finish();
    },
  },
  {
    name: 'Pūka',
    yaw: 0.3,
    build() {
      const cat = new Cat();
      addSittingBody(cat, { fluffy: true, tailRadius: 0.36, tail: bands(4) });
      const inHead = addHead(cat, {
        center: [0, 2.95, 0.25],
        scale: 1,
        fluffy: true,
        earScale: 0.8,
        earTilt: 0.5,
        pattern: (p) => (p.z > 0 && (p.x / 0.68) ** 2 + ((p.y + 0.08) / 0.6) ** 2 < 1 ? 1 : 0),
      });
      // Bow next to one ear, with dotted loops.
      const dots: Pattern = (p) => {
        const x = Math.round(p.x * 2.2);
        const y = Math.round(p.y * 2.2);
        return Math.hypot(p.x * 2.2 - x, p.y * 2.2 - y) < 0.27 && p.z > 0 ? 1 : 0;
      };
      for (const side of SIDES) {
        const loop = place([0.42 + side * 0.26, 0.86 - side * 0.1, 0.42], [0.27, 0.23, 0.13], [-0.4, 0.2, -0.35]);
        cat.add(ball(inHead(loop), (p) => (p.y *= 0.55 + 0.45 * side * p.x)), 'medium', dots);
      }
      cat.add(ball(inHead(place([0.42, 0.86, 0.47], 0.12))));
      return cat.finish();
    },
  },
  {
    name: 'Zibens',
    yaw: 0.8,
    build() {
      const cat = new Cat();
      addStandingBody(cat, { tail: bands(2), body: (p) => (p.y < -0.35 ? 1 : 0) });
      addHead(cat, { center: [0, 2.35, 1.1], scale: 0.86, pattern: heroMask });
      // Cape over the back, lifted by the wind.
      cat.add(
        ball(place([0, 0, 0]), (p) => {
          const back = (1 - p.z) / 2;
          const x = p.x * (0.62 + 0.55 * back) * 1.1;
          p.set(x, 2.32 + 0.42 * back * back - 0.42 * x * x + p.y * 0.05, 0.65 - 2.4 * back);
        }),
        'large',
        (p) => (star(p.x, p.z, 0.62) && p.y > 0 ? 2 : Math.hypot(p.x, p.z) > 0.86 ? 1 : 0),
      );
      cat.add(ball(place([0, 1.72, 1.12], [0.2, 0.2, 0.12])), 'medium', (p) => (Math.hypot(p.x, p.y) < 0.6 && p.z > 0 ? 1 : 0));
      return cat.finish();
    },
  },
  {
    name: 'Burvis',
    yaw: -0.35,
    build() {
      const cat = new Cat();
      addSittingBody(cat, { tail: (p) => (p.y > 0.75 ? 1 : 0) });
      const inHead = addHead(cat, { center: [0, 2.85, 0.25], scale: 0.95, pattern: blaze, earTilt: 0.85, earScale: 0.9 });
      const hat = inHead(place([0, 0.72, -0.05], 1, [-0.1, 0, 0.1]));
      const profile: [number, number][] = [[0, 1.55], [0.09, 1.45], [0.3, 0.85], [0.52, 0.28], [0.6, 0.06], [0.98, -0.03], [1.0, -0.08], [0.6, -0.08], [0, -0.08]];
      cat.add(lathe(hat, profile), 'large', (p) => {
        if (p.y < 0.07) return 1; // brim
        if (p.y < 0.3) return 2; // ribbon
        const angle = Math.atan2(p.x, p.z);
        for (let i = 0; i < 9; i++) {
          const y = 0.48 + (i % 3) * 0.3;
          const center = ((i * 1.25 + (i % 3) * 0.55) % 6.283) - Math.PI;
          const turn = Math.atan2(Math.sin(angle - center), Math.cos(angle - center));
          if (star(turn * Math.hypot(p.x, p.z), p.y - y, 0.17 - (i % 3) * 0.03)) return 3 + i;
        }
        return 0;
      });
      addCollar(cat, false);
      cat.portrait.center.y += 0.42;
      cat.portrait.size *= 1.24;
      return cat.finish();
    },
  },
  {
    name: 'Kamolītis',
    yaw: -0.4,
    build() {
      const cat = new Cat();
      addSittingBody(cat, { body: belly, tail: bands(2) });
      addHead(cat, {
        center: [0, 2.95, 0.3],
        scale: 1.14,
        eyeScale: 1.2,
        earScale: 0.9,
        pattern: patches([[-0.5, 0.25, 0.8, 0.5], [0.7, 0.75, -0.2, 0.45]]),
      });
      // Ball of yarn, wound in bands of different directions, with a loose end.
      cat.add(ball(place([-1.5, 0.62, 0.95], 0.62)), 'medium', (p) => {
        const across = p.z > 0.15 ? p.x + p.y : p.x - p.y;
        return Math.floor((across + 2) * 2.6) + (p.z > 0.15 ? 0 : 20);
      });
      cat.add(
        tube([[-1.5, 0.08, 1.5], [-1.1, 0.07, 1.95], [-0.5, 0.07, 1.75], [-0.1, 0.07, 2.05], [0.4, 0.07, 1.9]], 0.06, [0, 1, 0]),
        'medium',
      );
      return cat.finish();
    },
  },
];
