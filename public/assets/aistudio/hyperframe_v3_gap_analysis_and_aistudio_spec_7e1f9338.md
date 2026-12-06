# AvEsLuTion Hyperframe v3.0 — Gap Analysis & Google AI Studio Upgrade Spec

**Audit Date:** 2026-12-06  
**Audited Repository:** `AvEsLuTion_HyperFrame` (`1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_`)  
**Benchmark Reference Product:** `Section2_Rune_Hyperframe_Master` v3 (`Clean Section 2` / `12xWbwlQybfREasQ2nl7oBcnS9ymMlhRa`) — Dual-Aspect (`16:9` Native 3/4 Half-Humanoid + `9:16` Vertical Half-Humanoid), 4-Stage Progressive Layered Pure-Geometry Rune Portal (`KF1 Dormant -> KF2 Core Ring -> KF3 Hexagram -> KF4 Full Portal`), 9 Photorealistic Shattering Volcanic Space Rocks, Rune-Only Dielectric Plasma VFX, 2.5D Humanoid Occlusion, Hold-to-Charge Gravity Vortex, Live Before/After Wipe Curtain, and Web Audio Plasma Synth.

---

## 1. Executive Verdict

**Can `AvEsLuTion_HyperFrame` (as currently built) reproduce the benchmark product?**  
**No — it currently covers ~35–40% of the required pipeline.**

### What Already Works Well (Keep & Build On)
- **8-Step Guided Studio (`src/components/v2/Step1Ideas.tsx` – `Step8QaExport.tsx`)**: Clean stage-by-stage creation flow with IndexedDB persistence (`projectStorage.ts`).
- **Pixel-Level Camera-Lock Drift Auditor (`src/utils/driftAuditor.ts`)**: Exposure-compensated static-region MAE (`< 10/255` target) + Sobel edge-lock correlation (`>= 0.88`).
- **Prompt Hygiene Guard (`src/utils/livingPromptCompiler.ts`)**: Detects and strips camera-drift, frozen-particle, and text-overlay phrases.
- **Deterministic Playback & Zero-Dependency Export (`src/utils/livingExporter.ts`, `zipBuilder.ts`)**: `window.__hf.seek(t)`, offline split-asset Netlify `.zip`, and standalone `.html` bundle builder.

### Why It Cannot Produce the Benchmark Product Today
The v2 Living Hyperframe engine is **hard-coded for passive nature/landscape scenes** (Tropical Rainforest Lake / Nordic Fjord):
- `livingMaskEngine.ts` only segments `R = lake water`, `G = bottom grass`, `B = top canopy`.
- `livingRenderer.ts` and `Step6AmbientFx.tsx` only render `clouds`, `birds`, `falling` (`leaves/petals/snow/embers`), `glints`, and `godRays`.
- `livingPromptCompiler.ts` forces `"Change ONLY the lighting, sky atmosphere, and reflections"` and `"zero people"`.
- `server.ts` only implements text/JSON Gemini endpoints (`/api/gemini/scout-ideas`, `/api/gemini/blueprint`) with no image generation, outpainting, or sequential keyframe chaining.
- `types/livingHyperframe.ts` stores only one `stages[]` image array, forcing CSS zoom/crop across `16:9` and `9:16` (which introduces upscale blur on `16:9` or clips off-center subjects on `9:16`).

---

## 2. Capability Matrix

| Capability | Current `AvEsLuTion_HyperFrame` | Target v3.0 Standard | Priority |
| :--- | :--- | :--- | :--- |
| Locked-camera MAE & Sobel drift audit | Built (`driftAuditor.ts`) | Keep + apply per-aspect set | Ready |
| Offline split-asset & standalone ZIP export | Built (`livingExporter.ts`, `zipBuilder.ts`) | Keep + embed sprite packs & dual sets | Ready |
| In-app image generation, outpainting & `KF(n-1) -> KF(n)` chaining | Missing (`server.ts` text-only) | `/api/gemini/generate-keyframe` + sequential chain | **P0 Blocker** |
| Progressive additive-layer prompts (element-by-element) | Missing (lighting-only + zero people) | `progressionMode`: lighting / additive-layers / subject-outpaint | **P0 Blocker** |
| Native Dual-Aspect keyframe sets (`16:9` + `9:16`) | Missing (single `stages[]` array) | `aspectSets['16:9']` & `aspectSets['9:16']` at `1.00x` native sharpness | **P0 Blocker** |
| Foreground Subject Occlusion Mask (`destination-out`) | Missing (water/grass/canopy RGB only) | Polygon/brush occlusion mask (`2.5px` feather, zero outline) | **P0 Blocker** |
| Spatial Emitter & Per-Stage Expanding Radius Editor | Missing (only 3x3 focal point) | Interactive `(cx, cy)` center + `rL1..rLn` rings + outer strike nodes | **P0 Blocker** |
| Transparent Sprite Pack Emitter & Perimeter Shatter Physics | Missing | Zero-G drift, rim-warming, gravity pull, sub-crop shatter + dust plumes | **P0 Blocker** |
| Energy / Sci-Fi Procedural VFX Library | Missing (nature FX only) | Dielectric bolts, crawling arcs, blackbody sparks, feathered flares | **P0 Blocker** |
| Tactile UX (Hold-to-Charge Vortex, Wipe Curtain, Web Audio) | Missing | Press-and-hold radial charge, draggable Before/After wipe, synth audio | **P1 High** |
| Dual-Aspect Multi-Stage Visual QA Gate | Missing | Side-by-side `16:9` & `9:16` snapshot strip (`KF1–KF4`) | **P1 High** |

