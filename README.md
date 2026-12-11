# SVLS — Smart Visual Learning System

SVLS turns uploaded study material into a document-specific learning workspace. The redesigned public site, signed-in dashboard, My Learning library, and interactive learning tools are preserved. Upload processing runs in the browser; signed-in uploads are then saved through the existing FastAPI service when it is configured.

## Routes

### Public routes

| Route | Purpose |
| --- | --- |
| `/` | Public home page |
| `/how-it-works` | Learning workflow overview |
| `/demo` | Separate sample learning workspace |
| `/login` | Firebase sign-in |
| `/signup` | Firebase registration and verification email |
| `/forgot-password` | Password reset request |

### Protected routes

| Route | Purpose |
| --- | --- |
| `/dashboard` | Recent documents and learning overview |
| `/upload` | Upload and process study material |
| `/workspace/:documentId` | Open one document’s learning workspace |
| `/my-learning` | Search documents, view learning activity and quiz results, and delete documents |
| `/settings` | Edit the account profile |

`/workspace` redirects to `/dashboard`; `/profile` redirects to `/settings`; `/library` and `/progress` redirect to `/my-learning`. Legacy learning-tool routes redirect to `/my-learning`. Unknown routes show a not-found page.

## Run the frontend

Use Node.js 20 or newer.

1. Copy `.env.example` to `.env` and set the Firebase web app values and `VITE_API_URL`.
2. Run `npm ci`.
3. Run `npm run dev` and open `http://localhost:5173`.
4. Run `npm run build` for a production build or `npm run preview` to preview it locally.

## Interface and responsive styling

The existing React routes and learning features share a responsive visual layer in `src/premium.css`, imported after `styles.css` and `workspace.css`. It defines the typography, spacing, surface, border, radius, and shadow tokens used across public pages, the signed-in shell, dashboards, upload, and workspace views. Add new shared visual rules and breakpoint adjustments there instead of duplicating overrides across page styles. The public and signed-in mobile navigation drawers support Escape-to-close, route-change close, and reduced-motion preferences.

## Configure and run the backend

The FastAPI backend verifies Firebase ID tokens, stores document metadata and learning records in PostgreSQL, and stores original files on its configured local disk path. This project does not use Firebase Storage for document files; the authenticated download endpoint streams files from the backend’s private storage directory.

1. Create a PostgreSQL database (for example, `svls`).
2. In Firebase, enable Email/Password Authentication and email verification. The backend uses Firebase Admin credentials to verify signed-in users.
3. Copy `backend/.env.example` to `backend/.env`. Set `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `CORS_ALLOWED_ORIGINS`, and a backend credential source. Set `LOCAL_STORAGE_DIR` if files should be kept outside the default `backend/data/uploads` directory.
4. From `backend/`, create a Python 3.11+ environment and install dependencies with `pip install -r requirements.txt`.
5. Apply migrations from `backend/` with `alembic upgrade head`.
6. Start the API from `backend/` with `uvicorn app.main:app --reload --port 8000`.
7. Set the frontend `.env` to the same Firebase project and `VITE_API_URL=http://localhost:8000`.

Use Application Default Credentials or a server-only service-account file path. Never place Firebase Admin credentials or database passwords in frontend variables or source control. See [FULLSTACK_SETUP.md](FULLSTACK_SETUP.md) for detailed configuration notes.

## Upload and persistence behavior

- **Browser processing:** `extractText.js` reads PDF text layers, DOCX, PPTX, TXT, and MD. `analyze.js` creates concepts, summaries, visualizations, flashcards, and quiz questions from that text. The browser checks the 20 MB limit and file type before sending anything. Scanned/image-only PDFs need OCR, which is not included. No AI model is called.
- **Account upload:** When a signed-in user has `VITE_API_URL` configured, the frontend sends the original file, generated analysis, and a stable document ID to `POST /api/documents/upload`. The backend validates the file again, verifies Firebase ownership, stores the original in its private local directory, and writes metadata and concepts to PostgreSQL. A retried request with the same ID is idempotent for the owning account.
- **Browser recovery:** If account sync fails after processing, SVLS retains the generated workspace in UID-scoped browser storage and displays a warning. The workspace can be reopened in this browser. The original file is downloadable only when the account upload succeeded; the browser fallback stores analysis, not a copy of the original file.
- **Library and progress:** With the API configured, dashboard documents, activity, and quiz results load from owner-checked PostgreSQL endpoints. Cached browser documents remain visible during service outages, and account statistics show unavailable values instead of invented totals. Without an API, the app uses browser-only records.
- **Secure retrieval:** Opening a remote document requests its analysis through the authenticated owner-checked API. Downloading the original uses the authenticated file-download endpoint. Delete requests remove the owner’s database record and stored file.
- **Learning tools:** Visual Explanation, Concept Map, Smart Summary, Explanation Levels, Voice Playback, Flashcards, Quiz & Practice, and animations remain available. Quiz attempts and learning activity are also sent to the account API when configured. Generated summary and concept-map state is not automatically stored as a separate remote artifact.

## Project layout

```text
src/                       React/Vite application and routes
src/pages/Upload.jsx       Drag/drop and browse upload interface
src/lib/extractText.js     Browser PDF/Office/text extraction
src/lib/analyze.js         Document-grounded learning generation
src/lib/DocumentContext.jsx Processing, authenticated upload, local recovery, document loading
src/lib/dashboardStore.js  UID-scoped browser cache for documents and learning records
backend/app/main.py        Authenticated upload, download, library, quiz and activity routes
backend/app/services/      Private local file storage implementation
backend/alembic/           PostgreSQL schema migrations
```

## Safe source packaging

Create a shareable source archive from the project root with:

```powershell
npm run package:source -- -OutputPath ..\SVLS-source.zip
```

The packaging script refuses to overwrite an existing archive and excludes `.env` files (while retaining `.env.example`), `.git`, dependency folders, build output, virtual environments, and nested ZIP files. `.gitignore` also excludes local environment files and generated artifacts. Review the archive before sharing it; never include real service-account credentials.

## Production file storage

SVLS currently stores originals on the FastAPI host's local disk. For production across multiple instances, use a private durable object store such as Google Cloud Storage, Amazon S3, or Azure Blob Storage. Keep only the object key and metadata in PostgreSQL; enforce UID/document ownership in the API, use least-privilege service credentials, encrypt at rest, and serve downloads through the authenticated API or short-lived signed URLs. Enable versioning, lifecycle/retention rules, and backups, and migrate existing files through a verified copy-and-checksum process before changing the storage adapter. No cloud-storage migration is included in this project update.
