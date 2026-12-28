import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from './config';
import { createRandom } from './random';

const C = CONFIG.caves;
/** Center of the chamber and the far wall, measured from the entrance. */
const CENTER = C.tunnelLength + C.chamberRadius;
const END = CENTER + C.chamberRadius;
/** The rock arch around the entrance: where it starts, half its width and its walkable top. */
const ARCH_FRONT = -0.6;
const ARCH_HALF_WIDTH = 4.4;
const ARCH_TOP = C.tunnelHeight + 2.2;
const { smoothstep, lerp, clamp } = THREE.MathUtils;

type HeightFn = (x: number, z: number) => number;

/** Position in a cave's own frame: `s` runs into the mountain from the entrance, `l` sideways. */
interface Local {
  s: number;
  l: number;
}

/**
 * One cave: a tunnel leading to a round chamber, with a flat floor. Caves line up with the terrain
 * grid so the entrance can be cut out of the terrain mesh as whole cells.
 */
export class Cave {
  readonly holeHalfWidth: number;
  inForest = false;

  constructor(
    readonly x: number,
    readonly z: number,
    readonly dirX: number,
    readonly dirZ: number,
    readonly floor: number,
    readonly cell: number,
  ) {
    this.holeHalfWidth = Math.ceil(C.tunnelHalfWidth / cell) * cell;
  }

  toLocal(x: number, z: number): Local {
    const dx = x - this.x;
    const dz = z - this.z;
    return { s: dx * this.dirX + dz * this.dirZ, l: dx * this.dirZ - dz * this.dirX };
  }

  toWorld(s: number, l: number): { x: number; z: number } {
    return { x: this.x + s * this.dirX + l * this.dirZ, z: this.z + s * this.dirZ - l * this.dirX };
  }

  /** Reshapes the natural terrain: a level yard before the entrance, enough rock above the cave. */
  shapeTerrain(x: number, z: number, height: number): number {
    const { s, l } = this.toLocal(x, z);
    const side = Math.abs(l);
    if (s < -30 || s > END + 20 || side > 30) return height;
    if (s <= 1e-6) {
      const distance = Math.hypot(Math.max(0, -s - C.yardLength), Math.max(0, side - ARCH_HALF_WIDTH - 0.5));
      return lerp(this.floor, height, smoothstep(distance, 0, C.yardBlend));
    }
    if (s < this.cell * 1.5 && side <= this.holeHalfWidth + 0.01) return this.floor + ARCH_TOP;

    let cover = -Infinity;
    if (s <= CENTER) cover = this.floor + C.tunnelHeight + 2 - Math.max(0, side - C.tunnelHalfWidth - 1);
    const fromChamber = Math.hypot(s - CENTER, l) - C.chamberRadius;
    cover = Math.max(cover, this.floor + C.chamberHeight + 1.5 - Math.max(0, fromChamber - 1));
    return Math.max(height, cover);
  }

  /** True for terrain cells that must be removed to open the entrance. */
  cutsCell(centerX: number, centerZ: number): boolean {
    const { s, l } = this.toLocal(centerX, centerZ);
    return s > 0 && s < this.cell && Math.abs(l) < this.holeHalfWidth;
  }

  /** Entrance surroundings that trees and mice keep out of. */
  nearEntrance(x: number, z: number, margin: number): boolean {
    const { s, l } = this.toLocal(x, z);
    return s > ARCH_FRONT - margin && s < this.cell + margin && Math.abs(l) < ARCH_HALF_WIDTH + margin;
  }

  /** Ceiling height above the floor, or 0 outside the cave. */
  ceilingAt(s: number, l: number): number {
    const tunnel = s <= CENTER ? dome(Math.abs(l) / C.tunnelHalfWidth) * C.tunnelHeight : 0;
    const chamber = dome(Math.hypot(s - CENTER, l) / C.chamberRadius) * C.chamberHeight;
    return Math.max(tunnel, chamber);
  }

  /** Is this point in the open air inside the cave? */
  contains(point: THREE.Vector3, margin: number): boolean {
    const { s, l } = this.toLocal(point.x, point.z);
    const y = point.y - this.floor;
    return s > ARCH_FRONT && y > margin && y < this.ceilingAt(s, l) - margin;
  }

  isOutside(point: THREE.Vector3): boolean {
    return this.toLocal(point.x, point.z).s <= ARCH_FRONT;
  }

