# SVLS Dashboard Visual Correction

## What changed
- Restored the application's existing dark-violet theme across the dashboard shell, sidebar, top bar, panels, statistics, and progress area.
- Removed the unintended light lavender/white dashboard surface styling.
- Increased dimensionality with perspective transforms, layered translucent surfaces, inset highlights, deeper ambient shadows, 3D-stacked learning cards, and hover elevation.
- Kept dashboard data bindings, API calls, document actions, and route navigation unchanged.
- No backend, Firebase, PostgreSQL, authentication, or API source files were edited for this correction.

## Important runtime note
The screenshot's "SVLS could not reach the account service" message is an API connectivity issue, not a styling issue. Ensure the FastAPI backend is running and the frontend API base URL is correct.

## Build verification
A production build could not be verified in this environment. The dependency lockfile requires packages whose current engine requirement is Node >=24.12.0, while this environment has Node 22.16.0; offline installation also lacked a cached package. Use Node 24.12+ and run `npm ci` followed by `npm run build`.
