/** Central tuning knobs. Tweak these first when starting a new game from the template. */
export const CONFIG = {
  world: {
    seed: 1337,
    size: 400, // world width/depth in units
    segments: 256, // terrain grid resolution
    waterLevel: 0,
    treeCount: 600,
  },
  player: {
    size: 1.5, // collision height
    radius: 0.6, // distance kept from cave walls
    swimDepth: 0.75, // how deep the feet sink below the water surface
    maxSpeed: 14,
    sprintMultiplier: 1.8,
    acceleration: 60,
    friction: 10,
    jumpVelocity: 13,
    gravity: 35,
    turnSpeed: 10,
  },
  cat: {
    fur: 0xe8833a,
    stripe: 0xb85d1f,
    white: 0xfff4e6,
    pink: 0xf0a0a8,
    eyes: 0x9bd14b,
    strideRate: 1.1, // leg swing phase (radians) per unit travelled
    legSwing: 0.8,
  },
  purr: {
    volume: 0.5,
    pulsesPerSecond: 25,
    breathSeconds: 2.8,
    cutoffHz: 420,
  },
  caves: {
    mountainCount: 12,
    forestCount: 8, // caves under wooded mounds on gentle ground
    forestTrees: 26, // extra trees around each forest cave
    forestMinSpawnDistance: 28,
    spacing: 42, // minimum distance between cave middles, so they never overlap
    minSpawnDistance: 40,
    maxFloor: 20, // highest entrance above water
    tunnelLength: 9,
    tunnelHalfWidth: 2.6,
    tunnelHeight: 4,
    chamberRadius: 8,
    chamberHeight: 7,
    yardLength: 5, // level ground in front of the entrance
    yardBlend: 8,
    rock: 0x7d7468,
    ground: 0x6b5d4a,
    crystalColors: [0x5fd8ff, 0xc58bff, 0x7dffb0, 0xffb45f],
    lightIntensity: 45,
    beamHeight: 45, // light beam marking each entrance
    beamOpacity: 0.6,
  },
  mice: {
    count: 300,
    size: 0.85,
    furColors: [0x9a9a9f, 0x75757c, 0xa58468, 0xd9d2c8],
    wanderSpeed: 3,
    fleeSpeed: 12.5, // a bit slower than the cat's walk, so it can catch up
    acceleration: 45,
    turnSpeed: 12,
    fleeRadius: 14, // mice notice the cat at this distance...
    calmRadius: 24, // ...and stop running at this one
    zigzag: 0.45, // radians
    restChance: 0.4,
    lookAhead: 3,
    shoreMargin: 0.35, // minimum height above water
    edgeMargin: 5,
    strideRate: 2.2,
    hopHeight: 0.22,
  },
  camera: {
    caveHeight: 1.9, // highest camera position above the cat inside caves
    minDistance: 2, // when squeezed by cave walls
    fov: 60,
    distance: 12,
    minPitch: -0.2,
    maxPitch: 1.2,
    initialPitch: 0.2,
    lookSensitivity: 0.005,
    followSharpness: 8,
  },
  colors: {
    sky: 0x9fc9e8,
    water: 0x2f7fb8,
  },
} as const;
