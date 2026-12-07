import { createSpaceAudioBus } from './core/space-audio-bus.js';
import { createScrollDirector } from './core/scroll-director.js';
import { createInputRouter } from './core/input-router.js';
import { mountHyperframe as mountAct0 } from './acts/act-1-sci-fi-sacred-rune-portal.js';
import { mountHyperframe as mountAct1 } from './acts/act-2-celestial-sunken-observatory.js';
import { mountAct as mountVault } from './acts/act-vault.js';

const audioBus = createSpaceAudioBus();
const inputRouter = createInputRouter();
const sharedCtx = { audioBus, inputRouter };
const mounted = [];
const sections = [];

  const el0 = document.querySelector('[data-hf-id="act-1-sci-fi-sacred-rune-portal"]');
  if (el0) {
    sections.push(el0);
    const inst = mountAct0(el0, sharedCtx);
    if (inst) mounted.push(inst);
  }
  const el1 = document.querySelector('[data-hf-id="act-2-celestial-sunken-observatory"]');
  if (el1) {
    sections.push(el1);
    const inst = mountAct1(el1, sharedCtx);
    if (inst) mounted.push(inst);
  }
  const vaultEl = document.querySelector('[data-hf-id="act-3-product-vault"]');
  if (vaultEl) {
    sections.push(vaultEl);
    const vInst = mountVault(vaultEl, sharedCtx);
    if (vInst) mounted.push(vInst);
  }

const navEl = document.querySelector('[data-hf-shell-nav]');
const scrollDirector = createScrollDirector(navEl, sections);

const soundBtn = document.querySelector('[data-hf-sound-toggle]');
if (soundBtn) {
  const updateBtn = (on) => {
    soundBtn.setAttribute('aria-pressed', String(Boolean(on)));
    soundBtn.textContent = on ? 'Sound On' : 'Sound Off';
  };
  audioBus.onChange(updateBtn);
  soundBtn.addEventListener('click', () => {
    const next = audioBus.toggle();
    updateBtn(next);
  });
}

window.AvEsLuTionPage = {
  audioBus,
  scrollDirector,
  inputRouter,
  instances: mounted,
  destroy() {
    mounted.forEach((m) => { try { m.destroy(); } catch (_) {} });
    scrollDirector.destroy();
    inputRouter.destroy();
    audioBus.destroy();
  }
};
