# ReWear AI

**Give Your Clothes a Second Chance.**

ReWear AI is a full-stack, AI-powered clothing condition classification, collection submission, and impact-tracking platform. Users capture or upload photos of used clothing; the PyTorch vision model evaluates visible physical condition and recommends the best circular pathway (`DONATE`, `REPAIR`, or `RECYCLE`), while Supabase powers accounts, scan sessions, handover submissions, authorized staff verification, points, personal statistics, and the global leaderboard.

## Core Principles & Categories

Every clothing item submitted to ReWear AI is **accepted for assessment regardless of its condition**. Classification determines the recommended management pathway—never whether a garment is accepted.

| Physical Condition | Recommended Action | Meaning |
| --- | --- | --- |
| `GOOD` | `DONATE` | Wearable and in good overall condition; suitable for donation. |
| `MINOR_DAMAGE` | `REPAIR` | Minor visible defects (small holes, loose seams, missing buttons, small tears) that may be repairable. |
| `SEVERE_DAMAGE` | `RECYCLE` | Extensive damage unsuitable for normal wear or practical repair; directed to textile recycling assessment. |
| `UNCERTAIN` | `NEEDS_MANUAL_REVIEW` | Assigned automatically when model confidence is below `CONFIDENCE_THRESHOLD`; avoids forcing uncertain guesses. |

### Honesty & Integrity Guarantees

- **No fabricated AI predictions:** If no trained PyTorch checkpoint exists at `MODEL_PATH` (`backend/models/rewear_model.pth`), `GET /api/model-info` reports `model_status: "unavailable"` with an exact `readiness_state` (`dataset_not_ready`, `model_not_trained`, `model_file_missing`, or `model_load_error`), and `POST /api/analyze` returns HTTP `503` (`model_unavailable`) after validating the uploaded image.
- **Strict verification & point integrity:** Scanning or submitting clothes does **not** grant points. Points are awarded **server-side only**, atomically and once per item, only after an authorized staff member physically verifies the item (with self-verification blocked and full audit logging).

## Key Features

- **AI Clothing Condition Classifier:** Single-photo analysis (`/analyze`) and multi-item batch scan sessions (`/scan`) with live camera capture, drag-and-drop upload, and HEIC/HEIF conversion.
- **Accounts & Profiles (Supabase Auth + RLS):** Registration, login, password reset, profile editing (unique username, country, avatar upload).
- **Donation Submission & Staff Verification Workflow:** Full garment lifecycle (`scanned`/`pending` → `submitted` → `verified` → `processed` | `rejected`) with an authorized Staff Verification dashboard (`/staff/verify`).
- **Statistics, Points & Global Leaderboard:** Personal impact breakdown by lifecycle & category (`/statistics`), point transaction ledger, and UTC-consistent Monthly & All-Time leaderboards (`/leaderboard`).

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite (port `5175`), Tailwind CSS, React Router v6, Lucide React, `@supabase/supabase-js`, `heic2any`
- **Backend:** Python, FastAPI, Pydantic v2, Pillow, HTTPX, Uvicorn (port `8000`)
- **Database, Auth & Storage:** Supabase (PostgreSQL, Row Level Security, Storage buckets, PL/pgSQL RPCs)
- **AI / ML:** PyTorch, torchvision (`MobileNetV2` default backbone, plus `ResNet18` and `EfficientNet-B0` support), scikit-learn, NumPy, Matplotlib

