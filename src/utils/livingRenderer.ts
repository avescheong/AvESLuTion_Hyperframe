import type {
  AmbientFxSettings,
  AspectKeyframeSet,
  MotionMaskSettings,
} from '../types/livingHyperframe';
import {
  createVfxSimulationState,
  renderVfxEngineToCanvas,
  stepVfxSimulation,
  triggerSupernovaShatterWave,
  type VfxSimulationState,
} from './vfxPhysics';
import {
  createDefaultEnergyVfxPack,
  createDefaultSpriteEmitter,
} from './livingCatalog';

export function getUnifiedWindGust(
  t: number,
  windBase = 0.65,
  gustStrength = 1.0
): number {
  return (
    windBase +
    (0.35 * Math.sin(t * 0.42) + 0.22 * Math.sin(t * 1.13 + 1.4)) * gustStrength
  );
}

const VERT_SRC = `
  attribute vec2 aPos;
  varying vec2 vScreenUv;
  void main() {
    vScreenUv = aPos * 0.5 + 0.5;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`;

const FRAG_SRC = `
  precision mediump float;
  varying vec2 vScreenUv;
  uniform sampler2D uKfA;
  uniform sampler2D uKfB;
  uniform sampler2D uMask;
  uniform float uBlend;
  uniform float uTime;
  uniform float uProgress;
  uniform float uWind;
  uniform float uWaterAmp;
  uniform float uGrassAmp;
  uniform float uCanopyAmp;
  uniform vec2 uCoverScale;
  uniform vec2 uCoverOffset;
  uniform float uReduced;

  vec4 sampleBlended(vec2 uv) {
    return mix(texture2D(uKfA, uv), texture2D(uKfB, uv), uBlend);
  }

  void main() {
    vec2 screenTopLeft = vec2(vScreenUv.x, 1.0 - vScreenUv.y);
    vec2 uv = (screenTopLeft - uCoverOffset) / uCoverScale;
    uv = clamp(uv, vec2(0.001), vec2(0.999));

    if (uReduced > 0.5) {
      gl_FragColor = sampleBlended(uv);
      return;
    }

    vec3 m = texture2D(uMask, uv).rgb;
    float waterMask = m.r;
    float grassMask = m.g;
    float canopyMask = m.b;

    // 1. Silky bilinear lake water shimmer (strictly inside eroded R channel -> 0% bleed on grass)
    float nyW = clamp((uv.y - 0.625) / 0.25, 0.0, 1.0);
    float waterWave =
      sin(nyW * 16.0 - uTime * 2.15 + uv.x * 6.0) * 0.00145 +
      sin(nyW * 28.0 + uTime * 1.45 - uv.x * 9.0) * 0.00055;
    float dxWater = waterWave * (0.8 + uWind * 0.35) * waterMask * uWaterAmp;

    // 2. Organic quadratic wind bend on painted foreground grass & ferns (G channel root-tapered)
    float grassWave =
      sin(uTime * 1.45 - uv.x * 5.4) * 0.72 +
      sin(uTime * 2.65 - uv.x * 10.2 + 1.2) * 0.28;
    float dxGrass = grassWave * 0.0052 * (0.75 + uWind * 0.45) * grassMask * uGrassAmp;
    float dyGrass = abs(grassWave) * 0.0012 * grassMask * uGrassAmp;

    // 3. Subtle breathing breeze on overhanging side canopy (B channel)
    float canopyWave = sin(uTime * 1.05 + uv.x * 4.5 + uv.y * 3.0);
    float dxCanopy = canopyWave * 0.0022 * (0.75 + uWind * 0.4) * canopyMask * uCanopyAmp;

    vec2 finalUv = clamp(uv + vec2(dxWater + dxGrass + dxCanopy, dyGrass), vec2(0.001), vec2(0.999));

    // Guard: prevent displaced grass UVs from ever sampling adjacent water pixels
    float destWater = texture2D(uMask, finalUv).r;
    if (grassMask > 0.08 && destWater > 0.15) {
      finalUv = mix(finalUv, uv, clamp(destWater * 2.0, 0.0, 1.0));
    }

    vec4 col = sampleBlended(finalUv);

    // Subtle warm sunlit rim highlight on swaying grass tips during late stages
    float sunTip = max(0.0, grassWave) * grassMask * uGrassAmp * smoothstep(0.35, 1.0, uProgress);
    col.rgb += vec3(0.06, 0.055, 0.015) * sunTip;

    gl_FragColor = col;
  }
`;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => t * t * (3 - 2 * t);

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

interface CloudEntity {
  nx: number;
  ny: number;
  speed: number;
  width: number;
  height: number;
  alpha: number;
  puffs: number;
}

interface BirdEntity {
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  size: number;
  flapSpeed: number;
  phase: number;
  glideBias: number;
  depth: number;
}

interface FallingEntity {
  nx: number;
  ny: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  flipSpeed: number;
  size: number;
  isSoft: boolean;
  paletteIdx: number;
  alpha: number;
}

interface GlintEntity {
  nx: number;
  ny: number;
  phase: number;
  speed: number;
  size: number;
}

