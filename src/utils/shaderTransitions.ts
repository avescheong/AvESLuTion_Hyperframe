import type {
  ColorGradePresetId,
  ColorGradeSettings,
  ShaderTransitionId,
} from '../types/hyperframe';

export interface SceneCameraTransform {
  scale: number;
  translateXPercent: number;
  translateYPercent: number;
  rotateDeg: number;
  focalX: number; // 0..100
  focalY: number; // 0..100
}

export interface ShaderTransitionMeta {
  id: ShaderTransitionId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface ColorGradePresetMeta {
  id: ColorGradePresetId;
  label: string;
  description: string;
  swatch: [string, string];
  settings: ColorGradeSettings;
}

export const DEFAULT_COLOR_GRADE: ColorGradeSettings = {
  preset: 'neutral',
  exposure: 0,
  contrast: 1.0,
  saturation: 1.0,
  warmth: 0,
  grain: 0,
};

export const COLOR_GRADE_PRESETS: ColorGradePresetMeta[] = [
  {
    id: 'neutral',
    label: 'Neutral Raw',
    description: 'True-to-source tones with zero color shift or grain.',
    swatch: ['#64748B', '#CBD5E1'],
    settings: { ...DEFAULT_COLOR_GRADE },
  },
  {
    id: 'cobalt-cinema',
    label: 'Cobalt Cinema',
    description: 'Crisp blue-steel shadows with elevated editorial contrast.',
    swatch: ['#1D4ED8', '#38BDF8'],
    settings: {
      preset: 'cobalt-cinema',
      exposure: 0.04,
      contrast: 1.14,
      saturation: 1.08,
      warmth: -0.22,
      grain: 0.08,
    },
  },
  {
    id: 'warm-kodak',
    label: 'Warm Kodak',
    description: 'Golden amber highlights and nostalgic 35mm film grain.',
    swatch: ['#D97706', '#FDE68A'],
    settings: {
      preset: 'warm-kodak',
      exposure: 0.06,
      contrast: 1.1,
      saturation: 1.18,
      warmth: 0.26,
      grain: 0.14,
    },
  },
  {
    id: 'noir-matte',
    label: 'Noir Matte',
    description: 'High-contrast monochrome editorial grade with silver grain.',
    swatch: ['#0F172A', '#94A3B8'],
    settings: {
      preset: 'noir-matte',
      exposure: -0.04,
      contrast: 1.26,
      saturation: 0.08,
      warmth: -0.05,
      grain: 0.18,
    },
  },
  {
    id: 'emerald-editorial',
    label: 'Teal Editorial',
    description: 'Rich moody midtones tuned for architectural & tech films.',
    swatch: ['#0F766E', '#5EEAD4'],
    settings: {
      preset: 'emerald-editorial',
      exposure: -0.02,
      contrast: 1.16,
      saturation: 0.94,
      warmth: -0.12,
      grain: 0.1,
    },
  },
];

export function getColorGradePreset(id: ColorGradePresetId): ColorGradeSettings {
  const found = COLOR_GRADE_PRESETS.find((p) => p.id === id);
  return found ? { ...found.settings } : { ...DEFAULT_COLOR_GRADE };
}

export function resolveColorGrade(raw?: Partial<ColorGradeSettings> | null): ColorGradeSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_COLOR_GRADE };
  const validPresets = new Set<ColorGradePresetId>([
    'neutral',
    'cobalt-cinema',
    'warm-kodak',
    'noir-matte',
    'emerald-editorial',
  ]);
  const preset: ColorGradePresetId =
    raw.preset && validPresets.has(raw.preset) ? raw.preset : 'neutral';
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  return {
    preset,
    exposure: clamp(raw.exposure, -0.5, 0.5, 0),
    contrast: clamp(raw.contrast, 0.7, 1.4, 1.0),
    saturation: clamp(raw.saturation, 0.0, 1.6, 1.0),
    warmth: clamp(raw.warmth, -0.4, 0.4, 0),
    grain: clamp(raw.grain, 0.0, 0.35, 0),
  };
}

