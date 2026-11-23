# SVLS Phase 1 – Frontend Corrections

## Implemented
- Updated the HTML page title, theme color, and SEO description.
- Improved the Three.js page scenes so animation loops start only while visible and stop when off-screen or the browser tab is hidden.
- Added reduced-motion handling and cleanup for animation observers/listeners.
- Reworked the upload page with drag-and-drop, keyboard access, file validation, selected-file details, remove/replace controls, and clear prototype messaging.
- Removed a hard-coded personal name and ID from the demo sidebar and added menu accessibility attributes.

## Upload prototype limits
The upload page currently selects and validates a file in the browser only. It does not transmit the file, extract text, generate AI summaries, or save it. Those features belong to the backend and AI integration phases.

## Run locally
```bash
npm install
npm run dev
```

## Verify production build
```bash
npm run build
```
