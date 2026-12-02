# NEXUS RAG AI — Major Project Technical Documentation

## 1. Abstract
NEXUS RAG AI is a secure, modular, multi-user Retrieval-Augmented Generation platform for indexing heterogeneous documents and producing evidence-grounded answers. The system combines dense vector retrieval (Supabase pgvector), lexical retrieval (Supabase Postgres), Supabase Auth and Storage, deterministic reranking, source citations, OCR, document parsing, conversations, knowledge graphs, research workflows, and role-based access.

## 2. Problem Statement
Enterprise and academic users need accurate answers across large document collections while maintaining document provenance and preventing cross-user data access. Pure generative models may hallucinate and expose no source location. NEXUS separates retrieval, reranking, evidence selection, synthesis, and citation storage.

## 3. Objectives
- Hybrid dense and lexical retrieval.
- Passage-level reranking and maximal marginal diversity.
- Page/section verifiable citations.
- Multi-user Supabase Auth and owner-scoped Postgres/pgvector access.
- OCR for scanned PDFs and multi-format document ingestion.
- Knowledge graph construction and visualization.
- Persistent conversations, audit activity, search history, and research outputs.
- Production-oriented configuration, testing, logging, and deployment.

## 4. Technology Stack
| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Interactive SPA and responsive dashboards |
| Backend | Node.js, Express, tsx/esbuild | REST API and unified server |
| Primary Database | Supabase Postgres | Users, documents, chunks, citations, conversations, audit data |
| Vector Database | Supabase pgvector | Semantic similarity search |
| Authentication | Supabase Auth | Password login and access/refresh tokens |
| File Storage | Supabase Storage | Private original document files |
| AI | Google Gemini | Embeddings and grounded answer synthesis |
| PDF/OCR | PDF parser, Tesseract | Text extraction and scanned-document processing |
| Security | Supabase Auth, Helmet, CORS, rate limiting | Authentication and API protection |
| Deployment | Supabase + Node-compatible API host | Managed data services and OCR-capable API runtime |

## 5. System Architecture
```mermaid
flowchart LR
  U[User / Browser] --> FE[React SPA]
  FE -->|HTTPS / Supabase access token| GW[Express API Gateway]
  GW --> AUTH[Supabase Auth Verification & RBAC]
  GW --> UP[Upload & Parser Service]
  GW --> RAG[RAG Orchestrator]
  UP --> OCR[OCR & Document Parser]
  OCR --> CHUNK[Semantic Chunking]
  CHUNK --> EMB[Embedding Service]
  EMB --> PG[(Supabase Postgres + pgvector)]
  UP --> STORE[(Supabase private Storage)]
  RAG --> HYB[Hybrid Retriever]
  HYB --> PG
  HYB --> RR[Reranker & MMR]
  RR --> CTX[Evidence Context Assembly]
  CTX --> LLM[Gemini Synthesis]
  LLM --> CIT[Citation & Answer Persistence]
  CIT --> PG
```

## 6. Use Case Diagram
```mermaid
flowchart TB
  Student((Student))
  Researcher((Researcher))
  Admin((Administrator))
  Student --> U1[Register / Login]
  Student --> U2[Upload Document]
  Student --> U3[Ask Grounded Question]
  Student --> U4[View Citations]
  Student --> U5[Manage Conversations]
  Student --> U6[Generate Study Material]
  Researcher --> U2
  Researcher --> U3
  Researcher --> U7[Perform Deep Research]
  Researcher --> U8[Explore Knowledge Graph]
  Admin --> U9[Manage Users]
  Admin --> U10[Monitor System]
  Admin --> U11[Configure Model Settings]
```

## 7. Data Flow Diagrams
### DFD Level 0
```mermaid
flowchart LR
  User -->|Document / Query| System[NEXUS RAG AI]
  System -->|Grounded Answer / Citations| User
  System -->|Read / Write| DB[(Supabase Postgres)]
  System <-->|Vectors| Vector[(Supabase pgvector)]
  System <-->|Embeddings / Generation| Gemini[(Gemini API)]
```

