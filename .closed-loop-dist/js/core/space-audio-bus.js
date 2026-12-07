/**
 * Shared SpaceAudioBus (Single lazy AudioContext across all stacked acts; muted by default)
 */
export function createSpaceAudioBus() {
  let enabled = false;
  let ctx = null;
  let master = null;
  const listeners = new Set();

  function ensureContext() {
    if (ctx) return ctx;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    return ctx;
  }

  function notify() {
    listeners.forEach((cb) => {
      try { cb(enabled); } catch (_) {}
    });
  }

  return {
    isEnabled: () => enabled,
    getContext: () => ctx,
    getMasterNode: () => master,
    toggle() {
      enabled = !enabled;
      if (enabled) {
        const c = ensureContext();
        if (!c) {
          enabled = false;
          notify();
          return false;
        }
        if (c.state === 'suspended') c.resume();
        if (master) master.gain.setTargetAtTime(0.85, c.currentTime, 0.06);
      } else if (ctx && master) {
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      }
      notify();
      return enabled;
    },
    playUiClick() {
      if (!enabled || !ctx || !master) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.06);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch (_) {}
    },
    onChange(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    destroy() {
      listeners.clear();
      if (ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_) {}
      }
      ctx = null;
      master = null;
    }
  };
}
