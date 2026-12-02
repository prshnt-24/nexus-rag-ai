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

# 2. Application URL
APP_URL="http://localhost:3000"
VITE_API_BASE_URL="/api"

# 3. Supabase project (Auth, Postgres, pgvector, and Storage)
SUPABASE_URL="https://<project-ref>.supabase.co"
SUPABASE_ANON_KEY="<public anon key>"
SUPABASE_SERVICE_ROLE_KEY="<private service-role key>"
SUPABASE_DB_URL="postgresql://postgres:<database-password>@db.<project-ref>.supabase.co:5432/postgres"
SUPABASE_DB_SSL="true"
SUPABASE_STORAGE_BUCKET="documents"

# 4. Private API-side encryption secret (GitHub integration tokens)
APP_ENCRYPTION_KEY="<unique random secret of at least 32 characters>"

# 5. Gemini API Key
GEMINI_API_KEY="<Google AI Studio API key>"
GEMINI_MODEL="gemini-flash-latest"
GEMINI_EMBEDDING_MODEL="gemini-embedding-2-preview"
GEMINI_EMBEDDING_DIMENSIONS="768"

# Optional GitHub OAuth integration
GITHUB_CLIENT_ID=""
GITHUB_CLIENT_SECRET=""
GITHUB_REDIRECT_URI="http://localhost:3000/api/integrations/github/callback"
```

---

### Step 3: Run the application

The app applies its Supabase SQL schema at startup. Supabase Auth handles sessions,
Postgres stores application data and pgvector embeddings, and private Storage holds
uploaded originals. Set the Supabase Auth Site URL to your frontend origin and allow
`http://localhost:3000` for local development.

```bash
npm run dev
```

Open the app:
👉 **[http://localhost:3000](http://localhost:3000)**

Use **Sign Up** to create an account. If email confirmation is enabled in Supabase,
confirm the email before signing in. The Node API still runs separately from Supabase
because PDF/DOCX parsing, OCR, and scheduled work need a Node-compatible runtime.
`/health` requires Supabase Postgres and a configured Gemini key; pgvector status is
reported separately. Authenticated `GET /api/system/ai-status` checks live Gemini access.

---

## 🚀 How to Host & Deploy to Production

You have several easy, free-tier friendly options to host this application:

### Supabase services and the Node API

Supabase provides Auth, Postgres, pgvector, and private document Storage. The Express
API must still be deployed to a Node-compatible host; Supabase Edge Functions are not
a drop-in runtime for the existing OCR/parser and scheduler. Set the API's
`SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
and `GEMINI_API_KEY` as server-side environment variables. Keep the service-role key
and database password out of Vite variables, source control, and chat.

The repository is configured for Railway using the included Dockerfile and
`railway.json`. Create a Railway project from the GitHub repository, then set the
server environment variables listed in `.env.example` in Railway's Variables
settings. Use the Supabase session-pooler connection string if the direct database
host is not reachable from Railway. After deployment, set Vercel's
`VITE_API_BASE_URL` to the Railway public domain followed by `/api`, and set the
API's `FRONTEND_URL` to the Vercel site origin.

---

### Option C: Deploy on VPS (Ubuntu / DigitalOcean / AWS EC2)
1. Clone your repo on the VPS:
   ```bash
   git clone https://github.com/your-username/nexus-rag-ai.git
   cd nexus-rag-ai
   ```
2. Set up the environment with Supabase connection values, Gemini credentials, and a unique `APP_ENCRYPTION_KEY`.
3. Build and run using Docker:
   ```bash
   docker build -t nexus-rag-ai .
   docker run -d -p 3000:3000 --env-file .env -v nexus-uploads:/app/uploads nexus-rag-ai
   ```
4. Set up Nginx as reverse proxy with SSL via Let's Encrypt (`certbot --nginx -d yourdomain.com`).

---

### Option D: Deploy the frontend on Vercel

1. Import `prshnt-24/nexus-rag-ai` into Vercel.
2. Keep the Root Directory as `./`; the included `vercel.json` builds only the Vite frontend.
3. Set `VITE_API_BASE_URL` to the public backend API URL ending in `/api` (for example, `https://api.example.com/api`), then deploy.
4. Configure the backend's `FRONTEND_URL` to the Vercel domain.

Vercel hosts only the static frontend. The Express API still needs a Node-compatible host; Supabase stores the database, auth data, vectors, and uploaded originals. Without `VITE_API_BASE_URL`, API requests use `/api` on the Vercel domain and will not reach the backend. Never set this variable to `localhost` for a public deployment.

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
├── supabase/migrations/    # Postgres, pgvector, and Storage schema
├── server/                 # Express backend
│   ├── config/             # Supabase Postgres/Auth and pgvector
│   ├── controllers/        # Auth, Documents, Chat RAG, Study, Research, Analytics
│   ├── middleware/         # Supabase Auth, rate limiting, file upload (Multer)
│   ├── routes/             # REST API endpoint definitions
│   └── services/           # Gemini API client & RAG pipeline
├── src/                    # React 19 + Tailwind CSS Frontend
│   ├── components/         # Modular UI views (Chat, Documents, Analytics, Study, etc.)
│   ├── services/           # Frontend API client
│   └── types.ts            # TypeScript interfaces
├── docker-compose.yml      # Node API container (connects to Supabase)
├── Dockerfile              # Production multi-stage Docker build
└── package.json            # Scripts and dependencies
```

---

## 🛠️ Key npm Scripts

| Command | Description |
|---|---|
| `npm run dev` | Starts backend + Vite frontend in development mode on port 3000 |
| `npm run build` | Builds production frontend to `/dist` and bundles server to `/dist/server.cjs` |
| `npm run build:frontend` | Builds only the static Vite frontend for Vercel |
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
