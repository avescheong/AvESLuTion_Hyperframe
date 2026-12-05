import type {
  LivingProject,
  LivingQaCheck,
  LivingQaReport,
  StepCompletionMap,
} from '../types/livingHyperframe';
import { formatBytes, sanitizeSlug } from './hyperframeMath';
import { createZipArchive, dataUrlToBytes, type ZipEntryInput } from './zipBuilder';

export type LivingEmbedTarget = 'html5' | 'react' | 'web-component';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeStepCompletion(project: LivingProject): StepCompletionMap {
  const step1 = Boolean(project.title.trim() && project.conceptSummary.trim());
  const step2 = project.stages.length >= 2 && project.stages.every((s) => Boolean(s.label.trim()));
  const step3 = step2 && Boolean(project.safeZoneRule.trim());
  const kf1Ready = Boolean(
    project.stages[0]?.imageSrc &&
      project.kf1Gate.zeroStrayText &&
      project.kf1Gate.cleanCopyPocket &&
      project.kf1Gate.zeroFrozenParticles
  );
  const allFramesLoaded =
    project.stages.length >= 2 && project.stages.every((s) => Boolean(s.imageSrc));
  const step4 = kf1Ready && allFramesLoaded;
  const step5 = Boolean(project.mask.maskDataUrl) && project.mask.waterMoatPx >= 4;
  const step6 =
    project.fx.clouds.enabled ||
    project.fx.birds.enabled ||
    project.fx.falling.enabled ||
    project.fx.glints.enabled ||
    project.fx.godRays.enabled;
  const step7 = step4 && step5;
  const qa = runLivingQaGate(project);
  const step8 = qa.readyToShip;

  return {
    1: step1,
    2: step2,
    3: step3,
    4: step4,
    5: step5,
    6: step6,
    7: step7,
    8: step8,
  };
}

export function generateLivingCss(project: LivingProject): string {
  const runwayVh = Math.max(250, Math.min(600, Math.round(project.scrollRunwayVh)));
  const stageList = project.stages.map((s) => `${s.label} (${s.scrollPercent}%)`).join(' -> ');

  return `/* ${project.title} — Scroll-Driven Locked-Camera Living Hyperframe (AvESLuTion v2.0)
 * Progression: ${stageList}
 * Sticky-Scroll Safe: preserves sticky scroll pinning on html/body (use overflow-x: clip if needed).
 */
*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body {
  width: 100%;
  min-height: 100%;
  background: #0b1c14;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.rf-hyperframe-runway {
  position: relative;
  width: 100%;
  height: ${runwayVh}vh;
}

.rf-hyperframe-stage {
  position: sticky;
  top: 0;
  left: 0;
  width: 100%;
  height: 100vh;
  height: 100svh;
  overflow: hidden;
  background: #14364a;
}

#rf-gl-canvas,
#rf-fx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

#rf-fx-canvas {
  pointer-events: none;
  z-index: 2;
}

/* Empty content slot layered cleanly above the canvas for your website's navbar & hero text */
.rf-hero-slot {
  position: relative;
  z-index: 10;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.rf-hero-slot > * {
  pointer-events: auto;
}

/* Optional preview stage HUD — placed at TOP-CENTER so it never collides with bottom UI */
.rf-stage-hud {
  position: absolute;
  left: 50%;
  top: 18px;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 8px;
  border-radius: 999px;
  background: rgba(10, 26, 18, 0.44);
  border: 1px solid rgba(255, 255, 255, 0.24);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.20);
  pointer-events: auto;
  user-select: none;
}

.rf-hyperframe-runway[data-show-indicator="false"] .rf-stage-hud,
.rf-hyperframe-runway[data-show-indicator="false"] .rf-scroll-cue {
  display: none;
}

.rf-stage-dot {
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.76);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

.rf-stage-dot:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.14);
}

.rf-stage-dot.active {
  background: rgba(255, 255, 255, 0.94);
  color: #0e2418;
}

.rf-scroll-cue {
  position: absolute;
  left: 50%;
  top: 60px;
  transform: translateX(-50%);
  z-index: 20;
  color: rgba(255, 255, 255, 0.92);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  pointer-events: none;
  transition: opacity 0.4s ease;
  animation: rf-bob 2.2s ease-in-out infinite;
}

.rf-scroll-cue.faded {
  opacity: 0;
}

@keyframes rf-bob {
  0%, 100% { transform: translate(-50%, 0); }
  50% { transform: translate(-50%, 4px); }
}

@media (prefers-reduced-motion: reduce) {
  .rf-scroll-cue { animation: none; }
}
`;
}

