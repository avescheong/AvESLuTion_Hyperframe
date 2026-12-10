import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  description: string;
}

interface ShortcutGroup {
  title: string;
  subtitle: string;
  items: ShortcutRow[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Global Studio & Navigation',
    subtitle: 'Works across the workspace (when not typing in a text field)',
    items: [
      { keys: ['?'], description: 'Open or close this Keyboard Shortcuts overlay' },
      { keys: ['Alt', '1–8'], description: 'Jump directly to Pipeline Steps 1 through 8' },
      { keys: ['Ctrl / ⌘', 'Z'], description: 'Undo last project edit (or brushstroke in Step 5)' },
      { keys: ['Ctrl / ⌘', 'Shift', 'Z'], description: 'Redo project edit' },
      { keys: ['Ctrl / ⌘', 'S'], description: 'Quick-download local project backup (.hfproj.json)' },
    ],
  },
  {
    title: 'Steps 3 & 4 · Prompts & Keyframes',
    subtitle: 'Fast Gemini return-upload & alignment checks',
    items: [
      { keys: ['Ctrl / ⌘', 'V'], description: 'Paste image into focused slot & auto-advance to next empty frame' },
      { keys: ['Space'], description: 'Flip KF1 ↔ KFn manually inside Visual Compare (Blink mode)' },
      { keys: ['Esc'], description: 'Close Visual Alignment Compare modal' },
    ],
  },
  {
    title: 'Step 5 · Motion Mask Painting',
    subtitle: 'Active while painting RGB Surface Motion zones',
    items: [
      { keys: ['1', '2', '3'], description: 'Switch brush channel: 1 Water [R] · 2 Grass [G] · 3 Canopy [B]' },
      { keys: ['E'], description: 'Switch to Eraser tool (or press 4)' },
      { keys: ['[', ']'], description: 'Decrease or increase brush radius' },
      { keys: ['P'], description: 'Toggle Live Motion Preview directly on the canvas' },
      { keys: ['Ctrl / ⌘', 'Z'], description: 'Undo last painted brushstroke without leaving Step 5' },
    ],
  },
  {
    title: 'Step 7 · Live Tactile Stage',
    subtitle: 'Audition scroll arc and playback timing',
    items: [
      { keys: ['Space'], description: 'Play or pause Auto-Breathe scroll playback' },
      { keys: ['←', '→'], description: 'Scrub scroll progress by ±5% (hold Shift for ±1% fine scrub)' },
      { keys: ['Home', 'End'], description: 'Jump immediately to 0% start or 100% end of scroll arc' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts reference"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Studio Keyboard Shortcuts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Speed up pasting frames, painting motion masks, and jumping between steps.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  {group.title}
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {group.subtitle}
                </span>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40">
                {group.items.map((row) => (
                  <div
                    key={`${group.title}-${row.keys.join('+')}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-slate-700 dark:text-slate-200">{row.description}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {row.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-100 shadow-2xs whitespace-nowrap"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Tip: Press <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">?</kbd> anytime to open this guide.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