  halfWidthAt(s: number): number {
    const chamber = Math.sqrt(Math.max(0, C.chamberRadius ** 2 - (s - CENTER) ** 2));
    return s < CENTER ? Math.max(C.tunnelHalfWidth, chamber) : chamber;
  }
}

/** Keeps a walking body on the right side of cave walls and tracks which cave it is in. */
export class CaveWalker {
  current: Cave | null = null;

  constructor(
    private readonly caves: readonly Cave[],
    private readonly radius: number,
  ) {}

  /** Corrects a move from (fromX, fromZ) to `pos`. `feet` is the height of the body's lowest point. */
  resolve(fromX: number, fromZ: number, pos: THREE.Vector3, feet: number): void {
    const front = ARCH_FRONT - this.radius;
    if (!this.current) {
      for (const cave of this.caves) {
        const { s, l } = cave.toLocal(pos.x, pos.z);
        if (!this.touchesArch(cave, s, l) || feet > cave.floor + ARCH_TOP - 1) continue;
        const from = cave.toLocal(fromX, fromZ);
        if (from.s <= front + 0.01) {
          if (Math.abs(l) < C.tunnelHalfWidth) {
            this.current = cave;
            break;
          }
          this.moveTo(cave, front, l, pos);
        } else {
          this.moveTo(cave, s, Math.sign(l || 1) * ARCH_HALF_WIDTH, pos);
        }
      }
    }
    const cave = this.current;
    if (!cave) return;

    const { s, l } = cave.toLocal(pos.x, pos.z);
    if (s < front) {
      this.current = null;
      return;
    }
    // Allowed area is the tunnel plus the chamber circle; go to whichever is nearer.
    const halfWidth = C.tunnelHalfWidth - this.radius;
    const tunnelS = Math.min(s, CENTER);
    const tunnelL = clamp(l, -halfWidth, halfWidth);
    const fromCenter = Math.hypot(s - CENTER, l);
    const pull = Math.min(1, (C.chamberRadius - this.radius - 0.7) / Math.max(fromCenter, 0.001));
    const chamberS = CENTER + (s - CENTER) * pull;
    const chamberL = l * pull;
    if (Math.hypot(s - tunnelS, l - tunnelL) < Math.hypot(s - chamberS, l - chamberL)) {
      this.moveTo(cave, tunnelS, tunnelL, pos);
    } else {
      this.moveTo(cave, chamberS, chamberL, pos);
    }
  }

  /** Ground height for the body, given the terrain height there. */
  groundAt(x: number, z: number, terrainHeight: number): number {
    if (this.current) return this.current.floor;
    for (const cave of this.caves) {
      const { s, l } = cave.toLocal(x, z);
      // Anything over the arch without being in the cave is standing on top of it.
      if (s > ARCH_FRONT && this.touchesArch(cave, s, l)) return Math.max(terrainHeight, cave.floor + ARCH_TOP);
    }
    return terrainHeight;
  }

  /** Highest allowed body center y. */
  ceilingAt(x: number, z: number, headroom: number): number {
    if (!this.current) return Infinity;
    const { s, l } = this.current.toLocal(x, z);
    // Near walls the dome drops to the floor; never push the body below standing height.
    return this.current.floor + Math.max(headroom, this.current.ceilingAt(s, l) - headroom);
  }

  private touchesArch(cave: Cave, s: number, l: number): boolean {
    return s > ARCH_FRONT - this.radius && s < cave.cell && Math.abs(l) < ARCH_HALF_WIDTH;
  }

  private moveTo(cave: Cave, s: number, l: number, pos: THREE.Vector3): void {
    const world = cave.toWorld(s, l);
    pos.x = world.x;
    pos.z = world.z;
  }
}

/**
 * Picks cave sites. Mountain caves go where there is already enough rock to hide them; forest caves go
 * on gentle ground, where `shapeTerrain` raises a mound over them.
 */