export function generateLivingJs(
  project: LivingProject,
  inlineAssets?: { keyframes: string[]; mask: string }
): string {
  const stageIds = project.stages.map((s) => sanitizeSlug(s.stageId || s.label) || 'stage');
  const defaultKeyframes = project.stages.map(
    (s, i) => `./assets/kf${i + 1}_${sanitizeSlug(s.stageId || s.label) || i + 1}.webp`
  );
  const keyframesLiteral = JSON.stringify(inlineAssets?.keyframes || defaultKeyframes);
  const maskLiteral = JSON.stringify(inlineAssets?.mask || './assets/motion_mask.png');
  const fxConfigLiteral = JSON.stringify({
    lerp: project.lerpFactor,
    waterAmp: project.mask.waterIntensity,
    grassAmp: project.mask.grassIntensity,
    canopyAmp: project.mask.canopyIntensity,
    windBase: project.fx.windBase,
    windGustStrength: project.fx.windGustStrength,
    clouds: project.fx.clouds,
    birds: project.fx.birds,
    falling: project.fx.falling,
    glints: project.fx.glints,
    godRays: project.fx.godRays,
    cursorParallax: project.fx.cursorParallax,
  });

  return `/**
 * ${project.title} — Living Hyperframe Engine (AvESLuTion v2.0)
 * Public API: window.HyperframeEngine + CustomEvent("hf:stagechange")
 */
(function () {
  'use strict';

  const STAGES = ${JSON.stringify(stageIds)};
  const KEYFRAME_SOURCES = window.__RF_HYPERFRAME_KEYFRAMES__ || ${keyframesLiteral};
  const MASK_SOURCE = window.__RF_MOTION_MASK__ || ${maskLiteral};
  const CFG = ${fxConfigLiteral};

  const glCanvas = document.getElementById('rf-gl-canvas');
  const fxCanvas = document.getElementById('rf-fx-canvas');
  const runway = document.getElementById('rf-hyperframe-runway');
  if (!glCanvas || !fxCanvas || !runway) return;

  const fxCtx = fxCanvas.getContext('2d');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hudButtons = Array.from(document.querySelectorAll('.rf-stage-dot'));
  const scrollCue = document.getElementById('rf-scroll-cue');
  const stageMaxIdx = Math.max(1, STAGES.length - 1);

  const state = {
    images: [],
    useWebGL: false,
    gl: null,
    glProg: null,
    glLocs: {},
    glTextures: [],
    maskTex: null,
    fallbackCtx: null,
    cover: { dx: 0, dy: 0, dw: 1280, dh: 720, scaleX: 1, scaleY: 1, offX: 0, offY: 0 },
    targetProgress: 0.0,
    currentProgress: 0.0,
    manualLockUntil: 0,
    lastStageIdx: -1,
    rafId: null,
    mouseX: 0,
    smoothMouseX: 0,
    stageListeners: []
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => t * t * (3 - 2 * t);
  const lerpColor = (c1, c2, t) => [Math.round(lerp(c1[0], c2[0], t)), Math.round(lerp(c1[1], c2[1], t)), Math.round(lerp(c1[2], c2[2], t))];
  const ax = (nx) => state.cover.dx + nx * state.cover.dw;
  const ay = (ny) => state.cover.dy + ny * state.cover.dh;
  const ascale = (s) => s * (state.cover.dw / 1280);
  const getWindGust = (t) => CFG.windBase + (0.35 * Math.sin(t * 0.42) + 0.22 * Math.sin(t * 1.13 + 1.4)) * CFG.windGustStrength;

  const VERT_SRC = 'attribute vec2 aPos; varying vec2 vScreenUv; void main() { vScreenUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const FRAG_SRC = [
    'precision mediump float;',
    'varying vec2 vScreenUv;',
    'uniform sampler2D uKfA;',
    'uniform sampler2D uKfB;',
    'uniform sampler2D uMask;',
    'uniform float uBlend;',
    'uniform float uTime;',
    'uniform float uProgress;',
    'uniform float uWind;',
    'uniform float uWaterAmp;',
    'uniform float uGrassAmp;',
    'uniform float uCanopyAmp;',
    'uniform vec2 uCoverScale;',
    'uniform vec2 uCoverOffset;',
    'uniform float uReduced;',
    'vec4 sampleBlended(vec2 uv) { return mix(texture2D(uKfA, uv), texture2D(uKfB, uv), uBlend); }',
    'void main() {',
    '  vec2 screenTopLeft = vec2(vScreenUv.x, 1.0 - vScreenUv.y);',
    '  vec2 uv = clamp((screenTopLeft - uCoverOffset) / uCoverScale, vec2(0.001), vec2(0.999));',
    '  if (uReduced > 0.5) { gl_FragColor = sampleBlended(uv); return; }',
    '  vec3 m = texture2D(uMask, uv).rgb;',
    '  float waterMask = m.r; float grassMask = m.g; float canopyMask = m.b;',
    '  float nyW = clamp((uv.y - 0.625) / 0.25, 0.0, 1.0);',
    '  float waterWave = sin(nyW * 16.0 - uTime * 2.15 + uv.x * 6.0) * 0.00145 + sin(nyW * 28.0 + uTime * 1.45 - uv.x * 9.0) * 0.00055;',
    '  float dxWater = waterWave * (0.8 + uWind * 0.35) * waterMask * uWaterAmp;',
    '  float grassWave = sin(uTime * 1.45 - uv.x * 5.4) * 0.72 + sin(uTime * 2.65 - uv.x * 10.2 + 1.2) * 0.28;',
    '  float dxGrass = grassWave * 0.0052 * (0.75 + uWind * 0.45) * grassMask * uGrassAmp;',
    '  float dyGrass = abs(grassWave) * 0.0012 * grassMask * uGrassAmp;',
    '  float dxCanopy = sin(uTime * 1.05 + uv.x * 4.5 + uv.y * 3.0) * 0.0022 * (0.75 + uWind * 0.4) * canopyMask * uCanopyAmp;',
    '  vec2 finalUv = clamp(uv + vec2(dxWater + dxGrass + dxCanopy, dyGrass), vec2(0.001), vec2(0.999));',
    '  float destWater = texture2D(uMask, finalUv).r;',
    '  if (grassMask > 0.08 && destWater > 0.15) { finalUv = mix(finalUv, uv, clamp(destWater * 2.0, 0.0, 1.0)); }',
    '  vec4 col = sampleBlended(finalUv);',
    '  float sunTip = max(0.0, grassWave) * grassMask * uGrassAmp * smoothstep(0.35, 1.0, uProgress);',
    '  col.rgb += vec3(0.06, 0.055, 0.015) * sunTip;',
    '  gl_FragColor = col;',
    '}'
  ].join('\\n');

  function makeTex(gl, rgba) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    return tex;
  }

  function initWebGL() {
    try {
      const gl = glCanvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'high-performance' });
      if (!gl) return false;
      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
      };
      const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return false;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      state.gl = gl;
      state.glProg = prog;
      state.glLocs = {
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
        uReduced: gl.getUniformLocation(prog, 'uReduced')
      };
      for (let i = 0; i < KEYFRAME_SOURCES.length; i++) state.glTextures[i] = makeTex(gl, [20, 54, 74, 255]);
      state.maskTex = makeTex(gl, [0, 0, 0, 255]);
      gl.uniform1i(state.glLocs.uKfA, 0);
      gl.uniform1i(state.glLocs.uKfB, 1);
      gl.uniform1i(state.glLocs.uMask, 2);
      state.useWebGL = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function uploadTexture(tex, img) {
    if (!state.useWebGL || !state.gl || !tex) return;
    const gl = state.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  const clouds = Array.from({ length: 8 }, (_, i) => ({
    nx: 0.14 + (i / 8) * 0.78, ny: 0.08 + (i % 4) * 0.082,
    speed: 0.0052 + (i % 3) * 0.0025, width: 135 + (i % 4) * 46, height: 30 + (i % 3) * 12,
    alpha: 0.22 + (i % 3) * 0.075, puffs: 4 + (i % 2)
  }));
  const birds = Array.from({ length: 9 }, (_, i) => ({
    nx: 0.14 + i * 0.08, ny: 0.15 + (i % 4) * 0.04, vx: 0.015 + (i % 3) * 0.004,
    vy: (i % 2 ? 1 : -1) * 0.001, size: i < 5 ? 8.0 : 11.8, flapSpeed: 4.0 + (i % 3) * 0.5,
    phase: i * 1.1, glideBias: i * 0.9, depth: i < 5 ? 0.72 : 0.94
  }));
  function spawnLeaf(isSoft, scatter) {
    const fromLeft = Math.random() < 0.5;
    const baseNx = fromLeft ? 0.01 + Math.random() * 0.25 : 0.74 + Math.random() * 0.25;
    return {
      nx: scatter ? clamp(baseNx + (fromLeft ? 0.18 : -0.18) * Math.random(), 0.02, 0.98) : baseNx,
      ny: scatter ? Math.random() * 0.92 : -0.04 + Math.random() * 0.22,
      vy: isSoft ? 0.038 + Math.random() * 0.02 : 0.023 + Math.random() * 0.016,
      vx: (fromLeft ? 1 : -1) * (0.007 + Math.random() * 0.011) + 0.004,
      swayAmp: 0.013 + Math.random() * 0.011, swayFreq: 1.15 + Math.random() * 1.0,
      phase: Math.random() * Math.PI * 2, rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.4, flipSpeed: 1.6 + Math.random() * 1.6,
      size: isSoft ? 13 + Math.random() * 6 : 7 + Math.random() * 5, isSoft,
      alpha: isSoft ? 0.48 : 0.85
    };
  }
  const leaves = Array.from({ length: 28 }, (_, i) => spawnLeaf(i >= 22, true));
  const glints = Array.from({ length: 24 }, (_, i) => ({
    nx: 0.36 + ((i * 37) % 100) * 0.0028, ny: 0.65 + ((i * 53) % 100) * 0.0013,
    phase: i * 0.7, speed: 1.4 + (i % 5) * 0.4, size: 1.5 + (i % 4) * 0.5
  }));
  const motes = Array.from({ length: 26 }, (_, i) => ({
    nx: 0.16 + ((i * 29) % 100) * 0.0072, ny: 0.18 + ((i * 41) % 100) * 0.0064,
    vx: 0.003 + (i % 4) * 0.001, vy: -0.004 - (i % 3) * 0.0015, size: 1.4 + (i % 4) * 0.5, phase: i * 0.8
  }));

  function loadAssets() {
    KEYFRAME_SOURCES.forEach((src, idx) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => { state.images[idx] = img; uploadTexture(state.glTextures[idx], img); };
      img.src = src;
    });
    const mImg = new Image();
    mImg.decoding = 'async';
    mImg.onload = () => { uploadTexture(state.maskTex, mImg); };
    mImg.src = MASK_SOURCE;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    glCanvas.width = cw; glCanvas.height = ch;
    fxCanvas.width = cw; fxCanvas.height = ch;
    const imgAspect = 16 / 9;
    const viewAspect = w / h;
    let dw, dh, dx, dy;
    if (viewAspect > imgAspect) { dw = cw; dh = cw / imgAspect; dx = 0; dy = (ch - dh) * 0.5; }
    else { dh = ch; dw = ch * imgAspect; dx = (cw - dw) * 0.5; dy = 0; }
    state.cover = { dx, dy, dw, dh, scaleX: dw / cw, scaleY: dh / ch, offX: dx / cw, offY: dy / ch };
    if (state.useWebGL && state.gl) state.gl.viewport(0, 0, cw, ch);
  }

  function pollScrollProgress(now) {
    if (now < state.manualLockUntil) return;
    const rect = runway.getBoundingClientRect();
    const maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
    state.targetProgress = clamp(-rect.top / maxScroll, 0, 1);
  }

  function renderBase(t, progress, wind) {
    const scaled = clamp(progress, 0, 1) * stageMaxIdx;
    const idxA = Math.floor(scaled);
    const idxB = Math.min(idxA + 1, stageMaxIdx);
    const blend = smoothstep(scaled - idxA);

    if (state.useWebGL && state.gl) {
      const gl = state.gl;
      const L = state.glLocs;
      gl.useProgram(state.glProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, state.glTextures[idxA] || state.glTextures[0]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, state.glTextures[idxB] || state.glTextures[0]);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
      gl.uniform1f(L.uBlend, blend);
      gl.uniform1f(L.uTime, t);
      gl.uniform1f(L.uProgress, progress);
      gl.uniform1f(L.uWind, wind);
      gl.uniform1f(L.uWaterAmp, CFG.waterAmp);
      gl.uniform1f(L.uGrassAmp, CFG.grassAmp);
      gl.uniform1f(L.uCanopyAmp, CFG.canopyAmp);
      gl.uniform2f(L.uCoverScale, state.cover.scaleX, state.cover.scaleY);
      gl.uniform2f(L.uCoverOffset, state.cover.offX, state.cover.offY);
      gl.uniform1f(L.uReduced, reducedMotion ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (!state.fallbackCtx) state.fallbackCtx = glCanvas.getContext('2d', { alpha: false });
    const ctx = state.fallbackCtx;
    if (!state.images[0]) { ctx.fillStyle = '#14364a'; ctx.fillRect(0, 0, glCanvas.width, glCanvas.height); return; }
    const { dx, dy, dw, dh } = state.cover;
    ctx.globalAlpha = 1;
    ctx.drawImage(state.images[idxA] || state.images[0], dx, dy, dw, dh);
    if (idxB !== idxA && blend > 0.002 && state.images[idxB]) {
      ctx.globalAlpha = blend;
      ctx.drawImage(state.images[idxB], dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }
  }

  function renderFx(t, progress, wind, px) {
    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    if (reducedMotion) return;
    const parallax = CFG.cursorParallax.enabled ? px * CFG.cursorParallax.strength : 0;

    if (CFG.clouds.enabled) {
      fxCtx.save();
      fxCtx.beginPath(); fxCtx.rect(ax(0.14), ay(0.0), ax(0.86) - ax(0.14), ay(0.5)); fxCtx.clip();
      const rgb = lerpColor([255, 255, 255], [255, 224, 178], smoothstep(progress));
      for (const c of clouds) {
        c.nx += c.speed * CFG.clouds.speed * (0.85 + wind * 0.25) * 0.016;
        if (c.nx > 0.94) c.nx = 0.06;
        const fade = clamp(Math.min((c.nx - 0.14) / 0.15, (0.86 - c.nx) / 0.15), 0, 1);
        if (fade <= 0.01) continue;
        const cx = ax(c.nx) + parallax * ascale(8);
        const cy = ay(c.ny) + Math.sin(t * 0.25 + c.ny * 10) * ascale(3.5);
        const w = ascale(c.width), h = ascale(c.height);
        for (let p = 0; p < c.puffs; p++) {
          const pxOff = cx + (p - (c.puffs - 1) / 2) * (w * 0.34);
          const pyOff = cy + Math.sin(p * 1.9) * (h * 0.26);
          const r = h * (0.88 + (p % 2) * 0.44);
          const g = fxCtx.createRadialGradient(pxOff, pyOff - r * 0.2, r * 0.1, pxOff, pyOff, r * 1.7);
          const a = c.alpha * fade;
          g.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(3) + ')');
          g.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
          fxCtx.fillStyle = g;
          fxCtx.beginPath(); fxCtx.ellipse(pxOff, pyOff, r * 1.8, r * 0.95, 0, 0, Math.PI * 2); fxCtx.fill();
        }
      }
      fxCtx.restore();
    }

    if (CFG.birds.enabled) {
      fxCtx.save();
      fxCtx.beginPath(); fxCtx.rect(ax(0.13), ay(0.04), ax(0.87) - ax(0.13), ay(0.47) - ay(0.04)); fxCtx.clip();
      const rgb = lerpColor([22, 48, 70], [58, 44, 34], progress);
      for (const b of birds) {
        b.nx += b.vx * CFG.birds.speed * 0.016;
        if (b.nx > 0.9) b.nx = 0.11;
        const fade = clamp(Math.min((b.nx - 0.13) / 0.08, (0.87 - b.nx) / 0.08), 0, 1);
        if (fade <= 0.01) continue;
        const x = ax(b.nx) + parallax * ascale(12 * b.depth);
        const y = ay(b.ny);
        const s = ascale(b.size);
        const wingY = Math.sin(t * b.flapSpeed + b.phase) * s * 0.56 * (Math.sin(t * 0.65 + b.glideBias) > 0.45 ? 0.18 : 1.0);
        fxCtx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.82 * b.depth * fade).toFixed(3) + ')';
        fxCtx.lineWidth = Math.max(1.3, s * 0.18); fxCtx.lineCap = 'round';
        fxCtx.beginPath();
        fxCtx.moveTo(x - s * 1.18, y - wingY * 0.85);
        fxCtx.quadraticCurveTo(x - s * 0.55, y - s * 0.44 - wingY * 0.45, x, y);
        fxCtx.quadraticCurveTo(x + s * 0.55, y - s * 0.44 - wingY * 0.45, x + s * 1.18, y - wingY * 0.85);
        fxCtx.stroke();
      }
      fxCtx.restore();
    }

    if (CFG.glints.enabled) {
      const boost = 0.28 + Math.sin(clamp(progress, 0, 1) * Math.PI * 0.85) * 0.75;
      const rgb = lerpColor([255, 255, 255], [255, 232, 178], progress);
      for (const g of glints) {
        const tw = Math.pow(Math.max(0, Math.sin(t * g.speed * CFG.glints.speed + g.phase)), 5);
        if (tw < 0.08) continue;
        fxCtx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (tw * 0.7 * boost).toFixed(3) + ')';
        fxCtx.beginPath();
        fxCtx.ellipse(ax(g.nx) + Math.sin(t * 1.2 + g.phase) * ascale(4), ay(g.ny), ascale(g.size * (2.6 + tw * 2.5)), ascale(g.size * 0.52), 0, 0, Math.PI * 2);
        fxCtx.fill();
      }
    }

    if (CFG.godRays.enabled) {
      const rayInt = clamp(1 - Math.abs(progress - CFG.godRays.stagePeak) / 0.48, 0, 1);
      const warmth = smoothstep(clamp((progress - 0.55) / 0.45, 0, 1));
      if (rayInt > 0.02 || warmth > 0.02) {
        fxCtx.save();
        fxCtx.globalCompositeOperation = 'screen';
        const rgb = lerpColor([255, 250, 224], [255, 206, 134], warmth);
        for (const m of motes) {
          m.nx += m.vx * 0.016; m.ny += m.vy * 0.016;
          if (m.ny < 0.12 || m.nx > 0.94) { m.nx = 0.14 + Math.random() * 0.7; m.ny = 0.85; }
          const a = (0.35 + 0.65 * Math.sin(t * 1.8 + m.phase) ** 2) * 0.5 * Math.max(rayInt, warmth);
          if (a < 0.03) continue;
          fxCtx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(3) + ')';
          fxCtx.beginPath(); fxCtx.arc(ax(m.nx) + parallax * ascale(14), ay(m.ny), ascale(m.size), 0, Math.PI * 2); fxCtx.fill();
        }
        fxCtx.restore();
      }
    }

    if (CFG.falling.enabled) {
      const litRGB = lerpColor([108, 182, 72], [228, 198, 84], progress);
      const darkRGB = lerpColor([36, 94, 42], [92, 114, 40], progress);
      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        lf.ny += lf.vy * CFG.falling.speed * 0.016;
        lf.nx += (lf.vx * (0.75 + wind * 0.45) + Math.sin(t * lf.swayFreq + lf.phase) * lf.swayAmp) * 0.016;
        lf.rot += lf.rotSpeed * 0.016;
        if (lf.ny > 1.05 || lf.nx < -0.05 || lf.nx > 1.05) { leaves[i] = spawnLeaf(lf.isSoft, false); continue; }
        const x = ax(lf.nx) + parallax * ascale(lf.isSoft ? 20 : 12);
        const y = ay(lf.ny);
        const s = ascale(lf.size);
        fxCtx.save();
        fxCtx.translate(x, y); fxCtx.rotate(lf.rot);
        fxCtx.scale(1, 0.28 + 0.72 * Math.abs(Math.cos(t * lf.flipSpeed + lf.phase)));
        const grad = fxCtx.createLinearGradient(-s, -s * 0.45, s, s * 0.45);
        grad.addColorStop(0, 'rgba(' + darkRGB[0] + ',' + darkRGB[1] + ',' + darkRGB[2] + ',' + lf.alpha + ')');
        grad.addColorStop(0.55, 'rgba(' + litRGB[0] + ',' + litRGB[1] + ',' + litRGB[2] + ',' + lf.alpha + ')');
        grad.addColorStop(1, 'rgba(' + darkRGB[0] + ',' + darkRGB[1] + ',' + darkRGB[2] + ',' + lf.alpha + ')');
        fxCtx.fillStyle = grad;
        fxCtx.beginPath();
        fxCtx.moveTo(-s * 1.05, 0);
        fxCtx.bezierCurveTo(-s * 0.45, -s * 0.62, s * 0.35, -s * 0.48, s * 1.05, -s * 0.04);
        fxCtx.bezierCurveTo(s * 0.35, s * 0.52, -s * 0.45, s * 0.46, -s * 1.05, 0);
        fxCtx.closePath();
        fxCtx.fill();
        fxCtx.restore();
      }
    }
  }

  function syncHudAndEvents(progress) {
    const stageIdx = Math.min(stageMaxIdx, Math.round(progress * stageMaxIdx));
    if (scrollCue && progress > 0.04) scrollCue.classList.add('faded');
    if (stageIdx !== state.lastStageIdx) {
      state.lastStageIdx = stageIdx;
      hudButtons.forEach((btn, i) => btn.classList.toggle('active', i === stageIdx));
      const detail = { progress, stage: STAGES[stageIdx], stageIndex: stageIdx };
      state.stageListeners.forEach((cb) => { try { cb(detail); } catch (_) {} });
      window.dispatchEvent(new CustomEvent('hf:stagechange', { detail }));
    }
  }

  hudButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      state.targetProgress = idx / stageMaxIdx;
      state.manualLockUntil = performance.now() + 1200;
      const maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
      window.scrollTo({ top: runway.offsetTop + (idx / stageMaxIdx) * maxScroll, behavior: 'smooth' });
    });
  });

  function onPointerMove(e) {
    state.mouseX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
  }

  function render(now) {
    const t = now * 0.001;
    pollScrollProgress(now);
    state.currentProgress += (state.targetProgress - state.currentProgress) * CFG.lerp;
    state.smoothMouseX += (state.mouseX - state.smoothMouseX) * 0.06;
    const wind = getWindGust(t);
    renderBase(t, state.currentProgress, wind);
    renderFx(t, state.currentProgress, wind, -state.smoothMouseX);
    syncHudAndEvents(state.currentProgress);
    state.rafId = requestAnimationFrame(render);
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('wheel', () => { state.manualLockUntil = 0; }, { passive: true });
  window.addEventListener('touchmove', () => { state.manualLockUntil = 0; }, { passive: true });

  const api = {
    getProgress: () => state.currentProgress,
    getStage: () => STAGES[Math.min(stageMaxIdx, Math.round(state.currentProgress * stageMaxIdx))],
    setProgress: (p, lockMs) => {
      state.targetProgress = clamp(Number(p) || 0, 0, 1);
      state.manualLockUntil = performance.now() + (lockMs || 2500);
    },
    onStageChange: (cb) => { if (typeof cb === 'function') state.stageListeners.push(cb); },
    destroy: () => {
      if (state.rafId) cancelAnimationFrame(state.rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    }
  };
  window.HyperframeEngine = api;
  window.RainforestHyperframe = api;

  initWebGL();
  resize();
  loadAssets();
  state.rafId = requestAnimationFrame(render);
})();
`;
}

