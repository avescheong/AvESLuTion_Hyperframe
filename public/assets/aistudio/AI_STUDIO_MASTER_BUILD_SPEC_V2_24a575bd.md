# Google AI Studio Master Build Specification: AvESLuTion Hyperframe v2.0 (Guided 8-Step Studio)

> **Instructions for Google AI Studio:** Upgrade the existing **AvESLuTion Hyperframe v1.0** codebase (React 19, TypeScript, Vite 8, Tailwind CSS v4, WebGL2, `@google/genai`) into **AvESLuTion Hyperframe v2.0 — Guided 8-Step Living Hyperframe Studio**, modeled directly on the **AvEsLuTion Chibi Studio v4.3** step-by-step production workflow (2-Tier Command Bar, `Guided | Pro` mode, `Gemini Bridge | Direct API` mode, White Default \+ Dark Mode, IndexedDB \+ JSON Project persistence, and numbered pipeline rail with live completion checkmarks).  
>   
> Preserve all working v1.0 encoding, ZIP packaging, WebGL2 transition, and QA utilities (`mediaProcessor.ts`, `zipBuilder.ts`, `hyperframeMath.ts`, `qaGate.ts`, `embedGenerator.ts`) while wrapping and upgrading them into the **8-Step Living Hyperframe Pipeline** below.

---

## 1\. Studio Shell & Visual Design System (Matching Chibi Studio v4.3)

- **Theme:** Clean light studio theme by default (`#F6F7F9` canvas, crisp `#FFFFFF` elevated cards with hairline borders) \+ full-contrast dark theme toggle (`#080C16`), persisted in `localStorage`.  
- **2-Tier Top Command Bar:**  
  - **Tier 1:** Brand mark (`AvESLuTion Hyperframe v2.0`) \+ active project breadcrumb on left; workspace controls on right: `Guided | Pro` mode toggle, `Gemini Bridge | Direct API` toggle, Light/Dark theme switch, `Save Work` (JSON `.hfproj` backup download), and `Projects` (IndexedDB project drawer).  
  - **Tier 2:** Dedicated **8-Step Numbered Production Pipeline Rail** with live green completion checkmarks (`✓`) and responsive horizontal scroll on mobile:  
    1. `1. Ideas`  
    2. `2. KF Plan`  
    3. `3. Prompts`  
    4. `4. Keyframes`  
    5. `5. Masks`  
    6. `6. Ambient FX`  
    7. `7. Live Stage`  
    8. `8. QA & Export`  
- **Dual AI Mode (`Gemini Bridge` Default \+ Optional `Direct API`):**  
  - **Gemini Bridge (Zero-API-Key Default):** Every creative step generates a clean, ready-to-copy structured prompt with a 1-click **Copy Prompt** button \+ a **Paste JSON / Upload or `Ctrl+V` Image** dropzone.  
  - **Direct API (Optional):** Uses the existing `@google/genai` SDK when `GEMINI_API_KEY` is configured in `.env`.  
- **Persistence:** Auto-save all keyframes, RGB motion masks, FX settings, and project JSON in **Browser IndexedDB**, plus 1-click `Save Work` JSON backup and `Projects` drawer.

---

## 2\. The 8-Step End-to-End Production Workflow (Priority Spec)

### Step 1 — `1. Ideas` (Concept & Idea Scout)

- **Project Setup:**  
  - Placement Mode: `Top Hero Scroll Backdrop` (default), `Full-Page Story`, `Product Reveal`.  
  - Aspect Ratio: `16:9 Desktop` (default), `9:16 Mobile`, `Responsive Adaptive`.  
  - Keyframe Tier: `4 KFs (Light Lighting Arc ~700 KB)`, `6 KFs (Extended Arc)`, `8–10 KFs (Multi-Beat Story)`.  