---

## 3. Detailed Technical Specifications for the 8 Missing Tools

### Tool 1 — Sequential Chained Image Generation & Subject Outpainting
**Files:** `server.ts`, `src/components/v2/Step4Keyframes.tsx`
- Add `POST /api/gemini/generate-keyframe` using `@google/genai` image generation with support for:
  - `mode: 'outpaint-anchor'`: Takes a single uploaded character/subject angle reference (e.g., `image_e84086.png`) and outpaints leftward/rightward to native `16:9` (`1376x768`) or `9:16` while locking the exact subject angle, face/glasses, and edge crop.
  - `mode: 'additive-layer'`: Chains `KF(n-1)` as the `image_reference` to generate `KF(n)` (instead of only referencing `KF1`), ensuring Layer 2 builds cleanly around Layer 1 and Layer 3 completes Layer 2 with `MAE < 10/255`.
  - `mode: 'reroll-fix'`: Surgical re-roll using `driftAuditor.ts` MAE feedback.
- Encode accepted keyframes at WebP `quality = 0.92–0.94` (Lanczos downscale/match to exact KF1 dimensions).

### Tool 2 — Multi-Genre & Progressive Additive Prompt Compiler
**Files:** `src/utils/livingPromptCompiler.ts`, `src/components/v2/Step2KfPlan.tsx`, `src/components/v2/Step3Prompts.tsx`
- Add `progressionMode: 'lighting-only' | 'additive-layers' | 'subject-outpaint'` to `LivingProject`.
- In `additive-layers` mode:
  - Remove the hard-coded `"zero people"` and `"Change ONLY the lighting"` restrictions.
  - Compile explicit layer-by-layer instructions (e.g., `Stage 1: Dormant void -> Stage 2: Layer 1 inner core ring -> Stage 3: Layer 2 sacred geometry hexagram -> Stage 4: Layer 3 outer containment ring & discharge`).
  - Enforce **Pure Sacred Geometry Rule** (`strictly text-free, zero written rune alphabets, zero letters or digits`).

### Tool 3 — Native Dual-Aspect Keyframe Sets (`16:9` + `9:16`)
**Files:** `src/types/livingHyperframe.ts`, `src/components/v2/Step4Keyframes.tsx`, `src/utils/livingExporter.ts`
- Upgrade `LivingProject` to store:
  ```ts
  export interface AspectKeyframeSet {
    aspect: '16:9' | '9:16';
    stages: KeyframeStage[];
    emitter: { x: number; y: number; radiiByStage: number[] };
    occlusionPolygon: Array<[number, number]>; // normalized 0..1
    strikeNodes: Array<{ x: number; y: number }>;
    objectPositionX?: number; // e.g. 1.0 right-anchor for 16:9 half-body, or focusX math for 9:16
  }
  ```
- Export a single unified HTML runtime with a `16:9 | 9:16` pill switcher.
- **Critical Rendering Invariants:**
  - Render both sets at native `1.00x` scale (never CSS-zoom a wide plate `1.44x` to fake a close-up, which causes upscale blur).
  - Never put `will-change: transform` on the scaled camera rig container (prevents browser blurry raster-cache scaling).
  - Never animate `width` with CSS transitions on `.stage` when switching `16:9 <-> 9:16`; force synchronous reflow (`void stage.offsetWidth`) + attach a `ResizeObserver` on `.stage` so `<canvas>` backing pixels never stretch.

### Tool 4 — Foreground Subject Occlusion Mask & Spatial Anchor Editor
**Files:** `src/utils/livingMaskEngine.ts`, `src/components/v2/Step5Masks.tsx`
- Add an **Occlusion Mode** alongside the existing Nature RGB mask:
  - Interactive polygon-point and brush mask tool directly over KF1.
  - In the renderer, draw all energy VFX, lightning, sparks, and flying sprites onto an offscreen `fxCanvas`, punch out the foreground subject via `fxCtx.globalCompositeOperation = 'destination-out'` with `filter = 'blur(2.5px)'`, and composite `fxCanvas` onto the main canvas.
  - **Strict rule:** Do NOT stroke a visible colored outline around the polygon mask (it reads as a harsh vector trace).
