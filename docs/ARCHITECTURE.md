# SyncTone Architecture

## 60-Second Overview

SyncTone is a three-tier polyglot audio-novel platform separated cleanly into `client/` (React 18 SPA), `server/` (Node.js/Express API gateway), and `worker/` (Python TTS daemon). Users upload or browse novels in `client/`, which talks exclusively to `server/` over REST and WebSockets using `httpOnly` JWT cookies. When a user ingests a chapter into a novel they own, `server/` runs an atomic PostgreSQL + MongoDB transaction that serializes chapter numbering with `FOR UPDATE`, persists parsed dialogue segments across MongoDB (`chapters`) and the PostgreSQL JSONB mirror (`chapter_documents`), and enqueues a `synthesis_jobs` row. On-demand playback supports a 6-engine stack led by `best-curated` (`★ Best Voices` HD Multilingual cast) and `msedge-tts`, while the Python `worker/` daemon claims batch jobs safely using `FOR UPDATE SKIP LOCKED`, synthesizes per-character audio via Kokoro-ONNX or Microsoft Edge-TTS, stitches the final MP3, and updates job progress. Database views (`v_synthesis_jobs`, `reading_progress`, `v_playback_history`, `v_character_aliases`) enforce `SECURITY INVOKER` permissions. The reader UI streams `206 Partial Content` byte-range audio alongside synchronized segment highlighting.

---

## Layer Diagram

```mermaid
flowchart LR
  subgraph Client["client/ (React 18 + Vite)"]
    UI["components/ (catalog, reader, studio, audio, auth)"]
    Hooks["hooks/ & context/"]
    API["services/api.js"]
    UI --> Hooks --> API
  end

  subgraph Server["server/ (Node.js + Express)"]
    Entry["src/index.js & src/app.js"]
    MW["middleware/auth.js (JWT + RBAC)"]
    Routes["routes/ (auth, novels, chapters, voices, playback)"]
    Engine["engine/ & services/storageService.js"]
    Data["db/ (PostgreSQL + Prisma) & models/ (MongoDB)"]
    Entry --> MW --> Routes --> Engine --> Data
  end

  subgraph Worker["worker/ (Python 3 TTS Daemon)"]
    WLoop["app/worker.py (FOR UPDATE SKIP LOCKED)"]
    WEngine["app/engine/ (tts_engine, audio_stitcher)"]
    WDB["app/db/ (SQLAlchemy + PyMongo)"]
    WLoop --> WEngine --> WDB
  end

  API -- "REST /api/* & WS" --> Entry
  Data -- "synthesis_jobs queue" --> WLoop
```

---

## Where Does X Live?

| Need | Location |
|---|---|
| React views & UI modules | `client/src/components/{catalog,reader,audio,studio,auth,layout,three,primitives}/` |
| Client state, hooks & API calls | `client/src/context/`, `client/src/hooks/`, `client/src/services/api.js` |
| Client pure helpers (EPUB/PDF, sanitizer, WebAuthn) | `client/src/lib/` |
| Express app, routes & RBAC middleware | `server/src/app.js`, `server/src/routes/`, `server/src/middleware/auth.js` |
| Ingestion, TTS, curated voice cast & storage | `server/src/engine/` (`curatedBestVoices.js`, `ttsEngine.js`, `voiceProfiler.js`), `server/src/services/storageService.js` |
| PostgreSQL, Prisma & MongoDB models | `server/src/db/`, `server/prisma/schema.prisma`, `server/src/models/` |
| SQL & Alembic 3NF/4NF migrations | `db/migrations/`, `db/supabase/migrations/`, `worker/alembic/versions/` |
| Python headless TTS worker | `worker/app/worker.py`, `worker/app/engine/`, `worker/app/db/` |
| Deployment & container definitions | `docker-compose.yml`, `docker-compose.prod.yml`, `Dockerfile.hf`, `vercel.json`, `render.yaml`, `api/index.js` |
| Unit, integration & E2E tests | `client/tests/{unit,e2e}/`, `server/tests/`, `worker/tests/` |
| Seeders, cleanup & ops scripts | `server/scripts/`, `scripts/` |

---

## End-to-End Request Trace (Chapter Ingestion to Audio Stream)

1. **Upload Trigger:** Writer submits a chapter in `client/src/components/studio/UploadChapterModal.jsx`, calling `api.chapters.ingest()` in `client/src/services/api.js` (`POST /api/novels/:id/chapters`).
2. **Auth & Ownership Gate:** `server/src/app.js` routes the request through `authenticateUser` in `server/src/middleware/auth.js` and verifies novel ownership (`novel.added_by === req.user.id || role === 'admin'`; `verified` channel creation gated to `writer`/`admin`) in `server/src/routes/chapters.js`.
3. **Polyglot Transaction:** `ingestChapter()` in `server/src/routes/chapters.js` locks the novel row (`FOR UPDATE`), parses dialogue segments via `server/src/engine/textParser.js` + `attribution.js`, inserts the chapter + queued `synthesis_jobs` row in PostgreSQL (`server/src/db/index.js`), mirrors the script document in MongoDB (`server/src/models/Chapter.js`), and commits (or rolls back both stores on error).
4. **Async Worker Synthesis:** `worker/app/worker.py` (`HeadlessWorker`) claims the queued job via `FOR UPDATE SKIP LOCKED`, resolves speaker voices, synthesizes segments in `worker/app/engine/tts_engine.py`, stitches the MP3 in `worker/app/engine/audio_stitcher.py`, and marks the job `completed` once disk output is verified.
5. **Playback & Sync:** `client/src/components/reader/ReaderView.jsx` and `client/src/components/audio/AudioPlayer.jsx` fetch `/api/manifest/:chapter_id` and stream `206 Partial Content` bytes from `GET /api/stream/:chapter_id` (`server/src/routes/chapters.js` + `server/src/services/storageService.js`).

---

## Conventions

- **Layer-first separation:** `client/`, `server/`, `worker/`, `db/`, `docs/`, and `scripts/` each own one runtime or operational boundary. UI never imports server code.
- **One-way dependencies:** Inside `server/`, `routes -> engine/services -> db/models`.
- **Path aliases:** `client/` uses `@/*` -> `client/src/*` (`client/jsconfig.json` + `client/vite.config.js`). `server/` uses Node native subpath imports `#/*` -> `server/src/*` (`server/package.json`).
- **Naming:** Kebab-case folders (`components/reader`, `tests/unit`), `PascalCase` React components (`ReaderView.jsx`), no `old`/`new`/`final` suffixes.
- **Environment:** `.env` files are gitignored; `.env.example` documents every key with blank values.
