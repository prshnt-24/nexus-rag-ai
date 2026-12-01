# NEXUS RAG AI — Final Testing and Bug Fix Report

**Audit date:** 2026-11-29  
**Overall status:** PARTIAL — core local workflows work; Gemini-backed generation and the chat citation panel are not fully verified.

## Scope and evidence

The audit exercised the existing React/Express application, MySQL, Qdrant, and the provided Unit-04-Clustering.pdf. It used isolated example.invalid QA accounts and deleted them after each run. No API keys or private account data are included here.

Evidence comes from live HTTP/SSE requests, a real Chrome session, persisted database reads, the provided PDF’s extracted pages, and the repository test/build commands. A feature is marked PASS only where the action and its result were observed.

## Feature inventory and status

| Feature | Status | Actual test result |
|---|---|---|
| Registration | PASS | UI and API registration created isolated users and tokens. |
| Duplicate registration validation | PASS | Duplicate email returned HTTP 409. |
| Login and invalid password | PASS | Successful login worked; invalid password returned HTTP 401. |
| Protected routes and user scoping | PASS | Unauthenticated document request returned HTTP 401; a second user could not access another user’s document (HTTP 404 in the live ownership check). |
| Refresh and logout | PARTIAL | Refresh rotation, reuse rejection, and server logout passed. Browser logout returned to Sign In and cleared both local tokens. The short-lived access JWT is not revoked server-side until expiry. |
| Profile and password update | PASS | Profile name read back from MySQL; old password then returned 401 and new password logged in successfully. |
| Account deletion | PASS | Test PDF file was removed, user’s prior token was rejected with HTTP 401, and Qdrant deletion was invoked for owned document IDs. |
| Dashboard and statistics | PASS | Dashboard, graph, document, collection, citation, activity, and analytics endpoints returned successful responses for isolated users; authenticated dashboard rendered in Chrome. |
| PDF upload and processing | PARTIAL | Unit-04-Clustering.pdf uploaded in UI and API; MySQL reported Ready, 13 pages, and 29 chunks. Lexical retrieval worked. New Gemini embeddings could not be generated, so this upload did not get a live embedding refresh. |
| Multiple uploads | PASS | Two uploads of the same real PDF both returned HTTP 201 in the live API test. |
| File validation | PASS | Plain text sent with a .pdf name was rejected with HTTP 422 by signature validation. |
| DOCX, CSV, Markdown, and OCR uploads | NOT TESTED | Routes/parser exist; this audit did not exercise these formats or a scanned PDF. |
| Document list, detail, preview, download | PASS | List/detail/download requests succeeded; uploaded document displayed in the UI. |
| Document rename and reprocess | PASS | Both live API operations returned success in the earlier integration run. |
| Document deletion | PASS | Document row/list entry and uploaded file were removed; vector deletion was invoked. |
| Document search/filter | PARTIAL | Controls/routes exist; a complete populated search/filter result comparison was not run. |
| AI chat streaming | PASS | SSE returned answer deltas and a completion event; browser displayed a streamed answer. |
| PDF question answering and citations | PASS (API) / PARTIAL (UI) | Direct stream responses cited the correct Unit-04-Clustering.pdf pages. In the browser run, the selected document ID was sent, but the Sources and page references panel did not render; the UI citation path needs one more check against the normal single-origin app process. |
| Greeting and small talk | PASS | “Hi” returned a direct greeting with no citations (about 62 ms in the final run). |
| Conversation follow-up | PASS | The prior-answer second-point prompt returned the immediately previous answer’s second bullet after the history-order fix (about 113 ms). |
| Conversation history and refresh persistence | PASS (API) | Conversation message endpoint returned 20 messages for the 10-turn test; citations were returned in stream results. A full browser refresh-and-reopen comparison was not run. |
| New chat, rename, and delete | PASS | Conversation create/list/messages worked; rename persisted; delete returned success and later message lookup returned HTTP 404. |
| Document selection | PASS | Browser select control chose Unit-04-Clustering.pdf and the captured chat request included a document ID. |
| Related questions | PASS | Stream returned three suggested follow-ups and the browser displayed the related-question controls. |
| Copy and regenerate answer | PARTIAL | Both controls rendered in Chrome; their click-and-clipboard/retry behavior was not exercised. |
| Collections and document membership | PASS | Create/list/add/remove were exercised against a populated test account. |
| Knowledge bases and document membership | PASS | Create/list/add/remove/delete worked through the API; the knowledge-base document list is owner-scoped and chat accepts the selected knowledge base. |
| Citations and source listing | PASS (API) | Cited response metadata contained file name and page number; citations endpoints returned successfully. Browser source-card rendering remains PARTIAL as noted above. |
| Study attempt history | PASS | Invalid attempt type returned HTTP 400; valid attempt save returned HTTP 201 and score/items read back from history. |
| MCQ, flashcard, study-plan generation | BLOCKED | These require Gemini text generation, which returned a provider 503 during the audit. |
| Chapter summary and research synthesis | BLOCKED | The routes are present, but live generation depends on the unavailable Gemini service. |
| Contradiction detection | PARTIAL | Route responded in the endpoint sweep; a useful live synthesis result could not be verified with Gemini unavailable. |
| Workspace creation, invite, accept, roles, removal | PASS | Two isolated accounts completed invite acceptance; member visibility, role update persistence, and removal were verified. External email delivery is not configured. |
| Automation create/update/run/history/delete | PASS | Database-backed task and execution history round-trip passed; run completed and task was deleted. |
| Notifications | PARTIAL | List and preference persistence passed; mark-read behavior was not exercised end-to-end. |
| Model and notification settings | PASS | Model settings and notification preference values persisted after readback. |
| GitHub and other integrations | BLOCKED | Integration listing/API routes exist. Live OAuth and external providers need provider credentials/configuration. |
| Global search modal and CSV export | NOT TESTED | Controls/export implementation exist; a complete query/export workflow was not run. |
| Responsive layout | PASS | Chrome at 390 px reported no horizontal overflow; desktop view rendered. |
| Billing/upgrade | NOT IMPLEMENTED | Upgrade presentation exists without a subscription/payment backend. |

