import { Group } from 'three';
import type { Material, Mesh, MeshBasicMaterial, Object3D } from 'three';
import type { Game } from '../core/Game';

/**
 * One stretch of the dream. Each segment takes away exactly one ability
 * (seeing, moving, recognising...) and keeps that rule consistent.
 */
export abstract class Segment {
  abstract readonly title: string;
  readonly root = new Group();
  /** Seconds since the segment began. */
  t = 0;
  private done = false;
  private readonly flags = new Set<string>();

  constructor(protected readonly g: Game) {}

  /** Build the world under `root` and place the player. */
  abstract build(): void;

  update(_dt: number): void {}

  debug(): string {
    return '';
  }

  exit() {
    this.g.scene.remove(this.root);
    disposeTree(this.root);
  }

  complete() {
    if (this.done) return;
    this.done = true;
    this.g.ui.prompt(null);
    this.g.next();
  }

  /** True the first time it is called with a given key. */
  protected once(key: string): boolean {
    if (this.flags.has(key)) return false;
    this.flags.add(key);
    return true;
  }

  protected has(key: string) {
    return this.flags.has(key);
  }

  /** How many times the bear has already caught the player in this phase. */
  protected get retries() {
    return this.g.retries[this.g.segIndex] ?? 0;
  }

  /** The bear slows 10% per catch (down to 60%) so every phase can be finished. */
  protected get bearFactor() {
    return Math.max(0.6, 1 - 0.1 * this.retries);
  }

  /** After a catch: "not yet.", and from the second catch on, a hint for this phase. */
  protected retryWhisper(hint: string) {
    if (this.retries > 0 && this.t > 0.6 && this.once('retry')) this.g.ui.whisper(this.retries >= 2 ? hint : 'not yet.', 4.5);
  }
}

export function disposeTree(root: Object3D) {
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.shared) m.geometry.dispose();
    const mats: Material[] = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat.userData.owned) continue;
      (mat as MeshBasicMaterial).map?.dispose();
      mat.dispose();
    }
  });
}