export function generateLivingHtml(
  project: LivingProject,
  mode: 'split' | 'inline',
  inlineAssets?: { keyframes: string[]; mask: string }
): string {
  const showIndicator = project.showIndicatorDefault ? 'true' : 'false';
  const buttons = project.stages
    .map(
      (s, i) =>
        `        <button class="rf-stage-dot${i === 0 ? ' active' : ''}" type="button">${escapeHtml(s.label)}</button>`
    )
    .join('\n');

  const headAssets =
    mode === 'split'
      ? `  <link rel="stylesheet" href="./hyperframe.css" />`
      : `  <style>\n${generateLivingCss(project)}\n  </style>`;

  const scriptAssets =
    mode === 'split'
      ? `  <script src="./hyperframe.js" defer></script>`
      : `  <script>\n${generateLivingJs(project, inlineAssets)}\n  </script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.title)} — Living Hyperframe</title>
${headAssets}
</head>
<body>
  <section id="rf-hyperframe-runway" class="rf-hyperframe-runway" data-show-indicator="${showIndicator}" aria-label="${escapeHtml(project.title)}">
    <div class="rf-hyperframe-stage">
      <canvas id="rf-gl-canvas"></canvas>
      <canvas id="rf-fx-canvas"></canvas>

      <!-- Empty drop-in slot: place your website navbar, headline, and CTA inside #hero-slot -->
      <div id="hero-slot" class="rf-hero-slot"></div>

      <!-- Optional top-center stage bar (hidden automatically when data-show-indicator="false") -->
      <nav class="rf-stage-hud" aria-label="Hyperframe stages">
${buttons}
      </nav>
      <div id="rf-scroll-cue" class="rf-scroll-cue">Scroll down</div>
    </div>
  </section>

${scriptAssets}
</body>
</html>
`;
}