interface MoteEntity {
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

export interface LivingRendererConfig {
  keyframeSources: string[];
  maskSource: string | null;
  maskSettings: MotionMaskSettings;
  fxSettings: AmbientFxSettings;
  progress: number;
  reducedMotion?: boolean;
  aspectSet?: AspectKeyframeSet;
  chargeLevel?: number;
  onShatterEvent?: () => void;
  onBoltEvent?: () => void;
  preserveDrawingBuffer?: boolean;
  manualStepping?: boolean;
  fixedSize?: { width: number; height: number };
}

/**
 * Reusable WebGL Multi-Channel Mask Shader + 60 FPS 2D Aerial, Sprite Shatter & Energy VFX controller
 * mounted once on preview canvases (Steps 6 & 7). Supports 2..10 keyframes smoothly.
 */
export class LivingHyperframeRenderer {
  private glCanvas: HTMLCanvasElement;
  private fxCanvas: HTMLCanvasElement;
  private fxCtx: CanvasRenderingContext2D | null;
  private vfxOffscreen: HTMLCanvasElement | null = null;
  private vfxState: VfxSimulationState;
  private spriteImages: Array<HTMLImageElement | null> = [];
  private loadedSpriteUrls: string[] = [];
  private occlusionBrushImg: HTMLImageElement | null = null;
  private loadedOcclusionBrushUrl: string | null = null;
  private gl: WebGLRenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private locs: Record<string, WebGLUniformLocation | null> = {};
  private kfTextures: (WebGLTexture | null)[] = [];
  private maskTex: WebGLTexture | null = null;
  private fallbackCtx: CanvasRenderingContext2D | null = null;
  private useWebGL = false;
  private isSoftwareGl = false;

  private images: (HTMLImageElement | null)[] = [];
  private loadedSrcs: string[] = [];
  private loadedMaskSrc: string | null = null;
  private cover = { dx: 0, dy: 0, dw: 1280, dh: 720, scaleX: 1, scaleY: 1, offX: 0, offY: 0 };

  private config: LivingRendererConfig;
  private mouseX = 0;
  private smoothMouseX = 0;
  private lastNow = 0;
  private rafId: number | null = null;
  private paceTimerId: number | null = null;
  private destroyed = false;

  private clouds: CloudEntity[] = [];
  private birds: BirdEntity[] = [];
  private falling: FallingEntity[] = [];
  private glints: GlintEntity[] = [];
  private motes: MoteEntity[] = [];

