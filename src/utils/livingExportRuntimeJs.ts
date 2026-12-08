import type { LivingProject } from '../types/livingHyperframe';
import { ensureDualAspectSets } from './livingCatalog';
import { sanitizeSlug } from './hyperframeMath';

export interface InlineExportAssets {
  keyframes: string[];
  mobileKeyframes?: string[];
  mask: string;
  sprites?: string[];
}

export interface LivingRuntimeOptions {
  instanceId?: string;
  moduleMode?: boolean;
  assetPrefix?: string;
  spriteFiles?: string[];
  pureScrollMode?: boolean;
  deferHydration?: boolean;
}

export function buildLivingRuntimeJs(
  project: LivingProject,
  inlineAssets?: InlineExportAssets,
  options?: LivingRuntimeOptions
): string {
  const aspectSets = ensureDualAspectSets(project);
  const desktopStages = aspectSets['16:9'].stages;
  const mobileStages = aspectSets['9:16'].stages;
  const hasNativeMobile = mobileStages.some((s) => Boolean(s.imageSrc));

  const instanceId =
    sanitizeSlug(options?.instanceId || project.slug || project.title) || 'hyperframe';
  const moduleMode = Boolean(options?.moduleMode);
  const rawPrefix = options?.assetPrefix || './assets/';
  const assetPrefix = rawPrefix.endsWith('/') ? rawPrefix : `${rawPrefix}/`;

  const stageIds = desktopStages.map((s) => sanitizeSlug(s.stageId || s.label) || 'stage');
  const stageCopy = desktopStages.map((s, i) => ({
    label: s.label,
    headline: s.headline || project.stages[i]?.headline || '',
    subline: s.subline || project.stages[i]?.subline || '',
  }));

  const defaultDesktopKfs = desktopStages.map(
    (s, i) => `${assetPrefix}kf${i + 1}_${sanitizeSlug(s.stageId || s.label) || i + 1}.webp`
  );
  const defaultMobileKfs = hasNativeMobile
    ? mobileStages.map(
        (s, i) =>
          `${assetPrefix}mobile/kf${i + 1}_${sanitizeSlug(s.stageId || s.label) || i + 1}.webp`
      )
    : defaultDesktopKfs;

  const desktopKfs = inlineAssets?.keyframes || defaultDesktopKfs;
  const mobileKfs =
    inlineAssets?.mobileKeyframes && inlineAssets.mobileKeyframes.some(Boolean)
      ? inlineAssets.mobileKeyframes
      : desktopKfs;

  const maskLiteral = JSON.stringify(
    inlineAssets?.mask ?? (project.mask.maskDataUrl ? `${assetPrefix}motion_mask.png` : '')
  );

  const spritesList = project.fx.spriteEmitter?.sprites ?? [];
  const defaultSprites = spritesList.map((_, i) => `${assetPrefix}sprites/sprite_${i + 1}.png`);
  const spriteSources = inlineAssets?.sprites || options?.spriteFiles || defaultSprites;

  const aspectConfig = {
    '16:9': {
      keyframes: desktopKfs,
      emitter: aspectSets['16:9'].emitter,
      occlusionPolygon: aspectSets['16:9'].occlusionPolygon || [],
      occlusionFeatherPx: aspectSets['16:9'].occlusionFeatherPx ?? 2.5,
      strikeNodes: aspectSets['16:9'].strikeNodes || [],
      objectPositionX: aspectSets['16:9'].objectPositionX ?? 0.5,
    },
    '9:16': {
      keyframes: mobileKfs,
      emitter: aspectSets['9:16'].emitter,
      occlusionPolygon: aspectSets['9:16'].occlusionPolygon || [],
      occlusionFeatherPx: aspectSets['9:16'].occlusionFeatherPx ?? 2.5,
      strikeNodes: aspectSets['9:16'].strikeNodes || [],
      objectPositionX: aspectSets['9:16'].objectPositionX ?? 0.5,
    },
  };

  const baseTactile = project.tactile || {
    gravityChargeVortex: true,
    beforeAfterWipe: true,
    webAudioSynth: true,
  };
  const pureScrollMode =
    options?.pureScrollMode ?? baseTactile.pureScrollMode ?? moduleMode;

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
    spriteEmitter: project.fx.spriteEmitter
      ? {
          ...project.fx.spriteEmitter,
          sprites: undefined,
        }
      : { enabled: false },
    energyPack: project.fx.energyPack || { enabled: false },
    tactile: {
      ...baseTactile,
      pureScrollMode,
    },
  });

  const factoryBody = `
  const INSTANCE_ID = ${JSON.stringify(instanceId)};
  const DEFER_HYDRATION = ${options?.deferHydration ? 'true' : 'false'};
  const STAGES = ${JSON.stringify(stageIds)};
  const STAGE_COPY = ${JSON.stringify(stageCopy)};
  const ASPECT_SETS = ${JSON.stringify(aspectConfig)};
  const SPRITE_SOURCES = ${JSON.stringify(spriteSources)};
  const DEFAULT_MASK_SOURCE = ${maskLiteral};
  const CFG = ${fxConfigLiteral};

  const VERT_SRC = 'attribute vec2 aPos; varying vec2 vScreenUv; void main() { vScreenUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  const FRAG_SRC = [
    'precision mediump float;',
    'varying vec2 vScreenUv;',
    'uniform sampler2D uKfA; uniform sampler2D uKfB; uniform sampler2D uMask;',
    'uniform float uBlend; uniform float uTime; uniform float uProgress; uniform float uWind;',
    'uniform float uWaterAmp; uniform float uGrassAmp; uniform float uCanopyAmp;',
    'uniform vec2 uCoverScale; uniform vec2 uCoverOffset; uniform float uReduced;',
    'vec4 sampleBlended(vec2 uv) { return mix(texture2D(uKfA, uv), texture2D(uKfB, uv), uBlend); }',
    'void main() {',
    '  vec2 screenTopLeft = vec2(vScreenUv.x, 1.0 - vScreenUv.y);',
    '  vec2 uv = clamp((screenTopLeft - uCoverOffset) / uCoverScale, vec2(0.001), vec2(0.999));',
    '  if (uReduced > 0.5) { gl_FragColor = sampleBlended(uv); return; }',
    '  vec3 m = texture2D(uMask, uv).rgb;',
    '  float nyW = clamp((uv.y - 0.625) / 0.25, 0.0, 1.0);',
    '  float waterWave = sin(nyW * 16.0 - uTime * 2.15 + uv.x * 6.0) * 0.00145 + sin(nyW * 28.0 + uTime * 1.45 - uv.x * 9.0) * 0.00055;',
    '  float dxWater = waterWave * (0.8 + uWind * 0.35) * m.r * uWaterAmp;',
    '  float grassWave = sin(uTime * 1.45 - uv.x * 5.4) * 0.72 + sin(uTime * 2.65 - uv.x * 10.2 + 1.2) * 0.28;',
    '  float dxGrass = grassWave * 0.0052 * (0.75 + uWind * 0.45) * m.g * uGrassAmp;',
    '  float dyGrass = abs(grassWave) * 0.0012 * m.g * uGrassAmp;',
    '  float dxCanopy = sin(uTime * 1.05 + uv.x * 4.5 + uv.y * 3.0) * 0.0022 * (0.75 + uWind * 0.4) * m.b * uCanopyAmp;',
    '  vec2 finalUv = clamp(uv + vec2(dxWater + dxGrass + dxCanopy, dyGrass), vec2(0.001), vec2(0.999));',
    '  float destWater = texture2D(uMask, finalUv).r;',
    '  if (m.g > 0.08 && destWater > 0.15) { finalUv = mix(finalUv, uv, clamp(destWater * 2.0, 0.0, 1.0)); }',
    '  vec4 col = sampleBlended(finalUv);',
    '  col.rgb += vec3(0.06, 0.055, 0.015) * max(0.0, grassWave) * m.g * uGrassAmp * smoothstep(0.35, 1.0, uProgress);',
    '  gl_FragColor = col;',
    '}'
  ].join('\\n');

  function mountHyperframe(rootEl, sharedCtx = {}) {
    const runway =
      rootEl && rootEl.matches && rootEl.matches('[data-hf-role="runway"]')
        ? rootEl
        : (rootEl ? rootEl.querySelector('[data-hf-role="runway"]') : null) || rootEl;
    if (!runway) return null;

    const glCanvas = runway.querySelector('[data-hf-role="gl-canvas"]');
    const fxCanvas = runway.querySelector('[data-hf-role="fx-canvas"]');
    const stageEl = runway.querySelector('[data-hf-role="stage"]') || runway.querySelector('.rf-hyperframe-stage');
    if (!glCanvas || !fxCanvas || !stageEl) return null;

    const maskSource =
      runway.getAttribute('data-hf-mask') ||
      (${moduleMode ? 'false' : 'true'} && window.__RF_MOTION_MASK__) ||
      DEFAULT_MASK_SOURCE;

    const fxCtx = fxCanvas.getContext('2d');
    const vfxOffscreen = document.createElement('canvas');
    const vfxOffCtx = vfxOffscreen.getContext('2d');
    const reducedMotion = Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    const urlParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const qaMode = Boolean(
      (sharedCtx && sharedCtx.qaMode) || (urlParams && urlParams.get('qaMode') === '1')
    );

    const hudButtons = Array.from(runway.querySelectorAll('[data-hf-role="stage-dot"]'));
    const aspectButtons = Array.from(runway.querySelectorAll('[data-hf-aspect]'));
    const compareBtn = runway.querySelector('[data-hf-role="compare-btn"]');
    const chargeBtn = runway.querySelector('[data-hf-role="charge-btn"]');
    const audioBtn = runway.querySelector('[data-hf-role="audio-btn"]');
    const wipeEl = runway.querySelector('[data-hf-role="wipe-divider"]');
    const wipeHandle = runway.querySelector('[data-hf-role="wipe-handle"]');
    const scrollCue = runway.querySelector('[data-hf-role="scroll-cue"]');
    const stageCopyEl = runway.querySelector('[data-hf-role="stage-copy"]');
    const stageHeadlineEl = runway.querySelector('[data-hf-role="stage-headline"]');
    const stageSublineEl = runway.querySelector('[data-hf-role="stage-subline"]');
    const stageMaxIdx = Math.max(1, STAGES.length - 1);
    const localId = runway.getAttribute('data-hf-id') || INSTANCE_ID;

    const state = {
      aspect: window.innerWidth < 680 ? '9:16' : '16:9',
      imagesByAspect: { '16:9': [], '9:16': [] },
      loadedAspects: { '16:9': false, '9:16': false },
      hydrated: false,
      sharedAssetsLoaded: false,
      spriteImages: [],
      useWebGL: false,
      isSoftwareGl: false,
      gl: null,
      glProg: null,
      glLocs: {},
      glTexturesByAspect: { '16:9': [], '9:16': [] },
      maskTex: null,
      fallbackCtx: null,
      cover: { dx: 0, dy: 0, dw: 1280, dh: 720, scaleX: 1, scaleY: 1, offX: 0, offY: 0 },
      targetProgress: 0.0,
      currentProgress: 0.0,
      manualLockUntil: 0,
      lastStageIdx: -1,
      rafId: null,
      throttleTimer: null,
      lastNow: 0,
      isVisible: false,
      mouseX: 0,
      smoothMouseX: 0,
      chargeLevel: 0,
      isCharging: false,
      compareActive: false,
      wipePercent: 50,
      stageListeners: [],
      resizeObserver: null,
      intersectionObserver: null,
      prefetchObserver: null,
      audioUnsub: null,
      destroyed: false
    };

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const normI = (v) => clamp((v > 1.5 ? v / 100 : v) || 0.7, 0, 1.5);
    const lerp = (a, b, t) => a + (b - a) * t;
    const smoothstep = (t) => t * t * (3 - 2 * t);
    const lerpColor = (c1, c2, t) => [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
    const ax = (nx) => state.cover.dx + nx * state.cover.dw;
    const ay = (ny) => state.cover.dy + ny * state.cover.dh;
    const ascale = (s) => s * (state.cover.dw / 1280);
    const getWindGust = (t) =>
      CFG.windBase +
      (0.35 * Math.sin(t * 0.42) + 0.22 * Math.sin(t * 1.13 + 1.4)) * CFG.windGustStrength;

    function hexToRgb(hex) {
      const clean = String(hex || '#7af0ff').replace('#', '');
      const n = parseInt(
        clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean,
        16
      );
      if (isNaN(n)) return [122, 240, 255];
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function interpStageRadius(radii, progress) {
      if (!radii || !radii.length) return 0.14;
      if (radii.length === 1) return radii[0];
      const scaled = clamp(progress, 0, 1) * (radii.length - 1);
      const i = Math.floor(scaled);
      const j = Math.min(i + 1, radii.length - 1);
      return lerp(radii[i], radii[j], smoothstep(scaled - i));
    }

    // Zero-Asset Web Audio API Synth (supports sharedCtx.audioBus injection; strictly muted by default)
    const externalBus = sharedCtx && sharedCtx.audioBus ? sharedCtx.audioBus : null;
    const synth = {
      enabled: false,
      ownsContext: false,
      ctx: null,
      master: null,
      oscA: null,
      oscB: null,
      filter: null,
      humGain: null,
      lastSnap: 0,
      lastBoom: 0,
      ensureNodes(ctx, destNode) {
        if (!ctx || this.master) return Boolean(this.master);
        try {
          this.ctx = ctx;
          this.master = ctx.createGain();
          this.master.gain.value = 0;
          this.master.connect(destNode || ctx.destination);
          this.filter = ctx.createBiquadFilter();
          this.filter.type = 'lowpass';
          this.filter.frequency.value = 180;
          this.humGain = ctx.createGain();
          this.humGain.gain.value = 0;
          this.oscA = ctx.createOscillator();
          this.oscA.type = 'sawtooth';
          this.oscA.frequency.value = 54;
          this.oscB = ctx.createOscillator();
          this.oscB.type = 'triangle';
          this.oscB.frequency.value = 108;
          this.oscA.connect(this.filter);
          this.oscB.connect(this.filter);
          this.filter.connect(this.humGain);
          this.humGain.connect(this.master);
          this.oscA.start();
          this.oscB.start();
          return true;
        } catch (_) {
          return false;
        }
      },
      syncFromBus(busEnabled) {
        this.enabled = Boolean(busEnabled);
        if (!externalBus) return;
        if (!this.enabled) {
          if (this.ctx && this.master) {
            this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
          }
          return;
        }
        const ctx = externalBus.getContext ? externalBus.getContext() : null;
        if (!ctx) return;
        const dest = externalBus.getMasterNode ? externalBus.getMasterNode() : ctx.destination;
        if (this.ensureNodes(ctx, dest)) {
          this.master.gain.setTargetAtTime(0.22, ctx.currentTime, 0.08);
        }
      },
      toggle() {
        if (externalBus && typeof externalBus.toggle === 'function') {
          const next = externalBus.toggle();
          this.syncFromBus(next);
          return next;
        }
        this.enabled = !this.enabled;
        if (!this.enabled) {
          if (this.ctx && this.master) {
            this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
          }
          return false;
        }
        try {
          if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) {
              this.enabled = false;
              return false;
            }
            const ctx = new AC();
            this.ownsContext = true;
            this.ensureNodes(ctx, ctx.destination);
          }
          if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
          if (this.ctx && this.master) {
            this.master.gain.setTargetAtTime(0.25, this.ctx.currentTime, 0.08);
          }
          return true;
        } catch (_) {
          this.enabled = false;
          return false;
        }
      },
      update(p, c) {
        if (!this.enabled || !this.ctx || !this.humGain || !state.isVisible) return;
        const now = this.ctx.currentTime;
        const inten = Math.min(1, p * 0.72 + c * 0.85);
        this.oscA.frequency.setTargetAtTime(48 + p * 34 + c * 52, now, 0.06);
        this.oscB.frequency.setTargetAtTime(96 + p * 68 + c * 114, now, 0.06);
        this.filter.frequency.setTargetAtTime(140 + inten * 680, now, 0.08);
        this.humGain.gain.setTargetAtTime(0.04 + inten * 0.22, now, 0.08);
      },
      snap() {
        if (!this.enabled || !this.ctx || !this.master || performance.now() - this.lastSnap < 140) return;
        this.lastSnap = performance.now();
        const len = Math.floor(this.ctx.sampleRate * 0.075);
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2);
        const s = this.ctx.createBufferSource();
        s.buffer = buf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1800 + Math.random() * 1200;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.18, this.ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.075);
        s.connect(bp);
        bp.connect(g);
        g.connect(this.master);
        s.start();
      },
      boom() {
        if (!this.enabled || !this.ctx || !this.master || performance.now() - this.lastBoom < 160) return;
        this.lastBoom = performance.now();
        const now = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(118, now);
        o.frequency.exponentialRampToValueAtTime(34, now + 0.28);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        o.connect(g);
        g.connect(this.master);
        o.start(now);
        o.stop(now + 0.31);
        this.snap();
      },
      muteImmediate() {
        if (this.ctx && this.master) {
          try {
            this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
          } catch (_) {}
        }
      },
      dispose() {
        try {
          if (this.oscA) this.oscA.stop();
          if (this.oscB) this.oscB.stop();
          if (this.master) this.master.disconnect();
          if (this.ownsContext && this.ctx && typeof this.ctx.close === 'function') {
            this.ctx.close();
          }
        } catch (_) {}
      }
    };

    if (externalBus) {
      if (typeof externalBus.isEnabled === 'function') {
        synth.syncFromBus(externalBus.isEnabled());
      }
      if (typeof externalBus.onChange === 'function') {
        state.audioUnsub = externalBus.onChange((enabled) => {
          synth.syncFromBus(enabled);
          if (audioBtn) {
            audioBtn.classList.toggle('active', Boolean(enabled));
            audioBtn.textContent = enabled ? 'Audio On' : 'Audio Off';
          }
        });
      }
    }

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
        ['16:9', '9:16'].forEach((k) => {
          state.glTexturesByAspect[k] = ASPECT_SETS[k].keyframes.map(() => makeTex(gl, [12, 18, 30, 255]));
        });
        state.maskTex = makeTex(gl, [0, 0, 0, 255]);
        gl.uniform1i(state.glLocs.uKfA, 0);
        gl.uniform1i(state.glLocs.uKfB, 1);
        gl.uniform1i(state.glLocs.uMask, 2);
        try {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const rendererStr = dbg
            ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
            : String(gl.getParameter(gl.RENDERER) || '');
          state.isSoftwareGl = /swiftshader|llvmpipe|software|mesa/i.test(rendererStr);
        } catch (_) {
          state.isSoftwareGl = false;
        }
        state.useWebGL = true;
        return true;
      } catch (_) {
        return false;
      }
    }

    function uploadTexture(tex, img) {
      if (!state.useWebGL || !state.gl || !tex) return;
      state.gl.bindTexture(state.gl.TEXTURE_2D, tex);
      state.gl.texImage2D(state.gl.TEXTURE_2D, 0, state.gl.RGBA, state.gl.RGBA, state.gl.UNSIGNED_BYTE, img);
    }

    // Nature FX pools
    const clouds = Array.from({ length: 8 }, (_, i) => ({
      nx: 0.14 + (i / 8) * 0.78,
      ny: 0.08 + (i % 4) * 0.082,
      speed: 0.0052 + (i % 3) * 0.0025,
      width: 135 + (i % 4) * 46,
      height: 30 + (i % 3) * 12,
      alpha: 0.22 + (i % 3) * 0.075,
      puffs: 4 + (i % 2)
    }));
    const birds = Array.from({ length: 9 }, (_, i) => ({
      nx: 0.14 + i * 0.08,
      ny: 0.15 + (i % 4) * 0.04,
      vx: 0.015 + (i % 3) * 0.004,
      size: i < 5 ? 8.0 : 11.8,
      flapSpeed: 4.0 + (i % 3) * 0.5,
      phase: i * 1.1,
      glideBias: i * 0.9,
      depth: i < 5 ? 0.72 : 0.94
    }));
    function spawnLeaf(isSoft, scatter) {
      const fromLeft = Math.random() < 0.5;
      const baseNx = fromLeft ? 0.01 + Math.random() * 0.25 : 0.74 + Math.random() * 0.25;
      return {
        nx: scatter ? clamp(baseNx + (fromLeft ? 0.18 : -0.18) * Math.random(), 0.02, 0.98) : baseNx,
        ny: scatter ? Math.random() * 0.92 : -0.04 + Math.random() * 0.22,
        vy: isSoft ? 0.038 + Math.random() * 0.02 : 0.023 + Math.random() * 0.016,
        vx: (fromLeft ? 1 : -1) * (0.007 + Math.random() * 0.011) + 0.004,
        swayAmp: 0.013 + Math.random() * 0.011,
        swayFreq: 1.15 + Math.random() * 1.0,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        flipSpeed: 1.6 + Math.random() * 1.6,
        size: isSoft ? 13 + Math.random() * 6 : 7 + Math.random() * 5,
        isSoft,
        alpha: isSoft ? 0.48 : 0.85
      };
    }
    const leaves = Array.from({ length: 28 }, (_, i) => spawnLeaf(i >= 22, true));
    const glints = Array.from({ length: 24 }, (_, i) => ({
      nx: 0.36 + ((i * 37) % 100) * 0.0028,
      ny: 0.65 + ((i * 53) % 100) * 0.0013,
      phase: i * 0.7,
      speed: 1.4 + (i % 5) * 0.4,
      size: 1.5 + (i % 4) * 0.5
    }));
    const motes = Array.from({ length: 26 }, (_, i) => ({
      nx: 0.16 + ((i * 29) % 100) * 0.0072,
      ny: 0.18 + ((i * 41) % 100) * 0.0064,
      vx: 0.003 + (i % 4) * 0.001,
      vy: -0.004 - (i % 3) * 0.0015,
      size: 1.4 + (i % 4) * 0.5,
      phase: i * 0.8
    }));

    // v3.0/v4.0 Sprite Shatter & Energy VFX Pools
    function spawnSprite(idx, total) {
      const a = (idx / Math.max(1, total)) * Math.PI * 2 + Math.random() * 0.6;
      const rad = 0.34 + Math.random() * 0.24;
      return {
        x: clamp(0.5 + Math.cos(a) * rad, 0.06, 0.94),
        y: clamp(0.46 + Math.sin(a) * rad * 0.85, 0.08, 0.9),
        vx: (Math.random() - 0.5) * 0.028,
        vy: (Math.random() - 0.5) * 0.022,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.9,
        size: 0.028 + Math.random() * 0.026,
        variantIdx: idx % Math.max(1, SPRITE_SOURCES.length)
      };
    }
    const spriteCount = (CFG.spriteEmitter && CFG.spriteEmitter.count) || 10;
    const sprites = Array.from({ length: spriteCount }, (_, i) => spawnSprite(i, spriteCount));
    const shards = [];
    const dusts = [];
    const ripples = [];
    const sparks = [];
    const bolts = [];
    let boltCd = 0.3;

    function shatterSprite(sp, cx, cy, colHex) {
      const count = clamp((CFG.spriteEmitter && CFG.spriteEmitter.fragmentCount) || 7, 6, 9);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
        const spd = 0.09 + Math.random() * 0.14;
        shards.push({
          x: sp.x, y: sp.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.03,
          rot: sp.rot, vRot: (Math.random() - 0.5) * 7, size: sp.size * (0.34 + Math.random() * 0.22),
          variantIdx: sp.variantIdx, sx: Math.random() * 0.5, sy: Math.random() * 0.5, sw: 0.44, sh: 0.44,
          life: 0, maxLife: 0.8 + Math.random() * 0.5
        });
      }
      if (CFG.spriteEmitter && CFG.spriteEmitter.dustPlumes) {
        for (let d = 0; d < 4; d++) dusts.push({ x: sp.x, y: sp.y, r: sp.size * 0.4, maxR: sp.size * 2.5, life: 0, maxLife: 0.65 });
      }
      if (CFG.spriteEmitter && CFG.spriteEmitter.impactRipples) {
        ripples.push({ x: sp.x, y: sp.y, r: sp.size * 0.2, maxR: sp.size * 2.8, life: 0, maxLife: 0.42, color: colHex });
      }
      for (let s = 0; s < 14; s++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.12 + Math.random() * 0.24;
        sparks.push({ x: sp.x, y: sp.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.04, life: 0, maxLife: 0.42 + Math.random() * 0.38, forked: false });
      }
      bolts.push({ x0: cx, y0: cy, x1: sp.x, y1: sp.y, life: 0, maxLife: 0.18, seed: Math.random() * 99 });
      synth.boom();
    }

    function triggerSupernova() {
      const aset = ASPECT_SETS[state.aspect];
      const cx = aset.emitter.x, cy = aset.emitter.y;
      const colHex = (CFG.energyPack && CFG.energyPack.primaryColor) || '#7af0ff';
      ripples.push({ x: cx, y: cy, r: 0.04, maxR: 0.48, life: 0, maxLife: 0.6, color: colHex });
      for (let i = 0; i < sprites.length; i++) {
        shatterSprite(sprites[i], cx, cy, colHex);
        sprites[i] = spawnSprite(i, sprites.length);
      }
    }

    function drawTaperedBolt(ctx, x0, y0, x1, y1, rgb, alpha, seed) {
      const steps = 10;
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const env = Math.sin(u * Math.PI);
        const jit = Math.sin(seed * 13.7 + i * 4.3) * len * 0.11 * env;
        pts.push([x0 + dx * u + nx * jit, y0 + dy * u + ny * jit]);
      }
      const g = ctx.createRadialGradient(x0, y0, 1, x0, y0, 14);
      g.addColorStop(0, 'rgba(255,255,255,' + (alpha * 0.9).toFixed(3) + ')');
      g.addColorStop(0.5, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (alpha * 0.45).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x0, y0, 14, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < pts.length - 1; i++) {
        const taper = 1 - (i / pts.length) * 0.72;
        ctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (alpha * 0.65).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1, 4.2 * taper);
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * 0.9).toFixed(3) + ')';
        ctx.lineWidth = Math.max(0.7, 1.5 * taper);
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
        ctx.stroke();
      }
    }

    function renderSingleQaFrame() {
      if (state.destroyed) return;
      pollScrollProgress(performance.now());
      state.currentProgress = state.targetProgress;
      const visualP = clamp(state.currentProgress, 0, 1);
      renderBase(0.5, visualP, CFG.windBase);
      renderFx(0.5, 0.016, visualP, CFG.windBase, 0);
      syncHudAndEvents(visualP);
    }

    function ensureAspectLoaded(aspectKey) {
      const k = aspectKey === '9:16' ? '9:16' : '16:9';
      if (state.loadedAspects[k]) return;
      state.loadedAspects[k] = true;
      ASPECT_SETS[k].keyframes.forEach((src, idx) => {
        if (!src) return;
        const img = new Image();
        img.decoding = 'async';
        if (!DEFER_HYDRATION && idx === 0 && 'fetchPriority' in img) {
          img.fetchPriority = 'high';
        }
        img.onload = () => {
          if (state.destroyed) return;
          state.imagesByAspect[k][idx] = img;
          uploadTexture(state.glTexturesByAspect[k][idx], img);
          if (k === state.aspect && idx === 0) {
            resize();
            if (qaMode) {
              renderSingleQaFrame();
            } else if (!state.isVisible) {
              renderBase(0, state.currentProgress, CFG.windBase);
            }
          } else if (qaMode && k === state.aspect) {
            renderSingleQaFrame();
          }
        };
        img.src = src;
      });
    }

    function ensureHydrated() {
      if (state.destroyed) return;
      state.hydrated = true;
      ensureAspectLoaded(state.aspect);
      if (state.sharedAssetsLoaded) return;
      state.sharedAssetsLoaded = true;
      if (maskSource) {
        const mImg = new Image();
        mImg.decoding = 'async';
        mImg.onload = () => {
          if (state.destroyed) return;
          uploadTexture(state.maskTex, mImg);
          if (qaMode) renderSingleQaFrame();
        };
        mImg.src = maskSource;
      }
      SPRITE_SOURCES.forEach((src, idx) => {
        if (!src) return;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => { if (!state.destroyed) state.spriteImages[idx] = img; };
        img.src = src;
      });
    }

    function resize() {
      const rect = stageEl.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width || window.innerWidth));
      const h = Math.max(1, Math.round(rect.height || window.innerHeight));
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      glCanvas.width = cw; glCanvas.height = ch;
      fxCanvas.width = cw; fxCanvas.height = ch;
      vfxOffscreen.width = cw; vfxOffscreen.height = ch;

      const firstImg = state.imagesByAspect[state.aspect][0];
      const fallbackAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
      const imgAspect = firstImg ? firstImg.naturalWidth / Math.max(1, firstImg.naturalHeight) : fallbackAspect;
      const viewAspect = w / h;
      const posX = clamp(ASPECT_SETS[state.aspect].objectPositionX ?? 0.5, 0, 1);
      let dw, dh, dx, dy;
      if (viewAspect > imgAspect) {
        dw = cw; dh = cw / imgAspect; dx = 0; dy = (ch - dh) * 0.5;
      } else {
        dh = ch; dw = ch * imgAspect; dx = (cw - dw) * posX; dy = 0;
      }
      state.cover = { dx, dy, dw, dh, scaleX: dw / cw, scaleY: dh / ch, offX: dx / cw, offY: dy / ch };
      if (state.useWebGL && state.gl) state.gl.viewport(0, 0, cw, ch);
    }

    function setAspect(mode) {
      const next = mode === '9:16' ? '9:16' : '16:9';
      state.aspect = next;
      stageEl.setAttribute('data-aspect', next);
      aspectButtons.forEach((b) => b.classList.toggle('active', b.getAttribute('data-hf-aspect') === next));
      if (state.hydrated) ensureAspectLoaded(next);
      void stageEl.offsetWidth;
      resize();
      if (qaMode) renderSingleQaFrame();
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
      const texList = state.glTexturesByAspect[state.aspect] || state.glTexturesByAspect['16:9'];
      const imgList = state.imagesByAspect[state.aspect] || state.imagesByAspect['16:9'];

      if (state.useWebGL && state.gl) {
        const gl = state.gl, L = state.glLocs;
        gl.useProgram(state.glProg);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texList[idxA] || texList[0]);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texList[idxB] || texList[0]);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, state.maskTex);
        gl.uniform1f(L.uBlend, blend); gl.uniform1f(L.uTime, t); gl.uniform1f(L.uProgress, progress); gl.uniform1f(L.uWind, wind);
        gl.uniform1f(L.uWaterAmp, CFG.waterAmp); gl.uniform1f(L.uGrassAmp, CFG.grassAmp); gl.uniform1f(L.uCanopyAmp, CFG.canopyAmp);
        gl.uniform2f(L.uCoverScale, state.cover.scaleX, state.cover.scaleY);
        gl.uniform2f(L.uCoverOffset, state.cover.offX, state.cover.offY);
        gl.uniform1f(L.uReduced, reducedMotion ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }

      if (!state.fallbackCtx) state.fallbackCtx = glCanvas.getContext('2d', { alpha: false });
      const ctx = state.fallbackCtx;
      if (!imgList[0]) {
        ctx.fillStyle = '#0c121e';
        ctx.fillRect(0, 0, glCanvas.width, glCanvas.height);
        return;
      }
      const { dx, dy, dw, dh } = state.cover;
      ctx.globalAlpha = 1;
      ctx.drawImage(imgList[idxA] || imgList[0], dx, dy, dw, dh);
      if (idxB !== idxA && blend > 0.002 && imgList[idxB]) {
        ctx.globalAlpha = blend;
        ctx.drawImage(imgList[idxB], dx, dy, dw, dh);
        ctx.globalAlpha = 1;
      }
    }

    function renderVfxPack(t, dt, progress) {
      const hasSprites = CFG.spriteEmitter && CFG.spriteEmitter.enabled;
      const hasEnergy = CFG.energyPack && CFG.energyPack.enabled;
      if (!hasSprites && !hasEnergy) return;

      const aset = ASPECT_SETS[state.aspect];
      const cx = aset.emitter.x, cy = aset.emitter.y;
      const activeR = interpStageRadius(aset.emitter.radiiByStage, progress);
      const energy = clamp(progress + state.chargeLevel * 0.55, 0, 1.35);
      const pRgb = hexToRgb((CFG.energyPack && CFG.energyPack.primaryColor) || '#7af0ff');
      const sRgb = hexToRgb((CFG.energyPack && CFG.energyPack.secondaryColor) || '#ff9f43');

      if (hasSprites) {
        const pull = (CFG.spriteEmitter.gravityPull || 0.7) * (progress + state.chargeLevel * 1.4);
        const driftSpd = CFG.spriteEmitter.driftSpeed || 1;
        for (let i = 0; i < sprites.length; i++) {
          const sp = sprites[i];
          const dx = cx - sp.x, dy = cy - sp.y, dist = Math.hypot(dx, dy) || 0.001;
          if (pull > 0.02) {
            const f = (pull * 0.045) / Math.max(0.08, dist);
            sp.vx += (dx / dist) * f * dt + (-dy / dist) * state.chargeLevel * 0.14 * dt;
            sp.vy += (dy / dist) * f * dt + (dx / dist) * state.chargeLevel * 0.14 * dt;
          }
          sp.x += sp.vx * driftSpd * dt; sp.y += sp.vy * driftSpd * dt; sp.rot += sp.vRot * dt;
          if (sp.x < -0.06) sp.x = 1.04; if (sp.x > 1.06) sp.x = -0.04;
          if (sp.y < -0.06) sp.y = 1.04; if (sp.y > 1.06) sp.y = -0.04;
          if (CFG.spriteEmitter.shatterOnPerimeter && energy > 0.12 && dist <= activeR + sp.size * 0.35) {
            shatterSprite(sp, cx, cy, (CFG.energyPack && CFG.energyPack.primaryColor) || '#7af0ff');
            sprites[i] = spawnSprite(i, sprites.length);
          }
        }
      }

      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i]; s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.18 * dt; s.rot += s.vRot * dt;
        if (s.life >= s.maxLife) shards.splice(i, 1);
      }
      for (let i = dusts.length - 1; i >= 0; i--) {
        const d = dusts[i]; d.life += dt; d.r = lerp(d.r, d.maxR, dt * 3.5);
        if (d.life >= d.maxLife) dusts.splice(i, 1);
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]; r.life += dt; r.r = lerp(r.r, r.maxR, dt * 5.2);
        if (r.life >= r.maxLife) ripples.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]; sp.life += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 0.32 * dt;
        if (!sp.forked && CFG.energyPack && CFG.energyPack.thermalSparks && CFG.energyPack.thermalSparks.forking && sp.life > sp.maxLife * 0.45 && sparks.length < 70) {
          sp.forked = true;
          sparks.push({ x: sp.x, y: sp.y, vx: sp.vx * 0.65 + (Math.random() - 0.5) * 0.12, vy: sp.vy * 0.5 - 0.05, life: 0, maxLife: 0.25, forked: true });
        }
        if (sp.life >= sp.maxLife) sparks.splice(i, 1);
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        bolts[i].life += dt;
        if (bolts[i].life >= bolts[i].maxLife) bolts.splice(i, 1);
      }

      if (hasEnergy && CFG.energyPack.dielectricBolts && CFG.energyPack.dielectricBolts.enabled && energy > 0.2) {
        boltCd -= dt;
        if (boltCd <= 0) {
          boltCd = lerp(0.5, 0.14, clamp(energy, 0, 1));
          const nodes = aset.strikeNodes && aset.strikeNodes.length ? aset.strikeNodes : [{ x: cx + activeR * 1.4, y: cy - activeR * 0.8 }];
          const target = nodes[Math.floor(Math.random() * nodes.length)];
          bolts.push({ x0: cx, y0: cy, x1: target.x, y1: target.y, life: 0, maxLife: 0.16, seed: Math.random() * 100 });
          synth.snap();
        }
      }

      const ctx = vfxOffCtx;
      ctx.clearRect(0, 0, vfxOffscreen.width, vfxOffscreen.height);
      const ecX = ax(cx), ecY = ay(cy), radPx = activeR * state.cover.dw;

      if (hasEnergy && CFG.energyPack.volumetricNebula && CFG.energyPack.volumetricNebula.enabled && energy > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const inten = normI(CFG.energyPack.volumetricNebula.intensity) * clamp(energy, 0, 1);
        for (let i = 0; i < 8; i++) {
          const ang = t * 0.16 * (i % 2 ? 1 : -1) + i * 0.78;
          const bx = ecX + Math.cos(ang) * radPx * (0.45 + (i % 3) * 0.3);
          const by = ecY + Math.sin(ang) * radPx * (0.4 + (i % 2) * 0.25);
          const nr = radPx * (0.55 + (i % 3) * 0.2);
          const ng = ctx.createRadialGradient(bx, by, nr * 0.08, bx, by, nr);
          ng.addColorStop(0, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',' + (0.12 * inten).toFixed(3) + ')');
          ng.addColorStop(1, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',0)');
          ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(bx, by, nr, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      if (hasEnergy && energy > 0.1) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        if (CFG.energyPack.orbitalTracers && CFG.energyPack.orbitalTracers.enabled) {
          const inten = normI(CFG.energyPack.orbitalTracers.intensity) * clamp(energy, 0, 1);
          for (let i = 0; i < 6; i++) {
            const ang = t * (0.9 + state.chargeLevel * 2.2) + (i / 6) * Math.PI * 2;
            const ox = ecX + Math.cos(ang) * radPx, oy = ecY + Math.sin(ang) * radPx;
            const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 12);
            og.addColorStop(0, 'rgba(255,255,255,' + (0.85 * inten).toFixed(3) + ')');
            og.addColorStop(1, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',0)');
            ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ox, oy, 12, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (CFG.energyPack.crawlingArcs && CFG.energyPack.crawlingArcs.enabled) {
          const jitterTick = Math.floor(t * 24);
          const inten = normI(CFG.energyPack.crawlingArcs.intensity) * clamp(energy, 0, 1);
          for (let a = 0; a < 3; a++) {
            const base = a * 2.1 + t * 0.45;
            ctx.strokeStyle = 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',' + (0.72 * inten).toFixed(3) + ')';
            ctx.lineWidth = 2.0; ctx.beginPath();
            for (let s = 0; s <= 12; s++) {
              const u = s / 12;
              const ang = base + u * 1.1;
              const belly = Math.sin(u * Math.PI) * Math.sin(jitterTick * 3.1 + s * 2.4 + a) * radPx * 0.08;
              const px = ecX + Math.cos(ang) * (radPx + belly), py = ecY + Math.sin(ang) * (radPx + belly);
              if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (hasSprites) {
        for (const sp of sprites) {
          const x = ax(sp.x), y = ay(sp.y), sz = sp.size * state.cover.dw;
          const img = state.spriteImages[sp.variantIdx];
          ctx.save(); ctx.translate(x, y); ctx.rotate(sp.rot);
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, -sz * 0.5, -sz * 0.5, sz, sz);
          } else {
            ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.42, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        for (const sh of shards) {
          const alpha = 1 - sh.life / sh.maxLife;
          const x = ax(sh.x), y = ay(sh.y), sz = sh.size * state.cover.dw;
          const img = state.spriteImages[sh.variantIdx];
          ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1); ctx.translate(x, y); ctx.rotate(sh.rot);
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, sh.sx * img.naturalWidth, sh.sy * img.naturalHeight, sh.sw * img.naturalWidth, sh.sh * img.naturalHeight, -sz * 0.5, -sz * 0.5, sz, sz);
          } else {
            ctx.fillStyle = '#ff9f43'; ctx.beginPath(); ctx.arc(0, 0, sz * 0.4, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        for (const d of dusts) {
          const alpha = (1 - d.life / d.maxLife) * 0.35;
          const rPx = d.r * state.cover.dw;
          const dg = ctx.createRadialGradient(ax(d.x), ay(d.y), 1, ax(d.x), ay(d.y), rPx);
          dg.addColorStop(0, 'rgba(180,196,214,' + alpha.toFixed(3) + ')');
          dg.addColorStop(1, 'rgba(180,196,214,0)');
          ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(ax(d.x), ay(d.y), rPx, 0, Math.PI * 2); ctx.fill();
        }
        for (const r of ripples) {
          const alpha = (1 - r.life / r.maxLife) * 0.75;
          ctx.strokeStyle = 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(ax(r.x), ay(r.y), r.r * state.cover.dw, 0, Math.PI * 2); ctx.stroke();
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const b of bolts) {
        drawTaperedBolt(ctx, ax(b.x0), ay(b.y0), ax(b.x1), ay(b.y1), pRgb, 1 - b.life / b.maxLife, b.seed);
      }
      for (const sp of sparks) {
        const k = clamp(1 - sp.life / sp.maxLife, 0, 1);
        const col = k > 0.65 ? [255, 250, 224] : k > 0.3 ? [255, 194, 72] : [235, 76, 28];
        const x = ax(sp.x), y = ay(sp.y);
        ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + k.toFixed(3) + ')';
        ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - sp.vx * 18, y - sp.vy * 18); ctx.stroke();
      }

      if (hasEnergy && CFG.energyPack.anamorphicFlare && CFG.energyPack.anamorphicFlare.enabled && energy > 0.15) {
        const inten = normI(CFG.energyPack.anamorphicFlare.intensity) * clamp(energy, 0, 1.2);
        const rx = radPx * 2.1, ry = Math.max(8, radPx * 0.14);
        ctx.save();
        ctx.translate(ecX, ecY);
        ctx.scale(1, ry / Math.max(1, rx));
        const fg = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
        fg.addColorStop(0, 'rgba(255,255,255,' + (0.65 * inten).toFixed(3) + ')');
        fg.addColorStop(0.28, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',' + (0.35 * inten).toFixed(3) + ')');
        fg.addColorStop(0.7, 'rgba(' + sRgb[0] + ',' + sRgb[1] + ',' + sRgb[2] + ',' + (0.12 * inten).toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',0)');
        ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      if (hasEnergy && CFG.energyPack.diamondStarFlares && CFG.energyPack.diamondStarFlares.enabled && energy > 0.25) {
        const inten = normI(CFG.energyPack.diamondStarFlares.intensity) * clamp(energy, 0, 1);
        const starR = radPx * 0.34;
        const drawDiamondStar = (sx, sy, r, a) => {
          ctx.save(); ctx.translate(sx, sy);
          const sg = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r);
          sg.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
          sg.addColorStop(0.4, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',' + (a * 0.55).toFixed(3) + ')');
          sg.addColorStop(1, 'rgba(' + pRgb[0] + ',' + pRgb[1] + ',' + pRgb[2] + ',0)');
          ctx.fillStyle = sg; ctx.beginPath();
          ctx.moveTo(0, -r); ctx.quadraticCurveTo(0, 0, r, 0); ctx.quadraticCurveTo(0, 0, 0, r);
          ctx.quadraticCurveTo(0, 0, -r, 0); ctx.quadraticCurveTo(0, 0, 0, -r); ctx.closePath(); ctx.fill();
          ctx.restore();
        };
        drawDiamondStar(ecX, ecY, starR, 0.85 * inten);
      }
      ctx.restore();

      if (aset.occlusionPolygon && aset.occlusionPolygon.length >= 3) {
        const feather = aset.occlusionFeatherPx ?? 2.5;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.filter = 'blur(' + feather + 'px)';
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        aset.occlusionPolygon.forEach((pt, idx) => {
          const px = ax(pt[0]), py = ay(pt[1]);
          if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      fxCtx.drawImage(vfxOffscreen, 0, 0);
    }

    function renderFx(t, dt, progress, wind, px) {
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      if (reducedMotion) return;
      const parallax = CFG.cursorParallax.enabled ? px * CFG.cursorParallax.strength : 0;

      if (CFG.clouds.enabled) {
        fxCtx.save(); fxCtx.beginPath(); fxCtx.rect(ax(0.14), ay(0.0), ax(0.86) - ax(0.14), ay(0.5)); fxCtx.clip();
        const rgb = lerpColor([255, 255, 255], [255, 224, 178], smoothstep(progress));
        for (const c of clouds) {
          c.nx += c.speed * CFG.clouds.speed * (0.85 + wind * 0.25) * dt;
          if (c.nx > 0.94) c.nx = 0.06;
          const fade = clamp(Math.min((c.nx - 0.14) / 0.15, (0.86 - c.nx) / 0.15), 0, 1);
          if (fade <= 0.01) continue;
          const cx = ax(c.nx) + parallax * ascale(8), cy = ay(c.ny) + Math.sin(t * 0.25 + c.ny * 10) * ascale(3.5);
          const w = ascale(c.width), h = ascale(c.height);
          for (let p = 0; p < c.puffs; p++) {
            const pxOff = cx + (p - (c.puffs - 1) / 2) * (w * 0.34), pyOff = cy + Math.sin(p * 1.9) * (h * 0.26);
            const r = h * (0.88 + (p % 2) * 0.44);
            const g = fxCtx.createRadialGradient(pxOff, pyOff - r * 0.2, r * 0.1, pxOff, pyOff, r * 1.7);
            const a = c.alpha * fade;
            g.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(3) + ')');
            g.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
            fxCtx.fillStyle = g; fxCtx.beginPath(); fxCtx.ellipse(pxOff, pyOff, r * 1.8, r * 0.95, 0, 0, Math.PI * 2); fxCtx.fill();
          }
        }
        fxCtx.restore();
      }

      if (CFG.birds.enabled) {
        fxCtx.save(); fxCtx.beginPath(); fxCtx.rect(ax(0.13), ay(0.04), ax(0.87) - ax(0.13), ay(0.47) - ay(0.04)); fxCtx.clip();
        const rgb = lerpColor([22, 48, 70], [58, 44, 34], progress);
        for (const b of birds) {
          b.nx += b.vx * CFG.birds.speed * dt;
          if (b.nx > 0.9) b.nx = 0.11;
          const fade = clamp(Math.min((b.nx - 0.13) / 0.08, (0.87 - b.nx) / 0.08), 0, 1);
          if (fade <= 0.01) continue;
          const x = ax(b.nx) + parallax * ascale(12 * b.depth), y = ay(b.ny), s = ascale(b.size);
          const wingY = Math.sin(t * b.flapSpeed + b.phase) * s * 0.56 * (Math.sin(t * 0.65 + b.glideBias) > 0.45 ? 0.18 : 1.0);
          fxCtx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.82 * b.depth * fade).toFixed(3) + ')';
          fxCtx.lineWidth = Math.max(1.3, s * 0.18); fxCtx.lineCap = 'round';
          fxCtx.beginPath(); fxCtx.moveTo(x - s * 1.18, y - wingY * 0.85);
          fxCtx.quadraticCurveTo(x - s * 0.55, y - s * 0.44 - wingY * 0.45, x, y);
          fxCtx.quadraticCurveTo(x + s * 0.55, y - s * 0.44 - wingY * 0.45, x + s * 1.18, y - wingY * 0.85); fxCtx.stroke();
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
          fxCtx.beginPath(); fxCtx.ellipse(ax(g.nx) + Math.sin(t * 1.2 + g.phase) * ascale(4), ay(g.ny), ascale(g.size * (2.6 + tw * 2.5)), ascale(g.size * 0.52), 0, 0, Math.PI * 2); fxCtx.fill();
        }
      }

      if (CFG.godRays.enabled) {
        const rayInt = clamp(1 - Math.abs(progress - CFG.godRays.stagePeak) / 0.48, 0, 1);
        const warmth = smoothstep(clamp((progress - 0.55) / 0.45, 0, 1));
        if (rayInt > 0.02 || warmth > 0.02) {
          fxCtx.save(); fxCtx.globalCompositeOperation = 'screen';
          const rgb = lerpColor([255, 250, 224], [255, 206, 134], warmth);
          for (const m of motes) {
            m.nx += m.vx * dt; m.ny += m.vy * dt;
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
        const kind = CFG.falling.kind || 'leaves';
        const litRGB =
          kind === 'petals'
            ? lerpColor([255, 198, 222], [255, 224, 212], progress)
            : kind === 'embers'
              ? lerpColor([255, 184, 92], [255, 232, 162], progress)
              : lerpColor([108, 182, 72], [228, 198, 84], progress);
        const darkRGB =
          kind === 'petals'
            ? lerpColor([218, 128, 168], [232, 152, 166], progress)
            : kind === 'embers'
              ? lerpColor([245, 108, 42], [255, 148, 56], progress)
              : lerpColor([36, 94, 42], [92, 114, 40], progress);
        for (let i = 0; i < leaves.length; i++) {
          const lf = leaves[i];
          lf.ny += lf.vy * CFG.falling.speed * dt * (kind === 'embers' ? -0.55 : 1);
          lf.nx += (lf.vx * (0.75 + wind * 0.45) + Math.sin(t * lf.swayFreq + lf.phase) * lf.swayAmp) * dt;
          lf.rot += lf.rotSpeed * dt;
          if (lf.ny > 1.05 || lf.ny < -0.05 || lf.nx < -0.05 || lf.nx > 1.05) { leaves[i] = spawnLeaf(lf.isSoft, false); continue; }
          const x = ax(lf.nx) + parallax * ascale(lf.isSoft ? 20 : 12), y = ay(lf.ny), s = ascale(lf.size);
          fxCtx.save(); fxCtx.translate(x, y);
          if (kind === 'snow' || kind === 'embers') {
            const r = s * (kind === 'snow' ? 0.55 : 0.45);
            fxCtx.fillStyle = kind === 'snow' ? 'rgba(240,248,255,' + lf.alpha + ')' : 'rgba(' + litRGB[0] + ',' + litRGB[1] + ',' + litRGB[2] + ',' + lf.alpha + ')';
            fxCtx.beginPath(); fxCtx.arc(0, 0, r, 0, Math.PI * 2); fxCtx.fill(); fxCtx.restore(); continue;
          }
          fxCtx.rotate(lf.rot);
          fxCtx.scale(1, 0.28 + 0.72 * Math.abs(Math.cos(t * lf.flipSpeed + lf.phase)));
          const grad = fxCtx.createLinearGradient(-s, -s * 0.45, s, s * 0.45);
          grad.addColorStop(0, 'rgba(' + darkRGB[0] + ',' + darkRGB[1] + ',' + darkRGB[2] + ',' + lf.alpha + ')');
          grad.addColorStop(0.55, 'rgba(' + litRGB[0] + ',' + litRGB[1] + ',' + litRGB[2] + ',' + lf.alpha + ')');
          grad.addColorStop(1, 'rgba(' + darkRGB[0] + ',' + darkRGB[1] + ',' + darkRGB[2] + ',' + lf.alpha + ')');
          fxCtx.fillStyle = grad; fxCtx.beginPath();
          fxCtx.moveTo(-s * 1.05, 0);
          fxCtx.bezierCurveTo(-s * 0.45, -s * 0.62, s * 0.35, -s * 0.48, s * 1.05, -s * 0.04);
          fxCtx.bezierCurveTo(s * 0.35, s * 0.52, -s * 0.45, s * 0.46, -s * 1.05, 0);
          fxCtx.closePath(); fxCtx.fill(); fxCtx.restore();
        }
      }

      renderVfxPack(t, dt, progress);
    }

    function syncStageCopy(stageIdx) {
      const copy = STAGE_COPY[stageIdx] || { headline: '', subline: '' };
      if (stageHeadlineEl) stageHeadlineEl.textContent = copy.headline || '';
      if (stageSublineEl) stageSublineEl.textContent = copy.subline || '';
      if (stageCopyEl) {
        stageCopyEl.setAttribute('data-stage-index', String(stageIdx));
        stageCopyEl.hidden = !copy.headline && !copy.subline;
      }
    }

    function syncHudAndEvents(progress) {
      const stageIdx = Math.min(stageMaxIdx, Math.round(progress * stageMaxIdx));
      if (scrollCue && progress > 0.04) scrollCue.classList.add('faded');
      if (stageIdx !== state.lastStageIdx) {
        state.lastStageIdx = stageIdx;
        hudButtons.forEach((btn, i) => btn.classList.toggle('active', i === stageIdx));
        syncStageCopy(stageIdx);
        const copy = STAGE_COPY[stageIdx] || { headline: '', subline: '' };
        const detail = {
          instanceId: localId,
          progress,
          stage: STAGES[stageIdx],
          stageIndex: stageIdx,
          aspect: state.aspect,
          headline: copy.headline,
          subline: copy.subline
        };
        state.stageListeners.forEach((cb) => { try { cb(detail); } catch (_) {} });
        const evt = new CustomEvent('hf:stagechange', { bubbles: true, detail });
        if (runway.isConnected) {
          runway.dispatchEvent(evt);
        } else {
          window.dispatchEvent(evt);
        }
      }
    }

    // Scoped Tactile Controls Wiring
    hudButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        state.targetProgress = idx / stageMaxIdx;
        state.manualLockUntil = performance.now() + 1200;
        const maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
        const absTop = runway.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
        window.scrollTo({ top: absTop + (idx / stageMaxIdx) * maxScroll, behavior: reducedMotion ? 'auto' : 'smooth' });
      });
    });

    aspectButtons.forEach((btn) => {
      btn.addEventListener('click', () => setAspect(btn.getAttribute('data-hf-aspect')));
    });

    let wipeDragging = false;
    const onWipeUp = () => { wipeDragging = false; };
    const onWipeMove = (e) => {
      if (!wipeDragging || !wipeEl) return;
      const rect = stageEl.getBoundingClientRect();
      state.wipePercent = clamp(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100, 5, 95);
      wipeEl.style.left = state.wipePercent + '%';
      fxCanvas.style.clipPath = 'inset(0 0 0 ' + state.wipePercent + '%)';
    };

    if (compareBtn && wipeEl) {
      compareBtn.addEventListener('click', () => {
        state.compareActive = !state.compareActive;
        compareBtn.classList.toggle('active', state.compareActive);
        wipeEl.hidden = !state.compareActive;
        fxCanvas.style.clipPath = state.compareActive ? 'inset(0 0 0 ' + state.wipePercent + '%)' : '';
      });
    }

    if (wipeHandle && wipeEl) {
      wipeHandle.addEventListener('pointerdown', () => { wipeDragging = true; });
      window.addEventListener('pointerup', onWipeUp);
      window.addEventListener('pointermove', onWipeMove);
    }

    const endCharge = () => {
      if (!state.isCharging) return;
      const had = state.chargeLevel;
      state.isCharging = false;
      state.chargeLevel = 0;
      if (chargeBtn) chargeBtn.classList.remove('active');
      if (had > 0.18) triggerSupernova();
    };

    if (chargeBtn && CFG.tactile.gravityChargeVortex && !CFG.tactile.pureScrollMode) {
      chargeBtn.addEventListener('pointerdown', () => {
        state.isCharging = true;
        chargeBtn.classList.add('active');
      });
      window.addEventListener('pointerup', endCharge);
      chargeBtn.addEventListener('pointercancel', endCharge);
    } else if (chargeBtn && CFG.tactile.gravityChargeVortex && CFG.tactile.pureScrollMode) {
      chargeBtn.addEventListener('click', () => triggerSupernova());
    }

    if (audioBtn && CFG.tactile.webAudioSynth) {
      audioBtn.addEventListener('click', () => {
        const on = synth.toggle();
        audioBtn.classList.toggle('active', on);
        audioBtn.textContent = on ? 'Audio On' : 'Audio Off';
      });
    }

    function onPointerMove(e) {
      if (!state.isVisible) return;
      state.mouseX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
    }

    function clearManualLock() {
      state.manualLockUntil = 0;
    }

    function clearScheduledFrames() {
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      if (state.throttleTimer) {
        clearTimeout(state.throttleTimer);
        state.throttleTimer = null;
      }
    }

    function render(now) {
      if (state.destroyed || !state.isVisible) {
        clearScheduledFrames();
        return;
      }
      const frameStart = performance.now();
      const t = now * 0.001;
      const dt = state.lastNow ? Math.min(0.05, (now - state.lastNow) * 0.001) : 0.016;
      state.lastNow = now;
      pollScrollProgress(now);
      if (state.isCharging) state.chargeLevel = Math.min(1, state.chargeLevel + dt * 0.65);
      state.currentProgress += (state.targetProgress - state.currentProgress) * (qaMode ? 1 : CFG.lerp);
      state.smoothMouseX += (state.mouseX - state.smoothMouseX) * 0.06;
      const visualP = clamp(state.currentProgress, 0, 1);
      const wind = getWindGust(t);
      renderBase(t, visualP, wind);
      renderFx(t, dt, visualP, wind, -state.smoothMouseX);
      synth.update(visualP, state.chargeLevel);
      syncHudAndEvents(visualP);

      if (qaMode) {
        state.rafId = null;
        return;
      }
      const frameMs = performance.now() - frameStart;
      if (state.isSoftwareGl || frameMs > 38) {
        state.rafId = null;
        state.throttleTimer = window.setTimeout(() => {
          state.throttleTimer = null;
          if (!state.destroyed && state.isVisible) {
            state.rafId = requestAnimationFrame(render);
          }
        }, 64);
      } else {
        state.rafId = requestAnimationFrame(render);
      }
    }

    // MWG v1.0 Off-Screen rAF Gating (±320px viewport band + ±600px lazy hydration prefetch)
    function checkViewportBand(marginPx = 320) {
      const rect = runway.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 900;
      return rect.bottom >= -marginPx && rect.top <= vh + marginPx;
    }

    function updateVisibility(nextVisible) {
      if (state.destroyed) return;
      const visible = Boolean(nextVisible);
      if (visible && !state.hydrated) {
        ensureHydrated();
      }
      if (visible === state.isVisible) {
        if (visible && qaMode) renderSingleQaFrame();
        return;
      }
      state.isVisible = visible;
      if (visible) {
        state.lastNow = 0;
        if (qaMode) {
          renderSingleQaFrame();
        } else if (!state.rafId && !state.throttleTimer) {
          state.rafId = requestAnimationFrame(render);
        }
      } else {
        clearScheduledFrames();
        synth.muteImmediate();
      }
    }

    const onViewportChange = () => {
      if (!state.hydrated && checkViewportBand(600)) {
        ensureHydrated();
      }
      updateVisibility(checkViewportBand(320));
    };

    if (typeof IntersectionObserver !== 'undefined') {
      state.intersectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            updateVisibility(entry.isIntersecting || checkViewportBand(320));
          }
        },
        { rootMargin: '320px 0px 320px 0px', threshold: 0 }
      );
      state.intersectionObserver.observe(runway);

      if (DEFER_HYDRATION) {
        state.prefetchObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting || checkViewportBand(600)) {
                ensureHydrated();
                if (state.prefetchObserver) {
                  state.prefetchObserver.disconnect();
                  state.prefetchObserver = null;
                }
                break;
              }
            }
          },
          { rootMargin: '600px 0px 600px 0px', threshold: 0 }
        );
        state.prefetchObserver.observe(runway);
      }
    }

    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(() => resize());
      state.resizeObserver.observe(stageEl);
    }

    const onResize = () => {
      const autoAspect = window.innerWidth < 680 ? '9:16' : '16:9';
      if (autoAspect !== state.aspect) {
        setAspect(autoAspect);
      } else {
        resize();
        if (qaMode && state.isVisible) renderSingleQaFrame();
      }
      onViewportChange();
    };

    window.addEventListener('scroll', onViewportChange, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('wheel', clearManualLock, { passive: true });
    window.addEventListener('touchmove', clearManualLock, { passive: true });

    const api = {
      id: localId,
      getProgress: () => state.currentProgress,
      getStage: () => STAGES[Math.min(stageMaxIdx, Math.round(state.currentProgress * stageMaxIdx))],
      getAspect: () => state.aspect,
      isVisible: () => state.isVisible,
      isHydrated: () => state.hydrated,
      isQaMode: () => qaMode,
      isSoftwareGl: () => state.isSoftwareGl,
      setAspect,
      triggerSupernova,
      setProgress: (p, lockMs) => {
        ensureHydrated();
        state.targetProgress = clamp(Number(p) || 0, 0, 1);
        state.manualLockUntil = performance.now() + (lockMs || 2500);
        if (!state.isVisible || qaMode) {
          state.currentProgress = state.targetProgress;
          renderBase(0.5, state.currentProgress, CFG.windBase);
          if (qaMode) renderFx(0.5, 0.016, state.currentProgress, CFG.windBase, 0);
          syncHudAndEvents(state.currentProgress);
        }
      },
      seekImmediate: (t) => {
        ensureHydrated();
        state.targetProgress = clamp(Number(t) || 0, 0, 1);
        state.currentProgress = state.targetProgress;
        state.manualLockUntil = performance.now() + 60000;
        renderBase(0.5, state.currentProgress, CFG.windBase);
        renderFx(0.5, 0.016, state.currentProgress, CFG.windBase, 0);
        syncHudAndEvents(state.currentProgress);
      },
      onStageChange: (cb) => { if (typeof cb === 'function') state.stageListeners.push(cb); },
      destroy: () => {
        state.destroyed = true;
        clearScheduledFrames();
        if (state.resizeObserver) state.resizeObserver.disconnect();
        if (state.intersectionObserver) state.intersectionObserver.disconnect();
        if (state.prefetchObserver) state.prefetchObserver.disconnect();
        if (state.audioUnsub) state.audioUnsub();
        window.removeEventListener('scroll', onViewportChange);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('wheel', clearManualLock);
        window.removeEventListener('touchmove', clearManualLock);
        window.removeEventListener('pointerup', onWipeUp);
        window.removeEventListener('pointermove', onWipeMove);
        window.removeEventListener('pointerup', endCharge);
        synth.dispose();
        if (window.HyperframeInstances && window.HyperframeInstances[localId] === api) {
          delete window.HyperframeInstances[localId];
        }
      }
    };

    window.HyperframeInstances = window.HyperframeInstances || {};
    window.HyperframeInstances[localId] = api;

    // Guard against host-page ancestor overflow-x: hidden breaking position: sticky
    (function ensureStickyAncestors() {
      if (typeof window === 'undefined' || !window.getComputedStyle) return;
      let ancestor = rootEl.parentElement;
      while (ancestor && ancestor !== document.documentElement) {
        const cs = window.getComputedStyle(ancestor);
        if (cs.overflowX === 'hidden') {
          ancestor.style.overflowX = 'clip';
        }
        ancestor = ancestor.parentElement;
      }
    })();

    initWebGL();
    setAspect(state.aspect);
    syncStageCopy(0);
    if (!DEFER_HYDRATION || checkViewportBand(600)) {
      ensureHydrated();
    }
    updateVisibility(checkViewportBand(320));
    return api;
  }`;

  if (moduleMode) {
    return `/**
 * ${project.title} — Scoped Dual-Aspect Hyperframe Act Module (AvESLuTion v4.0)
 * Instance ID: ${instanceId}
 * Contract: export function mountHyperframe(rootEl, sharedCtx)
 */
${factoryBody}

export { mountHyperframe };
export default mountHyperframe;
`;
  }

  return `/**
 * ${project.title} — Unified Dual-Aspect Hyperframe Engine (AvESLuTion v4.0)
 * Public API: window.HyperframeInstances['${instanceId}'] + window.HyperframeEngine + window.__hf + CustomEvent("hf:stagechange")
 */
(function () {
  'use strict';
${factoryBody}

  const autoRoot =
    document.querySelector('[data-hf-id="' + INSTANCE_ID + '"]') ||
    document.querySelector('[data-hf-role="runway"]');
  const api = autoRoot ? mountHyperframe(autoRoot, {}) : null;
  if (api) {
    window.HyperframeEngine = api;
    window.RainforestHyperframe = api;
    window.__hf = {
      seek: api.seekImmediate,
      setAspect: api.setAspect,
      getState: () => ({ progress: api.getProgress(), aspect: api.getAspect(), stage: api.getStage() })
    };
  }
})();
`;
}
