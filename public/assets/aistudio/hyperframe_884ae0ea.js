/**
 * Tropical Rainforest Lake — Scroll-Driven Locked-Camera Hyperframe Engine (v3.0)
 * Scroll Progression: Dawn (0.00) -> Noon (0.33) -> Ray (67%) -> Gold (1.00)
 *
 * GPU WebGL Multi-Channel Mask Shader:
 *   - R channel: Pixel-accurate eroded lake water shimmer (0% bleed onto grass tips!)
 *   - G channel: Organic quadratic wind-bend directly on the REAL painted Ghibli grass & ferns (zero fake vector triangles!)
 *   - B channel: Subtle breeze sway on the overhanging side rainforest canopy
 *
 * 2D Aerial FX Layer:
 *   - Drifting soft cumulus cloud wisps, soaring tropical birds, painterly shaded falling leaves,
 *     open-water sunlight glints, and scroll-reactive volumetric god-rays + floating sun motes.
 */
(function () {
  'use strict';

  const STAGES = ['dawn', 'noon', 'ray', 'gold'];
  const KEYFRAME_SOURCES = window.__RF_HYPERFRAME_KEYFRAMES__ || [
    './assets/kf1_dawn.webp',
    './assets/kf2_noon.webp',
    './assets/kf3_ray.webp',
    './assets/kf4_gold.webp'
  ];
  const MASK_SOURCE = window.__RF_MOTION_MASK__ || './assets/motion_mask.png';

  const glCanvas = document.getElementById('rf-gl-canvas');
  const fxCanvas = document.getElementById('rf-fx-canvas');
  const runway = document.getElementById('rf-hyperframe-runway');
  if (!glCanvas || !fxCanvas || !runway) return;

  const fxCtx = fxCanvas.getContext('2d');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hudButtons = Array.from(document.querySelectorAll('.rf-stage-dot'));
  const scrollCue = document.getElementById('rf-scroll-cue');

  const state = {
    images: [],
    maskImg: null,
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
    mouseY: 0,
    smoothMouseX: 0,
    smoothMouseY: 0,
    stageListeners: []
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => t * t * (3 - 2 * t);

  function lerpColor(c1, c2, t) {
    return [
      Math.round(lerp(c1[0], c2[0], t)),
      Math.round(lerp(c1[1], c2[1], t)),
      Math.round(lerp(c1[2], c2[2], t))
    ];
  }

  function ax(nx) { return state.cover.dx + nx * state.cover.dw; }
  function ay(ny) { return state.cover.dy + ny * state.cover.dh; }
  function ascale(s) { return s * (state.cover.dw / 1280); }

  function getWindGust(t) {
    return 0.65 + 0.35 * Math.sin(t * 0.42) + 0.22 * Math.sin(t * 1.13 + 1.4);
  }

  // --- WebGL Multi-Channel Pixel-Accurate Motion Shader ---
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
    uniform sampler2D uKf0;
    uniform sampler2D uKf1;
    uniform sampler2D uKf2;
    uniform sampler2D uKf3;
    uniform sampler2D uMask;
    uniform float uTime;
    uniform float uProgress;
    uniform float uWind;
    uniform vec2 uCoverScale;
    uniform vec2 uCoverOffset;
    uniform float uReduced;

    vec4 sampleBlended(vec2 uv) {
      float s = clamp(uProgress, 0.0, 1.0) * 3.0;
      if (s < 1.0) {
        float b = smoothstep(0.0, 1.0, s);
        return mix(texture2D(uKf0, uv), texture2D(uKf1, uv), b);
      } else if (s < 2.0) {
        float b = smoothstep(0.0, 1.0, s - 1.0);
        return mix(texture2D(uKf1, uv), texture2D(uKf2, uv), b);
      } else {
        float b = smoothstep(0.0, 1.0, s - 2.0);
        return mix(texture2D(uKf2, uv), texture2D(uKf3, uv), b);
      }
    }

    void main() {
      // Map screen UV (0..1, bottom-left) to artwork UV (0..1, top-left) with exact cover fit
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

      // 1. Silky bilinear lake water shimmer (strictly inside eroded R channel -> 0% on grass!)
      float nyW = clamp((uv.y - 0.625) / 0.25, 0.0, 1.0);
      float waterWave =
        sin(nyW * 16.0 - uTime * 2.15 + uv.x * 6.0) * 0.00145 +
        sin(nyW * 28.0 + uTime * 1.45 - uv.x * 9.0) * 0.00055;
      float dxWater = waterWave * (0.8 + uWind * 0.35) * waterMask;

      // 2. Smooth quadratic painted-grass wind sway (G channel already tapers to 0 at bottom roots!)
      float grassWave =
        sin(uTime * 1.45 - uv.x * 5.4) * 0.72 +
        sin(uTime * 2.65 - uv.x * 10.2 + 1.2) * 0.28;
      float dxGrass = grassWave * 0.0052 * (0.75 + uWind * 0.45) * grassMask;
      float dyGrass = abs(grassWave) * 0.0012 * grassMask;

      // 3. Subtle breathing breeze on overhanging top-left & top-right rainforest canopy (B channel)
      float canopyWave = sin(uTime * 1.05 + uv.x * 4.5 + uv.y * 3.0);
      float dxCanopy = canopyWave * 0.0022 * (0.75 + uWind * 0.4) * canopyMask;

      vec2 finalUv = clamp(uv + vec2(dxWater + dxGrass + dxCanopy, dyGrass), vec2(0.001), vec2(0.999));

      // Guard: if displaced grass UV accidentally steps into water, fall back cleanly to unshifted uv
      float destWater = texture2D(uMask, finalUv).r;
      if (grassMask > 0.08 && destWater > 0.15) {
        finalUv = mix(finalUv, uv, clamp(destWater * 2.0, 0.0, 1.0));
      }

      vec4 col = sampleBlended(finalUv);

      // Subtle warm sunlit rim highlight on swaying grass tips during Ray & Gold
      float sunTip = max(0.0, grassWave) * grassMask * smoothstep(0.35, 1.0, uProgress);
      col.rgb += vec3(0.06, 0.055, 0.015) * sunTip;

      gl_FragColor = col;
    }
  `;

  function initWebGL() {
    try {
      const gl = glCanvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'high-performance' });
      if (!gl) return false;

      const compile = (type, src) => {
        const sh = gl.createShader(type);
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
        uKf0: gl.getUniformLocation(prog, 'uKf0'),
        uKf1: gl.getUniformLocation(prog, 'uKf1'),
        uKf2: gl.getUniformLocation(prog, 'uKf2'),
        uKf3: gl.getUniformLocation(prog, 'uKf3'),
        uMask: gl.getUniformLocation(prog, 'uMask'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uProgress: gl.getUniformLocation(prog, 'uProgress'),
        uWind: gl.getUniformLocation(prog, 'uWind'),
        uCoverScale: gl.getUniformLocation(prog, 'uCoverScale'),
        uCoverOffset: gl.getUniformLocation(prog, 'uCoverOffset'),
        uReduced: gl.getUniformLocation(prog, 'uReduced')
      };

      // Create 5 texture slots (4 keyframes + 1 motion mask)
      for (let i = 0; i < 5; i++) {
        const tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 54, 74, 255]));
        if (i < 4) state.glTextures[i] = tex;
        else state.maskTex = tex;
      }

      gl.uniform1i(state.glLocs.uKf0, 0);
      gl.uniform1i(state.glLocs.uKf1, 1);
      gl.uniform1i(state.glLocs.uKf2, 2);
      gl.uniform1i(state.glLocs.uKf3, 3);
      gl.uniform1i(state.glLocs.uMask, 4);

      state.useWebGL = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function uploadTexture(unit, tex, img) {
    if (!state.useWebGL || !state.gl || !tex) return;
    const gl = state.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  // --- Aerial 2D FX Entities (Clouds, Birds, Painterly Leaves, Open-Water Glints, Sun Motes) ---
  const clouds = Array.from({ length: 8 }, (_, i) => ({
    nx: 0.14 + (i / 8) * 0.78,
    ny: 0.08 + (i % 4) * 0.082 + Math.sin(i * 2.1) * 0.014,
    speed: 0.0052 + (i % 3) * 0.0025,
    width: 135 + (i % 4) * 46,
    height: 30 + (i % 3) * 12,
    alpha: 0.22 + (i % 3) * 0.075,
    puffs: 4 + (i % 2)
  }));

  const birds = [];
  for (let i = 0; i < 5; i++) {
    birds.push({
      nx: 0.18 + i * 0.036 + Math.random() * 0.015,
      ny: 0.15 + Math.abs(i - 2) * 0.025 + Math.random() * 0.012,
      vx: 0.015 + Math.random() * 0.003,
      vy: -0.001 + Math.random() * 0.002,
      size: 7.2 + (i % 2) * 1.9,
      flapSpeed: 4.6 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      glideBias: Math.random() * Math.PI * 2,
      depth: 0.72
    });
  }
  for (let i = 0; i < 4; i++) {
    birds.push({
      nx: 0.14 + i * 0.21,
      ny: 0.22 + (i % 3) * 0.056,
      vx: 0.021 + (i % 2) * 0.005,
      vy: Math.sin(i * 1.7) * 0.0016,
      size: 11.0 + (i % 2) * 2.6,
      flapSpeed: 3.7 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      glideBias: Math.random() * Math.PI * 2,
      depth: 0.94
    });
  }

  // Refined painterly tropical leaves spawning from left & right canopy trees (no cartoonish teal ovals!)
  const leaves = [];
  function spawnLeaf(isSoft, initialScatter) {
    const fromLeft = Math.random() < 0.5;
    const baseNx = fromLeft ? 0.01 + Math.random() * 0.25 : 0.74 + Math.random() * 0.25;
    const startNy = initialScatter ? Math.random() * 0.92 : -0.04 + Math.random() * 0.24;
    return {
      nx: initialScatter ? clamp(baseNx + (fromLeft ? Math.random() * 0.22 : -Math.random() * 0.22), 0.02, 0.98) : baseNx,
      ny: startNy,
      vy: isSoft ? 0.038 + Math.random() * 0.022 : 0.023 + Math.random() * 0.016,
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
      alpha: isSoft ? 0.44 + Math.random() * 0.18 : 0.80 + Math.random() * 0.18
    };
  }
  for (let i = 0; i < 24; i++) leaves.push(spawnLeaf(false, true));
  for (let i = 0; i < 6; i++) leaves.push(spawnLeaf(true, true));

  // Open-water specular glints strictly clamped inside the eroded central lake (never near grass!)
  const glints = Array.from({ length: 26 }, () => ({
    nx: 0.36 + Math.random() * 0.28,
    ny: 0.648 + Math.random() * 0.138,
    phase: Math.random() * Math.PI * 2,
    speed: 1.4 + Math.random() * 2.2,
    size: 1.4 + Math.random() * 2.2
  }));

  const motes = Array.from({ length: 28 }, () => ({
    nx: 0.16 + Math.random() * 0.72,
    ny: 0.18 + Math.random() * 0.64,
    vx: 0.003 + Math.random() * 0.005,
    vy: -0.004 - Math.random() * 0.006,
    size: 1.3 + Math.random() * 2.3,
    phase: Math.random() * Math.PI * 2
  }));

  function loadAssets() {
    KEYFRAME_SOURCES.forEach((src, idx) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        state.images[idx] = img;
        uploadTexture(idx, state.glTextures[idx], img);
      };
      img.src = src;
    });

    const mImg = new Image();
    mImg.decoding = 'async';
    mImg.onload = () => {
      state.maskImg = mImg;
      uploadTexture(4, state.maskTex, mImg);
    };
    mImg.src = MASK_SOURCE;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);

    glCanvas.width = cw;
    glCanvas.height = ch;
    fxCanvas.width = cw;
    fxCanvas.height = ch;

    const imgAspect = 16 / 9;
    const viewAspect = w / h;
    let dw, dh, dx, dy;
    if (viewAspect > imgAspect) {
      dw = cw;
      dh = cw / imgAspect;
      dx = 0;
      dy = (ch - dh) * 0.5;
    } else {
      dh = ch;
      dw = ch * imgAspect;
      dx = (cw - dw) * 0.5;
      dy = 0;
    }
    state.cover = {
      dx, dy, dw, dh,
      scaleX: dw / cw,
      scaleY: dh / ch,
      offX: dx / cw,
      offY: dy / ch
    };

    if (state.useWebGL && state.gl) {
      state.gl.viewport(0, 0, cw, ch);
    }
  }

  function pollScrollProgress(now) {
    if (now < state.manualLockUntil) return;
    const rect = runway.getBoundingClientRect();
    const maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
    state.targetProgress = clamp(-rect.top / maxScroll, 0, 1);
  }

  function drawBaseFallback(progress) {
    if (!state.fallbackCtx) state.fallbackCtx = glCanvas.getContext('2d', { alpha: false });
    const ctx = state.fallbackCtx;
    const imgs = state.images;
    if (!imgs[0]) {
      ctx.fillStyle = '#18445c';
      ctx.fillRect(0, 0, glCanvas.width, glCanvas.height);
      return;
    }
    const scaled = clamp(progress, 0, 1) * 3;
    const idxA = Math.floor(scaled);
    const idxB = Math.min(idxA + 1, 3);
    const blend = smoothstep(scaled - idxA);
    const { dx, dy, dw, dh } = state.cover;
    ctx.globalAlpha = 1;
    ctx.drawImage(imgs[idxA] || imgs[0], dx, dy, dw, dh);
    if (idxB !== idxA && blend > 0.002 && imgs[idxB]) {
      ctx.globalAlpha = blend;
      ctx.drawImage(imgs[idxB], dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }
  }

  function renderWebGL(t, progress, wind) {
    const gl = state.gl;
    const L = state.glLocs;
    gl.useProgram(state.glProg);
    gl.uniform1f(L.uTime, t);
    gl.uniform1f(L.uProgress, progress);
    gl.uniform1f(L.uWind, wind);
    gl.uniform2f(L.uCoverScale, state.cover.scaleX, state.cover.scaleY);
    gl.uniform2f(L.uCoverOffset, state.cover.offX, state.cover.offY);
    gl.uniform1f(L.uReduced, reducedMotion ? 1.0 : 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function drawMovingClouds(t, progress, wind, px) {
    fxCtx.save();
    fxCtx.beginPath();
    fxCtx.rect(ax(0.14), ay(0.0), ax(0.86) - ax(0.14), ay(0.50));
    fxCtx.clip();

    const cloudRGB = lerpColor([255, 255, 255], [255, 224, 178], smoothstep(progress));
    for (const c of clouds) {
      c.nx += c.speed * (0.85 + wind * 0.25) * 0.016;
      if (c.nx > 0.94) c.nx = 0.06;

      const edgeFade = clamp(Math.min((c.nx - 0.14) / 0.15, (0.86 - c.nx) / 0.15), 0, 1);
      if (edgeFade <= 0.01) continue;

      const cx = ax(c.nx) + px * ascale(8);
      const cy = ay(c.ny) + Math.sin(t * 0.25 + c.ny * 10) * ascale(3.5);
      const w = ascale(c.width);
      const h = ascale(c.height);

      for (let p = 0; p < c.puffs; p++) {
        const pxOff = cx + (p - (c.puffs - 1) / 2) * (w * 0.34);
        const pyOff = cy + Math.sin(p * 1.9) * (h * 0.26);
        const r = h * (0.88 + (p % 2) * 0.44);
        const grad = fxCtx.createRadialGradient(pxOff, pyOff - r * 0.22, r * 0.1, pxOff, pyOff, r * 1.7);
        const a = c.alpha * edgeFade;
        grad.addColorStop(0, `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},${(a * 0.5).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${cloudRGB[0]},${cloudRGB[1]},${cloudRGB[2]},0)`);
        fxCtx.fillStyle = grad;
        fxCtx.beginPath();
        fxCtx.ellipse(pxOff, pyOff, r * 1.8, r * 0.95, 0, 0, Math.PI * 2);
        fxCtx.fill();
      }
    }
    fxCtx.restore();
  }

  function drawBirds(t, progress, px) {
    fxCtx.save();
    fxCtx.beginPath();
    fxCtx.rect(ax(0.13), ay(0.04), ax(0.87) - ax(0.13), ay(0.47) - ay(0.04));
    fxCtx.clip();

    const birdRGB = lerpColor([22, 48, 70], [58, 44, 34], progress);
    for (const b of birds) {
      b.nx += b.vx * 0.016;
      b.ny += b.vy * 0.016 + Math.sin(t * 0.75 + b.phase) * 0.00022;
      if (b.nx > 0.90) {
        b.nx = 0.11;
        b.ny = 0.13 + Math.random() * 0.26;
      }

      const edgeFade = clamp(Math.min((b.nx - 0.13) / 0.08, (0.87 - b.nx) / 0.08), 0, 1);
      if (edgeFade <= 0.01) continue;

      const x = ax(b.nx) + px * ascale(12 * b.depth);
      const y = ay(b.ny);
      const s = ascale(b.size);
      const glideCycle = Math.sin(t * 0.65 + b.glideBias);
      const flapAmp = glideCycle > 0.45 ? 0.18 : 1.0;
      const wingY = Math.sin(t * b.flapSpeed + b.phase) * s * 0.58 * flapAmp;

      fxCtx.strokeStyle = `rgba(${birdRGB[0]},${birdRGB[1]},${birdRGB[2]},${(0.84 * b.depth * edgeFade).toFixed(3)})`;
      fxCtx.lineWidth = Math.max(1.3, s * 0.18);
      fxCtx.lineCap = 'round';
      fxCtx.lineJoin = 'round';

      fxCtx.beginPath();
      fxCtx.moveTo(x - s * 1.18, y - wingY * 0.85);
      fxCtx.quadraticCurveTo(x - s * 0.55, y - s * 0.44 - wingY * 0.45, x, y);
      fxCtx.quadraticCurveTo(x + s * 0.55, y - s * 0.44 - wingY * 0.45, x + s * 1.18, y - wingY * 0.85);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  function drawOpenWaterGlints(t, progress) {
    const glintBoost = 0.28 + Math.sin(clamp(progress, 0, 1) * Math.PI * 0.85) * 0.75;
    const glintColor = lerpColor([255, 255, 255], [255, 232, 178], progress);
    for (const g of glints) {
      const twinkle = Math.pow(Math.max(0, Math.sin(t * g.speed + g.phase)), 5);
      if (twinkle < 0.08) continue;
      const gx = ax(g.nx) + Math.sin(t * 1.2 + g.phase) * ascale(4);
      const gy = ay(g.ny);
      const gw = ascale(g.size * (2.6 + twinkle * 2.5));
      const gh = ascale(g.size * 0.52);
      fxCtx.fillStyle = `rgba(${glintColor[0]},${glintColor[1]},${glintColor[2]},${(twinkle * 0.70 * glintBoost).toFixed(3)})`;
      fxCtx.beginPath();
      fxCtx.ellipse(gx, gy, gw, gh, 0, 0, Math.PI * 2);
      fxCtx.fill();
    }
  }

  function drawVolumetricAtmosphere(t, progress, px) {
    const rayIntensity = clamp(1 - Math.abs(progress - 0.72) / 0.48, 0, 1);
    const goldWarmth = smoothstep(clamp((progress - 0.55) / 0.45, 0, 1));
    if (rayIntensity <= 0.02 && goldWarmth <= 0.02) return;

    fxCtx.save();
    fxCtx.globalCompositeOperation = 'screen';

    if (rayIntensity > 0.02) {
      const rayColor = lerpColor([255, 250, 224], [255, 206, 134], goldWarmth);
      const beams = [
        { x0: 0.88, y0: -0.05, angle: 2.38, width: 150, len: 1050, alpha: 0.13 },
        { x0: 0.76, y0: -0.08, angle: 2.33, width: 110, len: 980, alpha: 0.10 },
        { x0: 0.96, y0: 0.08, angle: 2.44, width: 130, len: 920, alpha: 0.11 }
      ];
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        const pulse = 0.82 + 0.18 * Math.sin(t * 0.65 + i * 2.1);
        const a = b.alpha * rayIntensity * pulse;
        const ox = ax(b.x0) + px * ascale(10);
        const oy = ay(b.y0);
        const len = ascale(b.len);
        const ex = ox + Math.cos(b.angle) * len;
        const ey = oy + Math.sin(b.angle) * len;

        const grad = fxCtx.createLinearGradient(ox, oy, ex, ey);
        grad.addColorStop(0, `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},${a.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},${(a * 0.45).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rayColor[0]},${rayColor[1]},${rayColor[2]},0)`);

        const nx = -Math.sin(b.angle) * ascale(b.width);
        const ny = Math.cos(b.angle) * ascale(b.width);

        fxCtx.fillStyle = grad;
        fxCtx.beginPath();
        fxCtx.moveTo(ox - nx * 0.35, oy - ny * 0.35);
        fxCtx.lineTo(ox + nx * 0.35, oy + ny * 0.35);
        fxCtx.lineTo(ex + nx * 1.4, ey + ny * 1.4);
        fxCtx.lineTo(ex - nx * 1.4, ey - ny * 1.4);
        fxCtx.closePath();
        fxCtx.fill();
      }
    }

    const moteAlphaBoost = Math.max(rayIntensity, goldWarmth);
    const moteColor = lerpColor([255, 252, 225], [255, 218, 138], goldWarmth);
    for (const m of motes) {
      m.nx += m.vx * 0.016;
      m.ny += m.vy * 0.016;
      if (m.ny < 0.12 || m.nx > 0.94) {
        m.nx = 0.12 + Math.random() * 0.72;
        m.ny = 0.85;
      }
      const glow = 0.35 + 0.65 * Math.sin(t * 1.8 + m.phase) ** 2;
      const a = glow * 0.52 * moteAlphaBoost;
      if (a < 0.03) continue;
      fxCtx.fillStyle = `rgba(${moteColor[0]},${moteColor[1]},${moteColor[2]},${a.toFixed(3)})`;
      fxCtx.beginPath();
      fxCtx.arc(ax(m.nx) + px * ascale(14), ay(m.ny), ascale(m.size), 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
  }

  function drawFallingLeaves(t, progress, wind, px) {
    const palettes = [
      { lit: [[98, 174, 68], [186, 198, 72]], dark: [[34, 92, 42], [78, 108, 38]] },
      { lit: [[126, 192, 74], [228, 198, 84]], dark: [[48, 112, 46], [108, 126, 44]] },
      { lit: [[74, 146, 62], [148, 166, 58]], dark: [[24, 72, 34], [58, 86, 32]] },
      { lit: [[148, 202, 86], [242, 204, 96]], dark: [[56, 122, 48], [122, 136, 46]] }
    ];

    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      lf.ny += lf.vy * 0.016;
      lf.nx += (lf.vx * (0.75 + wind * 0.45) + Math.sin(t * lf.swayFreq + lf.phase) * lf.swayAmp) * 0.016;
      lf.rot += lf.rotSpeed * 0.016;

      if (lf.ny > 1.05 || lf.nx < -0.05 || lf.nx > 1.05) {
        leaves[i] = spawnLeaf(lf.isSoft, false);
        continue;
      }

      const depthPx = lf.isSoft ? 20 : 12;
      const x = ax(lf.nx) + px * ascale(depthPx);
      const y = ay(lf.ny);
      const s = ascale(lf.size);
      const flipCos = Math.cos(t * lf.flipSpeed + lf.phase);
      const flipScale = 0.28 + 0.72 * Math.abs(flipCos);
      const pal = palettes[lf.paletteIdx];
      const litRGB = lerpColor(pal.lit[0], pal.lit[1], progress);
      const darkRGB = lerpColor(pal.dark[0], pal.dark[1], progress);

      fxCtx.save();
      fxCtx.translate(x, y);
      fxCtx.rotate(lf.rot);
      fxCtx.scale(1, flipScale);

      if (lf.isSoft) {
        fxCtx.filter = 'blur(1.4px)';
      }

      // Asymmetric organic tropical leaf with two-tone painterly gradient
      const grad = fxCtx.createLinearGradient(-s, -s * 0.45, s, s * 0.45);
      grad.addColorStop(0, `rgba(${darkRGB[0]},${darkRGB[1]},${darkRGB[2]},${lf.alpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${litRGB[0]},${litRGB[1]},${litRGB[2]},${lf.alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${darkRGB[0]},${darkRGB[1]},${darkRGB[2]},${(lf.alpha * 0.9).toFixed(3)})`);

      fxCtx.fillStyle = grad;
      fxCtx.beginPath();
      fxCtx.moveTo(-s * 1.05, 0);
      fxCtx.bezierCurveTo(-s * 0.45, -s * 0.62, s * 0.35, -s * 0.48, s * 1.05, -s * 0.04);
      fxCtx.bezierCurveTo(s * 0.35, s * 0.52, -s * 0.45, s * 0.46, -s * 1.05, 0);
      fxCtx.closePath();
      fxCtx.fill();

      // Delicate stem & curved midrib
      fxCtx.strokeStyle = `rgba(232, 250, 198, ${(lf.alpha * 0.45).toFixed(3)})`;
      fxCtx.lineWidth = Math.max(0.65, ascale(0.75));
      fxCtx.beginPath();
      fxCtx.moveTo(-s * 1.25, s * 0.06);
      fxCtx.quadraticCurveTo(0, -s * 0.05, s * 0.88, -s * 0.02);
      fxCtx.stroke();

      fxCtx.restore();
    }
  }

  function syncHudAndEvents(progress) {
    const stageIdx = Math.min(3, Math.round(progress * 3));
    if (scrollCue && progress > 0.04) {
      scrollCue.classList.add('faded');
    }
    if (stageIdx !== state.lastStageIdx) {
      state.lastStageIdx = stageIdx;
      hudButtons.forEach((btn, i) => btn.classList.toggle('active', i === stageIdx));
      const detail = { progress, stage: STAGES[stageIdx], stageIndex: stageIdx };
      state.stageListeners.forEach((cb) => { try { cb(detail); } catch (_) {} });
      window.dispatchEvent(new CustomEvent('rf:stagechange', { detail }));
    }
  }

  hudButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      state.targetProgress = idx / 3;
      state.manualLockUntil = performance.now() + 1200;
      const maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
      const targetY = runway.offsetTop + (idx / 3) * maxScroll;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    });
  });

  function onPointerMove(e) {
    const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    state.mouseX = clamp(nx, -1, 1);
    state.mouseY = clamp(ny, -1, 1);
  }

  function render(now) {
    const t = now * 0.001;
    pollScrollProgress(now);

    state.currentProgress += (state.targetProgress - state.currentProgress) * 0.13;
    state.smoothMouseX += (state.mouseX - state.smoothMouseX) * 0.06;
    state.smoothMouseY += (state.mouseY - state.smoothMouseY) * 0.06;

    const wind = getWindGust(t);
    const px = -state.smoothMouseX;

    if (state.useWebGL) {
      renderWebGL(t, state.currentProgress, wind);
    } else {
      drawBaseFallback(state.currentProgress);
    }

    fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    if (!reducedMotion) {
      drawMovingClouds(t, state.currentProgress, wind, px);
      drawBirds(t, state.currentProgress, px);
      drawOpenWaterGlints(t, state.currentProgress);
      drawVolumetricAtmosphere(t, state.currentProgress, px);
      drawFallingLeaves(t, state.currentProgress, wind, px);
    }

    syncHudAndEvents(state.currentProgress);
    state.rafId = requestAnimationFrame(render);
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('wheel', () => { state.manualLockUntil = 0; }, { passive: true });
  window.addEventListener('touchmove', () => { state.manualLockUntil = 0; }, { passive: true });

  window.RainforestHyperframe = {
    getProgress: () => state.currentProgress,
    getStage: () => STAGES[Math.min(3, Math.round(state.currentProgress * 3))],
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

  initWebGL();
  resize();
  loadAssets();
  state.rafId = requestAnimationFrame(render);
})();
