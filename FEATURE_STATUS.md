# NEXUS RAG AI — Feature Status

Status definitions: **Working** = live data and real action; **Partial** = some real behavior but known gaps; **Frontend only** = UI works without backend persistence; **Backend only** = API exists with weak or no UI; **Broken** = observable incorrect behavior; **Not implemented** = no real implementation.

| Feature | Status | Evidence / Required Work |
|---|---|---|
| User registration/login | Working | bcrypt, JWT and MySQL-backed login/register. |
| Auto-login seeded account | Not implemented | Demo credential fallback removed; explicit registration/login is required. |
| Refresh tokens | Working | Rotating refresh tokens are hashed and stored in MySQL; logout revokes the token. |
| Workspace RBAC | Partial | Workspace invite RBAC implemented; broader member routes remain pending. |
| PDF/DOCX/TXT/MD/CSV upload | Working/partial | Real parsing; OCR and estimated DOCX page boundaries. Invalid DOCX files now fail instead of being indexed as placeholder text. Multi-file uploads preserve successful results when another file fails; expired tokens use the shared refresh flow. |
| Reprocess/retry document | Working | Authenticated document reprocess API reparses text, deletes old chunks/vectors, and reindexes the file. |
| Document download/rename | Working | Download and rename/category/tag APIs are connected to the document UI. |
| Dense vector search | Working | Gemini embeddings and Qdrant cosine search. |
| Lexical search | Working | MySQL term/title search. |
| Hybrid search | Partial | Vector and lexical scores are fused. Collection/knowledge-base lexical retrieval is now scoped before ranking; intent relevance still needs broader live evaluation. |
| Greeting routing | Working | Greetings and small talk now return direct responses before retrieval. |
| General knowledge routing | Working | Non-document questions use direct Gemini/general-answer routing. |
| Follow-up query rewriting | Partial | Recent context resolves follow-ups; LLM-assisted standalone rewriting remains. |
| Citation validation | Broken/partial | Retrieval citations are not checked against individual claims. |
| Grounding score | Misleading | Highest retrieval score is displayed as answer grounding. |
| Streaming | Working | SSE chat endpoint streams answer deltas and persists the final response. |
| Stop/regenerate | Partial | Stop/cancel is wired in the chat UI; regenerate needs a dedicated retry action. |
| Chat persistence | Working | Conversations and messages persist in MySQL. |
| Rename/delete/search conversation | Working | Conversation search, rename, and delete actions use real APIs. |
| Dashboard real counts | Partial | Core counts are live; several historical/chart metrics remain incomplete. |
| Knowledge graph | Partial | Real categories/entities; regex extraction and synthetic edge labels. |
| Study MCQs | Partial | Gemini-backed generation; not fully document-grounded or quiz-history complete. |
| Flashcards/study plans | Partial | Backend generation exists; editing/learning/progress behavior is incomplete. |
| Research lab | Partial | Gemini/MySQL session persistence; no independent provider evidence workflow. |
| Contradiction detection | Partial | Cached/session-based, not independent passage comparison. |
| Collections | Partial | Create/list/add/remove APIs exist; collection search/filter UI remains. |
| Sources/Citations | Frontend only/partial | Static source cards exist rather than full citation library. |
| Team invitations | Backend-only/partial | Invite endpoint exists but acceptance and frontend workflow are incomplete. |
| Team invitations | Working/partial | Pending invitation tokens, acceptance validation, role updates and member removal are implemented. |
| Automations | Working/partial | Create/edit/delete/run APIs and a database-backed minute scheduler are implemented; execution history persists. |
| GitHub integration | Implemented / live verification blocked | OAuth authorize/callback, encrypted token storage, disconnect and live API test are implemented. It remains disconnected until GitHub OAuth credentials are added. |
| Other integrations | Not live / clearly unavailable | Google Drive, Notion and OneDrive require separate OAuth credentials and provider-specific consent flows. |
| Notifications | Working | Persistent notification list and mark-read action. |
| Model settings | Partial | Persisted fields do not fully control chat retrieval/model behavior. |
| Profile/password settings | Partial | Backend exists; frontend profile save is not fully wired. |
| Global search | Frontend only | Loaded metadata/conversation search, not full chunk search. |
| Upgrade/billing | Frontend only | No payment/subscription implementation. |

## Automated Validation — 2026-12-01
- Unit and regression tests: **80 passing**
- TypeScript lint: **passing**
- Production build: **passing**
- Live MySQL, Qdrant, Gemini, and browser upload/retrieval were **not exercised in this validation pass**; automated tests do not cover the full external-service workflow.
