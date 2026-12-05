# Tropical Rainforest Scroll Hyperframe v3.0 (Dawn → Noon → Ray → Gold)

Zero-vector-grass, GPU pixel-accurate motion hyperframe ready to drop at the top of your website.

## What's Upgraded in v3.0
- **Zero Fake Vector Grass Triangles:** Deleted synthetic overlay grass blades and replaced them with a **WebGL Multi-Channel Pixel Mask Shader** (`assets/motion_mask.png`) that gently bends the **actual painted Ghibli grass & fern pixels** in organic travelling wind waves (roots locked at the bottom edge).
- **Zero Water Ripples on Grass Tips:** Eroded + feathered R-channel lake water mask keeps smooth bilinear lake shimmer 100% strictly on open water pixels.
- **Overhanging Canopy Breeze:** B-channel canopy mask adds subtle breathing motion to the left & right overhanging rainforest branches.
- **Refined Painterly Falling Leaves & Top-Center Preview HUD:** Asymmetric shaded leaf silhouettes and safe top-center HUD positioning (defaulted off in production via `data-show-indicator="false"`).

## Quick Website Integration
1. Unzip `tropical_rainforest_scroll_hyperframe_v3.zip` and copy `assets/`, `hyperframe.css`, and `hyperframe.js` into your site.
2. Place `<section id="rf-hyperframe-runway" ...>` at the top of your `<body>` and add your site's navbar/hero copy inside `#hero-slot`.
3. Never set `overflow-x: hidden` on `html` or `body` (use `overflow-x: clip` if needed) so `position: sticky` stays pinned while scrolling.
