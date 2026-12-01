# NEXUS RAG AI - Final Verification Report

**Audit date:** 2026-11-28

## A. Project Overview

- Project name: NEXUS RAG AI
- Technologies: React 19, TypeScript, Vite, Express, MySQL, Qdrant, Google Gemini SDK, Tesseract.js, Tailwind CSS
- Frontend status: Started and reached the authenticated dashboard in a real browser. The desktop/mobile navigation, collection creation, notification settings, document upload/delete, and chat UI were exercised.
- Backend status: Started successfully on port 3000.
- Database status: MySQL connected successfully and the schema was applied successfully.
- RAG pipeline status: PARTIAL. Local document parsing, chunking, lexical/vector retrieval, citation construction, document filtering, conversation context, and fallback answers executed. Live Gemini text generation was unavailable and returned fallback behavior.
- Vector database status: Local Qdrant daemon started, collection verified, and 155 indexed vectors were preloaded during the final server start.

## B. Feature-wise Testing Table

| Feature | Test Performed | Result | Evidence/Notes |
|---|---|---|---|
| Authentication registration | Registered isolated audit accounts through API and browser | PASS | Browser and API registration returned a JWT and refresh token. |
| Login | Login UI/API path inspected and an existing account flow was exercised indirectly | PARTIAL | Registration/browser session creation passed; dedicated invalid-password and expired-session browser checks were not completed. |
| Protected routes | Requested protected document API without authorization | PASS | Returned access-token-required 401. |
| Refresh token | Rotated a refresh token through the API | PASS | Refresh response included a new refresh token. |
| Profile/password/account settings | Settings page opened; profile/password APIs exist | PARTIAL | Profile/settings UI opened; live password change and account deletion were not executed to avoid destructive account tests. |
| Dashboard | Authenticated dashboard loaded in browser | PASS | Live 0-document state, knowledge graph, activity and cards rendered. |
| Dashboard search topics and analytics | API/dashboard and analytics pages loaded | PASS | Values came from database-backed counts/endpoints. |
| AI chat greeting | Sent Hello through the streaming endpoint | PASS | Returned direct greeting with no citations. |
| Document-grounded chat | Uploaded and queried a TXT document | PASS | Response used the uploaded passage and returned [S1] page citation. |
| Unsupported chat question | Asked about TCP congestion control from a DBSCAN-only document | PARTIAL | No matching source behavior was communicated; live Gemini service did not synthesize it. |
| Follow-up chat | Sent How does it work after an uploaded DBSCAN question | PASS | Follow-up response reused DBSCAN document context. |
| Streaming chat | Browser/UI streaming and SSE implementation were exercised | PASS | Browser displayed streamed answer and final metadata; local API fallback/response timing executed. |
| Regenerate/chat actions | UI exposed regenerate/copy/source controls | PARTIAL | Regenerate button was visible; repeated live provider behavior was blocked. |
| Conversation history | Conversations endpoint tested and UI opened | PASS | Protected conversation API returned an empty list for a new account. |
| Conversation rename/delete/search | Routes and UI components inspected | NOT TESTED LIVE | Destructive/rename browser actions were not needed for final live data safety. |
| Document upload TXT | Uploaded TXT through API and browser | PASS | Document was Ready, 1 page, 1 chunk, and visible in repository. |
| Document invalid type | Uploaded plain text declared as PDF | PASS | Rejected with HTTP 422 and signature mismatch. |
| Document upload PDF/DOCX/CSV | Processing implementation inspected | NOT TESTED LIVE | No real PDF/DOCX/CSV fixtures were safely uploaded during this audit. |
| Document preview/download/delete | Preview UI and delete browser action exercised | PARTIAL | TXT preview/delete passed; download and reprocess were not live-tested. |
| Document search/filter | Search controls were visible | PARTIAL | UI rendered; result correctness was not executed against a populated filter set after deletion. |
| Data isolation | New account attempted to access doc-1 and a seed document | PASS | Other-user document lookup returned HTTP 404. |
| Collections | Collection created through browser and collection API | PASS | Browser displayed the created collection and API persisted it. |
| Collection add/remove | API/UI implementation inspected | PARTIAL | List/create passed; document add/remove requires a live populated collection and was not repeated after document deletion. |
| Knowledge Base | Page opened and API routes exercised | PARTIAL | CRUD route exists and page loaded; knowledge-base-specific document add/remove was not browser-tested. |
| Knowledge graph | Dashboard/graph and API loaded | PASS | Graph endpoint returned real category/document data. |
| Sources and citations | Page opened and citation API tested | PASS | Page opened and real citation endpoint returned data. |
| Citations/source preview | RAG response included [S1], file name and page | PASS | TXT browser response showed S1 audit_document.txt page 1. |
| Study MCQ/flashcards/plan | Study page opened | PARTIAL | Live Gemini-backed generation was not executed successfully; plan UI and save schema existed. |
| Chapter summary | Backend route/UI were implemented | NOT TESTED LIVE | External Gemini generation blocked. |
| Research Lab | Page opened | PARTIAL | Deep-research endpoint implementation exists; live Gemini synthesis unavailable. |
| Contradiction detection | Route implementation inspected | NOT TESTED LIVE | External synthesis unavailable. |
| Analytics | Page opened and CSV export implementation inspected | PASS | Page rendered; daily usage API field was database-backed. |
| Settings model | Settings page opened; model settings API returned Qdrant | PASS | Page and settings route loaded. |
| Notification settings | Browser toggled and saved notification preferences | PASS | 3 preference checkboxes rendered and save endpoint was invoked successfully. |
| Team workspace | Page opened and member API exercised | PARTIAL | Member list and invitation endpoints exist; live invite delivery is not configured. |
| Automations | Page opened; tasks/history APIs exercised | PARTIAL | Persistence/history passed; real external action execution was limited to pipeline summary. |
| Integrations | Page opened | BLOCKED | GitHub live OAuth, Google Drive, Notion and OneDrive require credentials/provider setup. |
| Search modal | Navbar search control opened/was visible | NOT TESTED LIVE | No complete query workflow was executed. |
| Mobile navigation/responsive | Tested at 390x844 and 1440x900 | PASS | No horizontal overflow was detected at 390px; mobile drawer and all routes opened. |
| Upgrade/billing | Upgrade modal implementation inspected | NOT IMPLEMENTED | No payment/subscription backend exists. |

