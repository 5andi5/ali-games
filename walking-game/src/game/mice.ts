import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config';
import { approach, lerpAngle } from './math';
import { createRandom } from './random';
import type { Terrain } from './terrain';

const C = CONFIG.mice;
const UP = new THREE.Vector3(0, 1, 0);
/** Steering offsets tried in order when the way ahead is blocked by water or the world edge. */
const DETOURS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI];

interface Mouse {
  x: number;
  z: number;
  heading: number;
  targetHeading: number;
  speed: number;
  targetSpeed: number;
  /** Seconds until the next wander decision. */
  timer: number;
  fleeing: boolean;
  gait: number;
  scale: number;
  /** Which way this mouse prefers to dodge: 1 or -1. */
  side: number;
}

/** Mice that wander over dry land and run from the cat. All are drawn in a single instanced call. */
export class Mice {
  readonly mesh: THREE.InstancedMesh;
  readonly list: Mouse[] = [];

  private readonly rand = createRandom(CONFIG.world.seed + 2);
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();

  constructor(private readonly terrain: Terrain) {
    this.spawn();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.mesh = new THREE.InstancedMesh(createMouseGeometry(), material, this.list.length);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false; // instances move all over the world
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const color = new THREE.Color();
    this.list.forEach((mouse, i) => {
      this.mesh.setColorAt(i, color.set(C.furColors[Math.floor(this.rand() * C.furColors.length)]));
      this.place(mouse, i);
    });
  }