export function buildCanvasColorFilter(raw?: Partial<ColorGradeSettings> | null): string {
  const g = resolveColorGrade(raw);
  const brightness = Math.pow(2, g.exposure).toFixed(3);
  const contrast = g.contrast.toFixed(3);
  const saturate = g.saturation.toFixed(3);
  const sepia = g.warmth > 0.05 ? ` sepia(${(g.warmth * 0.45).toFixed(3)})` : '';
  return `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})${sepia}`;
}

export const SHADER_TRANSITIONS: ShaderTransitionMeta[] = [
  {
    id: 'cross-dissolve',
    label: 'Cross Dissolve',
    shortLabel: 'Dissolve',
    description: 'Smooth optical luminance blend between adjacent scenes.',
  },
  {
    id: 'directional-wipe',
    label: 'Directional Wipe',
    shortLabel: 'Wipe',
    description: 'Soft-feathered cinema sweep revealing the incoming frame.',
  },
  {
    id: 'radial-reveal',
    label: 'Radial Iris Reveal',
    shortLabel: 'Iris',
    description: 'Expanding circular iris aperture from center focal point.',
  },
  {
    id: 'zoom-blur',
    label: 'Whip Zoom Blur',
    shortLabel: 'Zoom Blur',
    description: 'Directional radial zoom-push crossfade for kinetic pacing.',
  },
  {
    id: 'luma-fade',
    label: 'Luma Threshold',
    shortLabel: 'Luma',
    description: 'Highlights bloom through first, followed by midtones and shadows.',
  },
  {
    id: 'film-burn',
    label: 'Warm Film Burn',
    shortLabel: 'Film Burn',
    description: 'Organic amber light-leak flash bridging dramatic cuts.',
  },
];

const TRANSITION_INDEX: Record<ShaderTransitionId, number> = {
  'cross-dissolve': 0,
  'directional-wipe': 1,
  'radial-reveal': 2,
  'zoom-blur': 3,
  'luma-fade': 4,
  'film-burn': 5,
};

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform vec2 uSizeA;
uniform vec2 uSizeB;
uniform vec2 uCanvasSize;

uniform vec4 uCamA;   // scale, txPct, tyPct, rotRad
uniform vec2 uFocalA; // 0..1
uniform vec4 uCamB;   // scale, txPct, tyPct, rotRad
uniform vec2 uFocalB; // 0..1

uniform vec4 uGradeA; // exposure, contrast, saturation, warmth
uniform vec4 uGradeB; // exposure, contrast, saturation, warmth
uniform vec2 uGrain;  // grainA, grainB
uniform float uTime;

uniform float uProgress;   // 0..1
uniform int uTransition;   // 0..5

vec2 mapCoverUv(vec2 uv, vec2 imgSize, vec2 canvasSize, vec4 cam, vec2 focal) {
  vec2 p = uv - 0.5;
  p -= vec2(cam.y / 100.0, cam.z / 100.0);
  float c = cos(-cam.w);
  float s = sin(-cam.w);
  float aspect = canvasSize.x / max(1.0, canvasSize.y);
  p.x *= aspect;
  p = mat2(c, -s, s, c) * p;
  p.x /= aspect;
  p /= max(0.01, cam.x * 1.015);
  vec2 baseUv = p + 0.5;

  float srcRatio = imgSize.x / max(1.0, imgSize.y);
  float dstRatio = canvasSize.x / max(1.0, canvasSize.y);
  vec2 scaleCrop = vec2(1.0);
  if (srcRatio > dstRatio) {
    scaleCrop.x = dstRatio / srcRatio;
  } else {
    scaleCrop.y = srcRatio / dstRatio;
  }
  vec2 offset = (1.0 - scaleCrop) * focal;
  return clamp(baseUv * scaleCrop + offset, 0.001, 0.999);
}

vec3 applyGrade(vec3 rgb, vec4 g, float grainAmt, vec2 uv) {
  vec3 c = rgb * exp2(g.x);
  c = (c - 0.5) * g.y + 0.5;
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(luma), c, g.z);
  c.r += g.w * 0.22;
  c.g += g.w * 0.04;
  c.b -= g.w * 0.22;
  if (grainAmt > 0.001) {
    float seed = dot(floor(uv * uCanvasSize * 0.5) + floor(uTime * 24.0) * 17.0, vec2(12.9898, 78.233));
    float noise = fract(sin(seed) * 43758.5453) - 0.5;
    c += noise * grainAmt * 0.26;
  }
  return clamp(c, 0.0, 1.0);
}

