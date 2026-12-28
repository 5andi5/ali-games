import * as THREE from 'three';
import { CONFIG } from './config';

const C = CONFIG.cat;
const HIP_HEIGHT = 0.7;

/** Low-poly cat built from primitives. Its feet are at y = 0 and it faces +Z. */
export class Cat {
  readonly group = new THREE.Group();

  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly tail: THREE.Group[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  /** 0 standing, 1 lying down. */
  private lying = 0;
  private gait = 0;
  private time = 0;

  constructor() {
    const fur = new THREE.MeshStandardMaterial({ color: C.fur, roughness: 0.8 });
    const stripe = new THREE.MeshStandardMaterial({ color: C.stripe, roughness: 0.8 });
    const white = new THREE.MeshStandardMaterial({ color: C.white, roughness: 0.8 });
    const pink = new THREE.MeshStandardMaterial({ color: C.pink, roughness: 0.6 });
    const eye = new THREE.MeshStandardMaterial({ color: C.eyes, roughness: 0.2 });
    const pupil = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.2 });

    this.group.add(this.body);

    // Torso with stripes and a white chest.
    part(this.body, new THREE.CapsuleGeometry(0.36, 0.9, 6, 14).rotateX(Math.PI / 2), fur, 0, 0.88, 0);
    for (const z of [-0.4, -0.13, 0.14]) {
      part(this.body, new THREE.TorusGeometry(0.345, 0.035, 6, 20), stripe, 0, 0.885, z);
    }
    part(this.body, new THREE.SphereGeometry(0.27, 12, 10), white, 0, 0.84, 0.6);

    // Head.
    this.head.position.set(0, 1.32, 0.8);
    this.body.add(this.head);
    part(this.head, new THREE.SphereGeometry(0.4, 18, 14).scale(1.08, 0.95, 0.95), fur, 0, 0, 0);
    for (const side of [-1, 1]) {
      const ear = part(this.head, new THREE.ConeGeometry(0.16, 0.34, 4), fur, side * 0.25, 0.4, 0);
      ear.rotation.z = -side * 0.25;
      const inner = part(this.head, new THREE.ConeGeometry(0.09, 0.22, 4), pink, side * 0.25, 0.38, 0.07);
      inner.rotation.z = -side * 0.25;
      this.eyes.push(
        part(this.head, new THREE.SphereGeometry(0.085, 10, 8), eye, side * 0.17, 0.07, 0.32),
        part(this.head, new THREE.SphereGeometry(0.05, 8, 6).scale(0.55, 1.2, 0.6), pupil, side * 0.175, 0.07, 0.39),
      );
      part(this.head, new THREE.SphereGeometry(0.12, 10, 8), white, side * 0.08, -0.13, 0.33);
      for (const tilt of [-0.15, 0.1]) {
        const whisker = part(this.head, new THREE.BoxGeometry(0.36, 0.012, 0.012), white, side * 0.32, -0.12 + tilt * 0.2, 0.36);
        whisker.rotation.z = side * tilt;
      }
    }
    part(this.head, new THREE.SphereGeometry(0.05, 8, 6), pink, 0, -0.05, 0.43);
    for (const x of [-0.12, 0, 0.12]) {
      part(this.head, new THREE.BoxGeometry(0.045, 0.05, 0.24), stripe, x, 0.35, 0.08).rotation.x = 0.35;
    }

    // Legs pivot at the hip. Order: front left, front right, back left, back right.
    for (const z of [0.42, -0.42]) {
      for (const x of [-0.2, 0.2]) {
        const leg = new THREE.Group();
        leg.position.set(x, HIP_HEIGHT, z);
        part(leg, new THREE.CylinderGeometry(0.12, 0.1, HIP_HEIGHT - 0.05, 8), fur, 0, -HIP_HEIGHT / 2, 0);
        part(leg, new THREE.SphereGeometry(0.13, 10, 8).scale(1, 0.7, 1.3), white, 0, 0.09 - HIP_HEIGHT, 0.04);
        this.body.add(leg);
        this.legs.push(leg);
      }
    }

    // Tail: a chain of nested joints so it can curl and sway.
    let parent: THREE.Object3D = this.body;
    const segments = 6;
    const length = 0.22;
    for (let i = 0; i < segments; i++) {
      const joint = new THREE.Group();
      if (i === 0) joint.position.set(0, 1, -0.72);
      else joint.position.y = length;
      const material = i === segments - 1 ? white : i % 2 ? stripe : fur;
      part(joint, new THREE.CapsuleGeometry(0.085, length, 4, 8), material, 0, length / 2, 0);
      parent.add(joint);
      this.tail.push(joint);
      parent = joint;
    }
  }

  /** @param speed horizontal speed in units per second */
  update(dt: number, speed: number, grounded: boolean, resting: boolean): void {
    this.time += dt;
    this.gait += speed * C.strideRate * dt;
    const stride = Math.min(speed / CONFIG.player.maxSpeed, 1);
    const blend = 1 - Math.exp(-15 * dt);
    this.lying = THREE.MathUtils.lerp(this.lying, resting ? 1 : 0, 1 - Math.exp(-7 * dt));
    const { lying } = this;
    const breath = Math.sin((this.time * Math.PI * 2) / CONFIG.purr.breathSeconds) * lying;

    this.legs.forEach((leg, i) => {
      const front = i < 2;
      // Diagonal pairs move together while running; legs stretch out in the air.
      const phase = i === 0 || i === 3 ? 0 : Math.PI;
      // Lying: all legs fold forwards, back ones tucked along the sides.
      const target = resting ? -1.5 : grounded ? Math.sin(this.gait + phase) * C.legSwing * stride : front ? -0.9 : 0.9;
      leg.rotation.x += (target - leg.rotation.x) * blend;
      const side = i % 2 ? 1 : -1;
      leg.position.x = side * THREE.MathUtils.lerp(0.2, front ? 0.22 : 0.36, lying);
    });

    const bounce = grounded ? Math.abs(Math.sin(this.gait)) * 0.09 * stride : 0;
    this.body.position.y = bounce - 0.53 * lying;
    this.body.scale.set(1 + breath * 0.025, 1 + breath * 0.02, 1);
    this.head.position.y = 1.32 - 0.12 * lying;
    for (const eye of this.eyes) eye.scale.y = 1 - 0.85 * lying;
    this.head.rotation.x = Math.sin(this.gait * 2) * 0.05 * stride + (0.12 + breath * 0.03) * lying;
    this.head.rotation.z = Math.sin(this.time * 0.9) * 0.06 * (1 - stride);

    this.tail.forEach((joint, i) => {
      // Upright while idle, streaming behind when running.
      const base = i === 0 ? -0.7 - stride * 0.5 : 0.16;
      const sway = Math.sin(this.time * (2 + stride * 4) - i * 0.6) * 0.14;
      // Lying: the tail drops to the ground and curls around the body.
      joint.rotation.x = THREE.MathUtils.lerp(base, i === 0 ? -1.9 : i === 1 ? 0.3 : 0, lying);
      joint.rotation.z = THREE.MathUtils.lerp(sway, 0.42 + sway * 0.25, lying);
    });
  }
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