  constructor(
    glCanvas: HTMLCanvasElement,
    fxCanvas: HTMLCanvasElement,
    initialConfig: LivingRendererConfig
  ) {
    this.glCanvas = glCanvas;
    this.fxCanvas = fxCanvas;
    this.fxCtx = fxCanvas.getContext('2d');
    this.config = initialConfig;
    this.vfxState = createVfxSimulationState(
      initialConfig.fxSettings.spriteEmitter?.count ?? 10,
      initialConfig.fxSettings.spriteEmitter?.sprites.length ?? 4,
      initialConfig.aspectSet?.emitter.x ?? 0.5,
      initialConfig.aspectSet?.emitter.y ?? 0.48
    );

    this.initEntities();
    this.initWebGL();
    this.resize();
    this.syncAssets(initialConfig.keyframeSources, initialConfig.maskSource);
    this.syncSpriteImages();
    this.syncOcclusionBrush();
    this.lastNow = performance.now();
    if (!initialConfig.manualStepping) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private spawnFalling(isSoft: boolean, initialScatter: boolean): FallingEntity {
    const fromLeft = Math.random() < 0.5;
    const baseNx = fromLeft ? 0.01 + Math.random() * 0.25 : 0.74 + Math.random() * 0.25;
    const startNy = initialScatter ? Math.random() * 0.92 : -0.04 + Math.random() * 0.22;
    return {
      nx: initialScatter
        ? clamp(baseNx + (fromLeft ? Math.random() * 0.22 : -Math.random() * 0.22), 0.02, 0.98)
        : baseNx,
      ny: startNy,
      vy: isSoft ? 0.036 + Math.random() * 0.022 : 0.023 + Math.random() * 0.016,
      vx: (fromLeft ? 1 : -1) * (0.007 + Math.random() * 0.011) + 0.004,
      swayAmp: isSoft ? 0.016 + Math.random() * 0.014 : 0.012 + Math.random() * 0.011,
      swayFreq: 1.15 + Math.random() * 1.0,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.4,
      flipSpeed: 1.6 + Math.random() * 1.6,
      size: isSoft ? 12.5 + Math.random() * 6.5 : 6.8 + Math.random() * 5.2,
      isSoft,
      paletteIdx: Math.floor(Math.random() * 4),
      alpha: isSoft ? 0.44 + Math.random() * 0.18 : 0.8 + Math.random() * 0.18,
    };
  }

  private initEntities() {
    this.clouds = Array.from({ length: 12 }, (_, i) => ({
      nx: 0.12 + (i / 12) * 0.8,
      ny: 0.07 + (i % 4) * 0.082 + Math.sin(i * 2.1) * 0.014,
      speed: 0.005 + (i % 3) * 0.0024,
      width: 130 + (i % 4) * 44,
      height: 28 + (i % 3) * 12,
      alpha: 0.21 + (i % 3) * 0.07,
      puffs: 4 + (i % 2),
    }));

    this.birds = [];
    for (let i = 0; i < 6; i++) {
      this.birds.push({
        nx: 0.18 + i * 0.042,
        ny: 0.14 + Math.abs(i - 2.5) * 0.024,
        vx: 0.015 + (i % 3) * 0.0018,
        vy: -0.0008 + (i % 2) * 0.0016,
        size: 7.0 + (i % 2) * 1.9,
        flapSpeed: 4.5 + (i % 3) * 0.5,
        phase: i * 1.1,
        glideBias: i * 0.9,
        depth: 0.72,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.birds.push({
        nx: 0.14 + i * 0.14,
        ny: 0.21 + (i % 3) * 0.055,
        vx: 0.021 + (i % 2) * 0.004,
        vy: Math.sin(i * 1.7) * 0.0015,
        size: 10.8 + (i % 2) * 2.5,
        flapSpeed: 3.7 + (i % 3) * 0.4,
        phase: i * 1.6,
        glideBias: i * 1.2,
        depth: 0.94,
      });
    }

    this.falling = [];
    for (let i = 0; i < 36; i++) this.falling.push(this.spawnFalling(false, true));
    for (let i = 0; i < 10; i++) this.falling.push(this.spawnFalling(true, true));

    this.glints = Array.from({ length: 36 }, (_, i) => ({
      nx: 0.34 + ((i * 37) % 100) * 0.0032,
      ny: 0.648 + ((i * 53) % 100) * 0.0014,
      phase: i * 0.7,
      speed: 1.4 + (i % 5) * 0.42,
      size: 1.4 + (i % 4) * 0.55,
    }));

    this.motes = Array.from({ length: 36 }, (_, i) => ({
      nx: 0.16 + ((i * 29) % 100) * 0.0072,
      ny: 0.18 + ((i * 41) % 100) * 0.0064,
      vx: 0.003 + (i % 4) * 0.0012,
      vy: -0.004 - (i % 3) * 0.0018,
      size: 1.3 + (i % 4) * 0.55,
      phase: i * 0.85,
    }));
  }

  private initWebGL(): boolean {
    try {
      const gl = this.glCanvas.getContext('webgl', {
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: Boolean(this.config.preserveDrawingBuffer),
      });
      if (!gl) return false;

      const compile = (type: number, src: string) => {
        const sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          gl.deleteShader(sh);
          return null;
        }
        return sh;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return false;

      const prog = gl.createProgram();
      if (!prog) return false;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;

      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      const aPos = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      this.gl = gl;
      this.prog = prog;
      this.locs = {
        uKfA: gl.getUniformLocation(prog, 'uKfA'),
        uKfB: gl.getUniformLocation(prog, 'uKfB'),
        uMask: gl.getUniformLocation(prog, 'uMask'),
        uBlend: gl.getUniformLocation(prog, 'uBlend'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uProgress: gl.getUniformLocation(prog, 'uProgress'),
        uWind: gl.getUniformLocation(prog, 'uWind'),
        uWaterAmp: gl.getUniformLocation(prog, 'uWaterAmp'),
        uGrassAmp: gl.getUniformLocation(prog, 'uGrassAmp'),
        uCanopyAmp: gl.getUniformLocation(prog, 'uCanopyAmp'),
        uCoverScale: gl.getUniformLocation(prog, 'uCoverScale'),
        uCoverOffset: gl.getUniformLocation(prog, 'uCoverOffset'),
        uReduced: gl.getUniformLocation(prog, 'uReduced'),
      };

      this.maskTex = this.createEmptyTexture(gl, [0, 0, 0, 255]);
      gl.uniform1i(this.locs.uKfA, 0);
      gl.uniform1i(this.locs.uKfB, 1);
      gl.uniform1i(this.locs.uMask, 2);

      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = String(
          dbg
            ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
            : gl.getParameter(gl.RENDERER) || ''
        );
        this.isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa OffScreen|Microsoft Basic Render/i.test(
          rendererStr
        );
      } catch {
        this.isSoftwareGl = false;
      }

      this.useWebGL = true;
      return true;
    } catch {
      this.useWebGL = false;
      return false;
    }
  }

  private createEmptyTexture(gl: WebGLRenderingContext, rgba: number[]): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(rgba)
    );
    return tex;
  }

  private uploadTex(tex: WebGLTexture | null, img: HTMLImageElement) {
    if (!this.useWebGL || !this.gl || !tex) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  public syncAssets(keyframeSources: string[], maskSource: string | null) {
    const gl = this.gl;
    if (keyframeSources.length !== this.loadedSrcs.length) {
      this.images.length = keyframeSources.length;
      this.loadedSrcs.length = keyframeSources.length;
    }

    keyframeSources.forEach((src, idx) => {
      if (this.loadedSrcs[idx] === src && this.images[idx]) return;
      this.loadedSrcs[idx] = src;
      if (!src) {
        this.images[idx] = null;
        return;
      }
      if (this.useWebGL && gl && !this.kfTextures[idx]) {
        this.kfTextures[idx] = this.createEmptyTexture(gl, [20, 54, 74, 255]);
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (this.destroyed || this.loadedSrcs[idx] !== src) return;
        const hadAnyImage = this.images.some(Boolean);
        this.images[idx] = img;
        this.uploadTex(this.kfTextures[idx], img);
        if (idx === 0 || !hadAnyImage) this.resize();
      };
      img.src = src;
    });

    if (this.loadedMaskSrc !== maskSource) {
      this.loadedMaskSrc = maskSource;
      if (!maskSource) {
        if (this.useWebGL && gl && this.maskTex) {
          gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            1,
            1,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            new Uint8Array([0, 0, 0, 255])
          );
        }
      } else {
        const mImg = new Image();
        mImg.crossOrigin = 'anonymous';
        mImg.decoding = 'async';
        mImg.onload = () => {
          if (this.destroyed || this.loadedMaskSrc !== maskSource) return;
          this.uploadTex(this.maskTex, mImg);
        };
        mImg.src = maskSource;
      }
    }
  }

  private syncSpriteImages() {
    const sprites = this.config.fxSettings.spriteEmitter?.sprites ?? [];
    const urls = sprites.map((s) => s.dataUrl);
    if (
      urls.length === this.loadedSpriteUrls.length &&
      urls.every((u, i) => u === this.loadedSpriteUrls[i])
    ) {
      return;
    }
    this.loadedSpriteUrls = urls;
    this.spriteImages = urls.map((url) => {
      if (!url || typeof Image === 'undefined') return null;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      return img;
    });
  }

  private syncOcclusionBrush() {
    const brushUrl = this.config.aspectSet?.occlusionBrushDataUrl || null;
    if (brushUrl === this.loadedOcclusionBrushUrl) return;
    this.loadedOcclusionBrushUrl = brushUrl;
    if (!brushUrl) {
      this.occlusionBrushImg = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.loadedOcclusionBrushUrl === brushUrl) {
        this.occlusionBrushImg = img;
      }
    };
    img.src = brushUrl;
  }

