# NEXUS RAG AI — Bug Report

## P0 — Chat Retrieval and Grounding

### BUG-001: Greetings trigger document retrieval
- **Observed:** `Hello`/`hi` returned clustering passages and confidence.
- **Root cause:** `executeRAG` had no intent router. A failed keyword/vector search could enter fallback chunk selection.
- **Fix required:** Detect greeting/small talk/general knowledge/document intent before retrieval; greeting path must use no document retrieval.
- **Status:** Fixed for greetings/small talk. Query routing implemented for general knowledge, research and study intents.

### BUG-002: Irrelevant clustering contamination
- **Observed:** Questions about DBSCAN or hierarchical clustering could include K-Means, K-Medoids or unrelated density passages.
- **Root cause:** Independent keyword matching and weak reranking do not enforce topical identity.
- **Fix required:** Query rewriting, concept identity filtering, stricter thresholds and evidence coverage validation.
- **Status:** Open.

### BUG-003: Five-point comparisons duplicate passages
- **Observed:** Agglomerative and Divisive sections repeat passages and may include DBSCAN.
- **Root cause:** Formatting validator checks headings/count but not method-specific evidence or semantic duplicates.
- **Fix required:** Separate concept-specific candidate pools and semantic anti-repetition.
- **Status:** Partially fixed.

### BUG-004: Follow-up questions use literal raw text
- **Observed:** `How does it work?` could retrieve K-Means because pronouns were not resolved for retrieval.
- **Root cause:** Conversation context was sent only to generation, not query rewriting.
- **Fix required:** Standalone query rewrite from recent turns before embedding/search.
- **Status:** Improved; standalone topic resolution is implemented, with stronger LLM-assisted context rewriting pending.

### BUG-005: Misleading grounding percentage
- **Observed:** UI can display retrieval similarity as answer grounding.
- **Root cause:** Confidence equals top retrieved chunk score.
- **Fix required:** Claim/evidence entailment or clear evidence coverage score; hide percentage until validated.
- **Status:** Improved; confidence now uses used-citation evidence coverage instead of only the highest retrieval score.

### BUG-006: Citations can be irrelevant
- **Observed:** Up to six chunks can be returned even if only one supports the answer.
- **Root cause:** No claim-to-citation validation and no evidence usage filtering.
- **Fix required:** Validate citations sentence-wise and omit unsupported sources.
- **Status:** Improved; citations not referenced by the answer markers are filtered before persistence/UI.

### BUG-007: Slow fallback and generation
- **Observed:** Chat can take over ten seconds.
- **Root cause:** Sequential 10-second embedding/generation calls, no embedding cache and full history prompts.
- **Fix required:** Intent routing before embedding, parallel retrieval, cache and bounded history.
- **Status:** Open.

## P1 — Security and Data Isolation
- Demo credential fallback removed.
- Profile role changes cannot change account privilege through profile update.
- Refresh-token rotation and logout revocation implemented.
- Integration OAuth secrets require live provider setup; raw credentials are not returned.

## P1 — Document Processing
- DOCX page numbers are approximations.
- OCR failures are not retried asynchronously.
- Upload progress UI and server-side type/size validation are implemented.
- Reprocess and retry APIs are implemented.

## P1 — Feature Completeness
- Sources/Citations page contains frontend-only/demo records.
- Integrations use in-memory provider states.
- Automation run does not execute real actions.
- Team invitation acceptance and member management are incomplete.
- Collection add/remove/frontend chat actions are incomplete.
- Dashboard quality metrics remain partially fabricated.

## P2 — UX
- Raw fallback should never become a default final experience.
- Streaming, stop and regenerate need implementation.
- Markdown and table rendering require output validation.
- Mobile and loading states require a full interaction audit.