vec4 sampleSceneA(vec2 uv) {
  vec4 raw = texture(uTexA, mapCoverUv(uv, uSizeA, uCanvasSize, uCamA, uFocalA));
  return vec4(applyGrade(raw.rgb, uGradeA, uGrain.x, uv), 1.0);
}

vec4 sampleSceneB(vec2 uv) {
  vec4 raw = texture(uTexB, mapCoverUv(uv, uSizeB, uCanvasSize, uCamB, uFocalB));
  return vec4(applyGrade(raw.rgb, uGradeB, uGrain.y, uv), 1.0);
}

void main() {
  float t = clamp(uProgress, 0.0, 1.0);
  if (t <= 0.0005) {
    outColor = sampleSceneA(vUv);
    return;
  }
  if (t >= 0.9995) {
    outColor = sampleSceneB(vUv);
    return;
  }

  vec4 colA = sampleSceneA(vUv);
  vec4 colB = sampleSceneB(vUv);

  if (uTransition == 0) {
    float e = smoothstep(0.0, 1.0, t);
    outColor = mix(colA, colB, e);
    return;
  }

  if (uTransition == 1) {
    float sweep = vUv.x * 0.85 + vUv.y * 0.15;
    float edge = mix(-0.18, 1.18, smoothstep(0.0, 1.0, t));
    float mask = smoothstep(edge - 0.16, edge + 0.16, sweep);
    outColor = mix(colB, colA, mask);
    return;
  }

  if (uTransition == 2) {
    vec2 centered = vUv - 0.5;
    centered.x *= uCanvasSize.x / max(1.0, uCanvasSize.y);
    float dist = length(centered);
    float maxR = length(vec2(0.5 * (uCanvasSize.x / max(1.0, uCanvasSize.y)), 0.5)) + 0.15;
    float radius = smoothstep(0.0, 1.0, t) * maxR;
    float mask = smoothstep(radius - 0.12, radius + 0.12, dist);
    outColor = mix(colB, colA, mask);
    return;
  }

  if (uTransition == 3) {
    float strength = sin(t * 3.14159265) * 0.12;
    vec2 dir = vUv - 0.5;
    vec4 accA = vec4(0.0);
    vec4 accB = vec4(0.0);
    for (int i = 0; i < 5; i++) {
      float f = (float(i) / 4.0) - 0.5;
      accA += sampleSceneA(vUv - dir * strength * (1.0 + f));
      accB += sampleSceneB(vUv + dir * strength * (1.0 - f));
    }
    outColor = mix(accA / 5.0, accB / 5.0, smoothstep(0.08, 0.92, t));
    return;
  }

  if (uTransition == 4) {
    float luma = dot(colB.rgb, vec3(0.299, 0.587, 0.114));
    float threshold = mix(-0.25, 1.25, t);
    float mask = smoothstep(threshold - 0.22, threshold + 0.22, 1.0 - luma);
    outColor = mix(colB, colA, mask);
    return;
  }

  // Warm Film Burn (transition == 5)
  float flash = sin(t * 3.14159265);
  float glow = pow(flash, 1.6);
  float wave = sin(vUv.x * 5.0 + t * 4.0) * 0.5 + 0.5;
  vec3 burnColor = mix(vec3(1.0, 0.42, 0.12), vec3(1.0, 0.84, 0.48), wave);
  vec4 base = mix(colA, colB, smoothstep(0.15, 0.85, t));
  outColor = vec4(clamp(base.rgb + burnColor * glow * 0.65, 0.0, 1.0), 1.0);
}
`;

export class WebGLTransitionRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private texA: WebGLTexture | null = null;
  private texB: WebGLTexture | null = null;
  private lastSourceA: TexImageSource | null = null;
  private lastSourceB: TexImageSource | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement) {
    try {
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      if (!gl) return;

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) return;

      const prog = gl.createProgram();
      if (!prog) return;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return;
      }

      const vao = gl.createVertexArray();
      const buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);

      this.gl = gl;
      this.program = prog;
      this.vao = vao;
      this.vbo = buf;
      this.texA = this.createTexture(gl);
      this.texB = this.createTexture(gl);

      const names = [
        'uTexA',
        'uTexB',
        'uSizeA',
        'uSizeB',
        'uCanvasSize',
        'uCamA',
        'uFocalA',
        'uCamB',
        'uFocalB',
        'uGradeA',
        'uGradeB',
        'uGrain',
        'uTime',
        'uProgress',
        'uTransition',
      ];
      for (const name of names) {
        this.uniforms[name] = gl.getUniformLocation(prog, name);
      }
    } catch {
      this.gl = null;
    }
  }

  public isReady(): boolean {
    return Boolean(this.gl && this.program && this.vao && this.texA && this.texB);
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    src: string
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private createTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  private uploadTexture(
    unit: number,
    tex: WebGLTexture,
    source: TexImageSource,
    isSlotA: boolean
  ) {
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const prev = isSlotA ? this.lastSourceA : this.lastSourceB;
    if (prev !== source) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      if (isSlotA) this.lastSourceA = source;
      else this.lastSourceB = source;
    }
  }

  public render(params: {
    sourceA: TexImageSource;
    sizeA: [number, number];
    camA: SceneCameraTransform;
    gradeA?: ColorGradeSettings;
    sourceB: TexImageSource;
    sizeB: [number, number];
    camB: SceneCameraTransform;
    gradeB?: ColorGradeSettings;
    transition: ShaderTransitionId;
    progress: number;
    timeSec?: number;
    width: number;
    height: number;
  }): boolean {
    if (!this.isReady()) return false;
    const gl = this.gl!;
    const {
      sourceA,
      sizeA,
      camA,
      sourceB,
      sizeB,
      camB,
      transition,
      progress,
      timeSec = 0,
      width,
      height,
    } = params;
    const gA = resolveColorGrade(params.gradeA);
    const gB = resolveColorGrade(params.gradeB);

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    this.uploadTexture(0, this.texA!, sourceA, true);
    this.uploadTexture(1, this.texB!, sourceB, false);

    gl.uniform1i(this.uniforms.uTexA, 0);
    gl.uniform1i(this.uniforms.uTexB, 1);
    gl.uniform2f(this.uniforms.uSizeA, sizeA[0], sizeA[1]);
    gl.uniform2f(this.uniforms.uSizeB, sizeB[0], sizeB[1]);
    gl.uniform2f(this.uniforms.uCanvasSize, width, height);

    gl.uniform4f(
      this.uniforms.uCamA,
      camA.scale,
      camA.translateXPercent,
      camA.translateYPercent,
      (camA.rotateDeg * Math.PI) / 180
    );
    gl.uniform2f(this.uniforms.uFocalA, camA.focalX / 100, camA.focalY / 100);

    gl.uniform4f(
      this.uniforms.uCamB,
      camB.scale,
      camB.translateXPercent,
      camB.translateYPercent,
      (camB.rotateDeg * Math.PI) / 180
    );
    gl.uniform2f(this.uniforms.uFocalB, camB.focalX / 100, camB.focalY / 100);

    gl.uniform4f(this.uniforms.uGradeA, gA.exposure, gA.contrast, gA.saturation, gA.warmth);
    gl.uniform4f(this.uniforms.uGradeB, gB.exposure, gB.contrast, gB.saturation, gB.warmth);
    gl.uniform2f(this.uniforms.uGrain, gA.grain, gB.grain);
    gl.uniform1f(this.uniforms.uTime, timeSec);

    gl.uniform1f(this.uniforms.uProgress, Math.max(0, Math.min(1, progress)));
    gl.uniform1i(this.uniforms.uTransition, TRANSITION_INDEX[transition] ?? 0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    return true;
  }

  public dispose(loseContext = false): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.texA) gl.deleteTexture(this.texA);
    if (this.texB) gl.deleteTexture(this.texB);
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program);
    if (loseContext) {
      try {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // Ignore if context is already lost
      }
    }
    this.texA = null;
    this.texB = null;
    this.vbo = null;
    this.vao = null;
    this.program = null;
    this.lastSourceA = null;
    this.lastSourceB = null;
    this.gl = null;
  }
}

/**
 * High-fidelity Canvas 2D fallback renderer for all 6 transition styles + color grading
 * (used when WebGL2 is unavailable or inside ultra-lightweight exported bundles).
 */
export function drawCanvas2DTransition(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: {
    sourceA: CanvasImageSource;
    sizeA: [number, number];
    camA: SceneCameraTransform;
    gradeA?: ColorGradeSettings;
    sourceB: CanvasImageSource;
    sizeB: [number, number];
    camB: SceneCameraTransform;
    gradeB?: ColorGradeSettings;
    transition: ShaderTransitionId;
    progress: number;
  }
): void {
  const { sourceA, sizeA, camA, gradeA, sourceB, sizeB, camB, gradeB, transition, progress } =
    params;
  const t = Math.max(0, Math.min(1, progress));

  const drawScene = (
    src: CanvasImageSource,
    [srcW, srcH]: [number, number],
    cam: SceneCameraTransform,
    grade: ColorGradeSettings | undefined,
    alpha: number,
    extraScale = 1
  ) => {
    if (srcW <= 0 || srcH <= 0 || alpha <= 0.001) return;
    const g = resolveColorGrade(grade);
    ctx.save();
    ctx.globalAlpha = alpha;
    if ('filter' in ctx) {
      ctx.filter = buildCanvasColorFilter(g);
    }
    ctx.translate(
      width / 2 + (cam.translateXPercent / 100) * width,
      height / 2 + (cam.translateYPercent / 100) * height
    );
    ctx.rotate((cam.rotateDeg * Math.PI) / 180);
    ctx.scale(cam.scale * extraScale * 1.015, cam.scale * extraScale * 1.015);
    const sr = srcW / srcH;
    const dr = width / height;
    const cw = sr > dr ? srcH * dr : srcW;
    const ch = sr > dr ? srcH : srcW / dr;
    const sx = (srcW - cw) * (cam.focalX / 100);
    const sy = (srcH - ch) * (cam.focalY / 100);
    ctx.drawImage(src, sx, sy, cw, ch, -width / 2, -height / 2, width, height);
    ctx.restore();

    if (Math.abs(g.warmth) > 0.04) {
      ctx.save();
      ctx.globalAlpha = alpha * Math.abs(g.warmth) * 0.25;
      ctx.fillStyle = g.warmth > 0 ? '#f59e0b' : '#2563eb';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  };

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (t <= 0.001) {
    drawScene(sourceA, sizeA, camA, gradeA, 1);
    return;
  }
  if (t >= 0.999) {
    drawScene(sourceB, sizeB, camB, gradeB, 1);
    return;
  }

  const smooth = t * t * (3 - 2 * t);
  drawScene(sourceA, sizeA, camA, gradeA, 1);

  if (transition === 'directional-wipe') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width * smooth, height);
    ctx.clip();
    drawScene(sourceB, sizeB, camB, gradeB, 1);
    ctx.restore();
  } else if (transition === 'radial-reveal') {
    ctx.save();
    ctx.beginPath();
    const maxR = Math.hypot(width / 2, height / 2) * 1.08;
    ctx.arc(width / 2, height / 2, maxR * smooth, 0, Math.PI * 2);
    ctx.clip();
    drawScene(sourceB, sizeB, camB, gradeB, 1);
    ctx.restore();
  } else if (transition === 'zoom-blur') {
    const push = Math.sin(t * Math.PI) * 0.14;
    drawScene(sourceA, sizeA, camA, gradeA, 1 - smooth, 1 + push);
    drawScene(sourceB, sizeB, camB, gradeB, smooth, 1 + (1 - smooth) * 0.16);
  } else if (transition === 'luma-fade') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawScene(sourceB, sizeB, camB, gradeB, Math.min(1, smooth * 1.15) * 0.55);
    ctx.restore();
    drawScene(sourceB, sizeB, camB, gradeB, smooth);
  } else if (transition === 'film-burn') {
    drawScene(sourceB, sizeB, camB, gradeB, smooth);
    const glow = Math.pow(Math.sin(t * Math.PI), 1.5);
    const grad = ctx.createRadialGradient(
      width * 0.65,
      height * 0.4,
      width * 0.05,
      width * 0.5,
      height * 0.5,
      width * 0.85
    );
    grad.addColorStop(0, `rgba(255, 214, 122, ${(glow * 0.72).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${(glow * 0.45).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    drawScene(sourceB, sizeB, camB, gradeB, smooth);
  }
}
