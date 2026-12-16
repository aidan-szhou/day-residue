import { Vector3 } from 'three';
import type { Group, Mesh, Object3D } from 'three';
import { bearModel } from '../chaser/Bear';
import type { Pose } from '../core/Player';
import { GridLevel } from '../world/GridLevel';
import { basket, bed, box, chair, desk, door, exitSign, lamp, lambert, notice, texLambert, WallClock } from '../world/props';
import type { Lamp, TextSign } from '../world/props';
import { carpetTexture } from '../world/textures';

/** Something from the waking day the dream will later borrow. */
export interface DayObject {
  key: string;
  focus: Vector3;
  caption: string;
}

export interface DormRoom {
  level: GridLevel;
  lamp: Lamp;
  clock: WallClock;
  notice: TextSign;
  /** Only in the false-awakening version: someone still in the bed. */
  lump: Mesh | null;
  spawn: Vector3;
  spawnYaw: number;
  stand: Vector3;
  standYaw: number;
  bedCenter: Vector3;
  doorPos: Vector3 | null;
  bedPose: Pose;
  objects: DayObject[];
}

// 6 x 6 m room; the door is in the bottom wall.
const ROWS = ['#####', '#...#', '#.L.#', '#...#', '##D##'];

/**
 * The player's dorm room. `wrong` builds the false-awakening copy:
 * mirrored, no door, lamp dark, basket moved, the notice slightly off.
 */
export function buildDormRoom(root: Group, wrong: boolean): DormRoom {
  const level = new GridLevel({
    rows: ROWS,
    mirror: wrong,
    floorMat: texLambert('carpet', carpetTexture()),
    // 3 a.m.: the ceiling light is off and only the desk lamp is on. The false wake has it back on.
    lightIntensity: wrong ? 2.2 : 0.5,
    panelColor: wrong ? undefined : 0x3b3b3b,
    lightColor: 0xfff0d8,
    maxLights: 1,
  });
  root.add(level.group);

  const add = <T extends Object3D>(o: T, x: number, y: number, z: number, ry = 0, solid = false): T => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    level.group.add(o);
    if (solid) level.addCollider(o, 0.02);
    return o;
  };

  add(bed(), 2.5, 0, 3.05, 0, true);
  add(desk(), 7.62, 0, 3.2, 0, true);
  add(chair(), 6.95, 0, 3.2, Math.PI / 2, true);
  const lmp = lamp(!wrong);
  add(lmp.group, 7.7, 0.76, 2.75);
  const clock = new WallClock(0.2);
  add(clock.group, 5, 2.0, 2.03);
  add(box(1.8, 0.012, 1.3, lambert(0x8a6f5a)), 5, 0.006, 5.3);
  if (wrong) add(basket(), 5, 0, 5.3, 0, true);
  else add(basket(), 7.2, 0, 7.1, 0, true);
  const ex = exitSign('none');
  add(ex.group, 5, 2.35, 7.94, Math.PI);
  if (!wrong) add(door('312'), 5, 0, 7.97, Math.PI);
  const ntc = notice(
    0.42,
    0.56,
    wrong
      ? ['QUIET HOURS', '11 PM – 11 PM', '', 'Residents are', 'reminded to', 'stay asleep.']
      : ['QUIET HOURS', '11 PM – 8 AM', '', 'Residents are', 'reminded to', 'rest.'],
  );
  add(ntc.group, 7.985, 1.45, 6.0, -Math.PI / 2);
  // The bookstore bear: on the desk tonight; at the foot of the bed in the false awakening.
  const souvenir = bearModel('day').group;
  souvenir.scale.setScalar(0.3);
  if (wrong) add(souvenir, 2.5, 0, 4.4, 0);
  else add(souvenir, 7.65, 0.76, 3.5, -Math.PI / 2);
  // (The false awakening used to put someone in the bed; the player now lies back down in it.)
  const body: Mesh | null = null;
  level.group.updateMatrixWorld(true);

  const W = (x: number, y: number, z: number) => level.toWorld(new Vector3(x, y, z));
  const yaw = (a: number) => (wrong ? -a : a);

  return {
    level,
    lamp: lmp,
    clock,
    notice: ntc,
    lump: body,
    spawn: W(5, 0, 6.6),
    spawnYaw: 0,
    stand: W(3.75, 0, 3.6),
    standYaw: yaw(Math.atan2(-1.25, -1.9)),
    bedCenter: W(2.5, 0.5, 3.05),
    doorPos: wrong ? null : W(5, 1.0, 7.9),
    // On your back, head at the wall, eyes on the ceiling, turned a little toward the room.
    bedPose: { pos: W(2.5, 0.75, 2.55), yaw: yaw(Math.PI + 0.55), pitch: 1.05, roll: 0 },
    objects: [
      { key: 'lamp', focus: W(7.7, 1.0, 2.75), caption: 'my desk lamp.' },
      { key: 'clock', focus: W(5, 2.0, 2.05), caption: '3:12 a.m. still awake.' },
      { key: 'basket', focus: W(7.2, 0.35, 7.1), caption: 'laundry I keep meaning to do.' },
      { key: 'exit', focus: W(5, 2.35, 7.94), caption: 'the exit sign. it hums all night.' },
      { key: 'bear', focus: W(7.65, 0.95, 3.5), caption: 'a bear from the bookstore. it was supposed to be a gift.' },
    ],
  };
}
