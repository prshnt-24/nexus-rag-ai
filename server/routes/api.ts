import { Router } from "express";
import { upload } from "../middleware/upload.ts";
import { requireAuth } from "../middleware/auth.ts";
import { authLimiter } from "../middleware/security.ts";

import * as authCtrl from "../controllers/authController.ts";
import * as docCtrl from "../controllers/documentController.ts";
import * as chatCtrl from "../controllers/chatController.ts";
import * as studyCtrl from "../controllers/studyController.ts";
import * as resCtrl from "../controllers/researchController.ts";
import * as analyticsCtrl from "../controllers/analyticsController.ts";
import * as colCtrl from "../controllers/collectionController.ts";
import * as wsCtrl from "../controllers/workspaceController.ts";
import * as settingsCtrl from "../controllers/settingsController.ts";
import { getVectorStoreStatus } from "../config/vectorStore.ts";
import { healthHandler } from "../controllers/healthController.ts";
import * as integrationCtrl from "../controllers/integrationController.ts";
import * as systemCtrl from "../controllers/systemController.ts";

const router = Router();

// 0. Public Health Check
router.get("/health", healthHandler);
router.get("/system/ai-status", requireAuth, systemCtrl.checkAiAvailability);

// 1. Auth Routes (Public Login & Registration)
router.post("/auth/register", authLimiter, authCtrl.register);
router.post("/auth/login", authLimiter, authCtrl.login);
router.post("/auth/refresh", authLimiter, authCtrl.refreshSession);
router.post("/auth/logout", requireAuth, authCtrl.logout);

// Private User & Profile Routes
router.get("/auth/me", requireAuth, authCtrl.getMe);
router.put("/auth/profile", requireAuth, authCtrl.updateProfile);
router.put("/auth/password", requireAuth, authCtrl.changePassword);
router.delete("/auth/account", requireAuth, authCtrl.deleteAccount);

// 2. Vector DB Status (Private)
router.get("/vector-db/status", requireAuth, async (req, res) => {
  try {
    const status = await getVectorStoreStatus();
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to query vector database status." });
  }
});

// 3. Dashboard & Analytics (Private)
router.get("/dashboard/stats", requireAuth, analyticsCtrl.getDashboardStats);
router.get("/knowledge-graph", requireAuth, analyticsCtrl.getKnowledgeGraph);
router.get("/citations", requireAuth, analyticsCtrl.listCitations);

// 4. Documents (Private)
router.post("/documents/upload-url", requireAuth, docCtrl.createDocumentUploadUrl);
router.post("/documents/complete-upload", requireAuth, docCtrl.completeDocumentUpload);
router.post("/documents/upload", requireAuth, upload.single("file"), (req, res) => docCtrl.uploadDocument(req, res));
router.get("/documents", requireAuth, docCtrl.listDocuments);
router.get("/documents/:id", requireAuth, docCtrl.getDocument);
router.get("/documents/:id/download", requireAuth, docCtrl.downloadDocument);
router.post("/documents/:id/reprocess", requireAuth, docCtrl.reprocessDocument);
router.patch("/documents/:id", requireAuth, docCtrl.renameDocument);
router.delete("/documents/:id", requireAuth, docCtrl.deleteDocument);

// 5. Chat & Real RAG (Private)
router.post("/chat/message", requireAuth, chatCtrl.sendMessage);
router.post("/chat/stream", requireAuth, chatCtrl.streamMessage);
router.get("/conversations", requireAuth, chatCtrl.listConversations);
router.get("/conversations/:id/messages", requireAuth, chatCtrl.getConversationMessages);
router.post("/conversations", requireAuth, chatCtrl.createConversation);
router.patch("/conversations/:id", requireAuth, chatCtrl.renameConversation);
router.delete("/conversations/:id", requireAuth, chatCtrl.deleteConversation);

// 6. Study Assistant (Gemini + RAG) (Private)
router.post("/study/mcq", requireAuth, studyCtrl.generateMCQs);
router.post("/study/flashcards", requireAuth, studyCtrl.generateFlashcards);
router.post("/study/plan", requireAuth, studyCtrl.generateStudyPlan);
router.post("/study/attempts", requireAuth, studyCtrl.saveStudyAttempt);
router.get("/study/history", requireAuth, studyCtrl.getStudyHistory);
router.post("/study/chapter-summary", requireAuth, studyCtrl.generateChapterSummary);