## Project Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint, CORS, structured error handlers
│   │   ├── config.py                # Typed environment-driven settings
│   │   ├── constants.py             # Condition classes, category mapping, image constants
│   │   ├── dependencies.py          # Auth, staff role, AI & Supabase DI providers
│   │   ├── routers/                 # analyze, account, leaderboard, submissions
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── services/                # ai_service, image_service, model_factory, recommendation,
│   │   │                            # points_service, statistics_engine, supabase_service, verification_service
│   │   └── utils/                   # Upload validation & structured errors
│   ├── datasets/
│   │   ├── README.md                # Detailed dataset placement & leakage-prevention guide
│   │   ├── raw/                     # Drop raw labeled images into GOOD / MINOR_DAMAGE / SEVERE_DAMAGE
│   │   ├── processed/               # Generated train / validation / test splits
│   │   └── metadata/                # Generated preprocessing reports & dataset_labels.csv
│   ├── models/                      # Trained rewear_model.pth, JSON configs/history, evaluation_report.md
│   ├── training/                    # Dataset loaders, transforms, and validation/splitting utilities
│   ├── tests/                       # Pytest suite (API, AI infrastructure, Supabase/RLS, stats, verification)
│   ├── preprocess_dataset.py        # CLI: validate, deduplicate, resize, and split datasets
│   ├── train.py                     # CLI: train & save rewear_model.pth + training artifacts
│   ├── evaluate.py                  # CLI: evaluate on held-out test split & write evaluation_report.md
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── components/              # Navbar, Footer, Layout, UploadDropzone, CameraCaptureInput,
│   │   │                            # BatchSummaryView, ProbabilityChart, CategoryBadge, ItemStatusBadge, etc.
│   │   ├── context/                 # AuthContext, SubmissionContext
│   │   ├── lib/supabase.ts          # Public Supabase browser client
│   │   ├── pages/                   # Landing, PickupInformation, Analyze, Result, About, Login, Register,
│   │   │                            # ForgotPassword, ResetPassword, ScanClothes, Submissions,
│   │   │                            # StaffVerification, Statistics, Leaderboard, Profile
│   │   ├── services/                # api, profile, scanSession, submission, statistics, leaderboard
│   │   ├── types/                   # TypeScript interfaces
│   │   └── utils/                   # Image/HEIC input prep & form validation
│   ├── .env.example
│   ├── vercel.json                  # SPA rewrite rule for Vercel
│   └── package.json
├── supabase/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql
│   │   ├── 002_rls_policies.sql
│   │   ├── 003_storage_buckets.sql
│   │   ├── 004_statistics_points_leaderboard.sql
│   │   └── 005_submission_and_verification_workflow.sql
│   └── README.md                    # Supabase migration & Auth URL setup guide
├── dev.mjs                          # Runs FastAPI (:8000) + Vite (:5175) together via `npm run dev`
├── package.json
├── render.yaml                      # Render backend deployment blueprint
└── README.md
```

## Running Locally

### 1. Supabase Setup (Required for Auth, Scan Sessions, Submissions, Stats & Leaderboard)

> **Working on AI / ML only?** You can skip this step. Dataset preprocessing, model training, evaluation, `GET /api/model-info`, `POST /api/analyze`, and `pytest` all run locally **without** Supabase credentials.

If you are setting up a fresh Supabase project (only needed once per shared project—teammates sharing an already-configured Supabase project do not need to re-run migrations):

1. Open **Supabase Dashboard → SQL Editor** and execute the 5 migrations in order (`001` through `005` under `supabase/migrations/`). See `supabase/README.md` for details.
2. In **Authentication → URL Configuration**, set Site URL to `http://localhost:5175` and add redirect URLs `http://localhost:5175/reset-password` and `http://localhost:5175/profile`.
3. Copy your project URL, `anon` key, and (backend only) `service_role` key into `.env` files. **Never put `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env`.**

### 2. Backend (FastAPI)

Create and activate a virtual environment inside `backend/`:

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
copy .env.example .env
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
cp .env.example .env
pip install -r requirements.txt
```

Start the backend server:

```bash
uvicorn app.main:app --reload --port 8000
```

Verify:
- Health check: `http://localhost:8000/health`
- Interactive OpenAPI docs: `http://localhost:8000/docs`
- Model readiness: `http://localhost:8000/api/model-info`
- Supabase connectivity: `http://localhost:8000/api/supabase/status`

### 3. Frontend (React + Vite)

In a second terminal:

```bash
cd frontend
cp .env.example .env   # On Windows PowerShell: copy .env.example .env
npm install
npm run dev
```

Open `http://localhost:5175`.

### 4. Shortcut: Run Both Together

Once both `backend/.venv` and `frontend/node_modules` are installed, you can start FastAPI (`:8000`) and Vite (`:5175`) together from the project root:

```bash
npm run dev
```

## Frontend Routes

| Route | Auth Required | Description |
| --- | --- | --- |
| `/` | Public | Landing Page |
| `/about` | Public | About ReWear AI |
| `/pickup-information` | Public | Pickup Information Form |
| `/analyze` | Public | Single-Image Clothing Upload & AI Analysis |
| `/result` | Public | Single-Image Analysis Result & Summary |
| `/leaderboard` | Public | Global Monthly (UTC) & All-Time Leaderboard |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Public | Authentication Flows |
| `/scan`, `/scan/:sessionId` | Signed-in | Multi-Item Scan Sessions (Camera / Upload / HEIC) |
| `/submissions` | Signed-in | Donation Submission History & Item Lifecycle Status |
| `/statistics` | Signed-in | Personal Impact Statistics & Point History |
| `/profile` | Signed-in | User Profile, Avatar & Account Settings |
| `/staff/verify` | Staff / Admin | Authorized Physical Verification & Processing Queue |