export function findCaves(natural: HeightFn, size: number, segments: number, waterLevel: number): Cave[] {
  const cell = size / segments;
  const mountain: Candidate[] = [];
  const forest: Candidate[] = [];
  for (let ix = 24; ix <= segments - 24; ix += 2) {
    for (let iz = 24; iz <= segments - 24; iz += 2) {
      const x = ix * cell - size / 2;
      const z = iz * cell - size / 2;
      const fromSpawn = Math.hypot(x, z);
      if (fromSpawn < C.forestMinSpawnDistance) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const floor = natural(x - dx * 8, z - dz * 8);
        if (floor < waterLevel + 1.8 || floor > waterLevel + C.maxFloor) continue;
        const cave = new Cave(x, z, dx, dz, floor, cell);
        const at = (s: number, l: number) => {
          const p = cave.toWorld(s, l);
          return natural(p.x, p.z) - floor;
        };
        if (fromSpawn >= C.minSpawnDistance) {
          const cost = mountainCost(at);
          if (cost < Infinity) mountain.push({ cave, cost: cost + fromSpawn * 0.03 });
        }
        const cost = forestCost(at, floor - waterLevel);
        if (cost < Infinity) {
          // Prefer entrances that face the spawn point, so players see them.
          const facing = (dx * x + dz * z) / fromSpawn;
          forest.push({ cave, cost: cost + fromSpawn * 0.06 - facing * 4 });
        }
      }
    }
  }
  const chosen: Cave[] = [];
  choose(forest, C.forestCount, chosen);
  chosen.forEach((cave) => (cave.inForest = true));
  choose(mountain, C.mountainCount, chosen);
  return chosen;
}

interface Candidate {
  cave: Cave;
  cost: number;
}

type LocalHeight = (s: number, l: number) => number;

function mountainCost(at: LocalHeight): number {
  if (at(3, 0) < 3 || at(CENTER, 0) < C.chamberHeight) return Infinity;
  const approach = Math.abs(at(-16, 0));
  if (approach > 6) return Infinity;
  let cost = approach * 0.3;
  for (const l of [-6, 6]) cost += Math.abs(at(-4, l)) * 0.3;
  for (const s of [3, 8, 12, CENTER, 21, END]) {
    for (const l of s > 8 ? [-6, 0, 6] : [0]) cost += Math.max(0, C.chamberHeight + 1.5 - at(s, l));
  }
  return cost;
}

function forestCost(at: LocalHeight, aboveWater: number): number {
  if (aboveWater > 9) return Infinity; // trees thin out higher up
  let cost = 0;
  for (const s of [-14, -8, 2, 12, 22, 29]) {
    for (const l of [-11, 0, 11]) {
      const height = at(s, l);
      // Gentle ground without water nearby.
      if (Math.abs(height) > 7 || height + aboveWater < 1.2) return Infinity;
      cost += Math.abs(height) * 0.15;
    }
  }
  return cost;
}

function choose(candidates: Candidate[], count: number, chosen: Cave[]): void {
  candidates.sort((a, b) => a.cost - b.cost);
  let left = count;
  for (const { cave } of candidates) {
    if (left === 0) return;
    if (chosen.some((c) => middleDistance(c, cave) <= C.spacing)) continue;
    chosen.push(cave);
    left--;
  }
}

function middleDistance(a: Cave, b: Cave): number {
  const p = a.toWorld(8, 0);
  const q = b.toWorld(8, 0);
  return Math.hypot(p.x - q.x, p.z - q.z);
}

/** Visible parts of all caves, plus one light that moves to the cave nearest to the player. */
export class CaveScenery {
  readonly group = new THREE.Group();
  private readonly light = new THREE.PointLight(0xffffff, C.lightIntensity, 24, 1.4);

  constructor(
    private readonly caves: readonly Cave[],
    cell: number,
    surfaceAt: HeightFn,
  ) {
    const rand = createRandom(CONFIG.world.seed + 3);
    const rock = new THREE.MeshStandardMaterial({ color: C.rock, roughness: 0.95, flatShading: true });
    const inner = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    caves.forEach((cave, i) => {
      const color = C.crystalColors[i % C.crystalColors.length];
      const crystal = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.7,
        roughness: 0.25,
        flatShading: true,
      });
      const group = new THREE.Group();
      group.position.set(cave.x, cave.floor, cave.z);
      group.rotation.y = Math.atan2(cave.dirX, cave.dirZ); // local +Z leads into the cave

      const shell = new THREE.Mesh(createShell(cave, cell, rand), inner);
      const floor = new THREE.Mesh(createFloor(cave, cell), inner);
      const arch = new THREE.Mesh(createArch(cell), rock);
      arch.position.z = ARCH_FRONT;
      shell.castShadow = arch.castShadow = true; // keeps sunlight out
      shell.receiveShadow = floor.receiveShadow = arch.receiveShadow = true;
      group.add(shell, floor, arch);

      addBoulders(group, cave, rock, rand, surfaceAt);
      addCrystals(group, crystal, rand);
      addStalactites(group, cave, rock, rand);
      mergeMeshes(group, rock);
      mergeMeshes(group, crystal);
      group.add(createBeam(color));
      this.group.add(group);
    });
    this.group.add(this.light);
    this.light.visible = caves.length > 0;
  }

  update(player: THREE.Vector3): void {
    let nearest = Infinity;
    this.caves.forEach((cave, i) => {
      const center = cave.toWorld(CENTER, 0);
      const distance = Math.hypot(center.x - player.x, center.z - player.z);
      if (distance >= nearest) return;
      nearest = distance;
      this.light.position.set(center.x, cave.floor + 3.5, center.z);
      this.light.color.set(C.crystalColors[i % C.crystalColors.length]);
    });
  }
}