  update(dt: number, cat: THREE.Vector3): void {
    this.list.forEach((mouse, i) => {
      this.think(mouse, dt, cat);
      this.move(mouse, dt);
      this.place(mouse, i);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private spawn(): void {
    const half = this.terrain.size / 2 - C.edgeMargin;
    for (let attempts = 0; this.list.length < C.count && attempts < C.count * 30; attempts++) {
      const x = (this.rand() * 2 - 1) * half;
      const z = (this.rand() * 2 - 1) * half;
      if (Math.hypot(x, z) < C.fleeRadius || !this.walkable(x, z)) continue;
      const heading = this.rand() * Math.PI * 2;
      this.list.push({
        x,
        z,
        heading,
        targetHeading: heading,
        speed: 0,
        targetSpeed: 0,
        timer: this.rand() * 2,
        fleeing: false,
        gait: this.rand() * Math.PI * 2,
        scale: 0.85 + this.rand() * 0.35,
        side: this.rand() < 0.5 ? 1 : -1,
      });
    }
  }

  private think(mouse: Mouse, dt: number, cat: THREE.Vector3): void {
    const dx = mouse.x - cat.x;
    const dz = mouse.z - cat.z;
    // Once scared, keep running until well clear of the cat.
    mouse.fleeing = Math.hypot(dx, dz) < (mouse.fleeing ? C.calmRadius : C.fleeRadius);

    let wanted = mouse.targetHeading;
    if (mouse.fleeing) {
      wanted = Math.atan2(dx, dz) + Math.sin(mouse.gait * 0.15) * C.zigzag;
      mouse.targetSpeed = C.fleeSpeed;
      mouse.timer = 0; // pick a new wander target after calming down
    } else {
      mouse.timer -= dt;
      if (mouse.timer <= 0) {
        // Alternate between sniffing around and short scurries.
        const rest = this.rand() < C.restChance;
        mouse.targetSpeed = rest ? 0 : C.wanderSpeed * (0.6 + this.rand() * 0.8);
        mouse.timer = 0.6 + this.rand() * 2.4;
        wanted = mouse.heading + (this.rand() - 0.5) * Math.PI * 1.2;
      }
    }
    mouse.targetHeading = mouse.targetSpeed > 0 ? this.findPath(mouse, wanted) : wanted;
  }

  /** Returns the direction closest to `wanted` that stays on dry land. */
  private findPath(mouse: Mouse, wanted: number): number {
    for (const detour of DETOURS) {
      const angle = wanted + detour * mouse.side;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      if (
        this.walkable(mouse.x + sin * C.lookAhead, mouse.z + cos * C.lookAhead) &&
        this.walkable(mouse.x + sin * C.lookAhead * 0.4, mouse.z + cos * C.lookAhead * 0.4)
      ) {
        return angle;
      }
    }
    return wanted;
  }

  private move(mouse: Mouse, dt: number): void {
    mouse.speed = approach(mouse.speed, mouse.targetSpeed, C.acceleration * dt);
    mouse.heading = lerpAngle(mouse.heading, mouse.targetHeading, 1 - Math.exp(-C.turnSpeed * dt));
    mouse.gait += mouse.speed * C.strideRate * dt;

    const x = mouse.x + Math.sin(mouse.heading) * mouse.speed * dt;
    const z = mouse.z + Math.cos(mouse.heading) * mouse.speed * dt;
    if (this.walkable(x, z)) {
      mouse.x = x;
      mouse.z = z;
    } else {
      mouse.speed = 0; // stop at the shore and turn around
    }
  }

  private place(mouse: Mouse, index: number): void {
    const { terrain, normal } = this;
    const stride = Math.min(mouse.speed / C.fleeSpeed, 1);
    const hop = Math.abs(Math.sin(mouse.gait)) * C.hopHeight * stride;
    this.position.set(mouse.x, terrain.surfaceAt(mouse.x, mouse.z) + hop, mouse.z);

    const e = 0.4;
    normal
      .set(
        terrain.surfaceAt(mouse.x - e, mouse.z) - terrain.surfaceAt(mouse.x + e, mouse.z),
        2 * e,
        terrain.surfaceAt(mouse.x, mouse.z - e) - terrain.surfaceAt(mouse.x, mouse.z + e),
      )
      .normalize();
    this.tilt.setFromUnitVectors(UP, normal);
    this.turn.setFromAxisAngle(UP, mouse.heading + Math.sin(mouse.gait) * 0.12 * stride);
    this.matrix.compose(this.position, this.tilt.multiply(this.turn), this.scale.setScalar(mouse.scale * C.size));
    this.mesh.setMatrixAt(index, this.matrix);
  }

  private walkable(x: number, z: number): boolean {
    const half = this.terrain.size / 2 - C.edgeMargin;
    if (Math.abs(x) > half || Math.abs(z) > half) return false;
    if (this.terrain.caves.some((cave) => cave.nearEntrance(x, z, 0.8))) return false;
    return this.terrain.surfaceAt(x, z) > CONFIG.world.waterLevel + C.shoreMargin;
  }
}

/** One merged mouse, about 1 unit long without the tail, feet at y = 0, facing +Z. */
function createMouseGeometry(): THREE.BufferGeometry {
  const fur = 0xffffff; // tinted per instance
  const pink = 0xf0a0a8;
  const black = 0x080808;
  const parts = [
    paint(new THREE.SphereGeometry(0.28, 10, 8).scale(0.9, 0.85, 1.4).translate(0, 0.27, -0.05), fur),
    paint(new THREE.SphereGeometry(0.2, 10, 8).scale(0.9, 0.9, 1.25).translate(0, 0.3, 0.4), fur),
    paint(new THREE.SphereGeometry(0.045, 6, 5).translate(0, 0.28, 0.66), pink),
    paint(new THREE.CylinderGeometry(0.03, 0.012, 0.8, 5).rotateX(Math.PI / 2 - 0.15).translate(0, 0.24, -0.78), pink),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      paint(new THREE.SphereGeometry(0.15, 9, 7).scale(1, 1, 0.3).translate(side * 0.16, 0.5, 0.3), fur),
      paint(new THREE.SphereGeometry(0.1, 8, 6).scale(1, 1, 0.3).translate(side * 0.16, 0.5, 0.33), pink),
      paint(new THREE.SphereGeometry(0.035, 6, 5).translate(side * 0.11, 0.37, 0.57), black),
    );
    for (const z of [-0.22, 0.2]) {
      parts.push(paint(new THREE.SphereGeometry(0.07, 6, 5).scale(1, 0.7, 1.5).translate(side * 0.15, 0.05, z), pink));
    }
  }
  return mergeGeometries(parts);
}

function paint(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([color.r, color.g, color.b], i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}
