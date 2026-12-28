import * as THREE from 'three';
import { CONFIG } from './config';
import type { Cave } from './caves';
import type { Terrain } from './terrain';

const C = CONFIG.camera;

/** Third-person orbit camera that smoothly follows a target and stays above the terrain. */
export class CameraRig {
  yaw = 0;
  pitch: number = C.initialPitch;

  private readonly focus = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  /** Current fraction of the full camera distance; below 1 when cave walls are in the way. */
  private reach = 1;
  /** 0 outdoors, 1 in a cave, where the camera stays low to see under the ceiling. */
  private indoors = 0;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly terrain: Terrain,
  ) {}

  rotate(dx: number, dy: number): void {
    this.yaw -= dx * C.lookSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * C.lookSensitivity, C.minPitch, C.maxPitch);
  }

  update(dt: number, target: THREE.Vector3, cave: Cave | null = null, snap = false): void {
    const t = snap ? 1 : 1 - Math.exp(-C.followSharpness * dt);
    this.focus.lerp(target, t);

    const cosP = Math.cos(this.pitch);
    this.desired.set(
      this.focus.x + Math.sin(this.yaw) * cosP * C.distance,
      this.focus.y + Math.sin(this.pitch) * C.distance + 1.5,
      this.focus.z + Math.cos(this.yaw) * cosP * C.distance,
    );
    this.eye.set(this.focus.x, this.focus.y + 1, this.focus.z);
    this.indoors = snap ? Number(!!cave) : THREE.MathUtils.lerp(this.indoors, cave ? 1 : 0, 1 - Math.exp(-8 * dt));
    const low = Math.min(this.desired.y, this.focus.y + C.caveHeight);
    this.desired.y = THREE.MathUtils.lerp(this.desired.y, low, this.indoors);
    if (cave) this.desired.y = Math.max(this.desired.y, cave.floor + 0.6);

    const clear = cave ? this.clearReach(cave) : 1;
    // Pull in quickly, ease back out slowly.
    const rate = clear < this.reach ? 14 : 3;
    this.reach = snap ? clear : THREE.MathUtils.lerp(this.reach, clear, 1 - Math.exp(-rate * dt));
    this.camera.position.lerpVectors(this.eye, this.desired, this.reach);

    if (!cave) {
      const { x, z } = this.camera.position;
      this.camera.position.y = Math.max(this.camera.position.y, this.terrain.heightAt(x, z) + 1);
    }
    this.camera.lookAt(this.eye);
  }

  /** How far towards the desired position the camera can go without leaving the cave through rock. */
  private clearReach(cave: Cave): number {
    const steps = 32;
    for (let i = 1; i <= steps; i++) {
      this.probe.lerpVectors(this.eye, this.desired, i / steps);
      const free = cave.isOutside(this.probe)
        ? this.probe.y > this.terrain.heightAt(this.probe.x, this.probe.z) + 0.4
        : cave.contains(this.probe, 0.35);
      if (!free) return Math.max((i - 1) / steps, C.minDistance / C.distance);
    }
    return 1;
  }
}
