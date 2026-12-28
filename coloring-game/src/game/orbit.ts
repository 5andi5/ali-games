import * as THREE from 'three';
import { CONFIG } from './config';

const C = CONFIG.camera;

/** Camera circling the cat. Keeps it centered in the space the menus leave free. */
export class Orbit {
  yaw = 0;
  pitch: number = C.startPitch;
  zoom = 1;

  private smoothYaw = 0;
  private smoothPitch: number = C.startPitch;
  private smoothZoom = 1;
  private readonly center = new THREE.Vector3();
  private radius = 1;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  focus(bounds: THREE.Sphere, yaw: number): void {
    this.center.copy(bounds.center);
    this.radius = bounds.radius;
    this.yaw = yaw;
    this.smoothYaw = yaw - 0.9; // swing in
    this.pitch = this.smoothPitch = C.startPitch;
    this.zoom = this.smoothZoom = 1;
  }

  rotate(dx: number, dy: number): void {
    this.yaw -= dx * C.dragSpeed;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * C.dragSpeed, C.minPitch, C.maxPitch);
  }

  zoomBy(factor: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * factor, C.minZoom, C.maxZoom);
  }

  /** @param top,bottom pixels covered by menus */
  update(dt: number, width: number, height: number, top: number, bottom: number): void {
    const t = 1 - Math.exp(-C.sharpness * dt);
    this.smoothYaw += (this.yaw - this.smoothYaw) * t;
    this.smoothPitch += (this.pitch - this.smoothPitch) * t;
    this.smoothZoom += (this.zoom - this.smoothZoom) * t;

    const free = Math.max(120, height - top - bottom);
    const halfTan = Math.tan(THREE.MathUtils.degToRad(C.fov / 2));
    const fit = Math.min(free, width) / height;
    const distance = ((this.radius * (width < height ? 0.92 : 0.93)) / (halfTan * fit)) * this.smoothZoom;
    const flat = Math.cos(this.smoothPitch) * distance;
    this.camera.position.set(
      this.center.x + Math.sin(this.smoothYaw) * flat,
      this.center.y + Math.sin(this.smoothPitch) * distance,
      this.center.z + Math.cos(this.smoothYaw) * flat,
    );
    this.camera.lookAt(this.center);
    this.camera.setViewOffset(width, height, 0, (bottom - top) / 2, width, height);
  }
}
