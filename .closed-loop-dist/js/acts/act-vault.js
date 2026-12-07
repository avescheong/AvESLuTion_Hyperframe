/**
 * Orbital Product Vault — Act III Orbital / Helix Product Vault Runtime (AvESLuTion v4.0)
 * Contract: export function mountAct(rootEl, sharedCtx = {})
 */
import { resolveVaultExpansion } from './github-sync-adapter.js';

const BASE_METEORS = [{"id":"hyperframe-engine","serial":"M-01","name":"HyperFrame Engine v4","category":"Scroll Graphics","tagline":"Dual-aspect WebGL + 2.5D occlusion scroll runtime","summary":"Compiles locked-camera keyframes, RGB motion masks, and sprite shatter physics into lean modular WebGL acts.","accentColor":"#38e8ff","layers":["WebGL Shader Plate","2.5D Occlusion Mask","60 FPS Particle Vortex"],"architectureNotes":"Scoped mountHyperframe(root, sharedCtx) with IntersectionObserver ±320px rAF gating, zero singleton IDs, and overflow-x: clip sticky safety.","liveStageNotes":"Supports live 16:9 / 9:16 instant reflow, unified visualP progress scrub, and shared SpaceAudioBus synthesis.","repoSlug":"AvESLuTion_Hyperframe"},{"id":"san-jie-guardians","serial":"M-02","name":"San Jie Guardians","category":"Interactive Lore","tagline":"Zero-drift 17-character interactive chronicle","summary":"Canonical character sheets, 4-stage companion evolutions, and zero-drift illustrated plates unified in one responsive portal.","accentColor":"#fbbf24","layers":["Sanctuary Backdrop","Guardian Cutout Plane","Relic Spec Overlay"],"architectureNotes":"Deterministic asset registry with local-first portable WebP plates and locked camera framing across aspect ratios.","liveStageNotes":"Continuous scroll choreography paired with crisp portrait mobile fallback and accessible keyboard navigation.","repoSlug":"San_Jie_Guardians"},{"id":"scrolls-of-pythonia","serial":"M-03","name":"Scrolls of Pythonia","category":"Coding IDE","tagline":"Interactive 16x8 grid coding adventure studio","summary":"HTML5 canvas coding studio pairing visual sprite missions with structured Python execution and live stage feedback.","accentColor":"#a78bfa","layers":["Isometric Tile Stage","Hero Kai Sprite Layer","Spellbook HUD Shell"],"architectureNotes":"Modular zero-build vanilla ES modules with deterministic grid state, save/load persistence, and canvas pixel crispness.","liveStageNotes":"Real-time step execution synchronized with sprite animation frames and immediate inline mission cards.","repoSlug":"Scrolls_of_Pythonia"},{"id":"kindness-city","serial":"M-04","name":"Kindness City World","category":"Scrollytelling","tagline":"Multi-plane parallax landmark journey","summary":"Illustrated vertical scroll journey across city landmarks powered by dense-GOP video scrubbing and layered foreground depth.","accentColor":"#34d399","layers":["Horizon Sky Plane","City Landmark Midground","Foreground Pedestrian Rail"],"architectureNotes":"Pure static HTML/CSS/JS scrollytelling engine built for instant GitHub Pages and Netlify edge delivery.","liveStageNotes":"Smooth lerp-damped vertical scrub with zero layout shift and reduced-motion static fallback.","repoSlug":"Kindness_City"},{"id":"ssr-publishing-engine","serial":"M-05","name":"SSR Institutional Engine","category":"FinTech Publishing","tagline":"Deterministic A4 vector equity compendium compiler","summary":"Transforms multi-factor Bursa Malaysia equity research and dividend stress tests into print-ready institutional briefs.","accentColor":"#60a5fa","layers":["Data Ingestion Matrix","Stress-Test Compute Layer","A4 Vector Print Sheet"],"architectureNotes":"Sub-second deterministic HTML/PDF component compiler with strict numeric audit trails and zero floating-point drift.","liveStageNotes":"Interactive multi-zone decision matrix with instant print preview and structured tabular numeric alignment.","repoSlug":"SSR_Publishing_Engine"},{"id":"aigeek-documentary","serial":"M-06","name":"AIGeek Video Pipeline","category":"Motion Code","tagline":"Offline 1080p/9:16 documentary renderer in code","summary":"Produces evidence-board and stickman documentary videos with VO-locked camera cues, alpha cutouts, and -14 LUFS audio.","accentColor":"#fb7185","layers":["Evidence Board Canvas","Alpha Cutout Actors","Bilingual Caption Track"],"architectureNotes":"Modular insert engines (KF0-KF5 Hyperframe, animated charts, and stickman physics) compiled offline to CRF 24 MP4.","liveStageNotes":"Frame-accurate VO timeline alignment with zero-drift vector pins and automated sidechain audio ducking.","repoSlug":"AIGeek_Documentary"}];
const DEFAULT_DESKTOP_FORMATION = "orbital";
const MOBILE_ASPECT_THRESHOLD = 0.82;
const INSTANCE_ID = "act-3-product-vault";
const PREVIEW_EXPANSION = false;

