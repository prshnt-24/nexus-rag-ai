# NEXUS RAG AI — Development Roadmap

## Phase 1 — Full Code Audit
- [x] Repository and route audit
- [x] Frontend/backend trace
- [x] Database and vector audit
- [x] Live chat-log root-cause tracing
- [ ] Complete 50-case RAG evaluation suite

## Phase 2 — Security and Authentication
- [x] bcrypt password hashing and JWT authentication
- [x] Protected API routes
- [x] Refresh-token rotation
- [x] Remove demo credential fallback
- [x] Apply workspace role enforcement
- [ ] Secret-redaction and security logging

## Phase 3 — Document Management
- [x] PDF/DOCX/TXT/MD/CSV upload
- [x] OCR for empty PDF pages
- [x] Document CRUD and status
- [x] Reprocess/retry failed documents
- [x] Upload progress UI
- [ ] Background document job queue
- [x] Rename/download/tags
- [ ] True file MIME validation and upload progress

## Phase 4 — RAG Retrieval Accuracy
- [x] Intent router
- [x] Standalone follow-up query rewriting
- [x] Greeting/general-knowledge routing
- [ ] Evidence relevance threshold
- [ ] Duplicate/similar chunk removal
- [ ] Claim-level citation validation
- [ ] Honest grounding score

## Phase 5 — ChatGPT-like Intelligence
- [x] Streaming responses
- [x] Stop response generation
- [x] Regenerate response
- [x] Markdown and GFM rendering
- [ ] Conversation summarization
- [ ] Query-sensitive structured formatting
- [ ] Direct no-retrieval general answers

## Phase 6 — Speed
- [ ] Parallel retrieval
- [x] Embedding cache
- [ ] Reranking cache
- [ ] Batched chunk embeddings
- [ ] Retrieval/generation latency metrics
- [ ] Request cancellation

## Phase 7 — Knowledge Base and Graph
- [x] Real knowledge base CRUD
- [x] Knowledge-base-specific retrieval
- [ ] Neural entity and relationship extraction
- [ ] Source-linked graph edges

## Phase 8 — Study Assistant
- [x] Document-grounded MCQs
- [x] Quiz scoring/history
- [x] Grounded flashcard save/revision attempts
- [ ] Editable study plans and progress
- [ ] Chapter summaries

## Phase 9 — Research Lab
- [ ] Multi-step research workflow
- [ ] Passage-grounded findings
- [ ] Independent contradiction detection
- [ ] External web provider integration
- [x] Markdown report export
- [ ] PDF report export

## Phase 10 — Collections and Sources
- [ ] Collection add/remove actions
- [x] Collection-specific chat
- [ ] Real source library
- [ ] Citation history and source preview

## Phase 11 — Dashboard and Analytics
- [ ] Remove fabricated metrics
- [ ] Real daily/weekly usage charts
- [ ] AI/research/study statistics

## Phase 12 — Team Workspace
- [x] Workspace creation/invitations
- [x] Invitation acceptance
- [x] Member role management
- [ ] Shared collections and knowledge bases

## Phase 13 — Integrations and Automation
- [x] Clearly unavailable provider status
- [x] GitHub OAuth implementation
- [ ] Live GitHub OAuth verification (requires credentials)
- [ ] Google Drive, Notion and OneDrive OAuth
- [x] Integration status testing
- [x] Persistent automation scheduling
- [x] Execution history
- [ ] Execution retry UI/API

## Phase 14 — Settings and Notifications
- [x] Profile/password frontend integration
- [x] Honor RAG/model settings
- [ ] Notification preferences/privacy controls
- [x] Account deletion

## Phase 15 — Frontend Polish
- [ ] Skeleton/loading states
- [ ] Mobile navigation audit
- [ ] Accessible controls
- [ ] Markdown/table/code improvements

## Phase 16 — Testing and Deployment
- [x] 50 realistic RAG routing/evaluation cases
- [ ] Browser automation test suite
- [x] Backend endpoint smoke tests
- [ ] Performance/concurrency tests
- [ ] Deployment and backup documentation
