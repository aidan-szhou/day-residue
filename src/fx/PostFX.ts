import { Color, Vector2, Vector3 } from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { damp } from '../util/math';

/**
 * The "dream lens", one full-screen pass:
 * - blur + fog wherever the gaze rests (the harder you look, the less you see)
 * - a "lure": a patch where the haze briefly clears, anchored to something in the world
 * - global haze, wobble, chromatic fringe, vignette, grain
 * - eyelids, darkness and the fade used for transitions
 */
const DreamShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new Vector2(1, 1) },
    uAspect: { value: 1 },
    uGaze: { value: new Vector2(0.5, 0.5) },
    uGazeRadius: { value: 0.3 },
    uGazeBlur: { value: 0 },
    uGazeFog: { value: 0 },
    uLure: { value: new Vector3() },
    uLureRadius: { value: 0.16 },
    uHaze: { value: 0 },
    uFogColor: { value: new Color() },
    uEyelid: { value: 0 },
    uDark: { value: 0 },
    uVignette: { value: 0.3 },
    uWarp: { value: 0 },
    uAberration: { value: 0 },
    uGrain: { value: 0.03 },
    uTime: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: new Color() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uAspect;
    uniform vec2 uGaze;
    uniform float uGazeRadius;
    uniform float uGazeBlur;
    uniform float uGazeFog;
    uniform vec3 uLure;
    uniform float uLureRadius;
    uniform float uHaze;
    uniform vec3 uFogColor;
    uniform float uEyelid;
    uniform float uDark;
    uniform float uVignette;
    uniform float uWarp;
    uniform float uAberration;
    uniform float uGrain;
    uniform float uTime;
    uniform float uFade;
    uniform vec3 uFadeColor;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    vec3 scene(vec2 uv, float ab) {
      if (ab <= 0.00001) return texture2D(tDiffuse, uv).rgb;
      vec2 o = (uv - 0.5) * ab;
      return vec3(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b);
    }

    void main() {
      vec2 uv = vUv;
      uv += uWarp * 0.006 * vec2(sin(uv.y * 9.0 + uTime * 0.8), cos(uv.x * 7.0 + uTime * 0.6));

      vec2 dg = uv - uGaze; dg.x *= uAspect;
      float gm = 1.0 - smoothstep(uGazeRadius * 0.5, uGazeRadius, length(dg));
      vec2 dl = uv - uLure.xy; dl.x *= uAspect;
      float lm = uLure.z * (1.0 - smoothstep(uLureRadius * 0.35, uLureRadius, length(dl)));

      float ab = uAberration * 0.006 * (0.4 + gm);
      float b = gm * uGazeBlur * (1.0 - lm);
      vec3 col;
      if (b > 0.003) {
        float r = b * 0.03;
        col = vec3(0.0);
        for (int i = 0; i < 16; i++) {
          float fi = float(i);
          float a = fi * 2.39996 + uTime * 0.3;
          vec2 o = vec2(cos(a), sin(a)) * r * sqrt((fi + 0.5) / 16.0);
          o.x /= uAspect;
          col += scene(uv + o, ab);
        }
        col /= 16.0;
      } else {
        col = scene(uv, ab);
      }

      float haze = clamp((uHaze + gm * uGazeFog) * (1.0 - lm), 0.0, 1.0);
      col = mix(col, uFogColor, haze);

      vec2 vc = vUv - 0.5; vc.x *= uAspect;
      col *= 1.0 - uVignette * smoothstep(0.25, 0.95, length(vc));
      col *= 1.0 - uDark;

      if (uEyelid > 0.001) {
        float x = vUv.x * 2.0 - 1.0;
        float open = (1.0 - uEyelid) * (0.72 - 0.16 * x * x);
        float m = smoothstep(open - 0.03, open + 0.01, abs(vUv.y - 0.5));
        col = mix(col, vec3(0.0), max(m, smoothstep(0.85, 1.0, uEyelid)));
      }

      col += (hash(vUv * uResolution + fract(uTime) * 100.0) - 0.5) * uGrain;
      col = mix(col, uFadeColor, uFade);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const SCALARS = ['gazeRadius', 'gazeBlur', 'gazeFog', 'haze', 'vignette', 'warp', 'aberration', 'grain', 'dark', 'lureRadius'] as const;
type Scalar = (typeof SCALARS)[number];

export type FxParams = Record<Scalar, number> & { fogColor: Color; lure: Vector3 };

const defaults = (): FxParams => ({
  gazeRadius: 0.3,
  gazeBlur: 0,
  gazeFog: 0,
  haze: 0,
  vignette: 0.3,
  warp: 0,
  aberration: 0,
  grain: 0.03,
  dark: 0,
  lureRadius: 0.16,
  fogColor: new Color(0xc9c6bd),
  lure: new Vector3(),
});

const UNIFORM: Record<Scalar, string> = {
  gazeRadius: 'uGazeRadius',
  gazeBlur: 'uGazeBlur',
  gazeFog: 'uGazeFog',
  haze: 'uHaze',
  vignette: 'uVignette',
  warp: 'uWarp',
  aberration: 'uAberration',
  grain: 'uGrain',
  dark: 'uDark',
  lureRadius: 'uLureRadius',
};

export class PostFX {
  readonly composer: EffectComposer;
  private readonly pass: ShaderPass;
  /** Targets set by segments; the shader eases toward them. */
  readonly p: FxParams = defaults();
  private readonly cur: FxParams = defaults();
  /** Set directly by the game each frame. */
  eyelid = 0;
  fade = 0;
  readonly fadeColor = new Color(0, 0, 0);

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.pass = new ShaderPass(DreamShader);
    this.composer.addPass(this.pass);
    this.composer.addPass(new OutputPass());
  }

  reset() {
    const d = defaults();
    for (const k of SCALARS) this.p[k] = d[k];
    this.p.fogColor.copy(d.fogColor);
    this.p.lure.set(0, 0, 0);
  }

  /** Jump straight to the targets (used behind a fade). */
  snap() {
    for (const k of SCALARS) this.cur[k] = this.p[k];
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    (this.pass.uniforms.uResolution.value as Vector2).set(w * pixelRatio, h * pixelRatio);
  }

  update(dt: number, gaze: Vector2, time: number, aspect: number) {
    const u = this.pass.uniforms;
    for (const k of SCALARS) {
      this.cur[k] = damp(this.cur[k], this.p[k], k === 'dark' ? 1.5 : 3, dt);
      u[UNIFORM[k]].value = this.cur[k];
    }
    (u.uFogColor.value as Color).copy(this.p.fogColor);
    (u.uLure.value as Vector3).copy(this.p.lure);
    (u.uGaze.value as Vector2).set((gaze.x + 1) / 2, (gaze.y + 1) / 2);
    u.uAspect.value = aspect;
    u.uTime.value = time;
    u.uEyelid.value = this.eyelid;
    u.uFade.value = this.fade;
    (u.uFadeColor.value as Color).copy(this.fadeColor);
  }

  render() {
    this.composer.render();
  }
}
