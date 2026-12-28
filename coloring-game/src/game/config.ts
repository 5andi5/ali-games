/** Central tuning knobs. */
export const CONFIG = {
  ink: 0x2b2545, // outlines, pupils, whiskers
  blank: 0xffffff, // color of an uncolored cat
  outlineWidth: 0.022,
  maxUndo: 30,
  brushes: [
    { label: 'Tieva ota', radius: 0.06 },
    { label: 'Vidēja ota', radius: 0.13 },
    { label: 'Resna ota', radius: 0.26 },
  ],
  defaultBrush: 1,
  camera: {
    fov: 32,
    minPitch: -0.15,
    maxPitch: 1.35,
    startPitch: 0.16,
    minZoom: 0.4, // closest, as a fraction of the fitted distance
    maxZoom: 1.3,
    dragSpeed: 0.008,
    turnStep: Math.PI / 4,
    sharpness: 9,
  },
  tapDistance: 8, // px a pointer may move and still count as a tap
  colors: [
    { name: 'Sarkana', hex: 0xe5383b },
    { name: 'Oranža', hex: 0xff8c2e },
    { name: 'Dzeltena', hex: 0xffd23f },
    { name: 'Laima zaļa', hex: 0xa4d63c },
    { name: 'Zaļa', hex: 0x2f9e55 },
    { name: 'Tirkīza', hex: 0x3cc8c0 },
    { name: 'Gaiši zila', hex: 0x74c0fc },
    { name: 'Zila', hex: 0x2f62d9 },
    { name: 'Violeta', hex: 0x8a4fdb },
    { name: 'Rozā', hex: 0xff8fc0 },
    { name: 'Avenes', hex: 0xd6246e },
    { name: 'Persiku', hex: 0xffc9a3 },
    { name: 'Smilšu', hex: 0xd9b382 },
    { name: 'Brūna', hex: 0x8b5a33 },
    { name: 'Gaiši pelēka', hex: 0xc4c7d0 },
    { name: 'Tumši pelēka', hex: 0x6c7080 },
    { name: 'Melna', hex: 0x26242e },
    { name: 'Balta', hex: 0xffffff },
  ],
  defaultColor: 1,
} as const;
