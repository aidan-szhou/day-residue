import { Color, FogExp2, Group, Vector3 } from 'three';
import type { Object3D } from 'three';
import { Chaser } from '../chaser/Bear';
import type { Pose } from '../core/Player';
import { CELL } from '../config';
import { pick, rng, smoothstep } from '../util/math';
import { GridLevel } from '../world/GridLevel';
import type { Rect } from '../world/GridLevel';
import { box, door, exitSign, glow, lamp, notice, WallClock } from '../world/props';
import type { Lamp, TextSign } from '../world/props';
import { ROOMS } from './rooms';
import type { RoomContent } from './rooms';
import { disposeTree, Segment } from './Segment';

// A hub with four rooms off it (N, E, S, W), and a ring corridor joining the rooms' side doors.
const ROWS = [
  '#################',
  '#######...#######',
  '##L.....L.....L##',
  '##.####...####.##',
  '##.#####.#####.##',
  '##.#####.#####.##',
  '##.#####.#####.##',
  '#...###...###...#',
  '#.L.....L.....L.#',
  '#...###...###...#',
  '##.#####.#####.##',
  '##.#####.#####.##',
  '##.#####.#####.##',
  '##.####...####.##',
  '##L.....L.....L##',
  '#######...#######',
  '#################',
];


const ROOM_DEFS = [
  { name: 'N', c0: 7, r0: 1, rot: 0, variant: 0 },
  { name: 'E', c0: 13, r0: 7, rot: -Math.PI / 2, variant: 1 },
  { name: 'S', c0: 7, r0: 13, rot: Math.PI, variant: 2 },
  { name: 'W', c0: 1, r0: 7, rot: Math.PI / 2, variant: 3 },
];

interface Room {
  name: string;
  holder: Group;
  rect: Rect;
  samples: Vector3[];
  content: RoomContent | null;
  variant: number;
  /** Seconds since any part of the room was last visible. */
  unseen: number;
}

interface Reveal {
  t: number;
  pose: Pose;
  from: Vector3;
  to: Vector3;
  shown: boolean;
  back: boolean;
  beat: number;
}

interface Face {
  pos: Vector3;
  n: Vector3;
}

/**
 * 3 · Recognition. A room you can't see may be a different room when you look
 * back; a blink changes all of them. Text and clocks you look straight at
 * won't hold still. Your desk lamp is in here somewhere, and only stays put
 * while you keep it in view. Take it, and the way out appears where you
 * aren't looking (or right in front of you, if you close your eyes).
 */
export class S3Recognition extends Segment {
  readonly title = 'Recognition';
  private level!: GridLevel;
  private readonly rooms: Room[] = [];
  private lamp!: Lamp;
  private lampRoom: Room | null = null;
  private lampLocked = false;
  private taken = false;
  private readonly faces: Face[] = [];
  private readonly hubTexts: TextSign[] = [];
  private hubClock!: WallClock;
  private doorPos: Vector3 | null = null;
  private checkT = 0;
  private rerolls = 0;
  private bear!: Chaser;
  private reveal: Reveal | null = null;
  private seenLamp = false;
  private runHintUntil = 0;
  private readonly r = rng(3112);
  private readonly _p = new Vector3();
  private readonly _q = new Vector3();
  private readonly _f = new Vector3();

  build() {
    const g = this.g;
    this.level = new GridLevel({ rows: ROWS, lightIntensity: 3.2, maxLights: 9, lightColor: 0xfff1de });
    this.root.add(this.level.group);
    g.player.blocked = this.level.blocked;

    for (const d of ROOM_DEFS) {
      const holder = new Group();
      holder.position.set((d.c0 + 1.5) * CELL, 0, (d.r0 + 1.5) * CELL);
      holder.rotation.y = d.rot;
      this.root.add(holder);
      const samples: Vector3[] = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) samples.push(new Vector3((d.c0 + i + 0.5) * CELL, 1.2, (d.r0 + j + 0.5) * CELL));
      const room: Room = {
        name: d.name,
        holder,
        rect: { minX: d.c0 * CELL, maxX: (d.c0 + 3) * CELL, minZ: d.r0 * CELL, maxZ: (d.r0 + 3) * CELL },
        samples,
        content: null,
        variant: -1,
        unseen: 0,
      };
      this.rooms.push(room);
      this.fill(room, d.variant);
    }
    this.lamp = lamp(true);
    this.placeLamp(this.rooms[3]);

