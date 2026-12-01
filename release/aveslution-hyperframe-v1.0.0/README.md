# AvESLuTion Hyperframe

**Version 1.0.0** — Convert photos and videos into fast-loading, scroll-linked cinematic website backgrounds and responsive embeds with real-time preview, multi-axis camera controls, batch processing, and one-click release packaging.

## Key Capabilities

- **High-Density Scroll Frame Sequence Engine**: Smooth 60fps GPU `<canvas>` frame-stack playback (`24–300` frames with quick `60f / 120f / 180f / 240f` presets), exponential scroll inertia damping (`0–100%`), configurable scroll runway (`150vh–600vh`), and optical sub-frame cross-blending.
- **Multi-Axis Camera Rig**: Camera presets (`Dolly Push`, `Deep Parallax`, `Pull-Back Reveal`, `Horizon Track`, `Locked Tripod`), `0–100%` scroll parallax depth with Standard/Inverted travel, Zoom Start/End, Horizontal Pan, Camera Tilt, easing curves, and automatic edge-safe overscan.
- **Compression & Responsive Resizing**: Client-side WebP, AVIF, JPEG, PNG, and WebM/MP4 encoding, 9-point focal anchor crop, custom dimensions with aspect lock, responsive breakpoint srcset generation (`480w / 768w / 1280w / 1920w`), and auto-fit byte budget solver.
- **Real-Time Verification Views**: Interactive `Scroll Backdrop`, `Split Compare` slider, simulated network `Load Race` (3G / Wi-Fi / 4G / Fiber), and `Responsive` viewport frame tester.
- **Batch Queue & Cross-Platform Embed Builder**: Multi-file queue processing plus ready-to-paste `HTML5`, `React / TSX`, `Standalone Iframe`, and `Web Component` snippets, self-contained `.html` exports, and complete `.zip` release bundles.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Vite development server on port 3000 |
| `npm run lint` | Run strict TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run unit tests for math, camera rig, embed generator, and ZIP packager |
| `npm run build` | Compile the production static bundle into `dist/` |
| `npm run release` | Run typecheck + tests + production build and package `release/aveslution-hyperframe-v1.0.0-web.zip` |

## Deploying the Release Package

Run `npm run release` to generate:

- `release/aveslution-hyperframe-v1.0.0/` — Ready-to-host static web build (`index.html`, hashed JS/CSS assets, and brand SVG/image assets).
- `release/aveslution-hyperframe-v1.0.0-web.zip` — Self-contained distribution archive with `release-manifest.json` (SHA-256 checksums), `README.md`, `CHANGELOG.md`, and `LICENSE`.

Deploy the contents of `dist/` (or the extracted release archive) to **Cloudflare Pages**, **Vercel**, **Netlify**, **AWS S3 + CloudFront**, or any static HTTPS host. No backend server or API keys are required for client-side media processing and embed generation.

## License

MIT © AvESLuTion
