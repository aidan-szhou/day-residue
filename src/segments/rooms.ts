import { Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import { basket, bed, box, chair, desk, lambert, MARKER, notice, sofa, table, TextSign, WallClock, washer } from '../world/props';

/**
 * Interchangeable room interiors for the Recognition segment.
 * Local frame: 6 x 6 m, centred on the origin, the doorway at z = +3, and side doors
 * in the middle of both side walls (x = ±3, z from -1 to 1) that must stay clear.
 * Placeholders for real places from the waking day (photos go here in M4).
 */
export interface RoomContent {
  name: string;
  group: Group;
  texts: TextSign[];
  clocks: WallClock[];
  solids: Object3D[];
  /** Where the lamp sits if the dream puts it in this room. */
  lampSpot: Vector3 | null;
}

function room(name: string): RoomContent {
  return { name, group: new Group(), texts: [], clocks: [], solids: [], lampSpot: null };
}

function put<T extends Object3D>(rc: RoomContent, o: T, x: number, y: number, z: number, ry = 0, solid = false): T {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  rc.group.add(o);
  if (solid) rc.solids.push(o);
  return o;
}

function clock(rc: RoomContent, x: number, y: number, z: number, ry: number, h: number, m: number) {
  const c = new WallClock(0.2);
  c.setTime(h, m);
  put(rc, c.group, x, y, z, ry);
  rc.clocks.push(c);
}

function text(rc: RoomContent, s: TextSign, x: number, y: number, z: number, ry: number) {
  put(rc, s.group, x, y, z, ry);
  rc.texts.push(s);
}

const FAR = -2.96;
const RIGHT = 2.96;
const LEFT = -2.96;
const FACE_LEFT = -Math.PI / 2; // on the right wall, facing into the room
const FACE_RIGHT = Math.PI / 2; // on the left wall, facing into the room

function classroom() {
  const rc = room('classroom');
  text(rc, new TextSign(2.4, 1.1, ['CTCS 505', 'the dream-work:', 'condensation,', 'displacement'], MARKER, 300), 0, 1.45, FAR, 0);
  put(rc, box(2.5, 1.2, 0.03, lambert(0x8d9096)), 0, 1.45, FAR - 0.02);
  put(rc, desk(), 0, 0, -1.9, Math.PI / 2, true);
  for (const x of [-1.7, 0, 1.7]) {
    for (const z of [-0.3, 1.2]) {
      put(rc, table(0.6, 0.45, 0.72, 0xb4a58c), x, 0, z, 0, true);
      put(rc, chair(), x, 0, z + 0.42, Math.PI);
    }
  }
  clock(rc, 2.0, 2.25, FAR, 0, 9, 5);
  rc.lampSpot = new Vector3(0.35, 0.76, -1.9);
  return rc;
}

function laundry() {
  const rc = room('laundry');
  for (const x of [-1.95, -0.65, 0.65, 1.95]) put(rc, washer(), x, 0, -2.6, 0, true);
  put(rc, table(1.6, 0.8, 0.9, 0xc9c3b6), 0, 0, 0.3, 0, true);
  put(rc, basket(), 0.4, 0.92, 0.3);
  text(rc, notice(0.5, 0.62, ['LAUNDRY', '', 'Please remove', 'your clothes', 'promptly.']), -1.3, 1.6, FAR, 0);
  clock(rc, LEFT, 2.1, -1.4, FACE_RIGHT, 1, 50);
  rc.lampSpot = new Vector3(0.65, 0.86, -2.6);
  return rc;
}

function lounge() {
  const rc = room('lounge');
  put(rc, sofa(), 0, 0, -2.5, 0, true);
  put(rc, table(1.1, 0.6, 0.42, 0x6b5a48), 0, 0, -1.2, 0, true);
  const tv = new Group();
  tv.add(box(1.1, 0.66, 0.06, lambert(0x151619)));
  const screen = new TextSign(1.0, 0.56, ['NO SIGNAL'], { bg: '#0d1a2a', fg: '#cfe3ff', font: 'bold {s}px Helvetica, Arial, sans-serif', unlit: true }, 300);
  screen.group.position.z = 0.032;
  tv.add(screen.group);
  put(rc, tv, LEFT + 0.02, 1.35, -1.9, FACE_RIGHT);
  rc.texts.push(screen);
  clock(rc, RIGHT, 2.0, -1.6, FACE_LEFT, 4, 40);
  rc.lampSpot = new Vector3(0.3, 0.44, -1.2);
  return rc;
}

function waiting() {
  const rc = room('waiting');
  put(rc, chair(), 0, 0, -2.1, Math.PI, true);
  for (const x of [-1.9, -1.1, 1.1, 1.9]) put(rc, chair(), x, 0, 0.6, Math.PI, true);
  text(rc, notice(1.0, 0.7, ['PLEASE WAIT', 'TO BE CALLED', '', 'NOW SERVING', '312']), 0, 1.6, FAR, 0);
  clock(rc, 1.9, 2.15, FAR, 0, 11, 59);
  rc.lampSpot = new Vector3(0, 0.47, -2.1);
  return rc;
}

/** Your own room, but the lamp is missing. */
function dormCopy() {
  const rc = room('dorm');
  put(rc, bed(), -2.45, 0, -2.0, 0, true);
  put(rc, desk(), 2.62, 0, -1.8, 0, true);
  put(rc, chair(), 1.95, 0, -1.8, Math.PI / 2);
  put(rc, basket(), 2.2, 0, 1.6, 0, true);
  clock(rc, 0, 2.0, FAR, 0, 3, 12);
  text(rc, notice(0.42, 0.56, ['QUIET HOURS', '11 PM – 8 AM', '', 'Residents are', 'reminded to', 'rest.']), -1.0, 1.5, FAR, 0);
  return rc;
}

export const ROOMS: Array<{ build: () => RoomContent; lamp: boolean }> = [
  { build: classroom, lamp: true },
  { build: laundry, lamp: true },
  { build: lounge, lamp: true },
  { build: waiting, lamp: true },
  { build: dormCopy, lamp: false },
];