/** Joins all meshes of one material into a single draw call. */
function mergeMeshes(group: THREE.Group, material: THREE.Material): void {
  const meshes = group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.material === material);
  const parts = meshes.map((mesh) => {
    mesh.updateMatrix();
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    return geometry.applyMatrix4(mesh.matrix);
  });
  const merged = new THREE.Mesh(mergeGeometries(parts), material);
  merged.castShadow = meshes.some((mesh) => mesh.castShadow);
  merged.receiveShadow = meshes.some((mesh) => mesh.receiveShadow);
  group.remove(...meshes);
  group.add(merged);
}

/** Soft column of light above an entrance, visible from far away. */
function createBeam(hex: number): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(1.1, 0.7, C.beamHeight, 12, 1, true);
  geometry.translate(0, ARCH_TOP + C.beamHeight / 2, 0);
  const color = new THREE.Color(hex);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < positions.count; i++) {
    const top = positions.getY(i) > ARCH_TOP + 1;
    colors.push(color.r, color.g, color.b, top ? 0 : C.beamOpacity);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Mesh(geometry, material);
}

/** Rounded cross-section: 1 in the middle, 0 at the wall (|t| = 1) and beyond. */
function dome(t: number): number {
  return t >= 1 ? 0 : Math.pow(1 - Math.pow(t, 2.5), 0.4);
}

function shade(s: number): number {
  return lerp(1, 0.5, smoothstep(s, 0, C.tunnelLength + 4));
}

/** Rows along the cave, denser where the chamber curves. */
function sweepRows(start: number): number[] {
  const rows: number[] = [];
  const chamberStart = CENTER - Math.sqrt(C.chamberRadius ** 2 - C.tunnelHalfWidth ** 2);
  for (let i = 0; i < 6; i++) rows.push(lerp(start, chamberStart, i / 6));
  const from = Math.acos((CENTER - chamberStart) / C.chamberRadius);
  for (let i = 0; i <= 14; i++) rows.push(CENTER - C.chamberRadius * Math.cos(lerp(from, Math.PI, i / 14)));
  return rows;
}

/** Walls and ceiling, facing inwards. */
function createShell(cave: Cave, cell: number, rand: () => number): THREE.BufferGeometry {
  const rows = sweepRows(cell);
  const columns = 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  rows.forEach((s, r) => {
    const halfWidth = cave.halfWidthAt(s);
    for (let c = 0; c <= columns; c++) {
      const angle = (c / columns) * Math.PI;
      const l = halfWidth * Math.cos(angle);
      const edge = c === 0 || c === columns;
      const y = edge ? -0.2 : cave.ceilingAt(s, l * 0.999);
      // Bumps only push outwards, so walls never stick into the walkable space.
      const bump = r === 0 || r === rows.length - 1 ? 0 : rand() * 0.6;
      positions.push(l + Math.cos(angle) * bump, y + (edge ? 0 : Math.sin(angle) * bump), s);
      color.set(C.rock).multiplyScalar(shade(s) * (0.85 + rand() * 0.3));
      colors.push(color.r, color.g, color.b);
    }
  });
  for (let r = 0; r < rows.length - 1; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * (columns + 1) + c;
      const next = a + columns + 1;
      indices.push(a, next, a + 1, a + 1, next, next + 1);
    }
  }
  return toGeometry(positions, colors, indices);
}

function createFloor(cave: Cave, cell: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const color = new THREE.Color();
  const rows = [0, ...sweepRows(cell)];
  rows.forEach((s, r) => {
    const halfWidth = cave.halfWidthAt(s) + (s <= cell ? 0.3 : 0.7);
    color.set(C.ground).multiplyScalar(shade(s));
    positions.push(-halfWidth, 0, s, halfWidth, 0, s);
    colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    if (r === 0) return;
    const a = (r - 1) * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  });
  return toGeometry(positions, colors, indices);
}