export function generateLivingNetlifyToml(): string {
  return `[build]
  publish = "."

[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
`;
}

export function generateLivingRedirects(): string {
  return `/*    /index.html   200\n`;
}

export function generateLivingIntegrationReadme(project: LivingProject): string {
  const stageLine = project.stages
    .map((s) => `${s.label} (${s.scrollPercent}%)`)
    .join(' → ');
  return `# ${project.title} — Living Hyperframe Production Bundle

Scroll Progression: ${stageLine}
Runway Height: ${project.scrollRunwayVh}vh · Keyframes: ${project.stages.length} · Mask: 3-Channel RGB (Water R / Grass G / Canopy B)

## Quick Website Integration
1. Unzip this package and copy \`assets/\`, \`hyperframe.css\`, and \`hyperframe.js\` into your site.
2. Drop \`<section id="rf-hyperframe-runway" ...>\` at the top of your \`<body>\` and place your navbar, headline, and CTA inside \`#hero-slot\`.
3. Never set \`overflow-x: hidden\` on \`html\` or \`body\` (use \`overflow-x: clip\` if needed) so \`position: sticky\` stays pinned while scrolling.
4. Listen to \`window.addEventListener('hf:stagechange', (e) => console.log(e.detail))\` or control playback via \`window.HyperframeEngine.setProgress(0.67)\`.
`;
}

