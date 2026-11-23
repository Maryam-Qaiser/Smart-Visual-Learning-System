# SVLS — website structure & implementation

## Public website

- Public navigation: SVLS, Home, How It Works, Demo, Login, and Sign Up. Signed-in visitors see Open Dashboard.
- Home retains the animated notes-to-learning hero and adds a short feature/benefit section with Get Started and Explore Demo actions. The prior “One workplace” block remains absent.
- How It Works is a separate four-step page. It describes the browser-based extraction and analysis accurately; this build does not claim an external AI model is configured.
- Demo is a standalone interactive sample workspace using clearly labeled sample content. It does not write to a learner’s documents or progress.
- Login, Sign Up, and Forgot Password remain public. Authenticated visitors to Login/Sign Up are sent to Dashboard.

## Authenticated application

The signed-in layout has a responsive sidebar with exactly four main destinations:

1. Dashboard
2. Upload & Learn
3. My Learning
4. Settings

The top bar includes the account identity, Settings shortcut, and Sign Out. App routes require an authenticated user. After Firebase sign-in, Login opens the Dashboard. Access requires a valid Firebase session; the optional backend profile lookup does not block entry.

- Dashboard presents a personalized welcome, an Upload PDF action, session-only stats, Continue Learning, recent documents, and a clear No documents yet state.
- Upload & Learn preserves the existing drag-and-drop and file-browse extraction flow. Processing states follow the existing in-browser stages rather than simulated server progress.
- Learning Workspace is addressed by document ID at /workspace/:documentId. It opens documents processed during the current app session and provides Summary, Concept Map, Visual Explanation, and Quiz tools.
- My Learning shows the current session library and progress, with search, file-type filter, sorting, confirmed removal, quiz status, activity, performance, and revision topics.
- Settings includes profile editing, account email, password-reset email, and logout.

## Backend and authentication

Firebase ID-token validation, Signup/Login, email verification, password reset, and protected routes remain enabled. The optional /api/auth/me profile lookup runs separately and cannot block the Dashboard. Backend persistence code remains present but the Phase 1 frontend does not upload documents or sync library, activity, or quiz data.

Existing browser processing, visual-learning interactions, summaries, concept map, flashcards, and quiz generator are retained. The browser-generated learning materials remain in application memory for the current session only; reloading or closing the page clears them. No AI model service is configured.

## Main route map

Public: /, /how-it-works, /demo, /login, /signup, /forgot-password

Protected: /dashboard, /upload, /workspace/:documentId, /my-learning, /settings

Legacy /library and /progress addresses redirect to My Learning. /profile redirects to Settings. Former individual tool addresses redirect into the combined learning area.

## Verification and setup limits

- Vite production build passed.
- `npm run build` passed after the Phase 1 changes.
- Live Firebase sign-up/login, PostgreSQL migration, cloud upload, account ownership, and responsive browser interaction tests require Python dependencies, a configured Firebase project, PostgreSQL, and frontend environment values. Those services were not configured in this environment.
- Live Firebase Signup/Login, protected-route behavior, and PDF extraction should still be tested in a browser with the project Firebase settings.