## Unit-04-Clustering.pdf RAG sequence

All prompts were sent in order through the live streaming endpoint with the PDF selected. Times below are measured wall-clock response times from the final run; external provider availability can change them.

| Prompt | Result | Citation(s) | Time |
|---|---|---|---:|
| Explain Agglomerative Clustering. | PASS — bottom-up HAC explanation; progressively merges nearest clusters. | Page 9 | 0.77 s |
| Explain Divisive Clustering. | PASS — top-down explanation; recursively splits the full cluster. | Page 12 | 0.94 s |
| Give exactly 6 differences between both. | PASS — exactly 6 comparison rows; approach, complexity, outliers, interpretability, implementation, and final formation. | Page 11 | 2.32 s |
| Explain both workflows. | PASS — separate Agglomerative and Divisive steps. | Page 10 | 1.83 s |
| What is a dendrogram? | PASS — tree-like diagram showing cluster merges and similarity. | Page 8 | 1.58 s |
| Give advantages and limitations. | PARTIAL — the PDF passages retrieved did not support clear advantages or limitations; response said so and returned no unsupported citation. | None | 0.99 s |
| Explain the previous answer’s second point. | PASS — correctly expanded the preceding limitations point. | None; it referred to the previous response | 0.11 s |
| Give a short summary. | PARTIAL — returned 8 extractive, page-cited points across pages 1, 4, 5, 7, 9, 10, 12, and 13. It covers clustering, medoids, hierarchical methods, Divisive, and DBSCAN, but some PDF-extracted wording is awkward and K-Means is not named directly. | Pages 1, 4, 5, 7, 9, 10, 12, 13 | 1.00 s |
| What is the capital of Japan? | BLOCKED — returned the explicit AI-service-unavailable message with no fabricated citation. Gemini returned provider 503. | None | 4.62 s |
| Hi | PASS — direct greeting, no document citation. | None | 0.06 s |

## Bugs found and fixes

