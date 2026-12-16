import { Color } from 'three';
import { buildDormRoom } from './dormRoom';
import type { DormRoom } from './dormRoom';
import { Segment } from './Segment';

/**
 * 0 · Sleep. Nothing is out of control yet. The player learns the room and
 * its objects (the dream will reuse them) and learns that closing the eyes
 * moves things forward.
 */
export class S0Sleep extends Segment {
  readonly title = 'Sleep';
  private room!: DormRoom;
  private readonly seen = new Map<string, number>();
  private readonly noticed = new Set<string>();
  private lying = false;
  private hintAt = -1;

  build() {
    const g = this.g;
    this.room = buildDormRoom(this.root, false);
    g.player.blocked = this.room.level.blocked;
    g.player.teleport(this.room.spawn.x, this.room.spawn.z, this.room.spawnYaw);
    g.hemi.intensity = 0.3;
    g.scene.background = new Color(0x050506);
    g.fx.p.vignette = 0.35;
    g.fx.p.grain = 0.035;
    g.audio.setHum(0.2);
    g.audio.setRoom(0.4);
  }

  update(dt: number) {
    const g = this.g;
    if (this.t > 1.2 && this.once('intro')) g.ui.whisper('3:12 a.m. again.', 4);
    if (!this.lying) this.lookAround(dt);
    if (this.noticed.size >= 3 && this.once('ready')) this.hintAt = this.t + 3.8;
    if (this.hintAt > 0 && this.t > this.hintAt) {
      this.hintAt = -1;
      if (!this.lying) g.ui.whisper('I should sleep.', 4);
    }

    if (this.lying) {
      g.ui.prompt(
        g.senses.mode === 'camera' ? 'close your eyes (or hold space)  ·  E get up' : 'hold space to close your eyes  ·  E get up',
      );
      if (g.input.hit('KeyE')) this.getUp();
      else if (g.senses.closedFor > 2.2) this.complete();
      return;
    }

    if (g.lookingAt(this.room.bedCenter, 2.8, 32)) {
      g.ui.prompt('E  lie down');
      if (g.input.hit('KeyE')) {
        if (this.noticed.size >= 3) this.lieDown();
        else g.ui.whisper('not yet. I want to remember this room first.', 3.5);
      }
    } else if (this.room.doorPos && g.lookingAt(this.room.doorPos, 2.4, 25)) {
      g.ui.prompt('E  open the door');
      if (g.input.hit('KeyE')) g.ui.whisper('locked. there is nowhere to go at this hour.', 3.5);
    } else {
      g.ui.prompt(null);
    }
  }

  debug() {
    return `noticed ${[...this.noticed].join(', ') || '-'}  lying ${this.lying}`;
  }

  private lookAround(dt: number) {
    const g = this.g;
    for (const o of this.room.objects) {
      if (this.noticed.has(o.key) || !g.lookingAt(o.focus, 5.5, 9)) continue;
      const v = (this.seen.get(o.key) ?? 0) + dt;
      this.seen.set(o.key, v);
      if (v > 0.7) {
        this.noticed.add(o.key);
        g.ui.whisper(o.caption, 3.5);
        g.audio.chime(0.5);
      }
    }
  }

  private lieDown() {
    const g = this.g;
    this.lying = true;
    g.player.setPose(this.room.bedPose);
    g.input.moveEnabled = false;
    g.audio.setTick(true);
    g.ui.whisper('close your eyes.', 4);
  }

  private getUp() {
    const g = this.g;
    this.lying = false;
    g.player.setPose(null);
    g.input.moveEnabled = true;
    g.audio.setTick(false);
  }
}