  public updateConfig(next: LivingRendererConfig) {
    const prevAspect = this.config.aspectSet?.aspect;
    const prevPosX = this.config.aspectSet?.objectPositionX;
    this.config = next;
    this.syncAssets(next.keyframeSources, next.maskSource);
    this.syncSpriteImages();
    this.syncOcclusionBrush();
    if (
      next.aspectSet?.aspect !== prevAspect ||
      next.aspectSet?.objectPositionX !== prevPosX
    ) {
      this.resize();
    }
  }

  public triggerSupernovaWave() {
    const aspectSet = this.config.aspectSet;
    const spriteCfg = this.config.fxSettings.spriteEmitter;
    if (!aspectSet || !spriteCfg) return;
    triggerSupernovaShatterWave(
      this.vfxState,
      aspectSet,
      spriteCfg,
      this.config.fxSettings.energyPack?.primaryColor || '#7af0ff'
    );
    this.config.onShatterEvent?.();
  }

  public setChargeLevel(level: number) {
    this.config = { ...this.config, chargeLevel: clamp(level, 0, 1) };
  }

  public setPointerNormalized(nx: number) {
    this.mouseX = clamp(nx, -1, 1);
  }

  public resize() {
    const fixed = this.config.fixedSize;
    const rect = fixed ? null : this.glCanvas.getBoundingClientRect();
    const dpr = fixed
      ? 1
      : this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, 2);
    const w = fixed
      ? Math.max(1, Math.round(fixed.width))
      : Math.max(1, Math.round(rect?.width || this.glCanvas.clientWidth || 640));
    const h = fixed
      ? Math.max(1, Math.round(fixed.height))
      : Math.max(1, Math.round(rect?.height || this.glCanvas.clientHeight || 360));
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);

    if (this.glCanvas.width !== cw || this.glCanvas.height !== ch) {
      this.glCanvas.width = cw;
      this.glCanvas.height = ch;
      this.fxCanvas.width = cw;
      this.fxCanvas.height = ch;
    }

    const firstImg = this.images.find(Boolean);
    const fallbackAspect = this.config.aspectSet?.aspect === '9:16' ? 9 / 16 : 16 / 9;
    const imgAspect = firstImg
      ? firstImg.naturalWidth / Math.max(1, firstImg.naturalHeight)
      : fallbackAspect;
    const viewAspect = w / h;
    const posX = clamp(this.config.aspectSet?.objectPositionX ?? 0.5, 0, 1);
    let dw: number;
    let dh: number;
    let dx: number;
    let dy: number;

    if (viewAspect > imgAspect) {
      dw = cw;
      dh = cw / imgAspect;
      dx = 0;
      dy = (ch - dh) * 0.5;
    } else {
      dh = ch;
      dw = ch * imgAspect;
      dx = (cw - dw) * posX;
      dy = 0;
    }

    this.cover = {
      dx,
      dy,
      dw,
      dh,
      scaleX: dw / cw,
      scaleY: dh / ch,
      offX: dx / cw,
      offY: dy / ch,
    };

