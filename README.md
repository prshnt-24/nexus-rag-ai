# NEXUS RAG AI — Enterprise Multimodal RAG Assistant

> Intelligent Document RAG Assistant powered by Google Gemini, Supabase Auth, Postgres/pgvector, and Storage.

---

## ⚡ Quick Start on VS Code (Local Setup in 3 Steps)

### Prerequisites
Make sure you have installed on your system:
- **Node.js**: 22 LTS ([Download Node.js](https://nodejs.org/))
- A **Supabase project** with the database password and project API keys
- **VS Code** ([Download VS Code](https://code.visualstudio.com/))
- **Google Gemini API Key** ([Get free key from Google AI Studio](https://aistudio.google.com/))

---

### Step 1: Download & Open in VS Code

1. Download the code from Google AI Studio (Click **Export** -> **Download ZIP** or push to **GitHub**).
2. Extract the folder and open it inside VS Code:
   ```bash
   cd nexus-rag-ai
   code .
   ```

---

### Step 2: Configure Environment Variables

Create a `.env` file in the project root by copying `.env.example`:

```bash
cp .env.example .env
```

Open `.env` and configure your credentials:

```env
# 1. Gemini API Key (Required)
GEMINI_API_KEY="<your Google AI Studio API key>"
GEMINI_MODEL="gemini-flash-latest"
GEMINI_FALLBACK_MODELS="gemini-3.7-flash,gemini-3.5-flash"
GEMINI_EMBEDDING_MODEL="gemini-embedding-2-preview"
GEMINI_EMBEDDING_DIMENSIONS="768"

# 2. Supabase project (Auth, Postgres, pgvector, and Storage)
SUPABASE_URL="https://<project-ref>.supabase.co"
SUPABASE_ANON_KEY="<public anon key>"
SUPABASE_SERVICE_ROLE_KEY="<private service-role key>"
SUPABASE_DB_URL="postgresql://postgres:<database-password>@db.<project-ref>.supabase.co:5432/postgres"
SUPABASE_DB_SSL="true"
SUPABASE_STORAGE_BUCKET="documents"

# 3. Browser configuration (use /api locally; leave blank on Vercel)
VITE_API_BASE_URL="/api"
VITE_SUPABASE_URL="https://<project-ref>.supabase.co"
VITE_SUPABASE_ANON_KEY="<public anon key>"
VITE_SUPABASE_STORAGE_BUCKET="documents"
```

---

### Step 3: Run the application

For local development, the optional Express server uses the server-only values above
and Vite serves the frontend. Supabase Auth handles sessions, Postgres stores
application data and pgvector embeddings, and private Storage holds uploaded originals.
Set the Supabase Auth Site URL to your frontend origin and allow
`http://localhost:5173` for local development.

```bash
npm run dev
```

Open the app:
👉 **[http://localhost:3000](http://localhost:3000)**

The app opens a private, temporary guest workspace automatically; login is optional.
Choose **Sign Up** if you want a permanent account. If email confirmation is enabled
in Supabase, confirm the email before signing in. Locally, `npm run dev` starts the Express
compatibility API and Vite together. Production API requests go directly to the
Supabase Edge Function; Vercel hosts only the static frontend.

---

## 🚀 How to Host & Deploy to Production

The production backend is hosted entirely on Supabase: Auth, Postgres/pgvector,
private Storage, and the `api` Edge Function. Vercel serves only the Vite build.

1. In Supabase, set the Auth Site URL to the Vercel domain and add your Vercel domain
   and `http://localhost:5173` to allowed redirect URLs.
2. Enable anonymous sign-ins in Supabase Auth to allow guest workspaces. Keep the
   standard Auth rate limits enabled.
3. Authenticate the Supabase CLI locally, link this repository to the project, then
   apply the migrations and deploy the API:
   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   supabase db push
   supabase functions deploy api
   ```
4. Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Configure the Gemini secrets
   `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, and
   `GEMINI_EMBEDDING_MODEL`; `SUPABASE_STORAGE_BUCKET` defaults to `documents`.
   For GitHub integration, also configure
   `APP_ENCRYPTION_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
   `GITHUB_REDIRECT_URI` (the deployed function callback), and `FRONTEND_URL`.
   Keep service-role, Gemini, and OAuth secrets out of Vercel and all `VITE_` values.
5. In Vercel, import the repository with the committed static `vercel.json` settings.
   Set only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and
   `VITE_SUPABASE_STORAGE_BUCKET=documents` as frontend environment variables. Leave
   `VITE_API_BASE_URL` empty so the browser uses `/functions/v1/api`.
6. After deployment, smoke-test `/functions/v1/api/health`, registration/login,
   document upload/index/download, chat citations, and the key study/research routes.

Guest workspaces use a separate anonymous Auth identity per session, a 100 MB total
storage limit, and session-scoped browser tokens. Ending a guest session deletes its
uploaded files and workspace. Guest access expires after 24 hours of inactivity;
expired workspace cleanup runs when a guest session starts or an expired guest makes
another request. A scheduled purge is not configured, so for immediate deletion use
the in-app **End guest session** action rather than simply closing the browser.

Uploads are parsed in the browser (PDF, DOCX, text, Markdown, CSV; scanned PDFs use
browser OCR), then indexed through the Supabase Edge Function. The private Storage
bucket and API enforce a 50 MB upload limit. Scheduled automations require a
Supabase-supported scheduled invocation of `automation/cron` with
`AUTOMATION_CRON_SECRET`; configure that scheduler separately if recurring tasks are
needed.

---

### Existing MySQL data migration

The one-time importer copies existing MySQL tables, bcrypt hashes, embeddings, and
document files into an empty Supabase project. Set the source `MYSQL_HOST`,
`MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE` only in the local
environment that can read the legacy database, then run:

```bash
npm run migrate:mysql-to-supabase
```

The importer does not delete or modify the MySQL source. Existing accounts keep their
bcrypt hashes and are linked to Supabase Auth the first time each user successfully
signs in with their existing password. Confirm all document files are accessible at
their stored paths before starting the import.

---

## 📁 Project Architecture

```
├── supabase/migrations/    # Postgres, pgvector, RLS, and Storage schema
├── supabase/functions/     # Production Supabase Edge API
├── server/                 # Local Express compatibility API
│   ├── config/             # Supabase Postgres/Auth and pgvector
│   ├── controllers/        # Auth, Documents, Chat RAG, Study, Research, Analytics
│   ├── middleware/         # Supabase Auth, rate limiting, file upload (Multer)
│   ├── routes/             # REST API endpoint definitions
│   └── services/           # Gemini API client & RAG pipeline
├── src/                    # React 19 + Tailwind CSS Frontend
│   ├── components/         # Modular UI views (Chat, Documents, Analytics, Study, etc.)
│   ├── services/           # Frontend API client
│   └── types.ts            # TypeScript interfaces
└── package.json            # Scripts and dependencies
```

---

## 🛠️ Key npm Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts backend + Vite frontend in development mode on port 3000 |
| `npm run build` | Builds the frontend and local Express compatibility server |
| `npm run build:frontend` | Builds the Vite frontend for Vercel |
| `npm run start` | Runs the compiled production server (`node dist/server.cjs`) |
| `npm run lint` | Runs TypeScript type checking |
| `npm run migrate:mysql-to-supabase` | Imports legacy MySQL data into an empty Supabase project |

---

## Major-Project Documentation

See [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md) for system architecture, use-case, DFD 0/1/2, ER, sequence, UML, database, testing, implementation, security, evaluation, and future-scope documentation.

### Advanced RAG Capabilities
- Hybrid dense-vector and Postgres lexical retrieval
- Heuristic reranking with term coverage and passage-proximity signals
- Cross-page and cross-document diversity-aware evidence selection
- Source-labeled grounded answers with persisted page citations
- Deterministic knowledge entity extraction and knowledge graph visualization
- Supabase Auth, owner-scoped resources, OCR, and graceful service fallbacks
