# NEXUS RAG AI — System Architecture

## Runtime Stack
- React 19 + TypeScript + Vite frontend
- Express REST API and unified development server
- Supabase Auth for password authentication and session tokens
- Supabase Postgres for application records and lexical retrieval
- Supabase pgvector for cosine-similarity search
- Supabase private Storage for original documents
- Google Gemini for embeddings and text generation
- Tesseract for OCR fallback
- Node.js runtime for parsing, OCR, and scheduled automation

## Request Flow
```mermaid
flowchart LR
  User --> UI[React Chat UI]
  UI --> API[Express API]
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
  Validate --> Parse[PDF / DOCX / TXT / MD / CSV Parser]
  Parse --> OCR[OCR Empty Scanned Pages]
  OCR --> Chunk[Intelligent Chunking]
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
- The service-role key and database password stay server-side.
- Original documents are stored in a private bucket and served through short-lived signed URLs.
- Parsing and OCR run only in the Node API runtime, not in the browser.

## Deployment Boundary
Supabase hosts Auth, Postgres/pgvector, and Storage. The existing Express API still
needs a Node-compatible host for OCR, document parsing, and scheduled automation;
the static Vercel frontend cannot replace that API runtime.