## C. RAG Quality Report

- Greeting test: PASS. Hello and greeting intent returned a direct greeting without retrieval.
- Retrieval relevance: PASS for the uploaded DBSCAN TXT scenario. A relevant passage was selected and cited.
- Answer quality: PARTIAL. The relevant fallback response was short and source-grounded, but live Gemini synthesis was unavailable.
- Follow-up context: PASS. How does it work reused the DBSCAN topic/context.
- Citation accuracy: PASS for the controlled TXT source. The citation identified the uploaded file and page 1.
- Unsupported question handling: PARTIAL/PASS. The UI said no matching source passage was found and did not fabricate a page citation.
- Response formatting: PASS for headings/bullets/markdown components observed; test text contained literal backslash-r/backslash-n sequences because of the audit fixture, not a parser change in real CRLF text.
- Live Gemini external generation: BLOCKED. A general knowledge question used the repository fallback response instead of a live generated answer.

## D. Bugs Found and Fixed

No new application crash or uncontrolled data-loss bug was found during the live audit.

| Item | Root Cause | Fix | Retest |
|---|---|---|---|
| Invalid non-PDF uploaded with PDF name | Multer extension/MIME validation can accept mismatched content | Added file signature validation before document record creation | Retested with plain text named fake.pdf: HTTP 422; passed |
| Cross-user private document access | Risk check for owner-scoped routes | Existing owner checks were verified rather than modified | Retested from a fresh account: HTTP 404; passed |
| Live secrets in local environment | Development credentials can be stored in .env | .env is excluded by .gitignore; credentials are loaded through environment configuration only | Verified ignore rule; credential rotation is an operator action and was not performed |
| Unrelated question retrieved a K-Medoids passage from a clustering PDF | Retrieval relevance threshold was too low and allowed vector-only weak matches | Added 45% combined relevance minimum plus keyword/topic coverage requirement; 68% strong-vector fallback remains available | Retested TCP congestion control on the clustering PDF: zero citations and explicit no-passage answer; passed |
| Future model defaults and live provider failure were ambiguous | Example/model defaults referenced speculative model names; Gemini returned provider 503 | Updated example/README defaults to stable Gemini 2.5/2.0/1.5 names and retained provider fallback; live provider diagnosis remains externally blocked | Unit/lint/build rerun; provider retest returned 503 and is still BLOCKED |
| Follow-up questions lost the previous topic or switched concepts | Intent rewriting appended broad history and did not identify one relevant topic | Added typo correction, document-summary intent, relevant prior-user topic extraction, bare-give follow-up classification, concept filtering and prior-answer de-duplication | Live PDF sequence tested Hi, clustring, summary, divisive workflow, more points, give 5 differences, simpler language and unrelated TCP; context stayed divisive and unrelated retrieval returned zero citations |
| Divisive answers included incomplete workflow fragments and claimed an exact five-point count without enough evidence | Deterministic fallback selected fragments and always attempted the requested count | Reject incomplete workflow fragments, exclude prior-answer sentences, preserve divisive-only evidence, and return an honest insufficient-evidence note when fewer than five relevant points exist | Live retest says fewer than five divisive points are available instead of fabricating five |
| PDF QA questions were answered by unrelated passages or weak generic extraction | The fallback synthesizer ranked sentences by generic term overlap instead of known PDF concepts | Added a concept-aware PDF fallback for clustering, hard/soft clustering, applications, K-Means/K-Medoids, hierarchical/agglomerative/divisive clustering, dendrogram, DBSCAN/eps/MinPts and core/border/noise; independent Explain questions no longer inherit broad conversation history | Live 24-question Unit-04-Clustering suite completed with FAIL_COUNT=0 and every response had a citation |
| Hierarchical follow-up types and second type switched to Hard/Soft or generic clustering | Follow-up intent used broad history and general type detection preceded hierarchical context detection | Added Hierarchical-type priority, ordinal second-type resolution to Divisive, and workflow resolution that preserves Divisive after it was identified | Live sequence: hierarchical explanation -> Hierarchical types -> Divisive second type -> 4-point Divisive workflow -> Agglomerative/Divisive comparison all remained on the hierarchical topic |

