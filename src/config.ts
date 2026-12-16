export const TITLE = 'Day Residue';
export const AUTHOR = 'ZHOU';

/** World units are metres. Levels are laid out on a square grid of CELL metres. */
export const CELL = 2;
export const WALL_H = 2.7;
export const EYE_H = 1.6;
export const PLAYER_R = 0.3;
export const WALK_SPEED = 2.0;
export const RUN_SPEED = 3.8;

/** Pinned to the installed @mediapipe/tasks-vision version. Only fetched in webcam mode. */
export const MEDIAPIPE_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
export const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** `?debug` shows the sensor panel, enables segment jumping, and keeps playing without pointer lock. */
export const DEBUG = new URLSearchParams(location.search).has('debug');