    // Wall faces in the hub's corners: candidates for where the way out appears.
    for (const [i, j] of [[7, 7], [9, 7], [7, 9], [9, 9]]) {
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!this.level.solid(i + di, j + dj)) continue;
        const c = this.level.center(i, j);
        this.faces.push({ pos: new Vector3(c.x + (di * CELL) / 2, 0, c.z + (dj * CELL) / 2), n: new Vector3(-di, 0, -dj) });
      }
    }
    const clockFace = this.faces.shift() as Face;
    this.hubClock = new WallClock(0.2);
    this.hubClock.group.position.copy(clockFace.pos).addScaledVector(clockFace.n, 0.03).setY(2.0);
    this.hubClock.group.rotation.y = Math.atan2(clockFace.n.x, clockFace.n.z);
    this.root.add(this.hubClock.group);
    const boardFace = this.faces.pop() as Face;
    const board = notice(0.6, 0.75, ['LOST & FOUND', '', 'one desk lamp,', 'brass, warm light.', '', 'if found, keep', 'it in sight.']);
    board.group.position.copy(boardFace.pos).addScaledVector(boardFace.n, 0.02).setY(1.5);
    board.group.rotation.y = Math.atan2(boardFace.n.x, boardFace.n.z);
    // The board is the guide: it never scrambles, and you start right in front of it.
    this.root.add(board.group);

    const start = boardFace.pos.clone().addScaledVector(boardFace.n, 1.8);
    g.player.teleport(start.x, start.z, Math.atan2(boardFace.n.x, boardFace.n.z));
    this.bear = new Chaser(g, this.root);
    g.scene.fog = new FogExp2(0x24221f, 0.06);
    g.scene.background = new Color(0x24221f);
    g.hemi.intensity = 0.5;
    // No gaze blur for the first seconds, so the Lost & Found board reads clearly.
    Object.assign(g.fx.p, { gazeBlur: 0, gazeFog: 0, haze: 0.06, warp: 0.5, vignette: 0.45, grain: 0.05 });
    g.fx.p.fogColor.set(0x2a2826);
    g.audio.setHum(0.4);
    g.audio.setRoom(0.5);
  }

  update(dt: number) {
    const g = this.g;
    this.retryWhisper('not yet.');
    if (!this.retries && this.t > 1.5 && this.once('intro')) g.ui.whisper("these rooms aren't where I left them.", 4.5);

    if (this.reveal) {
      this.tickReveal(dt);
      return;
    }

    if (this.t > 3 && !this.taken && this.once('objective')) g.ui.objective('find your desk lamp');
    if (this.t > 8 && this.once('blur')) Object.assign(g.fx.p, { gazeBlur: 0.2, gazeFog: 0.1 });
    if (this.runHintUntil > 0 && this.t > this.runHintUntil && this.taken) {
      this.runHintUntil = 0;
      g.ui.prompt(null);
    }
    // In the same room as you it has to squeeze between the furniture.
    const sameRoom = this.rooms.some((rm) => this.inside(rm.rect, 0) && this.contains(rm.rect, this.bear.pos));
    if (this.bear.chaseGrid(dt, this.level, (sameRoom ? 1.1 : 1.5) * this.bearFactor) < 0.6) {
      g.retry();
      return;
    }
    if (this.t > 160 && this.once('lock')) this.lampLocked = true;

    for (const room of this.rooms) room.unseen = this.roomSeen(room) ? 0 : room.unseen + dt;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = 1.0;
      if (this.t > 3) for (const room of this.rooms) if (room.unseen > 2.5 && this.r() < 0.3) this.reroll(room);
    }
    // A blink is a jump cut: every room you weren't looking at changes at once.
    // (Rooms in view survive it, so natural webcam blinks don't snatch the lamp away.)
    if (g.senses.reopened) for (const room of this.rooms) if (room.unseen > 0) this.reroll(room);

    const here = this.rooms.find((rm) => this.inside(rm.rect, 0));
    if (here?.content?.name === 'dorm' && !this.taken && this.once('dorm')) g.ui.whisper('my room? the lamp is gone.', 4);

    this.scramble(dt);

    if (!this.taken) {
      if (!this.seenLamp && this.lampRoom) {
        const lp = this.lamp.group.getWorldPosition(this._p);
        if (lp.distanceTo(g.camera.position) < 8 && this.visible(lp)) this.seenLamp = true;
      }
      if (this.t > 45 && !this.seenLamp && this.once('warm')) g.ui.whisper('warm light. look for the warm light.', 4.5);
      this.tryTake();
    } else if (this.doorPos) {
      const p = g.player.pos;
      if (Math.hypot(p.x - this.doorPos.x, p.z - this.doorPos.z) < 1.2) this.complete();
    }
  }

  debug() {
    const rooms = this.rooms.map((r) => `${r.name}:${r.content?.name ?? '-'} ${r.unseen.toFixed(1)}`).join('  ');
    return `${rooms}\nlamp ${this.taken ? 'taken' : (this.lampRoom?.name ?? '-')}  door ${this.doorPos ? 'placed' : '-'}  rerolls ${this.rerolls}  bear ${this.bear.active ? this.bear.distance.toFixed(1) + ' m' : '-'}  catches ${this.retries}${this.reveal ? '  (reveal)' : ''}`;
  }

  // ------------------------------------------------------------ rooms

  private inside(rect: Rect, pad: number) {
    const p = this.g.player.pos;
    return p.x > rect.minX - pad && p.x < rect.maxX + pad && p.z > rect.minZ - pad && p.z < rect.maxZ + pad;
  }

  private contains(rect: Rect, p: Vector3) {
    return p.x > rect.minX && p.x < rect.maxX && p.z > rect.minZ && p.z < rect.maxZ;
  }

  private spawnBear() {
    const p = this.g.player.pos;
    const far = [...this.rooms].sort(
      (a, b) => b.holder.position.distanceTo(p) - a.holder.position.distanceTo(p),
    )[0];
    // Local +z points out through the room's doorway.
    const out = new Vector3(Math.sin(far.holder.rotation.y), 0, Math.cos(far.holder.rotation.y));
    const at = far.holder.position.clone().addScaledVector(out, 2.4);
    this.bear.spawn(at.x, at.z);
    this.bear.model.group.rotation.y = Math.atan2(out.x, out.z);

    // Every time (including after a catch): cut to the bear, push in, cut back.
    const head = 1.8;
    const yaw = Math.atan2(out.x, out.z);
    this.reveal = {
      t: 0,
      pose: { pos: at.clone().addScaledVector(out, 3.5).setY(1.7), yaw, pitch: 0.03, roll: 0 },
      from: at.clone().addScaledVector(out, 3.5).setY(1.7),
      to: at.clone().addScaledVector(out, 1.8).setY(head - 0.1),
      shown: false,
      back: false,
      beat: 0,
    };
    this.g.input.moveEnabled = false;
    this.g.input.lookEnabled = false;
    this.g.ui.prompt(null);
  }

  private tickReveal(dt: number) {
    const g = this.g;
    const it = this.reveal as Reveal;
    it.t += dt;
    this.bear.idle(dt);
    if (it.t < 0.35) {
      g.fx.fade = it.t / 0.35;
      return;
    }
    if (!it.shown) {
      it.shown = true;
      g.player.setPose(it.pose, true);
      g.audio.reveal();
    }
    if (it.t < 2.6) {
      it.pose.pos.lerpVectors(it.from, it.to, smoothstep(0.35, 2.6, it.t));
      g.fx.fade = 1 - smoothstep(0.35, 0.7, it.t);
      it.beat -= dt;
      if (it.beat <= 0) {
        it.beat = 0.55;
        g.audio.heartbeat(0.8);
      }
      return;
    }
    if (it.t < 2.95) {
      g.fx.fade = (it.t - 2.6) / 0.35;
      return;
    }
    if (!it.back) {
      it.back = true;
      g.player.setPose(null, true);
    }
    g.fx.fade = 1 - smoothstep(2.95, 3.4, it.t);
    if (it.t < 3.4) return;
    g.fx.fade = 0;
    g.input.moveEnabled = true;
    g.input.lookEnabled = true;
    this.reveal = null;
    g.ui.whisper("it's here. run.", 3.5);
    g.ui.prompt('hold shift to run');
    this.runHintUntil = this.t + 4;
  }

  private visible(p: Vector3) {
    const cam = this.g.camera.position;
    return this.g.inView(p, 0.05) && this.level.los(cam.x, cam.z, p.x, p.z);
  }

  private roomSeen(room: Room) {
    if (this.inside(room.rect, 0.8)) return true;
    if (room.samples.some((s) => this.visible(s))) return true;
    return !this.taken && this.lampRoom === room && this.visible(this.lamp.group.getWorldPosition(this._p));
  }

  private fill(room: Room, variant: number) {
    if (room.content) {
      if (this.lamp && this.lamp.group.parent === room.content.group) room.content.group.remove(this.lamp.group);
      room.holder.remove(room.content.group);
      disposeTree(room.content.group);
      this.level.removeColliders(room.name);
    }
    const rc = ROOMS[variant].build();
    room.content = rc;
    room.variant = variant;
    room.holder.add(rc.group);
    for (const s of rc.solids) this.level.addCollider(s, 0.03, room.name);
  }

  private placeLamp(room: Room) {
    const rc = room.content;
    if (!rc?.lampSpot) return;
    rc.group.add(this.lamp.group);
    this.lamp.group.position.copy(rc.lampSpot);
    this.lampRoom = room;
  }

  /** Swap a room's interior. Never the room you're in. */
  private reroll(room: Room) {
    if (this.inside(room.rect, 0.8)) return;
    const hadLamp = !this.taken && this.lampRoom === room;
    const others = this.rooms.filter((o) => o !== room && !this.inside(o.rect, 0.8) && o.unseen > 0.3 && o.content?.lampSpot);
    const move = hadLamp && !this.lampLocked && others.length > 0 && this.r() < 0.5;
    const choices = ROOMS.map((_, i) => i).filter((i) => i !== room.variant && (!hadLamp || move || ROOMS[i].lamp));
    this.fill(room, pick(this.r, choices));
    if (hadLamp) this.placeLamp(move ? pick(this.r, others) : room);
    this.rerolls++;
  }

  /** Text and clocks you look straight at won't hold still. */
  private scramble(dt: number) {
    const g = this.g;
    const cam = g.camera.position;
    const watched = (o: Object3D) => {
      const p = o.getWorldPosition(this._q);
      return p.distanceTo(cam) < 9 && g.gazeDist(p) < 0.2 && this.level.los(cam.x, cam.z, p.x, p.z);
    };
    for (const room of this.rooms) {
      const rc = room.content;
      if (!rc) continue;
      for (const s of rc.texts) s.tickScramble(watched(s.group), dt);
      for (const c of rc.clocks) if (watched(c.group)) c.advance(dt * 600);
    }
    for (const s of this.hubTexts) s.tickScramble(watched(s.group), dt);
    if (watched(this.hubClock.group)) this.hubClock.advance(dt * 600);
  }

  // ------------------------------------------------------------ lamp and door

  private tryTake() {
    const g = this.g;
    const cam = g.camera.position;
    const lp = this.lamp.group.getWorldPosition(this._p);
    lp.y += 0.3;
    const near = !!this.lampRoom && g.lookingAt(lp, 2.8, 24) && this.level.los(cam.x, cam.z, lp.x, lp.z);
    g.ui.prompt(near ? 'E  take the lamp' : this.t < this.runHintUntil ? 'hold shift to run' : null);
    if (!near || !g.input.hit('KeyE')) return;
    this.lamp.group.removeFromParent();
    this.taken = true;
    this.lampRoom = null;
    g.ui.prompt(null);
    g.ui.whisper('my lamp. now find the exit.', 4);
    g.ui.objective('find the exit');
    g.audio.chime(0.6);
    // The exit opens on a hub wall you can't see right now; then the bear arrives.
    this.placeDoor(this.pickFace(-1, true) ?? this.farthestFace());
    this.spawnBear();
  }

  private farthestFace(): Face {
    const p = this.g.player.pos;
    return [...this.faces].sort((a, b) => b.pos.distanceTo(p) - a.pos.distanceTo(p))[0];
  }

  /** sign = 1 picks the face most in front of you, -1 the one most behind. */
  private pickFace(sign: 1 | -1, unseenOnly: boolean): Face | null {
    const g = this.g;
    const p = g.player.pos;
    const fwd = g.camera.getWorldDirection(this._f).setY(0).normalize();
    let best: Face | null = null;
    let bestScore = -Infinity;
    for (const f of this.faces) {
      const d = this._q.set(f.pos.x - p.x, 0, f.pos.z - p.z);
      const len = d.length();
      if (len < 1.2) continue;
      d.divideScalar(len);
      if (unseenOnly && g.inView(this._p.set(f.pos.x, 1.2, f.pos.z), 0.25)) continue;
      const score = sign * fwd.dot(d);
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  private placeDoor(face: Face) {
    const g = this.g;
    const grp = new Group();
    grp.add(door(undefined, 0x7b5d45));
    const ex = exitSign('none');
    ex.group.position.set(0, 2.35, 0.06);
    grp.add(ex.group);
    grp.add(box(0.9, 0.02, 0.02, glow(0xfff1d6), 0, 0.012, 0.07));
    grp.position.copy(face.pos);
    grp.rotation.y = Math.atan2(face.n.x, face.n.z);
    this.root.add(grp);
    this.doorPos = face.pos.clone().addScaledVector(face.n, 0.4);
    // A creak from its direction.
    const right = this._q.set(Math.cos(g.player.yaw), 0, -Math.sin(g.player.yaw));
    const to = this._p.copy(face.pos).sub(g.player.pos).setY(0).normalize();
    g.audio.creak(right.dot(to));
  }
}