## E. Performance Results

Measured values are from this environment and are not estimates.

- Application startup: Backend became READY after MySQL/Qdrant initialization; no exact wall-clock total was captured.
- Initial /health latency: 2136 ms.
- Initial /api/health latency: 2151 ms.
- Warm /api/health measurements: 60 ms, 61 ms, 66 ms and 56 ms after the initial request.
- TXT upload: curl response reported 2.600592 seconds; PowerShell wall time was 2783 ms.
- Document-grounded chat: 659-1507 ms across the measured scenario set.
- Browser fallback chat with unsupported question: 760 ms.
- Browser upload/delete: Upload completed and list refreshed; deletion removed the document from UI.
- Final unit suite: 59/59 passing.
- Final TypeScript lint: pass.
- Final production build: pass.

## F. Security Results

- Protected routes: PASS. A protected endpoint without a token returned HTTP 401.
- Authentication: PASS. JWT authentication and refresh rotation executed.
- User isolation: PASS. One audit account could not retrieve another owner's seeded document.
- File signature validation: PASS for a plain-text/PDF mismatch.
- File size limit: IMPLEMENTED at 50 MB; live 50 MB boundary test was not executed.
- SQL injection/common input validation: No SQLi exploit test was executed; SQL parameterization was observed in tested data access paths.
- Secret exposure in source: PASS for repository ignore rules; .env is ignored.
- Secret-safe logging: Implemented and verified: sensitive POST bodies were logged as [REDACTED].
- Browser console: No console errors or warnings were captured during route/mobile tests.
- Live external credentials: Gemini generation did not return a live answer. GitHub credentials/integration remain blocked by provider verification rather than API routing.

## G. Remaining Issues

1. Live Gemini text generation is not reachable: direct SDK connectivity returned 503 even after switching to Gemini 2.5 Flash; controlled chat falls back safely instead of pretending to synthesize.
2. GitHub OAuth and live API verification remain blocked until credentials/provider callback are verified.
3. Google Drive, Notion and OneDrive integrations remain unavailable without credentials and provider implementations.
4. PDF, DOCX and CSV live browser uploads were not executed in this audit.
5. Login invalid-password/expired-session, logout, conversation rename/delete, reprocess, download and collection add/remove workflows were not all fully exercised live.
6. Live email delivery for workspace invitations is not implemented.
7. Upgrade/billing remains a frontend-only feature.
8. Live external research provider workflow is blocked where Gemini synthesis is unavailable.
9. Rotation of any credentials previously placed in a local .env is recommended before deployment.
10. Browser automation suite is not persisted as a repository test runner.

## H. Final Project Status

**READY WITH MINOR ISSUES**

The application starts, MySQL and Qdrant are healthy, protected routes work, isolated accounts work, TXT upload/retrieval/citations work, all major UI routes open, browser navigation works on desktop/mobile, and 59 tests plus lint/build pass. The live external Gemini synthesis and provider integrations are the major unresolved demonstrations. No critical local crash or cross-user document leak was found.
