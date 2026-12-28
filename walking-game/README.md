# Walking Game

A ginger cat you can run around a procedurally generated island (hills, lake, trees) full of mice that
wander about and flee when the cat gets close. Mountains and forests have caves to walk into,
marked by beams of light. The cat can lie down and purr.

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move (relative to camera) |
| Shift | Sprint |
| Space | Jump |
| C / on-screen button | Lie down and purr / get up |
| Mouse drag | Rotate camera |
| Touch: left half | Virtual joystick |
| Touch: right half | Drag to look, tap to jump |

```sh
npm run dev -w walking-game      # from the repo root (or `npm run dev` inside this folder)
```

In dev mode `scene`, `player`, `mice`, `terrain`, `rig` and `THREE` are exposed on `window` for console debugging.

## Layout

```
index.html              page shell + HUD
src/main.ts             renderer, scene, lights, game loop
src/game/config.ts      tuning knobs (world seed/size, player speed, camera…)
src/game/terrain.ts     noise heightmap terrain (heightAt/surfaceAt/normalAt) + instanced trees
src/game/player.ts      cat movement, gravity, jumping, ground collision
src/game/cat.ts         cat model and its run/jump/idle animation
src/game/mice.ts        instanced mice: wandering, fleeing, avoiding water
src/game/caves.ts       cave placement, terrain cut-outs, wall collision and scenery
src/game/purr.ts        synthesized purring sound
src/game/math.ts        small shared math helpers
src/game/cameraRig.ts   third-person follow camera
src/game/input.ts       keyboard / mouse / touch input
public/                 static assets copied as-is (models, textures, audio)
```