- Add a **Spatial Emitter & Collision Ring Picker** in Step 5:
  - Click to set emitter center `(cx, cy)`.
  - Drag concentric preview handles for each stage's active radius (`rL1`, `rL2`, `rL3`) so sparks, crawling arcs, and rock shatter collisions dynamically expand as the user scrubs `KF1 -> KF4`.
  - Click to drop outer boulder/environment strike target nodes.

### Tool 5 — Custom Transparent Sprite Pack Emitter & Perimeter Shatter Physics
**Files:** `src/utils/livingRenderer.ts`, `src/components/v2/Step6AmbientFx.tsx`
- Allow users to upload a multi-variant transparent `.webp`/`.png` sprite pack (e.g., `rock_1.webp` – `rock_9.webp`).
- Implement real-time 2D physics:
  - **Zero-G Drift (active even at `0%` Dormant)** so the landing frame feels alive immediately.
  - **Directional Rim-Warming**: As a sprite approaches `r(stage)`, draw a soft directional amber/cyan radial rim highlight on the emitter-facing hemisphere.
  - **Electromagnetic Gravity Pull**: Pull sprites inward smoothly as `ignition` and `chargeLevel` rise.
  - **Perimeter Collision Shatter**: On `dist <= r(stage) * 1.03`, destroy the sprite and spawn:
    1. `6–9` smaller rotating sub-cropped fragments (`drawImage` quadrant crops of the real sprite texture) with cooling molten fracture glow.
    2. An expanding illuminated volcanic/ambient **dust plume** (`rockDustPuffs`).
    3. A localized **plasma impact ripple ring** (`rockImpactRings`) right at `(hitX, hitY)`.
    4. A snapping contact arc + `14–16` blackbody welding sparks.

### Tool 6 — Energy & Sci-Fi Procedural VFX Module
**Files:** `src/utils/livingRenderer.ts`, `src/components/v2/Step6AmbientFx.tsx`
- Add an **Energy / Sci-Fi VFX Pack** (modular, toggleable per layer):
  - **Tapered Dielectric Plasma Bolts**: Midpoint displacement with perpendicular jitter, segment-width tapering from thick root to razor tip, white-hot root corona hotspot, forked branches, exponential flash-decay, and boulder specular impact flashes.
  - **Sine-Belly Tapered Crawling Surface Arcs**: Continuous 24 Hz jittering arcs hugging the active ring, tapered thin at ends and bright in the belly.
  - **Blackbody Thermal Electric Sparks**: Velocity-stretched needles cooling white-hot -> cyan/gold -> deep ember, with orbital rim swirl and authentic mid-air spark-forking bursts.
  - **Cinema Optical Polish**:
    - Vertically feathered elliptical Gaussian anamorphic lens flare (stretched `createRadialGradient` — never `fillRect`).
    - Concave 4-point diamond optical star flares on cardinal nodes (never raw `+` line crosshairs).
    - 8-cloud rotating volumetric ionized nebula fog reacting to lightning flashes.
    - Hexagram/polygon energy pulse tracers & orbiting photon nodes.

### Tool 7 — Tactile Interaction, Live VFX Wipe Curtain & Web Audio Synth
**Files:** `src/utils/livingExporter.ts`, `src/components/v2/Step7LiveStage.tsx`
- Add exportable interactive UX modules:
  - **Hold-to-Charge Kinetic Gravity Vortex**: Pressing and holding anywhere on the stage (or a `Hold Charge` dock button) draws a live radial plasma charge arc around the emitter, spirals sprites inward, advances stages (`KF1 -> KF4`), and unleashes a synchronized Supernova Shatter Wave on release.
  - **Live Before/After VFX Wipe Curtain (`Compare`)**: Draggable vertical glowing divider clipping the live 60 FPS canvas (`Raw Plate` left vs. `Live VFX` right).
  - **Zero-Asset Web Audio API Synth**: Procedural sawtooth/triangle lowpass reactor hum whose frequency/cutoff tracks `progress + chargeLevel`, plus bandpass white-noise electric snaps and sine sub-bass shockwave booms (muted by default, 1-click toggle).

### Tool 8 — Dual-Aspect Multi-Stage Visual QA Gate
**Files:** `src/components/v2/Step8QaExport.tsx`, `src/utils/livingExporter.ts`
- Extend Step 8 with a live **16:9 + 9:16 Snapshot Strip** rendering `KF1`, `KF2`, `KF3`, `KF4` with active VFX so the user catches edge slivers, canvas aspect stretch, outline artifacts, or HUD text clipping before exporting.
- Export both:
  1. Lean split-asset **Netlify/GitHub Production `.zip`** (`index.html < 100 KB`, `netlify.toml`, `_redirects`, `/assets/*.webp`).
  2. Self-contained **Standalone Preview `.zip`** (zipped single-file `.html` so Google Drive never strips scripts).
