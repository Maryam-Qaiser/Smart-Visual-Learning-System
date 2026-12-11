# SVLS full-stack setup

## Architecture

The React app extracts and analyzes PDF, DOCX, PPTX, TXT, and MD files in the browser. For signed-in uploads, it sends the original file and generated analysis to FastAPI. FastAPI verifies Firebase ID tokens, stores document metadata, concepts, quiz attempts, and learning activity in PostgreSQL, and writes original files to its private local storage directory (`backend/data/uploads` by default).

Firebase Storage is not part of this project’s upload path. The backend includes a Firebase Admin Firestore client for other account services, but document metadata and learning records described here are PostgreSQL-backed. The frontend keeps an account-scoped browser cache for offline workspace recovery; that cache is not a copy of the original file.

## Firebase setup

1. Select the Firebase project used by the app and register a web application.
2. Enable Email/Password Authentication and email verification.
3. Put the web API key, project ID, auth domain, and app ID in the frontend `.env` using `.env.example` as a template.
4. Configure Firebase Admin credentials for the backend with Application Default Credentials or a service-account JSON file stored outside source control. Set `FIREBASE_PROJECT_ID` and optionally `FIREBASE_SERVICE_ACCOUNT_PATH` in `backend/.env`.
5. Keep service-account credentials and database URLs on the backend only.

Email verification is required by default. Local verification bypass is supported only when both frontend Vite development settings and backend development settings enable it. Leave `VITE_SKIP_EMAIL_VERIFICATION=false`, `APP_ENV=production`, and `ALLOW_UNVERIFIED_EMAILS=false` for production.

## PostgreSQL and file storage

1. Create a PostgreSQL database, such as `svls`.
2. Copy `backend/.env.example` to `backend/.env`.
3. Set `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `CORS_ALLOWED_ORIGINS`, and the backend credential source.
4. Set `LOCAL_STORAGE_DIR` to a writable directory if the default `backend/data/uploads` location is unsuitable. The backend keeps uploaded file paths under per-user directories and validates resolved paths before reading or deleting them.
5. From the `backend/` directory, create a Python 3.11+ virtual environment and run `pip install -r requirements.txt`.
6. Apply the schema with `alembic upgrade head`.
7. Start the API with `uvicorn app.main:app --reload --port 8000`.

The API is available at `http://localhost:8000`; the interactive API reference is at `/docs`. `/health` reports whether Firebase Admin has a project ID configured. CORS must include the frontend origin, normally `http://localhost:5173` for local development.

## Frontend

1. Copy `.env.example` to `.env`.
2. Set `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, and `VITE_API_URL=http://localhost:8000`.
3. From the project root, run `npm ci` and `npm run dev`.

## Upload and account flow

- File extension, content parsing, 20 MB size, and readable-text checks happen in the browser before account upload.
- Browser-generated analysis is posted as `analysis_json`; the original is posted as multipart field `file`. The frontend also sends its UUID as `document_id` so a retry after a lost response does not create a second record.
- Backend routes verify the Firebase ID token and use the token UID to associate every document with its owner. Document list, analysis retrieval, download, delete, quiz, and activity endpoints enforce owner checks.
- If the API cannot save a processed upload, the app keeps the generated workspace in UID-scoped browser storage and reports the failed sync. The browser can reopen the analysis; it cannot redownload the original unless the backend upload succeeded.
- My Learning reads account documents, quiz attempts, and activity from FastAPI when configured. When the service is unreachable it can show available browser cache, mark account totals unavailable, and offer a retry.
- Summary and concept-map save endpoints are present, but their generated state is not automatically synchronized by the workspace.

## Checks and known limits

The frontend production build is `npm run build`. Scanned PDFs and images need OCR, which is not included. Document concepts, summaries, explanations, and quizzes are generated from extracted text in the browser; no external AI service is configured. Original files are stored on backend disk, so production deployments need durable, access-controlled storage and backups configured for that directory.

## Production-ready durable storage

The current backend stores uploaded originals on local disk. This is suitable for a single development machine, but an ephemeral container or multiple API instances can lose access to those files. For production, use a private managed object store such as Google Cloud Storage, Amazon S3, or Azure Blob Storage. Keep the object key in PostgreSQL, retain the existing Firebase UID and document ownership checks, and serve files through the authenticated API or short-lived signed URLs. Use least-privilege credentials, encryption at rest, bucket versioning, retention/lifecycle rules, and tested backups. Migrate existing local files with a copy-and-checksum verification, update the storage adapter, and keep a rollback path before switching traffic. This setup guide documents the target architecture only; SVLS remains on local disk until a separate storage migration is approved.

## Safe source ZIP

From the project root, run `npm run package:source -- -OutputPath ..\SVLS-source.zip`. The PowerShell packager refuses to overwrite an existing file and verifies that `.env` credentials and generated folders are absent while `.env.example` files remain available for setup.

## Automated checks

Run frontend route and account-scope tests with `npm test`. Run backend helper tests from the `backend/` directory with `python -m unittest discover -s tests -v` after installing `requirements.txt`.
