# NEXUS RAG AI — System Architecture

## Runtime Stack
- React 19 + TypeScript + Vite frontend
- Express REST API and unified development server
- MySQL 8/MariaDB for durable application data
- Qdrant local/vector service for semantic retrieval
- Google Gemini for embeddings and text generation
- Tesseract for OCR fallback
- JWT/bcrypt authentication

## Request Flow
```mermaid
flowchart LR
  User --> UI[React Chat UI]
  UI --> API[Express API]
  API --> Auth[JWT + User Lookup]
  Auth --> Intent[Intent & Context Router]
  Intent -->|Greeting / General| LLM[Fast Direct Answer]
  Intent -->|Document RAG| Rewrite[Standalone Query Rewrite]
  Rewrite --> Search[Hybrid Retrieval]
  Search --> MySQL[(Owned Chunk Data)]
  Search --> Qdrant[(Owned Vector Results)]
  MySQL --> Rerank[Rerank + Deduplicate]
  Qdrant --> Rerank
  Rerank --> Evidence[Evidence Validation]
  Evidence --> LLM
  LLM --> Citations[Citation Validation]
  Citations --> MySQL
  Citations --> UI
```

## Document Pipeline
```mermaid
flowchart TD
  Upload --> Validate[Format / Size Validation]
  Validate --> Parse[PDF / DOCX / TXT / MD / CSV Parser]
  Parse --> OCR[OCR Empty Scanned Pages]
  OCR --> Chunk[Intelligent Chunking]
  Chunk --> Embed[Gemini Embeddings]
  Embed --> SQL[(MySQL Chunks)]
  Embed --> Vector[(Qdrant Payloads)]
  Chunk --> Entity[Entity Extraction]
  Entity --> Graph[(Knowledge Graph Tables)]
```

## Chat Pipeline Requirements
1. Classify greeting, general knowledge, document question, research, study or follow-up.
2. Resolve recent conversation references into a standalone retrieval query.
3. Select only necessary document sources and collection/document filters.
4. Retrieve dense and lexical candidates in parallel.
5. Filter by threshold and topical identity.
6. Deduplicate exact and near-identical passages.
7. Rerank and select a bounded evidence set.
8. Generate a direct, structured answer only from validated evidence.
9. Verify each citation supports the claim it labels.
10. Persist only validated sources and real timing metrics.

## Security Boundaries
- Every private route uses JWT verification and database user lookup.
- Resource queries must include `user_id` or ownership joins.
- Qdrant searches must include allowed document IDs and document filters.
- Secrets remain server-side and are never returned to frontend clients.
- Upload file paths and MIME/type validation must prevent unsafe storage/execution.

## Known Architecture Gaps
- Intent routing is not yet implemented as a standalone service.
- No refresh-token subsystem.
- No real background job queue/scheduler.
- No claim-level citation verifier.
- Knowledge graph relationships are mostly category/entity associations rather than extracted semantic relations.
- Dashboard and settings contain some static or partially implemented values.