| Bug | Root cause | Fix | Retest |
|---|---|---|---|
| Logout control only displayed a placeholder alert | Navbar did not call logout or reset the app authentication state. | Added the logout API call, local token clearing, and return to the sign-in screen. | Chrome clicked Log Out; sign-in screen appeared and both local tokens were cleared. |
| Follow-up “second point” could select an older turn | Messages used random IDs as a tie-breaker while created_at had one-second precision; rapid turns could be read out of order. | Added monotonic messages.sequence_id in schema and a safe additive migration; chat history, list preview, and UI message queries now use it. | Live 10-turn PDF sequence returned the latest previous answer’s second point; chat history remained ordered. |
| Short summary selected isolated/irrelevant passages | Summary ranking rewarded noisy term frequency and could return only a dendrogram snippet or front matter. | Added title-topic filtering, boilerplate/table/example rejection, page-balanced selection, and source citations for each selected passage. | Live PDF summary now returns 8 distinct cited passages across pages 1–13; it remains PARTIAL due to source extraction phrasing. |
| Account deletion left uploaded files and vectors outside MySQL | Account deletion relied on MySQL cascades but did not clean filesystem or Qdrant data. | Account deletion now loads owned document IDs, removes files only when their resolved paths are inside the uploads directory, then requests Qdrant deletion. | Uploaded PDF file was removed; account-delete returned HTTP 200 and the old access token returned HTTP 401. |
| Knowledge-base documents could not be listed/scoped reliably | Membership view lacked an owner-scoped document-list operation and chat handoff. | Added the knowledge-base document list/membership API and connected the view and chat scope. | Create/add/list/remove/delete and chat selection passed with an isolated account. |
| Fake PDF content could pass extension/MIME checks | Upload validation did not verify the file signature. | Added content signature validation before saving/indexing. | Plain text named fake.pdf returned HTTP 422. |

## Commands and runtime checks

- Unit tests: 77 passed, 0 failed.
- TypeScript check: passed.
- Production build: passed.
- MySQL: connected; schema applied; the message-order migration applied successfully.
- Qdrant: reachable; existing vectors loaded. Gemini embedding calls failed, and new document chunks were retained in MySQL for lexical retrieval.
- API health: server, MySQL, and Qdrant reported healthy. Gemini was configured, but this is a configuration check and did not mean live generation was reachable.
- Chrome console/runtime exceptions: none captured on the port-3000 UI workflow.
- Browser API failures: none captured on the port-3000 UI workflow.
- UI registration, PDF upload, document selection, streamed chat answer, and logout were exercised in Chrome.
- The separate QA server on port 3002 was rejected by the configured CORS origin allowlist when a browser page tried cross-origin requests. The normal app/UI workflow was therefore exercised on port 3000; this test-only origin rejection is recorded rather than changing the app allowlist.

## Files changed during this QA work

- database/schema.sql
- server/config/db.ts
- server/controllers/authController.ts
- server/controllers/chatController.ts
- server/controllers/collectionController.ts
- server/controllers/documentController.ts
- server/middleware/upload.ts
- server/routes/api.ts
- server/services/geminiService.ts
- server/services/intentService.ts
- server/services/ragService.ts
- src/App.tsx
- src/components/Navbar.tsx
- src/components/views/AIChatView.tsx
- src/components/views/KnowledgeBaseView.tsx
- src/services/api.ts
- tests/intent.test.ts
- tests/rag.test.ts
- DEVELOPMENT_ROADMAP.md
- README.md
- .env.example

## Remaining limitations

1. Gemini text generation and embeddings returned provider 503 responses. General-knowledge answers, study generation, chapter summaries, and research synthesis remain blocked until provider access is restored.
2. The API returns citations for the tested PDF questions, but the source-card panel did not appear in the browser test. Verify that UI rendering against the app’s normal single-origin process before claiming end-to-end citation display PASS.
3. The PDF extractive summary is improved and cited, but some source text has extraction artifacts and the short summary does not name every algorithm.
4. DOCX/CSV/Markdown, scanned-PDF OCR, 50 MB upload boundary, complete UI search/filter, clipboard/regenerate clicks, notification mark-read, and CSV export were not fully tested.
5. External integration credentials/email delivery are unavailable. Billing backend is not implemented.
6. Production build emits a Vite configuration warning for __dirname and a large JavaScript chunk warning (>500 kB). Build completed successfully.

## Final readiness

**PARTIAL — suitable for demonstrating authentication, document lifecycle, database persistence, workspace/automation flows, and source-grounded fallback chat. It is not fully ready for a complete AI demonstration while Gemini is unreachable, and the React citation panel still needs verification.**