### DFD Level 1
```mermaid
flowchart LR
  U[User] --> A[1.0 Authentication]
  A --> B[2.0 Document Management]
  B --> C[3.0 Parsing & Chunking]
  C --> D[4.0 Embedding & Indexing]
  U --> E[5.0 Query Processing]
  D --> F[(Supabase Postgres / pgvector)]
  E --> G[6.0 Hybrid Retrieval]
  F --> G
  G --> H[7.0 Reranking]
  H --> I[8.0 Answer Synthesis]
  I --> J[(Citation Store)]
  J --> U
```

### DFD Level 2 — Query Processing
```mermaid
flowchart TD
  Q[Input Query] --> Validate[Validate & Authenticate]
  Validate --> Embed[Generate Query Embedding]
  Embed --> VS[Vector Search]
  Validate --> KW[Keyword Term Extraction]
  KW --> LS[Lexical Search]
  VS --> Fuse[Weighted Score Fusion]
  LS --> Fuse
  Fuse --> RR[Rerank by Coverage / Proximity]
  RR --> MMR[Cross-document Diversity]
  MMR --> Context[Evidence Context Assembly]
  Context --> LLM[Gemini Grounded Generation]
  LLM --> Cite[Citation Mapping]
  Cite --> Persist[Save Message and Sources]
  Persist --> Response[API Response]
```

## 8. ER Diagram
```mermaid
erDiagram
  USERS ||--o{ DOCUMENTS : owns
  USERS ||--o{ CONVERSATIONS : creates
  USERS ||--o{ SEARCH_HISTORY : generates
  USERS ||--o{ KNOWLEDGE_ENTITIES : has
  DOCUMENTS ||--o{ DOCUMENT_CHUNKS : contains
  DOCUMENT_CHUNKS ||--o{ CHUNK_ENTITIES : linked_to
  KNOWLEDGE_ENTITIES ||--o{ CHUNK_ENTITIES : occurs_in
  CONVERSATIONS ||--o{ MESSAGES : contains
  MESSAGES ||--o{ CITATIONS : has
  DOCUMENTS ||--o{ CITATIONS : referenced_by
  USERS ||--o{ COLLECTIONS : creates
  COLLECTIONS }o--o{ DOCUMENTS : contains

  USERS { string id PK string email UK string password_hash string role }
  DOCUMENTS { string id PK string user_id FK string title string status }
  DOCUMENT_CHUNKS { string id PK string document_id FK int page_number text content }
  KNOWLEDGE_ENTITIES { string id PK string user_id FK string name string entity_type }
  CONVERSATIONS { string id PK string user_id FK string title }
  MESSAGES { string id PK string conversation_id FK string role text content }
  CITATIONS { string id PK string message_id FK string document_id FK int page_number }
```

## 9. Grounded Question Sequence Diagram
```mermaid
sequenceDiagram
  actor User
  participant SPA as React SPA
  participant API as Express API
  participant Auth as Supabase Auth Middleware
  participant RAG as RAG Service
  participant Postgres as Supabase Postgres
  participant Vector as Supabase pgvector
  participant Gemini
  User->>SPA: Submit question
  SPA->>API: POST /chat/message + Bearer token
  API->>Auth: Verify token and user
  Auth->>Postgres: Resolve application profile
  API->>RAG: executeRAG(question, userId)
  RAG->>Postgres: Load owned documents
  RAG->>Gemini: Generate query embedding
  RAG->>Vector: Dense vector search with owner filters
  RAG->>Postgres: Lexical search and chunk retrieval
  RAG->>RAG: Fusion, reranking, diversity, context assembly
  RAG->>Gemini: Synthesize using evidence only
  RAG-->>API: Answer, confidence, citations
  API->>Postgres: Persist message, citations, activity, search history
  API-->>SPA: Grounded response
  SPA-->>User: Answer with source cards
```

## 10. Upload Sequence Diagram
```mermaid
sequenceDiagram
  actor User
  participant API
  participant Parser
  participant Chunker
  participant DB as Supabase Postgres
  participant Vector as Supabase pgvector
  participant Storage as Supabase Storage
  User->>API: Upload file
  API->>Parser: Detect format and extract text/pages
  Parser-->>API: Parsed pages
  API->>Storage: Store original in private bucket
  API->>DB: Insert document metadata
  API->>Chunker: Split text with overlap
  loop Each chunk
    Chunker->>DB: Store text, metadata, and embedding
    Chunker->>Vector: Index vector in pgvector
    Chunker->>DB: Store extracted entities
  end
  API->>DB: Mark document Ready
  API-->>User: Upload and indexing result
```