    if (this.useWebGL && this.gl) {
      this.gl.viewport(0, 0, cw, ch);
    }
  }

  private ax(nx: number): number {
    return this.cover.dx + nx * this.cover.dw;
  }

  private ay(ny: number): number {
    return this.cover.dy + ny * this.cover.dh;
  }

  private ascale(s: number): number {
    return s * (this.cover.dw / 1280);
  }

  private getActivePair(progress: number): { idxA: number; idxB: number; blend: number } {
    const validIndices: number[] = [];
    for (let i = 0; i < this.config.keyframeSources.length; i++) {
      if (this.images[i]) validIndices.push(i);
    }
    if (validIndices.length === 0) return { idxA: 0, idxB: 0, blend: 0 };
    if (validIndices.length === 1) {
      return { idxA: validIndices[0], idxB: validIndices[0], blend: 0 };
    }
    const maxStep = validIndices.length - 1;
    const scaled = clamp(progress, 0, 1) * maxStep;
    const posA = Math.floor(scaled);
    const posB = Math.min(posA + 1, maxStep);
    return {
      idxA: validIndices[posA],
      idxB: validIndices[posB],
      blend: smoothstep(scaled - posA),
    };
  }

  private renderBase(t: number, progress: number, wind: number) {
    const { idxA, idxB, blend } = this.getActivePair(progress);
    const { maskSettings, reducedMotion } = this.config;

    if (this.useWebGL && this.gl && this.prog) {
      const gl = this.gl;
      const texA = this.kfTextures[idxA] || this.kfTextures[0];
      const texB = this.kfTextures[idxB] || texA;
      if (!texA || !texB) return;

      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texA);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texB);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);

      gl.uniform1f(this.locs.uBlend, blend);
      gl.uniform1f(this.locs.uTime, t);
      gl.uniform1f(this.locs.uProgress, progress);
      gl.uniform1f(this.locs.uWind, wind);
      gl.uniform1f(this.locs.uWaterAmp, maskSettings.waterIntensity);
      gl.uniform1f(this.locs.uGrassAmp, maskSettings.grassIntensity);
      gl.uniform1f(this.locs.uCanopyAmp, maskSettings.canopyIntensity);
      gl.uniform2f(this.locs.uCoverScale, this.cover.scaleX, this.cover.scaleY);
      gl.uniform2f(this.locs.uCoverOffset, this.cover.offX, this.cover.offY);
      gl.uniform1f(this.locs.uReduced, reducedMotion ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (!this.fallbackCtx) {
      this.fallbackCtx = this.glCanvas.getContext('2d', { alpha: false });
    }
    const ctx = this.fallbackCtx;
    if (!ctx) return;

    const imgA = this.images[idxA];
    const imgB = this.images[idxB];
    if (!imgA) {
      ctx.fillStyle = '#14364a';
      ctx.fillRect(0, 0, this.glCanvas.width, this.glCanvas.height);
      return;
    }
    const { dx, dy, dw, dh } = this.cover;
    ctx.globalAlpha = 1;
    ctx.drawImage(imgA, dx, dy, dw, dh);
    if (imgB && idxB !== idxA && blend > 0.002) {
      ctx.globalAlpha = blend;
      ctx.drawImage(imgB, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }
  }

  private renderFx(t: number, dt: number, progress: number, wind: number, px: number) {
    const ctx = this.fxCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.fxCanvas.width, this.fxCanvas.height);
    if (this.config.reducedMotion) return;

    const fx = this.config.fxSettings;
    const parallax = fx.cursorParallax.enabled ? px * fx.cursorParallax.strength : 0;

    // 1. Moving Painterly Clouds
    if (fx.clouds.enabled && fx.clouds.density > 0) {
      const activeCount = Math.max(1, Math.round((fx.clouds.density / 100) * this.clouds.length));
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.ax(0.14), this.ay(0.0), this.ax(0.86) - this.ax(0.14), this.ay(0.5));
      ctx.clip();

      const cloudRGB = lerpColor([255, 255, 255], [255, 224, 178], smoothstep(progress));
      for (let i = 0; i < activeCount; i++) {
        const c = this.clouds[i];
        c.nx += c.speed * fx.clouds.speed * (0.85 + wind * 0.25) * dt;
        if (c.nx > 0.94) c.nx = 0.06;
        const edgeFade = clamp(Math.min((c.nx - 0.14) / 0.15, (0.86 - c.nx) / 0.15), 0, 1);
        if (edgeFade <= 0.01) continue;

        const cx = this.ax(c.nx) + parallax * this.ascale(8);
        const cy = this.ay(c.ny) + Math.sin(t * 0.25 + c.ny * 10) * this.ascale(3.5);
        const w = this.ascale(c.width);
        const h = this.ascale(c.height);

        for (let p = 0; p < c.puffs; p++) {
          const pxOff = cx + (p - (c.puffs - 1) / 2) * (w * 0.34);
          const pyOff = cy + Math.sin(p * 1.9) * (h * 0.26);
          const r = h * (0.88 + (p % 2) * 0.44);
          const grad = ctx.createRadialGradient(
            pxOff,
            pyOff - r * 0.22,
            r * 0.1,
            pxOff,
            pyOff,
            r * 1.7
          );
          const a = c.alpha * edgeFade;
          grad.addColorStop(0, `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},${a.toFixed(3)})`);
          grad.addColorStop(
            0.55,
            `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},${(a * 0.5).toFixed(3)})`
          );
          grad.addColorStop(1, `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(pxOff, pyOff, r * 1.8, r * 0.95, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 2. Soaring Wildlife (2-depth curved-wing birds)
    if (fx.birds.enabled && fx.birds.density > 0) {
      const activeCount = Math.max(1, Math.round((fx.birds.density / 100) * this.birds.length));
      ctx.save();
      ctx.beginPath();
      ctx.rect(
        this.ax(0.13),
        this.ay(0.04),
        this.ax(0.87) - this.ax(0.13),
        this.ay(0.47) - this.ay(0.04)
      );
      ctx.clip();

      const birdRGB = lerpColor([22, 48, 70], [58, 44, 34], progress);
      for (let i = 0; i < activeCount; i++) {
        const b = this.birds[i];
        b.nx += b.vx * fx.birds.speed * dt;
        b.ny += b.vy * dt + Math.sin(t * 0.75 + b.phase) * 0.00022;
        if (b.nx > 0.9) {
          b.nx = 0.11;
          b.ny = 0.13 + ((i * 19) % 26) * 0.01;
        }
        const edgeFade = clamp(Math.min((b.nx - 0.13) / 0.08, (0.87 - b.nx) / 0.08), 0, 1);
        if (edgeFade <= 0.01) continue;

        const x = this.ax(b.nx) + parallax * this.ascale(12 * b.depth);
        const y = this.ay(b.ny);
        const s = this.ascale(b.size);
        const glideCycle = Math.sin(t * 0.65 + b.glideBias);
        const flapAmp = glideCycle > 0.45 ? 0.18 : 1.0;
        const wingY = Math.sin(t * b.flapSpeed + b.phase) * s * 0.58 * flapAmp;

        ctx.strokeStyle = `rgba(${birdRGB[0]},${birdRGB[1]},${birdRGB[2]},${(0.84 * b.depth * edgeFade).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.3, s * 0.18);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x - s * 1.18, y - wingY * 0.85);
        ctx.quadraticCurveTo(x - s * 0.55, y - s * 0.44 - wingY * 0.45, x, y);
        ctx.quadraticCurveTo(x + s * 0.55, y - s * 0.44 - wingY * 0.45, x + s * 1.18, y - wingY * 0.85);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Open-Water Specular Glints (clamped strictly inside central eroded lake)
    if (fx.glints.enabled && fx.glints.density > 0) {
      const activeCount = Math.max(1, Math.round((fx.glints.density / 100) * this.glints.length));
      const glintBoost = 0.28 + Math.sin(clamp(progress, 0, 1) * Math.PI * 0.85) * 0.75;
      const glintColor = lerpColor([255, 255, 255], [255, 232, 178], progress);
      for (let i = 0; i < activeCount; i++) {
        const g = this.glints[i];
        const twinkle = Math.pow(Math.max(0, Math.sin(t * g.speed * fx.glints.speed + g.phase)), 5);
        if (twinkle < 0.08) continue;
        const gx = this.ax(g.nx) + Math.sin(t * 1.2 + g.phase) * this.ascale(4);
        const gy = this.ay(g.ny);
        const gw = this.ascale(g.size * (2.6 + twinkle * 2.5));
        const gh = this.ascale(g.size * 0.52);
        ctx.fillStyle = `rgba(${glintColor[0]},${glintColor[1]},${glintColor[2]},${(twinkle * 0.7 * glintBoost).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, gw, gh, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Scroll-Reactive Volumetric God-Rays & Sun Motes
    if (fx.godRays.enabled && fx.godRays.density > 0) {
      const densityScale = fx.godRays.density / 75;
      const peak = fx.godRays.stagePeak;
      const rayIntensity = clamp(1 - Math.abs(progress - peak) / 0.5, 0, 1) * densityScale;
      const goldWarmth = smoothstep(clamp((progress - 0.5) / 0.5, 0, 1));
      if (rayIntensity > 0.02 || goldWarmth > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';

        if (rayIntensity > 0.02) {
          const rayColor = lerpColor([255, 250, 224], [255, 206, 134], goldWarmth);
          const beams = [
            { x0: 0.88, y0: -0.05, angle: 2.38, width: 150, len: 1050, alpha: 0.13 },
            { x0: 0.76, y0: -0.08, angle: 2.33, width: 110, len: 980, alpha: 0.1 },
            { x0: 0.96, y0: 0.08, angle: 2.44, width: 130, len: 920, alpha: 0.11 },
          ];
          for (let i = 0; i < beams.length; i++) {
            const b = beams[i];
            const pulse = 0.82 + 0.18 * Math.sin(t * 0.65 * fx.godRays.speed + i * 2.1);
            const a = clamp(b.alpha * rayIntensity * pulse, 0, 0.3);
            const ox = this.ax(b.x0) + parallax * this.ascale(10);
            const oy = this.ay(b.y0);
            const len = this.ascale(b.len);
            const ex = ox + Math.cos(b.angle) * len;
            const ey = oy + Math.sin(b.angle) * len;

            const grad = ctx.createLinearGradient(ox, oy, ex, ey);
            grad.addColorStop(0, `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},${a.toFixed(3)})`);
            grad.addColorStop(
              0.55,
              `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},${(a * 0.45).toFixed(3)})`
            );
            grad.addColorStop(1, `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},0)`);

            const nx = -Math.sin(b.angle) * this.ascale(b.width);
            const ny = Math.cos(b.angle) * this.ascale(b.width);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(ox - nx * 0.35, oy - ny * 0.35);
            ctx.lineTo(ox + nx * 0.35, oy + ny * 0.35);
            ctx.lineTo(ex + nx * 1.4, ey + ny * 1.4);
            ctx.lineTo(ex - nx * 1.4, ey - ny * 1.4);
            ctx.closePath();
            ctx.fill();
          }
        }

        const moteBoost = Math.max(rayIntensity, goldWarmth * densityScale);
        const moteColor = lerpColor([255, 252, 225], [255, 218, 138], goldWarmth);
        const activeMotes = Math.max(4, Math.round((fx.godRays.density / 100) * this.motes.length));
        for (let i = 0; i < activeMotes; i++) {
          const m = this.motes[i];
          m.nx += m.vx * fx.godRays.speed * dt;
          m.ny += m.vy * fx.godRays.speed * dt;
          if (m.ny < 0.12 || m.nx > 0.94) {
            m.nx = 0.12 + Math.random() * 0.72;
            m.ny = 0.85;
          }
          const glow = 0.35 + 0.65 * Math.sin(t * 1.8 + m.phase) ** 2;
          const a = clamp(glow * 0.52 * moteBoost, 0, 0.85);
          if (a < 0.03) continue;
          ctx.fillStyle = `rgba(${moteColor[0]},${moteColor[1]},${moteColor[2]},${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(this.ax(m.nx) + parallax * this.ascale(14), this.ay(m.ny), this.ascale(m.size), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 5. Falling Elements (Leaves / Petals / Snow / Embers)
    if (fx.falling.enabled && fx.falling.density > 0) {
      const activeCount = Math.max(2, Math.round((fx.falling.density / 100) * this.falling.length));
      const kind = fx.falling.kind;
      const leafPalettes: { lit: [[number, number, number], [number, number, number]]; dark: [[number, number, number], [number, number, number]] }[] = [
        { lit: [[98, 174, 68], [186, 198, 72]], dark: [[34, 92, 42], [78, 108, 38]] },
        { lit: [[126, 192, 74], [228, 198, 84]], dark: [[48, 112, 46], [108, 126, 44]] },
        { lit: [[74, 146, 62], [148, 166, 58]], dark: [[24, 72, 34], [58, 86, 32]] },
        { lit: [[148, 202, 86], [242, 204, 96]], dark: [[56, 122, 48], [122, 136, 46]] },
      ];
      const petalPalettes: { lit: [[number, number, number], [number, number, number]]; dark: [[number, number, number], [number, number, number]] }[] = [
        { lit: [[255, 224, 236], [255, 198, 214]], dark: [[232, 146, 176], [210, 124, 162]] },
        { lit: [[255, 238, 245], [255, 214, 226]], dark: [[240, 172, 198], [218, 144, 178]] },
      ];

      for (let i = 0; i < activeCount; i++) {
        const lf = this.falling[i];
        const dirY = kind === 'embers' ? -1 : 1;
        lf.ny += lf.vy * fx.falling.speed * dt * dirY;
        lf.nx +=
          (lf.vx * (0.75 + wind * 0.45) + Math.sin(t * lf.swayFreq + lf.phase) * lf.swayAmp) *
          fx.falling.speed *
          dt;
        lf.rot += lf.rotSpeed * dt;

        if (lf.ny > 1.06 || lf.ny < -0.08 || lf.nx < -0.06 || lf.nx > 1.06) {
          this.falling[i] = this.spawnFalling(lf.isSoft, false);
          if (kind === 'embers') this.falling[i].ny = 0.98;
          continue;
        }

        const depthPx = lf.isSoft ? 20 : 12;
        const x = this.ax(lf.nx) + parallax * this.ascale(depthPx);
        const y = this.ay(lf.ny);
        const s = this.ascale(lf.size);

        ctx.save();
        ctx.translate(x, y);

        if (kind === 'snow') {
          const r = Math.max(1.2, s * 0.34);
          ctx.fillStyle = `rgba(246, 250, 255, ${(lf.alpha * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        if (kind === 'embers') {
          const r = Math.max(1.2, s * 0.3);
          const glow = 0.65 + 0.35 * Math.sin(t * 4 + lf.phase);
          ctx.fillStyle = `rgba(255, 178, 72, ${(lf.alpha * glow).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        const flipScale = 0.28 + 0.72 * Math.abs(Math.cos(t * lf.flipSpeed + lf.phase));
        ctx.rotate(lf.rot);
        ctx.scale(1, flipScale);

        const palList = kind === 'petals' ? petalPalettes : leafPalettes;
        const pal = palList[lf.paletteIdx % palList.length];
        const litRGB = lerpColor(pal.lit[0], pal.lit[1], progress);
        const darkRGB = lerpColor(pal.dark[0], pal.dark[1], progress);

        const grad = ctx.createLinearGradient(-s, -s * 0.45, s, s * 0.45);
        grad.addColorStop(0, `rgba(${darkRGB[0]},${darkRGB[1]},${darkRGB[2]},${lf.alpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${litRGB[0]},${litRGB[1]},${litRGB[2]},${lf.alpha.toFixed(3)})`);
        grad.addColorStop(
          1,
          `rgba(${darkRGB[0]},${darkRGB[1]},${darkRGB[2]},${(lf.alpha * 0.9).toFixed(3)})`
        );

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-s * 1.05, 0);
        ctx.bezierCurveTo(-s * 0.45, -s * 0.62, s * 0.35, -s * 0.48, s * 1.05, -s * 0.04);
        ctx.bezierCurveTo(s * 0.35, s * 0.52, -s * 0.45, s * 0.46, -s * 1.05, 0);
        ctx.closePath();
        ctx.fill();

        if (kind === 'leaves') {
          ctx.strokeStyle = `rgba(232, 250, 198, ${(lf.alpha * 0.45).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.65, this.ascale(0.75));
          ctx.beginPath();
          ctx.moveTo(-s * 1.25, s * 0.06);
          ctx.quadraticCurveTo(0, -s * 0.05, s * 0.88, -s * 0.02);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 7. v3.0 Sprite Pack Shatter Physics & Energy VFX Pack (2.5D Foreground Occluded)
    const spriteCfg = fx.spriteEmitter ?? createDefaultSpriteEmitter(false);
    const energyCfg = fx.energyPack ?? createDefaultEnergyVfxPack(false);
    if ((spriteCfg.enabled || energyCfg.enabled) && this.config.aspectSet) {
      if (!this.vfxOffscreen && typeof document !== 'undefined') {
        this.vfxOffscreen = document.createElement('canvas');
      }
      if (this.vfxOffscreen) {
        const res = stepVfxSimulation(
          this.vfxState,
          dt,
          progress,
          this.config.aspectSet,
          spriteCfg,
          energyCfg,
          this.config.chargeLevel ?? 0
        );
        if (res.shatteredThisTick > 0) this.config.onShatterEvent?.();
        if (res.boltSpawnedThisTick) this.config.onBoltEvent?.();
        renderVfxEngineToCanvas(
          ctx,
          this.vfxOffscreen,
          this.fxCanvas.width,
          this.fxCanvas.height,
          t,
          progress,
          this.vfxState,
          this.config.aspectSet,
          spriteCfg,
          energyCfg,
          this.spriteImages,
          res.activeRadius,
          this.config.chargeLevel ?? 0,
          this.occlusionBrushImg
        );
      }
    }
  }

  private loop = (now: number) => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0.008, (now - this.lastNow) * 0.001));
    this.lastNow = now;
    const t = now * 0.001;

    this.smoothMouseX += (this.mouseX - this.smoothMouseX) * 0.06;
    const wind = getUnifiedWindGust(
      t,
      this.config.fxSettings.windBase,
      this.config.fxSettings.windGustStrength
    );

    this.renderBase(t, this.config.progress, wind);
    this.renderFx(t, dt, this.config.progress, wind, -this.smoothMouseX);

    if (this.isSoftwareGl) {
      this.paceTimerId = window.setTimeout(() => {
        this.paceTimerId = null;
        if (!this.destroyed) {
          this.rafId = requestAnimationFrame(this.loop);
        }
      }, 40);
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  /**
   * Waits briefly for all configured keyframe images to finish decoding before deterministic capture.
   */
  public async waitUntilAssetsReady(timeoutMs = 4500): Promise<void> {
    const expectedCount = this.loadedSrcs.filter(Boolean).length;
    if (expectedCount === 0) return;
    const deadline = performance.now() + Math.max(250, timeoutMs);
    while (!this.destroyed && performance.now() < deadline) {
      const readyCount = this.images.filter((img) => Boolean(img && img.naturalWidth > 0)).length;
      if (readyCount >= expectedCount) {
        this.resize();
        return;
      }
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 40);
      });
    }
    this.resize();
  }

  /**
   * Renders a single deterministic frame (WebGL + 2D FX) for offline loop video capture.
   */
  public renderFrameAt(elapsedSec: number, dtSec: number, progress: number): void {
    if (this.destroyed) return;
    const clampedProgress = clamp(progress, 0, 1);
    const safeDt = Math.min(0.05, Math.max(0.008, dtSec));
    this.config = { ...this.config, progress: clampedProgress };
    const wind = getUnifiedWindGust(
      elapsedSec,
      this.config.fxSettings.windBase,
      this.config.fxSettings.windGustStrength
    );
    this.renderBase(elapsedSec, clampedProgress, wind);
    this.renderFx(elapsedSec, safeDt, clampedProgress, wind, 0);
  }

  public destroy() {
    this.destroyed = true;
    if (this.paceTimerId !== null) {
      clearTimeout(this.paceTimerId);
      this.paceTimerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.gl) {
      for (const tex of this.kfTextures) {
        if (tex) this.gl.deleteTexture(tex);
      }
      this.kfTextures = [];
      if (this.maskTex) {
        this.gl.deleteTexture(this.maskTex);
        this.maskTex = null;
      }
      if (this.prog) {
        this.gl.deleteProgram(this.prog);
        this.prog = null;
      }
    }
  }
}
