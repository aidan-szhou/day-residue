import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import { FACE_MODEL, MEDIAPIPE_WASM } from '../config';
import { clamp } from '../util/math';

/** One reading of the face, reduced to the few numbers the game uses. */
export interface FaceSample {
  t: number;
  present: boolean;
  blinkL: number;
  blinkR: number;
  /** + = eyes turned toward the subject's left. Sign is learned during calibration anyway. */
  lookH: number;
  /** + = eyes turned up. */
  lookV: number;
  yaw: number;
  pitch: number;
}

const EMPTY = (t: number): FaceSample => ({ t, present: false, blinkL: 0, blinkR: 0, lookH: 0, lookV: 0, yaw: 0, pitch: 0 });

/**
 * Webcam + MediaPipe Face Landmarker, run on the main thread at ~25 Hz.
 * Everything stays in the browser; no frames leave the machine.
 */
export class FaceTracker {
  latest: FaceSample = EMPTY(0);
  /** Blendshape names seen in the first detection, for the debug panel. */
  names: string[] = [];
  private lastVideoTime = -1;
  private lastRun = 0;

  private constructor(
    readonly video: HTMLVideoElement,
    private readonly lm: FaceLandmarker,
    private readonly stream: MediaStream,
    readonly delegate: 'GPU' | 'CPU',
  ) {}

  /** `holder` must stay in the document: browsers pause detached video. */
  static async create(holder: HTMLElement, onStatus: (s: string) => void): Promise<FaceTracker> {
    onStatus('Asking for the camera…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    holder.replaceChildren(video);
    await video.play();

    onStatus('Loading the face model…');
    const files = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    const options = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: FACE_MODEL, delegate },
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    let delegate: 'GPU' | 'CPU' = 'GPU';
    let lm: FaceLandmarker;
    try {
      lm = await FaceLandmarker.createFromOptions(files, options('GPU'));
    } catch {
      delegate = 'CPU';
      lm = await FaceLandmarker.createFromOptions(files, options('CPU'));
    }
    return new FaceTracker(video, lm, stream, delegate);
  }

  /** Run detection if a new video frame is ready. Returns true when `latest` changed. */
  poll(now: number): boolean {
    const v = this.video;
    if (v.readyState < 2 || now - this.lastRun < 40 || v.currentTime === this.lastVideoTime) return false;
    this.lastRun = now;
    this.lastVideoTime = v.currentTime;
    let res: FaceLandmarkerResult;
    try {
      res = this.lm.detectForVideo(v, now);
    } catch {
      return false;
    }
    this.latest = this.parse(res, now);
    return true;
  }

  stop() {
    this.stream.getTracks().forEach((t) => t.stop());
    this.lm.close();
  }

  private parse(res: FaceLandmarkerResult, t: number): FaceSample {
    const cats = res.faceBlendshapes?.[0]?.categories;
    if (!cats || cats.length === 0) return EMPTY(t);
    if (!this.names.length) this.names = cats.map((c) => c.categoryName);
    const s: Record<string, number> = {};
    for (const c of cats) s[c.categoryName] = c.score;
    const g = (k: string) => s[k] ?? 0;

    // Blendshape names follow the ARKit set; Left/Right are the subject's own eyes.
    const lookH = (g('eyeLookOutLeft') + g('eyeLookInRight') - g('eyeLookInLeft') - g('eyeLookOutRight')) / 2;
    const lookV = (g('eyeLookUpLeft') + g('eyeLookUpRight') - g('eyeLookDownLeft') - g('eyeLookDownRight')) / 2;

    let yaw = 0;
    let pitch = 0;
    const m = res.facialTransformationMatrixes?.[0]?.data;
    if (m && m.length >= 16) {
      // Column-major 4x4; column 2 is the face's forward axis.
      yaw = Math.atan2(m[8], m[10]);
      pitch = Math.asin(clamp(-m[9], -1, 1));
    }
    return { t, present: true, blinkL: g('eyeBlinkLeft'), blinkR: g('eyeBlinkRight'), lookH, lookV, yaw, pitch };
  }
}