- **Idea Generation:**  
  - **Scout 15 Fresh Hyperframe Ideas** via Gemini Bridge prompt (or Direct API) based on user's website niche/brand vibe.  
  - **Built-in Curated Catalog** (1-click load), featuring our **Canonical Reference Project** at Slot \#1:  
    - **Reference \#1:** *Tropical Rainforest Lake Sanctuary (`Dawn → Noon → Ray → Gold`)* — 4 locked-camera keyframes \+ WebGL pixel-mask water/grass/canopy motion \+ 60 FPS moving clouds, birds, falling leaves, and volumetric god-rays.  
    - Additional starter archetypes: *Sakura Lake to Starlight (4 KFs)*, *Mountain Peak Four Seasons (8 KFs)*, *Luxury Product Exploded Reveal (6 KFs)*, *Cyberpunk Rainy Neon Alley (5 KFs)*.  
  - Or type a custom concept directly.

### Step 2 — `2. KF Plan` (Scroll Arc & Keyframe Blueprint)

- Generates (via Gemini Bridge JSON prompt or Direct API) an all-in-one **Hyperframe Blueprint**:  
  - Ordered list of `4` to `10` **Scroll Keyframes** with: `stageId`, `label` (e.g., `Dawn`, `Noon`, `Ray`, `Gold`), `scrollPercent` (`0%`, `33%`, `67%`, `100%`), `lightingMood`, `skyPalette`, `focalAnchor`, and `fxIntensityCurve`.  
  - **Composition Lock Rules:** Defines the **Safe-Zone Sky/Copy Pocket** (e.g., upper-center open sky for website hero text), symmetrical side framing, and static horizon line.  
- **Interactive Arc Editor:** Horizontal card strip where users can add/remove stages (4–10), rename stages, reorder beats, or adjust scroll runway height (`250vh–600vh`).

### Step 3 — `3. Prompts` (2-Stage Anchor-Locked Prompt Pack Compiler)

- Automatically compiles a **Zero-Drift 2-Stage Prompt Pack** from Step 2's Blueprint:  
  - **Stage A — KF1 Master Anchor Prompt:** Enforces exact `16:9` wide-angle composition, open central copy pocket, strictly text-free art, zero watermarks, zero people/boats (unless requested), and **zero frozen mid-air particles** (no static birds or floating loose leaves baked into the sky, because Step 6 animates them live at 60 FPS\!).  
  - **Stage B — Chained Locked-Camera Prompts (KF2…KFn):** Each prompt begins with a strict locked-camera directive:  
      
    > *"Attach KF1 as the reference image. Keep the exact camera angle, framing, horizon, silhouettes, shoreline, and foreground geometry 100% locked and unchanged from KF1. Change ONLY the lighting, sky atmosphere, and reflections to match \[Stage Label & Mood\]. Keep strictly text-free with zero frozen birds or loose leaves."*

    
- **Built-in Prompt Hygiene Guard:** Automatically warns/strips phrases that cause drift (`"zoom in"`, `"different angle"`, `"add text"`) or double-ghosting (`"birds flying in sky"`, `"falling leaves"`).  
- **1-Click Actions:** `Copy KF1 Prompt`, `Copy Individual KF Prompt`, `Copy All Prompts Pack (.txt/.md)`, or `Generate via Direct API`.

### Step 4 — `4. Keyframes` (Upload / Paste \+ Mandatory KF1 Visual Gate & Drift Auditor)

