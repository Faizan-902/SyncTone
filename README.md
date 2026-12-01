# SyncTone — Multi-Voice AI Audio Novel Studio

SyncTone transforms novels (`.txt`, `.epub`, `.pdf`) into multi-voice, character-attributed audiobooks with synchronized word/segment read-along playback.

- **Platform & Frontend Lead:** Mohd Faizan Khan — transactional novel/chapter ingestion (`POST /api/novels`, `POST /api/novels/:id/chapters`, `POST /api/upload`), PostgreSQL 16 strict 3NF/4NF migrations & integrity triggers, JWT/Passkey/OAuth RBAC authentication, and the React 18 reader/catalog/studio SPA.
- **Core AI & Synthesis Lead:** Namah Omprakash — NLP dialogue parsing, character detection, voice profiling/casting matrix, and multi-engine TTS orchestration (`msedge-tts`, Kokoro-ONNX, Paradee-8M, OS speech).
- **Future Scope (Unimplemented):** Dynamic voice ageing across timeline eras is a conceptual future enhancement only.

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
| `STORAGE_PROVIDER` | `server` | `swift`, `s3`, `mongodb`, or local disk fallback |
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