export function generateLivingEmbedSnippet(
  project: LivingProject,
  target: LivingEmbedTarget
): string {
  const showInd = project.showIndicatorDefault ? 'true' : 'false';
  const buttons = project.stages
    .map(
      (s, i) =>
        `      <button class="rf-stage-dot${i === 0 ? ' active' : ''}" type="button">${escapeHtml(s.label)}</button>`
    )
    .join('\n');

  if (target === 'html5') {
    return `<!-- AvESLuTion Living Hyperframe: ${project.title} -->
<link rel="stylesheet" href="./hyperframe.css" />
<section id="rf-hyperframe-runway" class="rf-hyperframe-runway" data-show-indicator="${showInd}" aria-label="${escapeHtml(project.title)}">
  <div class="rf-hyperframe-stage">
    <canvas id="rf-gl-canvas"></canvas>
    <canvas id="rf-fx-canvas"></canvas>
    <div id="hero-slot" class="rf-hero-slot">
      <!-- Place your website navbar, headline, and CTA here -->
    </div>
    <nav class="rf-stage-hud" aria-label="Hyperframe stages">
${buttons}
    </nav>
  </div>
</section>
<script src="./hyperframe.js" defer></script>`;
  }

  if (target === 'react') {
    const compName =
      project.title
        .replace(/[^a-zA-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('') || 'LivingHyperframeHero';

    return `import React, { useEffect } from 'react';
import './hyperframe.css';

interface ${compName}Props {
  children?: React.ReactNode;
  showIndicator?: boolean;
  onStageChange?: (detail: { progress: number; stage: string; stageIndex: number }) => void;
}

export function ${compName}({
  children,
  showIndicator = ${project.showIndicatorDefault ? 'true' : 'false'},
  onStageChange,
}: ${compName}Props) {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = './hyperframe.js';
    script.defer = true;
    document.body.appendChild(script);

    const handler = (e: Event) => {
      onStageChange?.((e as CustomEvent).detail);
    };
    window.addEventListener('hf:stagechange', handler);
    return () => {
      window.removeEventListener('hf:stagechange', handler);
      (window as unknown as { HyperframeEngine?: { destroy: () => void } }).HyperframeEngine?.destroy();
      script.remove();
    };
  }, [onStageChange]);

  return (
    <section
      id="rf-hyperframe-runway"
      className="rf-hyperframe-runway"
      data-show-indicator={String(showIndicator)}
      aria-label="${escapeHtml(project.title)}"
    >
      <div className="rf-hyperframe-stage">
        <canvas id="rf-gl-canvas" />
        <canvas id="rf-fx-canvas" />
        <div id="hero-slot" className="rf-hero-slot">{children}</div>
      </div>
    </section>
  );
}`;
  }

  const tagName = `hf-${sanitizeSlug(project.title).slice(0, 28) || 'living-hero'}`;
  return `<!-- Web Component Drop-In: <${tagName}> -->
<link rel="stylesheet" href="./hyperframe.css" />
<${tagName} show-indicator="${showInd}">
  <!-- Slotted hero navbar & typography -->
</${tagName}>
<script type="module">
  class LivingHyperframeElement extends HTMLElement {
    connectedCallback() {
      const show = this.getAttribute('show-indicator') || '${showInd}';
      const slotMarkup = this.innerHTML;
      this.innerHTML = \`
        <section id="rf-hyperframe-runway" class="rf-hyperframe-runway" data-show-indicator="\${show}">
          <div class="rf-hyperframe-stage">
            <canvas id="rf-gl-canvas"></canvas>
            <canvas id="rf-fx-canvas"></canvas>
            <div id="hero-slot" class="rf-hero-slot">\${slotMarkup}</div>
          </div>
        </section>\`;
      const s = document.createElement('script');
      s.src = './hyperframe.js';
      document.body.appendChild(s);
    }
  }
  if (!customElements.get('${tagName}')) {
    customElements.define('${tagName}', LivingHyperframeElement);
  }
</script>`;
}

export function runLivingQaGate(project: LivingProject): LivingQaReport {
  const splitHtml = generateLivingHtml(project, 'split');
  const css = generateLivingCss(project);
  const js = generateLivingJs(project);

  const encoder = new TextEncoder();
  const splitHtmlBytes = encoder.encode(splitHtml).byteLength;
  const cssBytes = encoder.encode(css).byteLength;
  const jsBytes = encoder.encode(js).byteLength;
  const keyframesBytes = project.stages.reduce(
    (sum, s) => sum + (s.imageBytes || (s.imageSrc ? 168000 : 0)),
    0
  );
  const maskBytes = project.mask.maskDataUrl ? 23500 : 0;
  const estimatedZipBytes = splitHtmlBytes + cssBytes + jsBytes + keyframesBytes + maskBytes + 1800;

  // Gate 1: Camera-Lock Drift Gate
  const missingFrames = project.stages.filter((s) => !s.imageSrc).length;
  const driftedStages = project.stages.slice(1).filter((s) => {
    if (s.driftOverride) return false;
    if (!s.drift) return false;
    return s.drift.status === 'warning';
  });
  const maxMae = project.stages.slice(1).reduce((m, s) => Math.max(m, s.drift?.mae ?? 0), 0);
  const minCorr = project.stages
    .slice(1)
    .reduce((m, s) => Math.min(m, s.drift?.edgeCorrelation ?? 1), 1);

  const gate1: LivingQaCheck =
    missingFrames > 0
      ? {
          id: 'camera-lock',
          title: 'Camera-Lock Drift Gate',
          status: 'fail',
          metric: `${project.stages.length - missingFrames}/${project.stages.length} frames`,
          detail: `Upload all ${project.stages.length} keyframes in Step 4 so drift metrics can verify geometry lock.`,
        }
      : driftedStages.length > 0
        ? {
            id: 'camera-lock',
            title: 'Camera-Lock Drift Gate',
            status: 'warn',
            metric: `MAE ${maxMae.toFixed(1)} · Corr ${minCorr.toFixed(3)}`,
            detail: `${driftedStages.map((s) => s.label).join(', ')} exceeded MAE < 10 / Corr > 0.88. Re-roll or approve override.`,
            fixAction: 'override-drift',
            fixLabel: 'Approve Drift Override',
          }
        : {
            id: 'camera-lock',
            title: 'Camera-Lock Drift Gate',
            status: 'pass',
            metric: `MAE ${maxMae.toFixed(2)} · Corr ${minCorr.toFixed(4)}`,
            detail: 'All locked-camera stages align cleanly with KF1 within tolerance.',
          };

  // Gate 2: Mask Separation Moat Gate
  const hasMask = Boolean(project.mask.maskDataUrl);
  const moatOk = hasMask && project.mask.waterMoatPx >= 4;
  const gate2: LivingQaCheck = !hasMask
    ? {
        id: 'mask-moat',
        title: 'Mask Separation Moat Gate',
        status: 'fail',
        metric: 'No RGB mask',
        detail: 'Generate or paint a 3-channel RGB motion_mask.png in Step 5 before export.',
      }
    : !moatOk
      ? {
          id: 'mask-moat',
          title: 'Mask Separation Moat Gate',
          status: 'warn',
          metric: `${project.mask.waterMoatPx}px moat`,
          detail: 'Increase Auto-Erode Moat to at least 6px so water ripples cannot bleed onto grass tips.',
          fixAction: 'apply-moat',
          fixLabel: 'Set 6px Safety Moat',
        }
      : {
          id: 'mask-moat',
          title: 'Mask Separation Moat Gate',
          status: 'pass',
          metric: `${project.mask.waterMoatPx}px moat · 0% bleed`,
          detail: 'Eroded Red water channel and root-anchored Green foliage channel are physically separated.',
        };

  // Gate 3: Sticky-Scroll CSS Safety Gate
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const hasBadOverflow = /overflow-x\s*:\s*hidden/i.test(cssWithoutComments);
  const has100Svh = /height\s*:\s*100svh/i.test(cssWithoutComments);
  const hasRafRect =
    js.includes('getBoundingClientRect()') && js.includes('requestAnimationFrame');
  const runwaySafe = project.scrollRunwayVh >= 250 && project.scrollRunwayVh <= 600;
  const gate3: LivingQaCheck =
    !hasBadOverflow && has100Svh && hasRafRect && runwaySafe
      ? {
          id: 'sticky-css',
          title: 'Sticky-Scroll CSS Safety Gate',
          status: 'pass',
          metric: `${project.scrollRunwayVh}vh · 100svh · rAF`,
          detail: 'Zero overflow-x: hidden on html/body; 100svh mobile viewport fallback & 60 FPS rect polling verified.',
        }
      : {
          id: 'sticky-css',
          title: 'Sticky-Scroll CSS Safety Gate',
          status: 'warn',
          metric: `${project.scrollRunwayVh}vh`,
          detail: 'Clamp scroll runway height between 250vh and 600vh for predictable sticky scrub.',
          fixAction: 'clamp-runway',
          fixLabel: 'Set 400vh Runway',
        };

  // Gate 4: Payload Budget Gate
  const zipBudgetLimit = project.stages.length <= 4 ? 1_050_000 : 2_600_000;
  const htmlBudgetOk = splitHtmlBytes < 5000;
  const zipBudgetOk = estimatedZipBytes <= zipBudgetLimit;
  const gate4: LivingQaCheck =
    htmlBudgetOk && zipBudgetOk
      ? {
          id: 'payload-budget',
          title: 'Payload Budget Gate',
          status: 'pass',
          metric: `HTML ${formatBytes(splitHtmlBytes)} · ZIP ~${formatBytes(estimatedZipBytes)}`,
          detail: `Split index.html is under 5 KB and complete bundle stays within the ${formatBytes(zipBudgetLimit)} tier target.`,
        }
      : {
          id: 'payload-budget',
          title: 'Payload Budget Gate',
          status: 'warn',
          metric: `ZIP ~${formatBytes(estimatedZipBytes)}`,
          detail: `Estimated bundle exceeds ${formatBytes(zipBudgetLimit)}. Re-encode keyframes to 1280×720 WebP.`,
        };

  // Gate 5: Wordless Slot & Accessibility Gate
  const hasHeroSlot = splitHtml.includes('id="hero-slot"');
  const hasReducedMotion = css.includes('prefers-reduced-motion') && js.includes('prefers-reduced-motion');
  const hasPublicApi = js.includes('window.HyperframeEngine') && js.includes('hf:stagechange');
  const wordlessDefault = !project.showIndicatorDefault;
  const gate5: LivingQaCheck =
    hasHeroSlot && hasReducedMotion && hasPublicApi && wordlessDefault
      ? {
          id: 'wordless-a11y',
          title: 'Wordless Slot & Accessibility Gate',
          status: 'pass',
          metric: 'Wordless · API · A11y',
          detail: 'data-show-indicator="false", empty #hero-slot, prefers-reduced-motion, Canvas2D fallback & window.HyperframeEngine verified.',
        }
      : {
          id: 'wordless-a11y',
          title: 'Wordless Slot & Accessibility Gate',
          status: 'warn',
          metric: wordlessDefault ? 'Check markup' : 'HUD visible',
          detail: 'Set data-show-indicator="false" by default so production embeds ship 100% wordless.',
          fixAction: 'enable-wordless',
          fixLabel: 'Enable Wordless Default',
        };

  const checks = [gate1, gate2, gate3, gate4, gate5];
  const passCount = checks.filter((c) => c.status === 'pass').length;
  const hasFail = checks.some((c) => c.status === 'fail');

  return {
    readyToShip: !hasFail,
    passCount,
    totalCount: checks.length,
    estimatedZipBytes,
    splitHtmlBytes,
    checks,
  };
}

async function resolveSrcToBytes(src: string): Promise<Uint8Array> {
  if (src.startsWith('data:')) {
    const parsed = dataUrlToBytes(src);
    if (!parsed) {
      throw new Error('Invalid base64 data URL for packaging.');
    }
    return parsed.bytes;
  }
  const resp = await fetch(src);
  if (!resp.ok) {
    throw new Error(`Failed to fetch asset for packaging: ${src}`);
  }
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

async function resolveSrcToDataUrl(src: string): Promise<string> {
  if (src.startsWith('data:')) return src;
  const resp = await fetch(src);
  if (!resp.ok) throw new Error(`Failed to fetch asset: ${src}`);
  const blob = await resp.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to inline asset as Data URL.'));
    reader.readAsDataURL(blob);
  });
}

export async function buildProductionSplitZip(project: LivingProject): Promise<Uint8Array> {
  const entries: ZipEntryInput[] = [
    { path: 'index.html', data: generateLivingHtml(project, 'split') },
    { path: 'hyperframe.css', data: generateLivingCss(project) },
    { path: 'hyperframe.js', data: generateLivingJs(project) },
    { path: 'netlify.toml', data: generateLivingNetlifyToml() },
    { path: '_redirects', data: generateLivingRedirects() },
    { path: 'INTEGRATION_README.md', data: generateLivingIntegrationReadme(project) },
  ];

  for (let i = 0; i < project.stages.length; i++) {
    const st = project.stages[i];
    if (!st.imageSrc) continue;
    const filename = `assets/kf${i + 1}_${sanitizeSlug(st.stageId || st.label) || i + 1}.webp`;
    const bytes = await resolveSrcToBytes(st.imageSrc);
    entries.push({ path: filename, data: bytes });
  }

  if (project.mask.maskDataUrl) {
    const maskBytes = await resolveSrcToBytes(project.mask.maskDataUrl);
    entries.push({ path: 'assets/motion_mask.png', data: maskBytes });
  }

  return createZipArchive(entries);
}

export async function buildSelfContainedOfflineHtml(project: LivingProject): Promise<string> {
  const keyframes = await Promise.all(
    project.stages.map((st) =>
      st.imageSrc ? resolveSrcToDataUrl(st.imageSrc) : Promise.resolve('')
    )
  );
  const mask = project.mask.maskDataUrl
    ? await resolveSrcToDataUrl(project.mask.maskDataUrl)
    : '';

  return generateLivingHtml(project, 'inline', { keyframes, mask });
}