- **Mandatory KF1 Visual Gate:** User uploads or `Ctrl+V` pastes KF1 first and checks 3 quick gates (`Zero stray text`, `Clean open copy pocket`, `Zero frozen birds/leaves`) before unlocking KF2…KFn slots.  
- **Multi-Frame Ingestion:** Individual drag-and-drop / `Ctrl+V` slots for KF2…KFn, PLUS optional `2×2` / `3×3` **Grid Auto-Slicer** (reusing Chibi Studio's contact-sheet slicer pattern).  
- **Client-Side Camera-Lock Drift Auditor (`driftAuditor.ts`):**  
  - Automatically resizes frames to `1280×720` Lanczos WebP and compares every frame against KF1 in an offscreen canvas:  
    - **Static-Region MAE** (`target < 10 / 255`)  
    - **Global Edge-Lock Correlation** (`target > 0.88`, Sobel gradient correlation)  
  - Displays green `LOCKED` or amber `DRIFT WARNING` badge per frame \+ 1-click **"Copy Re-Roll Prompt"** for any drifted frame.

### Step 5 — `5. Masks` (3-Channel RGB Living Surface Motion Studio)

- **Core Principle:** Never paste fake flat vector triangles over painted artwork. Animate the **actual painted pixels** via a lightweight `320×180` RGB `motion_mask.png` consumed by a WebGL2 fragment shader:  
  - **Red Channel (`R` — Water / Liquid Shimmer):** Silky bilinear sub-pixel horizontal micro-ripple (`0%` staircasing). Includes an **Auto-Erode Moat Slider (default `6–8px`)** \+ Gaussian feather so water ripples **physically cannot bleed onto foreground grass tips or shorelines**.  
  - **Green Channel (`G` — Foreground Grass / Foliage / Fabric Sway):** Automatic **Root-Anchor Bottom Taper** (`0px` shift at bottom edge `y = 1.0`, rising smoothly via `pow((1 - y) / 0.24, 1.35)` to organic wind sway at the tips) \+ shader boundary guard so displaced grass UVs never sample water pixels.  
  - **Blue Channel (`B` — Overhanging Canopy / Branches / Hair Breeze):** Edge-locked gentle breeze sway on top-left and top-right overhanging foliage so side trees breathe naturally as leaves fall.  
- **Mask Authoring Tools:**  
  - **1-Click Auto-Segment Preset** (detects blue/reflective water, green bottom foreground foliage, and upper-corner overhanging canopy directly from KF1).  
  - **3-Color Interactive Brush & Eraser** (`Paint Water [R]`, `Paint Grass [G]`, `Paint Canopy [B]`, `Erase`) with adjustable brush size, feather, and erosion moat.  
  - **Live 2x Loupe Inspector:** Zoom into the water/grass shoreline to verify zero squiggly grass tips before moving to Step 6\.

### Step 6 — `6. Ambient FX` (60 FPS Living Atmosphere & Unified Wind Studio)

- All layers share a single **Unified Wind Gust Engine**: `wind(t) = 0.65 + 0.35 * sin(t * 0.42) + 0.22 * sin(t * 1.13 + 1.4)`  
- **Modular Toggleable FX Layers** (each with density, speed, and scroll-stage intensity curve):  
  1. **Moving Clouds:** Soft multi-puff painterly cumulus wisps drifting across the open sky corridor (clipped behind side trees, tinted dynamically from crisp white at Dawn to warm apricot-gold at Gold).  
  2. **Soaring Wildlife (Birds):** Two depth flocks with curved Bezier wings and organic flap-and-glide cycles emerging from and receding behind side canopies.  
  3. **Falling Elements (Leaves / Petals / Snow / Embers):** Spawned from side canopies; asymmetric Bezier silhouettes with two-tone sunlit/shadow gradient shading, curved midrib veins, 3D tumble flip, and subtle depth blur (never flat single-color ovals\!).  
  4. **Open-Water Specular Glints:** Twinkling sun sparkles clamped strictly inside the eroded Red water mask bounds.  
  5. **Scroll-Reactive Volumetric God-Rays & Floating Sun Motes:** Additive `screen`\-blended diagonal light shafts and gently rising illuminated dust/pollen motes peaking at user-selected stages (e.g., `Ray 67%` and `Gold 100%`).  
  6. **Tactile Cursor Micro-Parallax:** Subtle depth-weighted pointer shift (`±8px` clouds, `±12px` birds, `±20px` falling leaves) without ever unpinning the locked-camera backdrop.

### Step 7 — `7. Live Stage` (Interactive Scroll Preview & Website Drop-In Slot)

- Full-bleed live preview combining the **WebGL2 Multi-Channel Mask Shader Canvas** (`#rf-gl-canvas`) \+ **2D Aerial FX Canvas** (`#rf-fx-canvas`).  
- **Preview Controls:**  
  - `Desktop 16:9` / `Mobile 9:16` viewport toggle.  
  - `Scroll-Scrub` (sticky `400vh` runway) vs `Auto-Breathe` audition toggle.  
  - Unobtrusive **Top-Center Stage Pill Bar** (`Dawn · Noon · Ray · Gold` — kept at top-center so it never collides with mobile bottom bars or floating chat/action buttons).  
  - **Drop-In Slot Preview Switch:** Toggle between **Wordless Clean Mode (`#hero-slot` empty, `data-show-indicator="false"`)** and **Sample Website Overlay** (frosted glass navbar \+ editorial serif hero copy) to verify contrast over the sky pocket.

### Step 8 — `8. QA & Export` (5 Pre-Flight Gates & Production Website Packager)

- **5 Automated Pre-Flight QA Gates** (with 1-click auto-fix where applicable):  
  1. **Camera-Lock Drift Gate:** All keyframes pass `MAE < 10/255` and `Edge Corr > 0.88` (or explicit user override).  
  2. **Mask Separation Moat Gate:** Confirms eroded Red water mask has zero jagged bleed into Green foreground grass tips.  
  3. **Sticky-Scroll CSS Safety Gate:** Verifies exported CSS contains **zero `overflow-x: hidden` on `html` or `body`** (which breaks `position: sticky`), uses `100svh` fallback, and polls `runway.getBoundingClientRect().top` at 60 FPS inside `requestAnimationFrame` (immune to custom scroll containers, Lenis, and iframes).  
  4. **Payload Budget Gate:** Verifies 1280×720 WebP keyframes \+ 320×180 `motion_mask.png` stay lean (`split index.html < 5 KB`, total ZIP `< 1 MB` for 4 KFs / `< 2.5 MB` for 10 KFs).  
  5. **Wordless Slot & Accessibility Gate:** Verifies `data-show-indicator="false"` default, empty `#hero-slot` overlay container, `prefers-reduced-motion` static fallback, WebGL → Canvas 2D fallback, and public `window.HyperframeEngine` API \+ `hf:stagechange` CustomEvent.  
- **1-Click Export Targets:**  
  - **Production Split-Asset `.zip`** (`index.html`, `hyperframe.css`, `hyperframe.js`, `assets/kf1..kfn.webp`, `assets/motion_mask.png`, `netlify.toml`, `_redirects`, `INTEGRATION_README.md`).  
  - **Self-Contained Offline Preview `.html`** (base64-inlined WebP \+ mask).  
  - **Copy-Ready Embed Snippets** (HTML5 Section, React/TSX Component, Web Component).

---

## 3\. Canonical Built-In Reference Sample (Include as Default Starter Project)

Use our verified **Tropical Rainforest Lake Sanctuary (`Dawn → Noon → Ray → Gold`, v3.0)** as the built-in Reference Preset inside Step 1 (`1. Ideas`) so users can audition a complete studio-grade living hyperframe in 1 click.

### Reference Project Metadata

- **Title:** `Tropical Rainforest Lake Sanctuary`  
- **Progression:** `Dawn (0%) → Noon (33%) → Ray (67%) → Gold (100%)`  
- **Scroll Runway:** `400vh` sticky section, `lerp = 0.13`, smoothstep keyframe cross-blend  
- **Verified Camera-Lock Metrics:**  
  - `KF1 vs KF2 (Noon)`: Static-Region MAE `5.31 / 255`, Edge Lock Corr `0.9088`  
  - `KF1 vs KF3 (Ray)`: Static-Region MAE `6.11 / 255`, Edge Lock Corr `0.9050`  
  - `KF1 vs KF4 (Gold)`: Static-Region MAE `10.58 / 255`, Edge Lock Corr `0.9152`  
- **Verified Bundle Size:** Split `index.html` `1.44 KB` \| 4× 1280×720 WebP Keyframes `~668 KB` \| 320×180 RGB `motion_mask.png` `23 KB` \| Complete Production ZIP `702.6 KB`

### Reference Prompt Pack (Exact Templates to Seed Step 3\)

- **KF1 — Dawn (Master Anchor):**  
    
  > Wide-angle 16:9 painterly Studio Ghibli and Makoto Shinkai inspired tropical rainforest landscape with a calm reflective lake right in the center. Upper 55 percent is a crystal-clear vibrant cerulean blue tropical sky with towering luminous white cumulus clouds framing a clean, open bright sky space in the upper-center. Dense, lush emerald tropical rainforest trees, giant ferns, and overhanging canopy branches frame the left and right edges symmetrically, sloping down to a serene mirror-like central lake reflecting the blue sky, white clouds, and green forest canopy. The bottom 25 percent foreground is filled with lush long tropical green grasses and wild fern fronds gently framing the bottom edge. Warm crisp morning tropical daylight, rich painterly brushwork, clean atmospheric depth, zero text, zero watermarks, zero people, zero boats, zero birds in the sky, zero floating loose leaves in mid-air.  
    
- **KF2 — Noon (Anchored on KF1):**  
    
  > Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: add soft, warm diagonal morning sunbeams slanting gently from the upper right across the clear blue sky and side rainforest canopy, brighten the sunlit golden-green highlights on the palm fronds and foreground grass tips, and add crisp shimmering sunlight glints on the calm central lake surface. Keep it strictly text-free with zero birds and zero floating loose leaves.  
    
- **KF3 — Ray (Anchored on KF1):**  
    
  > Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: enrich the scene into a radiant sunlit tropical afternoon with luminous volumetric light shafts filtering through both the left and right rainforest canopies, warm creamy-gold rim light along the towering white cumulus clouds, a delicate sunlit mist hovering lightly along the far lake treeline, and vibrant turquoise-gold mirror reflections on the central lake. Keep it strictly text-free with zero birds and zero floating loose leaves.  
    
- **KF4 — Gold (Anchored on KF1):**  
    
  > Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: shift the daylight into a breathtaking warm tropical golden hour where the clear cerulean blue upper sky blends gently into warm golden-apricot sunlight illuminating the towering cumulus cloud rims, warm amber-emerald rim lighting bathes the side rainforest trees and foreground long grass tips, and the calm central lake reflects warm gold and serene blue sky. Keep it strictly text-free with zero birds and zero floating loose leaves.

### Reference GLSL Fragment Shader Core (Seed for `shaderTransitions.ts` Living Motion Mode)

```
vec3 m = texture2D(uMask, uv).rgb;
float waterMask = m.r;   // Eroded + feathered central lake (0% bleed on grass)
float grassMask = m.g;   // Root-locked painted foreground grass & ferns
float canopyMask = m.b;  // Edge-locked overhanging top-left/right canopy

// 1. Silky bilinear lake water shimmer (zero strip staircasing)
float nyW = clamp((uv.y - 0.625) / 0.25, 0.0, 1.0);
float waterWave = sin(nyW * 16.0 - uTime * 2.15 + uv.x * 6.0) * 0.00145
                + sin(nyW * 28.0 + uTime * 1.45 - uv.x * 9.0) * 0.00055;
float dxWater = waterWave * (0.8 + uWind * 0.35) * waterMask;

// 2. Organic quadratic wind bend on real painted grass pixels
float grassWave = sin(uTime * 1.45 - uv.x * 5.4) * 0.72
                + sin(uTime * 2.65 - uv.x * 10.2 + 1.2) * 0.28;
float dxGrass = grassWave * 0.0052 * (0.75 + uWind * 0.45) * grassMask;
float dyGrass = abs(grassWave) * 0.0012 * grassMask;

// 3. Subtle breathing breeze on overhanging side canopy
float dxCanopy = sin(uTime * 1.05 + uv.x * 4.5 + uv.y * 3.0) * 0.0022 * (0.75 + uWind * 0.4) * canopyMask;

// Guard: prevent displaced grass UVs from ever sampling adjacent water pixels
vec2 finalUv = clamp(uv + vec2(dxWater + dxGrass + dxCanopy, dyGrass), vec2(0.001), vec2(0.999));
float destWater = texture2D(uMask, finalUv).r;
if (grassMask > 0.08 && destWater > 0.15) {
  finalUv = mix(finalUv, uv, clamp(destWater * 2.0, 0.0, 1.0));
}
```

### Reference Workspace Assets (For Visual Grounding)

- Verified v3.0 Production ZIP & Keyframes live in Google Drive folder `013. Tropical lake dawn to gold` (`tropical_rainforest_scroll_hyperframe_v3.zip`, `01_Keyframes/kf1_dawn.webp`–`kf4_gold.webp`, and `kf_contact_sheet.jpg`).