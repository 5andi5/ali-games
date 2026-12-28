# Coloring Game

A 3D coloring book: pick one of six cats from their portraits, then color it from every side.

| Input | Action |
| --- | --- |
| Tap / click with "Aizpildīt" | Fill the area between printed lines |
| Drag on the cat with "Ota" | Paint freely (three brush sizes) |
| Drag beside the cat, right mouse button, two fingers, ← → or the round buttons | Turn the cat |
| Mouse wheel / pinch | Zoom |
| Ctrl/Cmd+Z or "Atsaukt" | Undo |

White is the eraser. Coloring is kept (and shown on the portraits) until the page is closed.

```sh
npm run dev -w coloring-game      # from the repo root (or `npm run dev` inside this folder)
```

The dev server uses http://localhost:5180/, so it can run next to the other games.

In dev mode `scene`, `camera`, `orbit`, `painter`, `cats` and `THREE` are exposed on `window`.

## Layout

```
index.html              page shell: picker, canvas, crayon tray
src/main.ts             renderer, picker and studio screens, loop
src/game/config.ts      tuning knobs (colors, brushes, camera…)
src/game/cats.ts        the six cats: anatomy, accessories and printed patterns
src/game/surfaces.ts    parametric shapes (ball, tube, ear, ring, lathe)
src/game/part.ts        one paintable shape: texture, printed lines, fill and brush
src/game/cat.ts         a cat made of parts, with undo history
src/game/painter.ts     pointer gestures → fill, brush, turn, zoom
src/game/orbit.ts       camera around the cat
```

To add a cat, append an entry to `CATS` in `cats.ts`. Each part is a function of `(u, v)`; its optional
pattern maps a point to an area number, and lines are printed where areas meet.
