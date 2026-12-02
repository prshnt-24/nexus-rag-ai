# NEXUS RAG AI — System Architecture

## Runtime Stack
- React 19 + TypeScript + Vite frontend
- Supabase Edge Function as the production REST API
- Express REST API retained for local development and legacy data migration
- Supabase Auth for password authentication and session tokens
- Supabase Postgres for application records and lexical retrieval
- Supabase pgvector for cosine-similarity search
- Supabase private Storage for original documents
- Google Gemini for embeddings and text generation
- Browser-side PDF/DOCX/text parsing and OCR for uploads
- Supabase-supported scheduled invocation for recurring automations

## Request Flow
```mermaid
flowchart LR
  User --> UI[React Chat UI]
  UI --> API[Supabase Edge Function]
  API --> Auth[Supabase Auth Token Verification]
  Auth --> Profile[Supabase User Profile]
  Profile --> Intent[Intent & Context Router]
  Intent -->|Greeting / General| LLM[Fast Direct Answer]
  Intent -->|Document RAG| Rewrite[Standalone Query Rewrite]
  Rewrite --> Search[Hybrid Retrieval]
  Search --> Postgres[(Owned Chunk Data)]
  Search --> Vectors[(Supabase pgvector)]
  Postgres --> Rerank[Rerank + Deduplicate]
  Vectors --> Rerank
  Rerank --> Evidence[Evidence Validation]
  Evidence --> LLM
  LLM --> Citations[Citation Validation]
  Citations --> Postgres
  Citations --> UI
```

## Document Pipeline
```mermaid
flowchart TD
  Upload --> Validate[Format / Size Validation]
  Validate --> Parse[Browser PDF / DOCX / TXT / MD / CSV Parser]
  Parse --> OCR[Browser OCR for Scanned Pages]
  OCR --> Edge[Supabase Edge Function]
  Edge --> Chunk[Intelligent Chunking]
  Chunk --> Embed[Gemini Embeddings]
  Embed --> SQL[(Supabase Postgres + pgvector)]
  Upload --> Storage[(Private Supabase Storage)]
  Chunk --> Entity[Entity Extraction]
  Entity --> Graph[(Knowledge Graph Tables)]
```

## Security Boundaries
- Supabase Auth verifies bearer tokens; the API maps auth UUIDs to application profiles.
- Resource queries remain scoped by application `user_id`.
- Vector search is restricted to document IDs authorized by the caller.
- The service-role key and database password stay server-side; the Edge Function uses
  the service-role key for scoped database operations.
- Original documents are stored in a private bucket and accessed through short-lived
  signed URLs or upload paths.
- The browser extracts text and performs OCR before the Edge Function indexes it.

## Deployment Boundary
Supabase hosts Auth, Postgres/pgvector, private Storage, and all production API
endpoints. Vercel serves only the static frontend. The Express server and in-process
scheduler are local-development compatibility tools and are not part of production.
Recurring automations require a separately configured Supabase-supported scheduled
invocation of the protected Edge API route.