## Backend API Summary

- **Health:**
  - `GET /`, `GET /health` — Service health check.
- **AI Analysis (no Supabase required):**
  - `GET /api/model-info` — Reports model availability, exact readiness state, backbone, classes, and threshold.
  - `POST /api/analyze` — Accepts `multipart/form-data` with field `file` (`JPG`, `JPEG`, `PNG`, `WEBP`, optional `HEIC`/`HEIF`, max `5 MB`), validates real decoded image bytes, and returns predictions + recommendation (or `503 model_unavailable` when no checkpoint is present).
- **Account & Profile:**
  - `GET /api/supabase/status` — Checks Supabase configuration & Auth reachability without exposing secrets.
  - `POST /api/auth/register` — Creates a pre-confirmed user account with unique username validation.
  - `GET /api/profile/me`, `PATCH /api/profile/me` — Authenticated user profile & summary (RLS-enforced).
- **Statistics, Points & Leaderboard:**
  - `GET /api/statistics/me` — Lifecycle & category statistics from real user records.
  - `GET /api/points/me` — Total points, point rule, and transaction history.
  - `GET /api/leaderboard` — Paginated `monthly` (UTC) or `all_time` global leaderboard + signed-in user standing.
- **Submissions & Staff Verification:**
  - `POST /api/submissions`, `GET /api/submissions/me` — Submit scanned items and inspect lifecycle/audit history.
  - `GET /api/staff/status` — Check whether the signed-in user has `staff`/`admin` permissions (via `profiles.role` or `STAFF_EMAILS`).
  - `GET /api/staff/submissions`, `POST /api/staff/items/{item_id}/verify` — Authorized staff queue and atomic verification / rejection / processing / reversal.

## AI Dataset, Training & Evaluation Pipeline

See `backend/datasets/README.md` for full guidelines (including multi-angle garment naming conventions to prevent data leakage).

### 1. Place Labeled Images

Add your labeled clothing images (`.jpg`, `.jpeg`, `.png`, `.webp`) into:
- `backend/datasets/raw/GOOD/`
- `backend/datasets/raw/MINOR_DAMAGE/`
- `backend/datasets/raw/SEVERE_DAMAGE/`

*(If your dataset is already split into `train`/`validation`/`test`, place it under `backend/datasets/processed/{train,validation,test}/{GOOD,MINOR_DAMAGE,SEVERE_DAMAGE}/` and use `--mode organized` below.)*

### 2. Preprocess, Train & Evaluate

From `backend/` (with `.venv` activated):

```bash
# 1. Validate images, remove duplicates, resize to 224x224 RGB, and split ~70/15/15
python preprocess_dataset.py --mode raw --clean-processed

# 2. Train the classifier (MobileNetV2 default; add --fine-tune for 2-stage unfreezing)
python train.py --data-dir datasets/processed --out-dir models --epochs 20 --fine-tune

# 3. Evaluate on the held-out test set and update backend/models/evaluation_report.md
python evaluate.py --data-dir datasets/processed --model models/rewear_model.pth
```

### 3. Activate Live Inference

Restart FastAPI once `backend/models/rewear_model.pth` is generated. `/api/model-info` automatically reports `ready` and `/api/analyze` switches to live PyTorch inference.

> **Google Colab & Team Handoff Note:** Large datasets and `.pth` checkpoints are ignored by `.gitignore`. If a teammate trains the model locally or on Google Colab GPU, they only need to share back the generated `backend/models/` artifacts (`rewear_model.pth`, `model_config.json`, `class_mapping.json`, `training_config.json`, `training_history.json`, and `evaluation_report.md`).

## Testing

**Backend tests (38 unit/integration tests):**

```bash
cd backend
pytest -v
```

**Frontend type-check & production build:**

```bash
cd frontend
npm run lint
npm run build
```

## Deployment Preparation

- **Frontend (Vercel):**
  - Root directory: `frontend`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Environment variables: `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
  - `frontend/vercel.json` handles SPA routing rewrites.
- **Backend (Render):**
  - `render.yaml` configures `rootDir: backend`, `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and health check `/health`.
  - Set `ALLOWED_ORIGINS` to your deployed Vercel URL, plus `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `STAFF_EMAILS` and `POINTS_PER_VERIFIED_ITEM`.