function toGeometry(positions: number[], colors: number[], indices: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Slab of rock with the doorway cut out; hides the edges of the hole in the terrain. */
function createArch(cell: number): THREE.BufferGeometry {
  const w = ARCH_HALF_WIDTH;
  const top = ARCH_TOP;
  const shape = new THREE.Shape();
  shape.moveTo(-C.tunnelHalfWidth, -1.5);
  shape.lineTo(-w - 0.2, -1.5);
  shape.lineTo(-w, top * 0.4);
  shape.lineTo(-w + 0.3, top * 0.85);
  shape.lineTo(-w * 0.62, top + 0.35);
  shape.lineTo(-0.4, top + 0.8);
  shape.lineTo(w * 0.55, top + 0.45);
  shape.lineTo(w - 0.4, top * 0.92);
  shape.lineTo(w, top * 0.45);
  shape.lineTo(w + 0.2, -1.5);
  shape.lineTo(C.tunnelHalfWidth, -1.5);
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = Math.cos((i / steps) * Math.PI);
    shape.lineTo(t * C.tunnelHalfWidth, dome(Math.abs(t)) * C.tunnelHeight);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: cell - ARCH_FRONT, bevelEnabled: false });
}

function addBoulders(group: THREE.Group, cave: Cave, rock: THREE.Material, rand: () => number, surfaceAt: HeightFn): void {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const s = -1.6 + i * 0.9;
      const l = side * (ARCH_HALF_WIDTH + 0.3 + rand() * 1.4);
      const p = cave.toWorld(s, l);
      const boulder = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 + rand() * 0.9, 0), rock);
      boulder.position.set(l, Math.min(surfaceAt(p.x, p.z) - cave.floor, ARCH_TOP * 0.8), s);
      boulder.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      boulder.castShadow = boulder.receiveShadow = true;
      group.add(boulder);
    }
  }
  // Rocks set into the arch break up its flat face and outline.
  const count = 11;
  for (let i = 0; i < count; i++) {
    const angle = (i / (count - 1)) * Math.PI;
    const size = 0.75 + rand() * 0.45;
    const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), rock);
    // Far enough out that stones never hang into the doorway.
    const l = Math.cos(angle) * (C.tunnelHalfWidth + size + 0.25);
    const y = Math.sin(angle) * (C.tunnelHeight + size + 0.25);
    stone.position.set(l, y + 0.2, ARCH_FRONT + 0.25);
    stone.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    stone.castShadow = stone.receiveShadow = true;
    group.add(stone);
  }
}

function addCrystals(group: THREE.Group, material: THREE.Material, rand: () => number): void {
  const geometry = new THREE.ConeGeometry(0.22, 1, 5).translate(0, 0.45, 0);
  const cluster = (s: number, l: number, scale: number) => {
    for (let i = 0; i < 4; i++) {
      const crystal = new THREE.Mesh(geometry, material);
      crystal.position.set(l + (rand() - 0.5) * 0.7 * scale, 0, s + (rand() - 0.5) * 0.7 * scale);
      crystal.rotation.set((rand() - 0.5) * 0.9, rand() * 6, (rand() - 0.5) * 0.9);
      crystal.scale.setScalar(scale * (0.6 + rand() * 0.9));
      group.add(crystal);
    }
  };
  // Small glowing hints outside, larger clusters around the chamber wall.
  cluster(-1.9, -C.tunnelHalfWidth - 0.7, 0.8);
  cluster(-1.9, C.tunnelHalfWidth + 0.7, 0.8);
  const clusters = 7;
  for (let i = 0; i < clusters; i++) {
    const angle = lerp(-2.3, 2.3, i / (clusters - 1)) + (rand() - 0.5) * 0.3;
    const r = C.chamberRadius - 0.6;
    cluster(CENTER + Math.cos(angle) * r, Math.sin(angle) * r, 1.3);
  }
}

function addStalactites(group: THREE.Group, cave: Cave, rock: THREE.Material, rand: () => number): void {
  for (let i = 0; i < 12; i++) {
    const angle = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * C.chamberRadius * 0.75;
    const s = CENTER + Math.cos(angle) * r;
    const l = Math.sin(angle) * r;
    const length = 0.7 + rand() * 1.2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15 + rand() * 0.2, length, 6).rotateX(Math.PI), rock);
    cone.position.set(l, cave.ceilingAt(s, l) + 0.4 - length / 2, s);
    group.add(cone);
  }
}
