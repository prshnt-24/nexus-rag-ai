# NEXUS RAG AI — Major Project Technical Documentation

## 1. Abstract
NEXUS RAG AI is a secure, modular, multi-user Retrieval-Augmented Generation platform for indexing heterogeneous documents and producing evidence-grounded answers. The system combines dense vector retrieval (Qdrant), lexical retrieval (MySQL), deterministic reranking, source citations, OCR, document parsing, conversations, knowledge graphs, research workflows, and role-based access.

## 2. Problem Statement
Enterprise and academic users need accurate answers across large document collections while maintaining document provenance and preventing cross-user data access. Pure generative models may hallucinate and expose no source location. NEXUS separates retrieval, reranking, evidence selection, synthesis, and citation storage.

## 3. Objectives
- Hybrid dense and lexical retrieval.
- Passage-level reranking and maximal marginal diversity.
- Page/section verifiable citations.
- Multi-user JWT authentication and owner-scoped SQL/Qdrant access.
- OCR for scanned PDFs and multi-format document ingestion.
- Knowledge graph construction and visualization.
- Persistent conversations, audit activity, search history, and research outputs.
- Production-oriented configuration, testing, logging, and deployment.

## 4. Technology Stack
| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19, TypeScript, Vite | Interactive SPA and responsive dashboards |
| Backend | Node.js, Express, tsx/esbuild | REST API and unified server |
| Primary Database | MySQL 8 / MariaDB | Users, documents, chunks, citations, conversations, audit data |
| Vector Database | Qdrant | Semantic similarity search |
| AI | Google Gemini | Embeddings and grounded answer synthesis |
| PDF/OCR | PDF parser, Tesseract | Text extraction and scanned-document processing |
| Security | JWT, bcryptjs, Helmet, CORS, rate limiting | Authentication and API protection |
| Deployment | Docker Compose | Database and vector-service orchestration |

## 5. System Architecture
```mermaid
flowchart LR
  U[User / Browser] --> FE[React SPA]
  FE -->|HTTPS / JWT| GW[Express API Gateway]
  GW --> AUTH[JWT Authentication & RBAC]
  GW --> UP[Upload & Parser Service]
  GW --> RAG[RAG Orchestrator]
  UP --> OCR[OCR & Document Parser]
  OCR --> CHUNK[Semantic Chunking]
  CHUNK --> EMB[Embedding Service]
  EMB --> MYSQL[(MySQL)]
  EMB --> QD[(Qdrant)]
  RAG --> HYB[Hybrid Retriever]
  HYB --> MYSQL
  HYB --> QD
  HYB --> RR[Reranker & MMR]
  RR --> CTX[Evidence Context Assembly]
  CTX --> LLM[Gemini Synthesis]
  LLM --> CIT[Citation & Answer Persistence]
  CIT --> MYSQL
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
  System -->|Read / Write| DB[(MySQL)]
  System <-->|Vectors| Qdrant[(Qdrant)]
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
  D --> F[(MySQL / Qdrant)]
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
  participant Auth as JWT Middleware
  participant RAG as RAG Service
  participant MySQL
  participant Qdrant
  participant Gemini
  User->>SPA: Submit question
  SPA->>API: POST /chat/message + Bearer token
  API->>Auth: Verify token and user
  Auth->>MySQL: Resolve user
  API->>RAG: executeRAG(question, userId)
  RAG->>MySQL: Load owned documents
  RAG->>Gemini: Generate query embedding
  RAG->>Qdrant: Dense vector search with owner filters
  RAG->>MySQL: Lexical search and chunk retrieval
  RAG->>RAG: Fusion, reranking, diversity, context assembly
  RAG->>Gemini: Synthesize using evidence only
  RAG-->>API: Answer, confidence, citations
  API->>MySQL: Persist message, citations, activity, search history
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
  participant DB as MySQL
  participant Vector as Qdrant
  User->>API: Upload file
  API->>Parser: Detect format and extract text/pages
  Parser-->>API: Parsed pages
  API->>DB: Insert document record
  API->>Chunker: Split text with overlap
  loop Each chunk
    Chunker->>DB: Store text and metadata
    Chunker->>Vector: Store embedding and payload
    Chunker->>DB: Store extracted entities
  end
  API->>DB: Mark document Ready
  API-->>User: Upload and indexing result
```

## 11. Advanced RAG Design
1. **Dense Retrieval:** Gemini embeddings and cosine-similarity search in Qdrant.
2. **Lexical Retrieval:** SQL token coverage, title match, and phrase boost.
3. **Hybrid Fusion:** Dense and lexical scores are combined with configurable weights.
4. **Reranking:** Exact phrase, term-position proximity, title coverage, and score boosting.
5. **Diversity:** Per-page and per-document limits reduce repetitive evidence.
6. **Grounding:** The LLM receives source-labeled context and is prohibited from unsupported facts.
7. **Citation Persistence:** Message citations retain document ID, verified page, chunk, and relevance score.
8. **Fallback:** If vector or AI services fail, MySQL lexical retrieval remains usable.

## 12. Security and Data Isolation
- All private routes require a signed JWT.
- JWT user identity is verified against MySQL on every request.
- Documents, conversations, citations, analytics, and vectors are scoped to `user_id`.
- Passwords use bcrypt hashes.
- Helmet, CORS allowlists, API limits, and authentication limits provide defense in depth.
- Production startup rejects weak JWT secrets.
- Uploaded files are validated and persisted outside source code.

## 13. Database Schema
The authoritative SQL schema is `database/schema.sql`. It includes users, settings, documents, chunks, collections, conversations, messages, citations, search history, activities, notifications, study modules, research sessions, workspaces, automations, entities, entity-chunk links, and knowledge edges.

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
- **Integration:** Upload → parse → chunk → MySQL/Qdrant indexing.
- **API:** Authentication, owner isolation, invalid document, malformed request, rate limit.
- **Retrieval:** Keyword fallback, vector search, hybrid fusion, reranking and no-evidence response.
- **Security:** Cross-user document/conversation rejection and JWT expiry/invalid token.
- **Performance:** Response latency, indexing throughput, Qdrant result count.
- **Resilience:** Gemini/Qdrant/MySQL unavailable scenarios.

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
The application exposes `/health` and `/api/health` for infrastructure monitoring.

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
- PostgreSQL/pgvector or Redis caching options.
- OpenTelemetry, Prometheus, Grafana and distributed tracing.
- Kubernetes deployment and per-workspace vector collections.
- Encryption at rest, SSO, audit trails and SOC controls.
