# NEXUS RAG AI — Enterprise Multimodal RAG Assistant

> Intelligent Document RAG Assistant powered by Google Gemini, Qdrant Vector Database, and MySQL.

---

## ⚡ Quick Start on VS Code (Local Setup in 3 Steps)

### Prerequisites
Make sure you have installed on your system:
- **Node.js**: 22 LTS ([Download Node.js](https://nodejs.org/))
- **Docker Desktop** (Recommended for 1-click DB setup) OR local MySQL + Qdrant installed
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

# 3. JWT Secret for Authentication
JWT_SECRET="<unique random secret of at least 32 characters>"
JWT_EXPIRES_IN="7d"

# 4. MySQL Database Configuration
MYSQL_HOST="localhost"
MYSQL_PORT="3306"
MYSQL_USER="root"
MYSQL_PASSWORD="rootpassword"
MYSQL_DATABASE="nexus_rag_ai"
MYSQL_ROOT_PASSWORD="change-this-local-docker-password"

# 5. Qdrant Vector Database
QDRANT_URL="http://localhost:6333"
QDRANT_API_KEY=""
QDRANT_COLLECTION="nexus_documents"

# Optional GitHub OAuth Integration
GITHUB_CLIENT_ID=""
GITHUB_CLIENT_SECRET=""
GITHUB_REDIRECT_URI="http://localhost:3000/api/integrations/github/callback"
```

---

### Step 3: Start MySQL & Qdrant with Docker (1 Command)

Run Docker Compose to launch the production-mode app, MySQL, and Qdrant with persistent database, vector, and uploaded-file volumes:

```bash
docker compose up -d
```

If you want MySQL keyword-only retrieval, set `QDRANT_ENABLED=false`; Qdrant is not required for document indexing or chat retrieval in this mode. With vector search enabled, keep Qdrant running as well.
The application can still use MySQL keyword retrieval while Qdrant is offline. Semantic retrieval needs Gemini embeddings and Qdrant; answer generation needs a working Gemini text model. A configured Gemini key alone does not guarantee model access or available quota.

`/health` requires MySQL and a configured Gemini key for readiness. Qdrant is optional: without it, the API reports a degraded status but remains healthy for MySQL keyword retrieval. Authenticated `GET /api/system/ai-status` makes a small live text-generation and embedding request to check Gemini access; it can return 503 when provider capacity or quota is unavailable. The health endpoint's `services.geminiConfigured` field only reports key configuration.
Production containers do not seed demo accounts. Keep `.env` private and use unique production credentials. Preserve a persistent disk at `/app/uploads` when deploying on a platform that uses ephemeral containers.

> **Note for Non-Docker Users:**
> - If you already have **XAMPP / MySQL** running locally on port 3306, create the database:
>   ```sql
>   CREATE DATABASE nexus_rag_ai;
>   ```
>   And import `database/schema.sql`. The repository does not include local seed data; create an account through Sign Up.
> - For **Qdrant**, you can download the standalone binary or use a free cloud cluster at [cloud.qdrant.io](https://cloud.qdrant.io) and paste the cluster URL & API key in `.env`.

---

### Step 4: Install Dependencies & Run

In your VS Code terminal (`Ctrl + ~` or `Cmd + ~`):

```bash
# 1. Install all dependencies
npm install

# 2. Start the unified development server
npm run dev
```

Now open your browser:
👉 **[http://localhost:3000](http://localhost:3000)**

Use **Sign Up** to create a private account. Demo credentials are intentionally not provided or used by the application.

---

## 🚀 How to Host & Deploy to Production

You have several easy, free-tier friendly options to host this application:

### Option A: Deploy on Render.com (Easiest Full-Stack Deployment)
1. Push your code to a GitHub repository.
2. In Render, create a **Blueprint** from this repository; Render reads `render.yaml` and configures the Docker API service.
3. Before deploying, provide `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, and `GEMINI_API_KEY` in Render's dashboard. This blueprint sets `QDRANT_ENABLED=false`, so no Qdrant service or credentials are required and document search uses MySQL keyword retrieval. For semantic vector search, set `QDRANT_ENABLED=true` and provide `QDRANT_URL` and `QDRANT_API_KEY` for an external Qdrant cluster. The MySQL account needs permission to create and alter tables in the selected database, but it does not need permission to create databases. Set `MYSQL_SSL=true` if required by the database provider.
4. After the API is healthy, copy its public URL and set Vercel's `VITE_API_BASE_URL` to `<backend-url>/api`, then redeploy the frontend.
5. Keep `FRONTEND_URL` set to the Vercel origin. The API listens on Render's `PORT` and starts serving health responses before external services finish initializing. Its readiness requires MySQL and a configured Gemini key; Qdrant can remain disabled. Never put credentials in the repository or chat.

The blueprint uses Render's free web-service plan for testing. Free services can sleep when idle, and their local filesystem is ephemeral; uploaded originals in `/app/uploads` may be lost after a restart or redeploy. For durable uploads, use a plan that supports a persistent disk mounted at `/app/uploads`. MySQL must use a persistent external service.

---

### Option B: Deploy on Railway.app
1. Create a project on [Railway.app](https://railway.app).
2. Click **+ New** -> **Database** -> **MySQL** (takes 5 seconds).
3. Click **+ New** -> **GitHub Repo** -> select your repo.
4. For semantic vector search, add a Qdrant container from Railway template or connect to [cloud.qdrant.io](https://cloud.qdrant.io). Otherwise set `QDRANT_ENABLED=false` to use MySQL keyword retrieval.
5. Attach a persistent volume mounted at `/app/uploads`.
6. Set environment variables in the Railway dashboard, including `GEMINI_API_KEY` and a unique `JWT_SECRET`.
7. Railway uses the included `Dockerfile` to build the service.

---

### Option C: Deploy on VPS (Ubuntu / DigitalOcean / AWS EC2)
1. Clone your repo on the VPS:
   ```bash
   git clone https://github.com/your-username/nexus-rag-ai.git
   cd nexus-rag-ai
   ```
2. Set up your environment with production values and persistent volumes for MySQL, Qdrant, and `/app/uploads`.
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

Vercel hosts only the static frontend. The Express API, MySQL, and Qdrant must be deployed separately. Without `VITE_API_BASE_URL`, API requests use `/api` on the Vercel domain and will not reach the local backend. Never set this variable to `localhost` for a public deployment.

---

## 📁 Project Architecture

```
├── database/               # MySQL schema
│   ├── schema.sql          # Core tables: users, documents, chunks, conversations, citations
├── server/                 # Express backend
│   ├── config/             # DB & Qdrant vector client connectors
│   ├── controllers/        # Auth, Documents, Chat RAG, Study, Research, Analytics
│   ├── middleware/         # JWT Auth, Rate limiting, File upload (Multer)
│   ├── routes/             # REST API endpoint definitions
│   └── services/           # Gemini API client & RAG pipeline
├── src/                    # React 19 + Tailwind CSS Frontend
│   ├── components/         # Modular UI views (Chat, Documents, Analytics, Study, etc.)
│   ├── services/           # Frontend API client
│   └── types.ts            # TypeScript interfaces
├── docker-compose.yml      # Local DB (MySQL + Qdrant) one-click orchestrator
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

---

## Major-Project Documentation

See [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md) for system architecture, use-case, DFD 0/1/2, ER, sequence, UML, database, testing, implementation, security, evaluation, and future-scope documentation.

### Advanced RAG Capabilities
- Hybrid dense-vector and MySQL lexical retrieval
- Heuristic reranking with term coverage and passage-proximity signals
- Cross-page and cross-document diversity-aware evidence selection
- Source-labeled grounded answers with persisted page citations
- Deterministic knowledge entity extraction and knowledge graph visualization
- JWT authentication, owner-scoped resources, OCR, and graceful service fallbacks
