# SVLS Final UI/UX Polish Report

## Modified files
- `src/refinement.css` (new, loaded last from `src/main.jsx`) – palette, depth, toolbar, cards, charts, sidebar, upload, settings, responsive rules
- `src/main.jsx` – imports the new stylesheet
- `src/pages/Dashboard.jsx` – featured/grid library layout, file-type glyphs, concept previews, active-filter chips, chart grid/tooltip/labels, first-name regex fix
- `src/components/AppLayout.jsx` – streak widget (day labels, message, future-dated records ignored)
- `src/pages/Upload.jsx` – selected-file card, real progress bar, success message, type chips
- `src/pages/auth/UserProfile.jsx` – helper text under fields
- `src/lib/api.js` – network-failure diagnosis (error is still thrown and logged)
No backend, Firebase, endpoint, schema or business-logic files were changed.

## Account service diagnostic
The message "SVLS could not reach the account service…" is thrown only when `fetch` itself rejects (no HTTP response). Verified by running the unmodified backend locally:
- `/health` returns 200; protected routes return 401 without a token (backend and routes are fine).
- CORS preflight succeeds only for `http://localhost:5173` (default `CORS_ALLOWED_ORIGINS`). `http://127.0.0.1:5173` and Vite's fallback port `5174` get HTTP 400, which the browser reports as the same network error.
Likely causes in order: backend not running; frontend opened from an origin not in `CORS_ALLOWED_ORIGINS`; `VITE_API_URL` wrong or HTTP from an HTTPS page. Which one applies to the recorded session could not be established from here.
Fix on your side: start `uvicorn app.main:app --port 8000`, and set `CORS_ALLOWED_ORIGINS` in `backend/.env` to every origin you use (comma-separated).
Frontend change: `api.js` now probes `/health` (no-cors) after a failure and appends which case it was (server down / origin blocked / mixed content) to the same error. Nothing is suppressed or mocked.

## Bug found and fixed
`Dashboard.jsx` split the user's name with `/\\s+/` (matches a literal backslash), so the welcome heading showed the full name instead of the first name.

## Tested (headless Chrome, production build, seeded browser-local data)
- Widths 320, 375, 430, 600, 1024, 1440 on Dashboard, My Learning, Upload, Settings, with 1 and 3 documents: no horizontal overflow in any of 48 cases; no console errors.
- Search, file-type filter (+ chip clear), sorting, chart tooltip, Open Workspace navigation, mobile drawer open and close-on-navigate, first-name display, streak value from recorded activity.
- `npm run build` succeeds.
## Not tested
- Live FastAPI + PostgreSQL + Firebase sign-in (no credentials/database here); remote-data code paths were not exercised.
- Real upload processing and Review Summary tab; Settings save; Safari/Firefox; real-device touch.
- Build ran on Node 22 (Firebase declares Node >= 24.12; npm printed engine warnings, build passed).
## Remaining notes
- Streak history from the server is limited to the existing 90-day activity endpoint.
- `AuthContext` profile fetch has the same CORS exposure but shows its own profile message.

---
# Round 2 changes
- Settings: password reset button now uses the same `btn` style as Save profile (gradient, 3D shadow, hover lift, pressed state) with a mail icon; handler untouched.
- Learning Activity: 3D-style gradient bars (side shading, gloss, shadows), grow animation, hover highlight + floating tooltip, glass container, new Weekly/Monthly toggle, larger chart text on small screens. Data and filtering logic unchanged.
- Names: new `src/lib/displayName.js` (display-only capitalisation, multi-word and empty safe); used in the Dashboard welcome, top bar/avatar and the Settings account card. The Full name input and stored value stay raw.
- Sidebar: desktop collapse/expand (persisted in localStorage, tooltips when collapsed, main content widens); mobile drawer has a hamburger, an X button, backdrop, closes on outside click and on navigation.
- Sidebar scrolling: logo header and footer are fixed; only the middle navigation/streak area scrolls (thin custom scrollbar).
- Fix for round 1: `html, body { overflow-x: hidden }` had stopped the sidebar from sticking; changed to `overflow-x: clip`. Round 1 did not test scroll behaviour.