## 11. Advanced RAG Design
1. **Dense Retrieval:** Gemini embeddings and cosine-similarity search in Supabase pgvector.
2. **Lexical Retrieval:** SQL token coverage, title match, and phrase boost.
3. **Hybrid Fusion:** Dense and lexical scores are combined with configurable weights.
4. **Reranking:** Exact phrase, term-position proximity, title coverage, and score boosting.
5. **Diversity:** Per-page and per-document limits reduce repetitive evidence.
6. **Grounding:** The LLM receives source-labeled context and is prohibited from unsupported facts.
7. **Citation Persistence:** Message citations retain document ID, verified page, chunk, and relevance score.
8. **Fallback:** If vector or AI services fail, Supabase Postgres lexical retrieval remains usable.

## 12. Security and Data Isolation
- All private routes verify Supabase Auth access tokens and resolve the linked profile.
- Documents, conversations, citations, analytics, and vectors are scoped to `user_id`.
- Passwords are managed by Supabase Auth; legacy bcrypt hashes are retained until first successful sign-in migration.
- Helmet, CORS allowlists, API limits, and authentication limits provide defense in depth.
- Production startup requires a strong API-side secret for encrypting integration tokens.
- Uploaded files are validated and persisted outside source code.

## 13. Database Schema
The authoritative SQL schema is `supabase/migrations/0001_initial_schema.sql`. It includes users, settings, documents, chunks, collections, conversations, messages, citations, search history, activities, notifications, study modules, research sessions, workspaces, automations, entities, entity-chunk links, and knowledge edges.

## 14. API Modules
| Module | Main Endpoints | Responsibility |
|---|---|---|
| Auth | `/api/auth/*` | Registration, login, profile and password |
| Documents | `/api/documents/*` | Upload, parse, index and retrieval |
| Chat | `/api/chat/message`, `/api/conversations/*` | Grounded RAG conversations |
| Research | `/api/research/*` | Deep research and contradiction detection |
| Study | `/api/study/*` | MCQs, flashcards and study plans |
| Analytics | `/api/dashboard/stats`, `/api/knowledge-graph` | Metrics and graph |
| Collections | `/api/collections/*` | Topic organization |
| Workspace | `/api/workspace/*` | Teams and notifications |

## 15. Testing Strategy
- **Unit:** Chunk overlap, empty-text handling, entity extraction.
- **Integration:** Upload → Supabase Storage → parse → chunk → Postgres/pgvector indexing.
- **API:** Authentication, owner isolation, invalid document, malformed request, rate limit.
- **Retrieval:** Keyword fallback, vector search, hybrid fusion, reranking and no-evidence response.
- **Security:** Cross-user document/conversation rejection and Supabase Auth token expiry/invalid-token handling.
- **Performance:** Response latency, indexing throughput, pgvector result count.
- **Resilience:** Gemini/Supabase Postgres/Storage unavailable scenarios.

Run:
```bash
npm test
npm run lint
npm run build
```

## 16. Evaluation Metrics
- Retrieval Precision@K / Recall@K.
- Mean Reciprocal Rank (MRR).
- Citation correctness and page accuracy.
- Answer groundedness rate.
- Hallucination / unsupported claim rate.
- Average retrieval and end-to-end response time.
- Indexing throughput and storage overhead.

## 17. Deployment
```bash
docker compose up -d
npm install
npm run build
npm start
```
The application exposes `/health` and `/api/health` for infrastructure monitoring. Supabase supplies Auth, Postgres/pgvector, and Storage; Express remains hosted on a Node-compatible runtime for OCR and parsing.

## 18. Limitations
- Entity extraction is deterministic rather than neural NER.
- Reranking is heuristic and can be replaced by a cross-encoder model.
- OCR quality depends on scan resolution and language configuration.
- Gemini service availability and API quota affect synthesis.

## 19. Future Scope
- Cross-encoder / ColBERT reranker service.
- Neural named-entity recognition and relation extraction.
- Cross-document and temporal knowledge graph reasoning.
- Streaming answers and incremental citations.
- PostgreSQL/pgvector query optimization and Redis caching options.
- OpenTelemetry, Prometheus, Grafana and distributed tracing.
- Kubernetes deployment and per-workspace vector collections.
- Encryption at rest, SSO, audit trails and SOC controls.