// 7. Research Lab (Deep Research & Contradiction Detection) (Private)
router.post("/research/deep", requireAuth, resCtrl.deepResearch);
router.get("/research/contradictions", requireAuth, resCtrl.detectContradictions);

// 8. Collections (Private)
router.get("/collections", requireAuth, colCtrl.listCollections);
router.post("/collections", requireAuth, colCtrl.createCollection);
router.get("/collections/:id/documents", requireAuth, colCtrl.listCollectionDocuments);
router.post("/collections/documents", requireAuth, colCtrl.addDocumentToCollection);
router.delete("/collections/documents", requireAuth, colCtrl.removeDocumentFromCollection);

router.get("/knowledge-bases", requireAuth, colCtrl.listKnowledgeBases);
router.post("/knowledge-bases", requireAuth, colCtrl.createKnowledgeBase);
router.get("/knowledge-bases/:id/documents", requireAuth, colCtrl.listKnowledgeBaseDocuments);
// Static sub-resource paths must precede /:id so DELETE /knowledge-bases/documents
// is not interpreted as a request to delete a knowledge base named "documents".
router.post("/knowledge-bases/documents", requireAuth, colCtrl.updateKnowledgeBaseDocument);
router.delete("/knowledge-bases/documents", requireAuth, colCtrl.updateKnowledgeBaseDocument);
router.patch("/knowledge-bases/:id", requireAuth, colCtrl.updateKnowledgeBase);
router.delete("/knowledge-bases/:id", requireAuth, colCtrl.deleteKnowledgeBase);

// 9. Workspace & RBAC (Private)
router.get("/workspace/members", requireAuth, wsCtrl.getTeamMembers);
router.post("/workspace/invite", requireAuth, wsCtrl.inviteMember);
router.post("/workspace", requireAuth, wsCtrl.createWorkspace);
router.post("/workspace/invitations/accept", requireAuth, wsCtrl.acceptInvitation);
router.patch("/workspace/members", requireAuth, wsCtrl.updateWorkspaceMember);
router.delete("/workspace/members", requireAuth, wsCtrl.removeWorkspaceMember);

// 10. Notifications (Private)
router.get("/notifications", requireAuth, wsCtrl.getNotifications);
router.put("/notifications/:id/read", requireAuth, wsCtrl.markNotificationRead);

// 11. Automations (Private)
router.get("/automation/tasks", requireAuth, wsCtrl.getAutomationTasks);
router.get("/automation/history", requireAuth, wsCtrl.getAutomationHistory);
router.post("/automation/tasks", requireAuth, wsCtrl.createAutomation);
router.patch("/automation/tasks/:id", requireAuth, wsCtrl.updateAutomation);
router.delete("/automation/tasks/:id", requireAuth, wsCtrl.deleteAutomation);
router.post("/automation/tasks/:id/run", requireAuth, wsCtrl.runAutomationTask);

router.get("/integrations", requireAuth, integrationCtrl.listIntegrations);
router.get("/integrations/github/authorize", requireAuth, integrationCtrl.getGitHubAuthorizationUrl);
router.get("/integrations/github/callback", integrationCtrl.githubOAuthCallback);
router.post("/integrations/:provider/configure", requireAuth, integrationCtrl.configureIntegration);
router.post("/integrations/:provider/test", requireAuth, integrationCtrl.testIntegration);
router.post("/integrations/:provider/disconnect", requireAuth, integrationCtrl.disconnectIntegration);

// 12. Model & System Settings (Private)
router.get("/settings/model", requireAuth, settingsCtrl.getModelSettings);
router.put("/settings/model", requireAuth, settingsCtrl.updateModelSettings);
router.get("/settings/notifications", requireAuth, settingsCtrl.getNotificationSettings);
router.put("/settings/notifications", requireAuth, settingsCtrl.updateNotificationSettings);

export default router;
