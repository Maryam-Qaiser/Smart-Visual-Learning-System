# SVLS Advanced 3D UI Upgrade

This update applies the selected **Advanced 3D Futuristic** direction across the existing React/Vite frontend while preserving the current routes, page components, sample content, local file validation, browser speech demo, and Three.js scene builders.

## What changed

- Reworked the design tokens to a deep midnight/navy palette with electric cyan, ultraviolet, and mint accents.
- Added a subtle technical grid and scanline atmosphere behind the app.
- Added a shared HUD overlay to the homepage and all feature-page 3D hero scenes.
- Refined glass surfaces, cards, buttons, active navigation, upload dropzone, concept-map nodes, charts, and audio/quiz accents.
- Added dimensional hover states, floating HUD cards, animated gradient text, route entrance transitions, and a stronger 3D aura around the existing Three.js scenes.
- Added responsive adjustments and reinforced reduced-motion handling.
- Kept demo-state wording intact: this visual upgrade does not connect an AI backend or turn sample metrics into live data.

## Files changed

- `src/styles.css`
- `src/components/Layout.jsx`
- `src/components/PageHero.jsx`
- `src/pages/Home.jsx`
- `src/components/SceneHUD.jsx` (new)

## Run locally

Use Node.js 20 or newer, then from the project folder:

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
```

If you copied the original ZIP's `node_modules` folder from Windows, macOS, or another CPU architecture, remove `node_modules` and run `npm install` on your own machine. Native Vite/Rollup/esbuild packages are platform-specific.
