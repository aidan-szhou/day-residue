import { Color, Vector3 } from 'three';
import { buildDormRoom } from './dormRoom';
import type { DormRoom } from './dormRoom';
import { Segment } from './Segment';

/**
 * 4 · Wake. A false awakening: you stand in the mirrored copy of your room. The desk lamp
 * is on. Mirror the prologue to really wake up: turn off the lamp, lie back
 * down, close your eyes and keep them closed.
 */
export class S4Wake extends Segment {
  readonly title = 'Wake';
  private room!: DormRoom;
  private lampOff = false;
  private lying = false;
  private flick = 0;
  private readonly _p = new Vector3();

  build() {
    const g = this.g;
    this.room = buildDormRoom(this.root, true);
    this.room.lamp.setLit(true);
    g.player.blocked = this.room.level.blocked;
    // Start standing, facing the lit desk lamp so the task is obvious.
    const lamp = this.room.lamp.group.getWorldPosition(new Vector3());
    const s = this.room.stand;
    g.player.teleport(s.x, s.z, Math.atan2(-(lamp.x - s.x), -(lamp.z - s.z)));
    g.hemi.intensity = 0.4;
    g.scene.background = new Color(0x050506);
    Object.assign(g.fx.p, { vignette: 0.45, grain: 0.05, warp: 0.25 });
    g.audio.setHum(0.35);
    g.audio.setRoom(0.3);
  }

  update(dt: number) {
    const g = this.g;
    this.room.clock.advance(-dt * 2);

    if (this.t > 1 && this.once('objective')) g.ui.objective('turn off the lamp');
    if (this.t > 1.2 && this.once('awake')) g.ui.whisper("I'm back in my room. something feels off.", 4.5);

    const light = this.room.level.lights[0];
    if (light) {
      this.flick -= dt;
      if (this.flick <= 0) {
        this.flick = 0.05 + Math.random() * 0.4;
        light.intensity = Math.random() < 0.15 ? 0.2 : 2.2;
      }
    }
    if (this.lying) {
      g.ui.prompt(
        g.senses.eyesClosed
          ? null
          : g.senses.mode === 'camera'
            ? 'close your eyes (or hold space)  ·  E get up'
            : 'hold space to close your eyes  ·  E get up',
      );
      g.audio.setTick(g.senses.eyesClosed);
      if (g.input.hit('KeyE')) this.getUp();
      else if (g.senses.closedFor > 2 && this.once('almost')) g.ui.whisper('keep them closed.', 3);
      if (g.senses.closedFor > 4) this.complete();
      return;
    }

    const lampPos = this.room.lamp.group.getWorldPosition(this._p);
    lampPos.y += 0.3;
    if (!this.lampOff && g.lookingAt(lampPos, 2.2, 22)) {
      g.ui.prompt('E  turn off the lamp');
      if (g.input.hit('KeyE')) {
        this.lampOff = true;
        this.room.lamp.setLit(false);
        g.audio.click();
        g.ui.prompt(null);
        g.ui.objective('go back to bed');
      }
    } else if (g.lookingAt(this.room.bedCenter, 2.8, 32)) {
      g.ui.prompt('E  lie down');
      if (g.input.hit('KeyE')) {
        if (this.lampOff) this.lieDown();
        else g.ui.whisper('the lamp is still on.', 3);
      }
    } else {
      g.ui.prompt(null);
    }
  }

  debug() {
    return `lamp ${this.lampOff ? 'off' : 'on'}  lying ${this.lying}  closed ${this.g.senses.closedFor.toFixed(1)}s`;
  }

  private lieDown() {
    const g = this.g;
    this.lying = true;
    g.player.setPose(this.room.bedPose);
    g.input.moveEnabled = false;
    g.ui.objective(null);
  }

  private getUp() {
    const g = this.g;
    this.lying = false;
    g.player.setPose(null);
    g.input.moveEnabled = true;
    g.audio.setTick(false);
    g.ui.objective('go back to bed');
  }
}
