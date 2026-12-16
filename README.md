# Day Residue

CTCS 505 final project (Fall 2026): a first-person dream built with three.js.
A prologue, two dream levels and an epilogue. Each dream rule is kept consistent, and the
rules stack as you go. A souvenir bear from the bookstore, in a USC sweater, sits on your desk
in the prologue and chases you through the changing rooms: finish the task before it catches you. If it does, the phase restarts, and the bear
gets 10% slower each time (down to 60%).

| Part | Phase | What goes wrong | Task |
|---|---|---|---|
| Prologue | Sleep | nothing yet | notice the room (the bear is on the desk), lie down, close your eyes |
| Level 1 | A · Fog maze | whatever you look at turns to fog | read the EXIT signs out of the corner of your eye |
| Level 1 | B · Long hall | left/right reverse; pushing makes the exit recede | stop pushing, or walk backwards, and the door comes to you |
| Level 2 | Changing rooms | unseen rooms change; text you stare at scrambles | take your lamp, then find the door that appears behind you, with the bear after you |
| Epilogue | Wake | false awakening in a mirrored room; the lamp is on | turn off the lamp, lie down, close your eyes |

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173. `npm run build` writes a static site to `dist/`.

## Controls

W A S D move · mouse or arrow keys look · Shift run · E interact · hold Space to close your eyes · Esc pause.
With a webcam, closing your real eyes and blinking work too; Space always works as a fallback.

## Debug

- `?debug` shows sensor readings (face, blink score, gaze, zone) and segment state. Backquote hides it.
- In debug mode, number keys 0–4 jump to a segment and N finishes the current one.
- `?debug&seg=2` skips the menus and starts in a segment (no sound, since audio needs a click).

## Layout

- `src/core` game loop, segment transitions, player, input remapping
- `src/senses` webcam (MediaPipe Face Landmarker), five-dot gaze calibration, keyboard fallback
- `src/fx/PostFX.ts` the full-screen "dream lens" shader (gaze blur and fog, lure, eyelids, fades)
- `src/world` grid levels, maze generator, placeholder textures and furniture
- `src/segments` the five segments
- `src/chaser/Bear.ts` the bear: model (day and dream versions), grid chase, footsteps and heartbeat

The webcam video is processed in the browser only. The face model and its runtime are loaded from
Google's model storage and jsDelivr only when the player chooses webcam mode.
