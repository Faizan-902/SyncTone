# SyncTone — Multi-Voice AI Audio Novel Studio

SyncTone transforms novels (`.txt`, `.epub`, `.pdf`) into multi-voice, character-attributed audiobooks with synchronized word/segment read-along playback.

- **Platform & Frontend Lead:** Mohd Faizan Khan — transactional novel/chapter ingestion (`POST /api/novels`, `POST /api/novels/:id/chapters`, `POST /api/upload`), PostgreSQL 16 strict 3NF/4NF migrations & `SECURITY INVOKER` integrity views, JWT/Passkey/Google OAuth ownership authentication, and the React 18 reader/catalog/studio SPA.
- **Core AI & Synthesis Lead:** Namah Omprakash — NLP dialogue parsing, character detection, voice profiling/casting matrix, curated HD Multilingual neural cast (`★ Best Voices`), and 6-engine TTS orchestration (`best-curated`, `msedge-tts`, Kokoro-ONNX, Paradee-8M, Paradee Mixed, OS speech).
- **Future Scope (Unimplemented):** Dynamic voice ageing across timeline eras is a conceptual future enhancement only.

---

## Key Features

- **21-Novel Curated Library & Dedicated Archive:** 20 full-length public-domain classics + *Harry Potter and the Philosopher's Stone*, each with high-resolution raster cover artwork, separated cleanly between `+ LIBRARY` (`/`) and `+ ARCHIVE` (`/archive`).
- **6-Engine Multi-Voice TTS & `★ Best Voices` Toggle:** Hardcoded character-by-character neural voice + prosody casting across 25 verified Edge HD Multilingual & Regional Neural voices (`best-curated`), plus `msedge-tts`, `kokoro-tts` (82M ONNX), `paradee-tts` (8M ONNX), `paradee-mixed`, and `machine-tts`.
- **Dual-Mode Synchronized Reader:** Normal scroll mode and an interactive 3D OpenGL dual-page book spread reader with intra-segment follow-along highlighting, inline book illustrations, and focus mode.
- **Auth, Profile & Open Community Upload Studio:** Email/password, WebAuthn Passkeys (Face ID / Touch ID), and Google Sign-In (including Neon Auth bridge), a `/profile` dashboard for listening history and account security, and drag-and-drop `.txt`/`.epub`/`.pdf` ingestion in `/upload`.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Client (`client/`)** | React 18, Vite 5, Tailwind CSS, React Router, Three.js, `foliate-js`, `pdfjs-dist`, Vitest, Playwright |
| **API Server (`server/`)** | Node.js 20, Express 4, `ws`, Prisma ORM + `pg` (PostgreSQL 16), Mongoose 8 (MongoDB 7.0), `@simplewebauthn/server`, `@aws-sdk/client-s3` |
| **TTS Worker (`worker/`)** | Python 3.11+, SQLAlchemy 2, Alembic, PyMongo, `kokoro-onnx`, `edge-tts`, `pydub`, `soundfile`, `spacy`, `pytest` |
| **Infra & Deploy** | Docker Compose, Caddy, Vercel (`api/` + `client/dist`), Render, Hugging Face Spaces (`Dockerfile.hf`), Supabase/Neon |

---

## Quick Start (Copy-Paste)

### Prerequisites
- Node.js `>= 20`, Python `3.11–3.13`, `ffmpeg`, PostgreSQL 16, MongoDB 7.0 (or Docker Compose)

```bash
# 1. Configure environment variables
cp .env.example .env
# Edit .env with your DATABASE_URL, MONGO_URI, and a strong JWT_SECRET (32+ chars)

# 2. Install dependencies
npm install
npm --prefix client install
npm --prefix server install
python3 -m venv worker/.venv && worker/.venv/bin/pip install -r worker/requirements.txt

# 3. Start services in 3 terminals
npm run dev:backend     # Express API + WebSocket on http://localhost:4000
npm run dev:frontend    # Vite SPA on http://localhost:5173
AUDIO_OUTPUT_DIR=./output CHAPTERS_DIR=./chapters worker/.venv/bin/python -m app.worker
```

Or run the full stack in Docker:

```bash
docker compose up -d --build
```

---

## Scripts Reference

| Command | Scope | Description |
|---|---|---|
| `npm run dev:backend` | `server/` | Start Express API (`node --watch src/index.js`) on `:4000` |
| `npm run dev:frontend` | `client/` | Start Vite dev server on `:5173` with `/api` proxy |
| `npm run build` | `client/` | Production Vite build (`client/dist/`) |
| `npm test` | `server/` | Run Sprint 1 + security/RBAC assessment suite |
| `npm run test:client` | `client/` | Run Vitest unit & component test suite |
| `npm run test:de` | `server/` | Run 4NF & concurrency integrity test suite |
| `npm --prefix server run test:all` | `server/` | Run security, synthesis pipeline, Sprint 1, voice matrix & stress suites |
| `worker/.venv/bin/pytest worker/tests` | `worker/` | Run Python TTS worker, stitcher, attribution & profiler tests |

---

## Environment Variables

See [`.env.example`](.env.example) for the full blank template. Core required variables:

| Variable | Layer | Purpose |
|---|---|---|
| `NODE_ENV`, `PORT` | `server` | Runtime mode (`development` / `production`) and HTTP port (`4000`) |
| `DATABASE_URL` | `server`, `worker` | PostgreSQL 16 connection string |
| `MONGO_URI` | `server`, `worker` | MongoDB 7.0 connection string |
| `JWT_SECRET` | `server` | Cryptographic secret for JWT `httpOnly` session cookies (required in production) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEON_AUTH_BASE_URL` | `server` | Optional direct Google OAuth or Neon Auth Google sign-in bridge credentials |
| `STORAGE_PROVIDER` | `server` | `supabase`, `s3`, `r2`, `b2`, `mongodb` (GridFS), `swift`, or local disk fallback |
| `AUDIO_OUTPUT_DIR`, `CHAPTERS_DIR` | `server`, `worker` | Shared directories for generated MP3/WAV files and chapter scripts |
| `VITE_API_BASE_URL` | `client` | Frontend API base path (default `/api`) |

---

## Folder Overview

```text
.
├── api/            # Vercel serverless adapter wrapping server/src/app.js
├── client/         # React 18 + Vite frontend SPA (src/components/*, hooks, context, lib, tests)
├── server/         # Node.js + Express API gateway (src/routes, engine, db, models, services, tests, scripts)
├── worker/         # Python headless TTS worker (app/, alembic/, tests/)
├── db/             # Canonical SQL migrations (db/migrations/, db/supabase/)
├── docker/         # Caddyfile & Postgres init SQL
├── docs/           # Architecture, decisions, deploy guides & design parity artifacts
└── scripts/        # Root deployment, model download & Playwright utility scripts
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DECISIONS.md](docs/DECISIONS.md) for the 60-second architecture tour and design rationale.
