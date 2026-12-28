import * as THREE from 'three';
import { CONFIG } from './config';
import { Cat } from './cat';
import { CaveWalker } from './caves';
import { approach, lerpAngle } from './math';
import type { Terrain } from './terrain';
import type { Input } from './input';

const C = CONFIG.player;

/** The player-controlled cat: horizontal movement relative to the camera, gravity and jumping. */
export class Player {
  readonly mesh = new THREE.Group();
  readonly cat = new Cat();
  readonly velocity = new THREE.Vector3();
  grounded = false;
  /** Lying down and purring. Any movement or jump makes the cat get up. */
  resting = false;
  readonly walker: CaveWalker;

  private heading = 0;
  private pitch = 0;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly wish = new THREE.Vector3();

  constructor(private readonly terrain: Terrain) {
    this.walker = new CaveWalker(terrain.caves, C.radius);
    this.cat.group.position.y = -C.size / 2; // model origin is at the feet
    this.mesh.add(this.cat.group);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.position.set(0, this.groundHeight(0, 0), 0);
  }

  get position(): THREE.Vector3 {
    return this.mesh.position;
  }

  update(dt: number, input: Input, cameraYaw: number): void {
    // Camera-relative movement direction on the XZ plane.
    this.forward.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this.right.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    this.wish
      .copy(this.forward)
      .multiplyScalar(input.move.y)
      .addScaledVector(this.right, input.move.x);

    const maxSpeed = C.maxSpeed * (input.sprint ? C.sprintMultiplier : 1);
    const targetX = this.wish.x * maxSpeed;
    const targetZ = this.wish.z * maxSpeed;
    const hasInput = this.wish.lengthSq() > 0.0001;
    const rate = (hasInput ? C.acceleration : C.friction * maxSpeed) * dt;
    this.velocity.x = approach(this.velocity.x, targetX, rate);
    this.velocity.z = approach(this.velocity.z, targetZ, rate);

    if (input.consumeRest()) this.resting = !this.resting && this.canRest();
    if (hasInput) this.resting = false;

    // Gravity and jumping.
    if (this.grounded && input.consumeJump()) {
      this.velocity.y = C.jumpVelocity;
      this.resting = false;
      this.grounded = false;
    }
    this.velocity.y -= C.gravity * dt;

    const pos = this.mesh.position;
    const fromX = pos.x;
    const fromZ = pos.z;
    pos.addScaledVector(this.velocity, dt);

    // Keep inside world bounds.
    const limit = this.terrain.size / 2 - C.size * 2;
    pos.x = THREE.MathUtils.clamp(pos.x, -limit, limit);
    pos.z = THREE.MathUtils.clamp(pos.z, -limit, limit);

    // Cave walls and ceiling.
    this.walker.resolve(fromX, fromZ, pos, pos.y - C.size / 2);
    const ceiling = this.walker.ceilingAt(pos.x, pos.z, C.size / 2);
    if (pos.y > ceiling) {
      pos.y = ceiling;
      this.velocity.y = Math.min(0, this.velocity.y);
    }

    // Ground collision.
    const ground = this.groundHeight(pos.x, pos.z);
    if (pos.y <= ground) {
      pos.y = ground;
      this.velocity.y = Math.max(0, this.velocity.y);
      this.grounded = true;
    } else {
      this.grounded = pos.y - ground < 0.05;
    }

    // Rotate to face the direction of travel.
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizontalSpeed > 0.5) {
      const target = Math.atan2(this.velocity.x, this.velocity.z);
      this.heading = lerpAngle(this.heading, target, 1 - Math.exp(-C.turnSpeed * dt));
    }
    // Lean along the slope so all four paws stay near the ground.
    let slope = 0;
    if (this.grounded) {
      const dx = Math.sin(this.heading) * 0.5;
      const dz = Math.cos(this.heading) * 0.5;
      slope = -Math.atan(this.groundHeight(pos.x + dx, pos.z + dz) - this.groundHeight(pos.x - dx, pos.z - dz));
    }
    this.pitch = THREE.MathUtils.lerp(this.pitch, slope, 1 - Math.exp(-12 * dt));
    this.mesh.rotation.set(this.pitch, this.heading, 0);
    this.cat.update(dt, horizontalSpeed, this.grounded, this.resting);

    // Discard jump presses made while airborne so they don't fire on landing.
    if (!this.grounded) input.consumeJump();
  }

  private canRest(): boolean {
    const { x, z } = this.mesh.position;
    return this.grounded && this.walker.groundAt(x, z, this.terrain.surfaceAt(x, z)) > CONFIG.world.waterLevel;
  }

  /** Height of the cat's center when standing on terrain (or swimming). */
  private groundHeight(x: number, z: number): number {
    const ground = this.walker.groundAt(x, z, this.terrain.surfaceAt(x, z));
    const surface = Math.max(ground, CONFIG.world.waterLevel - C.swimDepth);
    return surface + C.size / 2;
  }
}
