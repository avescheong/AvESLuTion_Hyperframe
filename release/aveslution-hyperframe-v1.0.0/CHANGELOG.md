# Changelog

All notable changes to **AvESLuTion Hyperframe** are documented here.

## [1.0.0] — 2026-11-29

### Added
- **AvESLuTion Hyperframe Studio**: Full-bleed real-time preview workspace with `Scroll Backdrop`, `Split Compare`, `Load Race`, and `Responsive` viewport views.
- **High-Density Scroll Frame Sequence Engine**: GPU `<canvas>` frame-stack playback supporting `24–300` frames, `60f / 120f / 180f / 240f` quick presets, inertia damping (`0–100%`), scroll runway control (`150vh–600vh`), and optical sub-frame cross-blending.
- **Multi-Axis Scroll Camera Rig**: Dedicated `Scroll Parallax Depth` (`0–100%`), `Standard / Inverted` travel, `Zoom Start / Zoom End`, `Horizontal Pan`, `Camera Tilt`, motion easing curves, camera presets, and automatic edge-safe overscan math.
- **Real Video Frame Extraction & Self-Contained Exports**: Extracts real frames from uploaded videos into moving standalone `.html` bundles and production `.zip` release packages (with individual CDN-ready `frames/`, embed snippets, `manifest.json`, and integration guide).
- **Batch Processing Queue**: Drag-and-drop multi-asset conversion, one-click presets, and JSON manifest export.
- **Product Release Packaging (`npm run release`)**: Automated lint, unit tests, production Vite build, SHA-256 checksum manifest, and distributable `.zip` web package.