export function mountAct(rootEl, sharedCtx = {}) {
  const section =
    rootEl && rootEl.matches && rootEl.matches('[data-act="orbital-vault"]')
      ? rootEl
      : (rootEl ? rootEl.querySelector('[data-act="orbital-vault"]') : null) || rootEl;
  if (!section) return null;

  const viewport = section.querySelector('[data-ov-role="viewport"]');
  const cardsWrap = section.querySelector('[data-ov-role="cards"]');
  const formationBtns = Array.from(section.querySelectorAll('[data-ov-formation]'));
  const prevBtn = section.querySelector('[data-ov-role="prev-btn"]');
  const nextBtn = section.querySelector('[data-ov-role="next-btn"]');
  const formationStatus = section.querySelector('[data-ov-role="formation-status"]');
  const countStatus = section.querySelector('[data-ov-role="count-status"]');

  const modal = section.querySelector('[data-ov-role="modal"]');
  const modalClose = section.querySelector('[data-ov-role="modal-close"]');
  const modalMeta = section.querySelector('[data-ov-role="modal-meta"]');
  const modalTitle = section.querySelector('[data-ov-role="modal-title"]');
  const tabBtns = Array.from(section.querySelectorAll('[data-ov-tab]'));
  const tabPanel = section.querySelector('[data-ov-role="tab-panel"]');
  const chamberStage = section.querySelector('[data-ov-role="chamber-stage"]');
  const chamberCube = section.querySelector('[data-ov-role="chamber-cube"]');
  const zSlider = section.querySelector('[data-ov-role="zsplit-slider"]');
  const zValue = section.querySelector('[data-ov-role="zsplit-value"]');
  const layerEls = [
    section.querySelector('[data-ov-layer="0"]'),
    section.querySelector('[data-ov-layer="1"]'),
    section.querySelector('[data-ov-layer="2"]')
  ];
  const layerLabels = [
    section.querySelector('[data-ov-role="layer-label-0"]'),
    section.querySelector('[data-ov-role="layer-label-1"]'),
    section.querySelector('[data-ov-role="layer-label-2"]')
  ];

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const pickDefaultFormation = () => {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < MOBILE_ASPECT_THRESHOLD ? 'helix' : DEFAULT_DESKTOP_FORMATION;
  };

  const state = {
    meteors: BASE_METEORS.map((m) => ({ ...m })),
    formation: pickDefaultFormation(),
    manualFormation: false,
    glideIndex: 0,
    targetGlideIndex: 0,
    isVisible: false,
    rafId: null,
    destroyed: false,
    modalOpen: false,
    activeMeteor: null,
    activeTab: 'overview',
    zSplit: 45,
    rotY: -18,
    rotX: 8,
    io: null,
    cardEls: []
  };

  function playClick() {
    if (sharedCtx && sharedCtx.audioBus && typeof sharedCtx.audioBus.playUiClick === 'function') {
      sharedCtx.audioBus.playUiClick();
    }
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function buildCards() {
    if (!cardsWrap) return;
    cardsWrap.innerHTML = '';
    state.cardEls = state.meteors.map((m, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ov-card';
      btn.style.setProperty('--ov-accent', m.accentColor || '#38e8ff');
      btn.setAttribute('data-ov-index', String(idx));
      btn.innerHTML =
        '<div>' +
        '<div class="ov-card-meta"><span class="ov-card-serial">' + esc(m.serial) + '</span><span>' + esc(m.category) + '</span></div>' +
        '<h3 class="ov-card-title">' + esc(m.name) + '</h3>' +
        '<p class="ov-card-tagline">' + esc(m.tagline) + '</p>' +
        '</div>' +
        '<span class="ov-card-cta">Inspect 3D Fracture &rarr;</span>';
      btn.addEventListener('click', () => {
        playClick();
        openMeteor(m);
      });
      cardsWrap.appendChild(btn);
      return btn;
    });
    if (countStatus) {
      countStatus.textContent =
        state.meteors.length + ' flagship builds · Click any card for 3D Fracture Chamber';
    }
    layoutCards();
  }

  function setFormation(next, isManual = true) {
    state.formation = next === 'helix' ? 'helix' : 'orbital';
    if (isManual) state.manualFormation = true;
    formationBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-ov-formation') === state.formation));
    });
    if (formationStatus) {
      formationStatus.textContent =
        'Formation: ' + (state.formation === 'helix' ? 'Helix Ribbon' : 'Orbital Dial');
    }
    layoutCards();
  }

  function layoutCards() {
    const n = state.cardEls.length;
    if (!n) return;
    const isMobile = window.innerWidth < 700;
    const radiusX = isMobile ? Math.min(180, window.innerWidth * 0.42) : Math.min(390, window.innerWidth * 0.32);

    for (let i = 0; i < n; i++) {
      const card = state.cardEls[i];
      if (state.formation === 'helix') {
        let rel = i - state.glideIndex;
        while (rel > n / 2) rel -= n;
        while (rel < -n / 2) rel += n;
        const x = rel * (isMobile ? 210 : 265);
        const y = Math.sin(rel * 0.85) * (isMobile ? 34 : 52);
        const z = -Math.abs(rel) * 85;
        const rot = rel * -8;
        const opacity = Math.max(0.18, 1 - Math.abs(rel) * 0.34);
        card.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, ' + z.toFixed(1) + 'px) rotateY(' + rot.toFixed(1) + 'deg)';
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(Math.round(50 - Math.abs(rel) * 10));
        card.classList.toggle('is-front', Math.abs(rel) < 0.45);
      } else {
        const theta = ((i - state.glideIndex) / n) * Math.PI * 2;
        const x = Math.sin(theta) * radiusX;
        const z = (Math.cos(theta) - 1) * 170;
        const y = Math.sin(theta * 2) * 16;
        const depthNorm = (Math.cos(theta) + 1) * 0.5;
        const scale = 0.72 + depthNorm * 0.28;
        const opacity = 0.28 + depthNorm * 0.72;
        card.style.transform =
          'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, ' + z.toFixed(1) + 'px) scale(' + scale.toFixed(3) + ')';
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(Math.round(10 + depthNorm * 50));
        card.classList.toggle('is-front', depthNorm > 0.86);
      }
    }
  }

  function updateFractureChamber() {
    if (!chamberCube) return;
    chamberCube.style.transform =
      'rotateX(' + state.rotX.toFixed(1) + 'deg) rotateY(' + state.rotY.toFixed(1) + 'deg)';
    const spread = state.zSplit;
    layerEls.forEach((el, idx) => {
      if (!el) return;
      const offset = (idx - 1) * spread;
      el.style.transform = 'translateZ(' + offset.toFixed(1) + 'px)';
    });
    if (zValue) zValue.textContent = spread + 'px';
  }

  function renderSpecTab() {
    if (!tabPanel || !state.activeMeteor) return;
    const m = state.activeMeteor;
    if (state.activeTab === 'architecture') {
      tabPanel.textContent = m.architectureNotes;
    } else if (state.activeTab === 'live-stage') {
      tabPanel.textContent = m.liveStageNotes;
    } else {
      tabPanel.textContent = m.summary;
    }
  }

  function openMeteor(meteor) {
    if (!modal || !meteor) return;
    state.activeMeteor = meteor;
    state.modalOpen = true;
    state.rotY = -18;
    state.rotX = 8;
    if (modalMeta) modalMeta.textContent = meteor.serial + ' · ' + meteor.category;
    if (modalTitle) modalTitle.textContent = meteor.name;
    (meteor.layers || []).forEach((label, idx) => {
      if (layerLabels[idx]) layerLabels[idx].textContent = label;
    });
    state.activeTab = 'overview';
    tabBtns.forEach((b) => {
      b.setAttribute('aria-selected', String(b.getAttribute('data-ov-tab') === 'overview'));
    });
    renderSpecTab();
    updateFractureChamber();
    modal.hidden = false;
  }

  function closeModal() {
    if (!modal || !state.modalOpen) return;
    state.modalOpen = false;
    modal.hidden = true;
  }

  // Controls
  formationBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      setFormation(btn.getAttribute('data-ov-formation'), true);
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      playClick();
      state.targetGlideIndex -= 1;
      ensureGlideLoop();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      playClick();
      state.targetGlideIndex += 1;
      ensureGlideLoop();
    });
  }

  // Mobile Directional Touch-Lock: preventDefault ONLY when horizontal swipe (|dx| > |dy|)
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastX = 0;
  let touchLockAxis = null;

  const onTouchStart = (e) => {
    if (!e.touches || !e.touches.length) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchLastX = touchStartX;
    touchLockAxis = null;
  };

  const onTouchMove = (e) => {
    if (!e.touches || !e.touches.length) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    const totalDx = Math.abs(x - touchStartX);
    const totalDy = Math.abs(y - touchStartY);
    if (!touchLockAxis && (totalDx > 6 || totalDy > 6)) {
      touchLockAxis = totalDx > totalDy ? 'x' : 'y';
    }
    if (touchLockAxis === 'x') {
      e.preventDefault();
      const delta = x - touchLastX;
      state.targetGlideIndex -= delta * 0.0085;
      touchLastX = x;
      ensureGlideLoop();
    }
  };

  // Pointer drag on desktop viewport (non-touch)
  let dragStartX = 0;
  let isPointerDragging = false;
  const onViewportPointerDown = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.target && e.target.closest && e.target.closest('.ov-card')) return;
    isPointerDragging = true;
    dragStartX = e.clientX;
  };
  const onWindowPointerMove = (e) => {
    if (isPointerDragging) {
      const dx = e.clientX - dragStartX;
      dragStartX = e.clientX;
      state.targetGlideIndex -= dx * 0.0065;
      ensureGlideLoop();
    }
  };
  const onWindowPointerUp = () => {
    isPointerDragging = false;
  };

  // Wheel-Safe Vertical Scrolling: NEVER trap vertical deltaY unless Shift is held
  const onWheel = (e) => {
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      state.targetGlideIndex += delta * 0.003;
      ensureGlideLoop();
    }
  };

  if (viewport) {
    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('pointerdown', onViewportPointerDown);
    viewport.addEventListener('wheel', onWheel, { passive: false });
  }
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp);

  // Modal & 3D Fracture Chamber Interactions
  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      state.activeTab = btn.getAttribute('data-ov-tab') || 'overview';
      tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      renderSpecTab();
    });
  });
  if (zSlider) {
    zSlider.addEventListener('input', () => {
      state.zSplit = Number(zSlider.value) || 0;
      updateFractureChamber();
    });
  }

  let chamberDragging = false;
  let chamberLastX = 0;
  let chamberLastY = 0;
  const onChamberMove = (e) => {
    if (!chamberDragging) return;
    const dx = e.clientX - chamberLastX;
    const dy = e.clientY - chamberLastY;
    chamberLastX = e.clientX;
    chamberLastY = e.clientY;
    state.rotY += dx * 0.65;
    state.rotX = Math.max(-45, Math.min(45, state.rotX - dy * 0.45));
    updateFractureChamber();
  };
  const onChamberUp = () => {
    chamberDragging = false;
  };
  if (chamberStage) {
    chamberStage.addEventListener('pointerdown', (e) => {
      chamberDragging = true;
      chamberLastX = e.clientX;
      chamberLastY = e.clientY;
    });
    window.addEventListener('pointermove', onChamberMove, { passive: true });
    window.addEventListener('pointerup', onChamberUp);
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && state.modalOpen) {
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // MWG v1.0 Off-Screen rAF Gating (±320px band)
  function checkViewportBand() {
    const rect = section.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 900;
    return rect.bottom >= -320 && rect.top <= vh + 320;
  }

  function tick() {
    if (state.destroyed || !state.isVisible) {
      state.rafId = null;
      return;
    }
    const diff = state.targetGlideIndex - state.glideIndex;
    if (Math.abs(diff) > 0.0008) {
      state.glideIndex += diff * (reducedMotion ? 1 : 0.14);
      layoutCards();
      state.rafId = requestAnimationFrame(tick);
    } else {
      state.glideIndex = state.targetGlideIndex;
      layoutCards();
      state.rafId = null;
    }
  }

  function ensureGlideLoop() {
    if (!state.destroyed && state.isVisible && !state.rafId) {
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function updateVisibility(nextVisible) {
    const visible = Boolean(nextVisible);
    if (visible === state.isVisible) return;
    state.isVisible = visible;
    if (visible) {
      ensureGlideLoop();
    } else if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  const onViewportChange = () => updateVisibility(checkViewportBand());
  const onResize = () => {
    if (!state.manualFormation) {
      setFormation(pickDefaultFormation(), false);
    } else {
      layoutCards();
    }
    onViewportChange();
  };

  if (typeof IntersectionObserver !== 'undefined') {
    state.io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          updateVisibility(entry.isIntersecting || checkViewportBand());
        }
      },
      { rootMargin: '320px 0px 320px 0px', threshold: 0 }
    );
    state.io.observe(section);
  }
  window.addEventListener('scroll', onViewportChange, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  buildCards();
  setFormation(state.formation, false);
  updateVisibility(checkViewportBand());

  // Silent future GitHub auto-expansion
  resolveVaultExpansion(BASE_METEORS, { previewExpansion: PREVIEW_EXPANSION }).then((extra) => {
    if (state.destroyed || !extra || !extra.length) return;
    state.meteors = [...BASE_METEORS, ...extra];
    buildCards();
  });

  const api = {
    id: INSTANCE_ID,
    openMeteor,
    closeModal,
    setFormation: (f) => setFormation(f, true),
    getState: () => ({
      formation: state.formation,
      glideIndex: state.glideIndex,
      meteorCount: state.meteors.length,
      modalOpen: state.modalOpen,
      isVisible: state.isVisible
    }),
    destroy: () => {
      state.destroyed = true;
      if (state.rafId) cancelAnimationFrame(state.rafId);
      if (state.io) state.io.disconnect();
      window.removeEventListener('scroll', onViewportChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointermove', onChamberMove);
      window.removeEventListener('pointerup', onChamberUp);
      window.removeEventListener('keydown', onKeyDown);
    }
  };

  window.HyperframeInstances = window.HyperframeInstances || {};
  window.HyperframeInstances[INSTANCE_ID] = api;
  return api;
}

export const mountOrbitalVault = mountAct;
export default mountAct;
