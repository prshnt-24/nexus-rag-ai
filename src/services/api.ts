import {
  UserProfile,
  DocumentItem,
  DashboardStats,
  RecentActivity,
  KnowledgeGraphData,
  Conversation,
  ChatMessage,
  DocumentChunk,
  ModelSettingsState,
  CollectionItem,
  MCQQuestion,
  Flashcard,
  StudyPlanDay,
  ResearchFinding,
  ResearchContradiction,
  NotificationItem,
  TeamMember,
  AutomationTask
} from "../types.ts";
import { resolveDocumentContentType, uploadToSignedDocumentPath } from "./supabaseStorage.ts";
import { parseBrowserDocument } from "./browserDocumentParser.ts";

const configuredApiBase = import.meta.env?.VITE_API_BASE_URL?.trim();
const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim();
const legacyProductionApiBase = import.meta.env?.PROD && configuredApiBase === "/api";
const usesSupabaseEdgeApi = Boolean(supabaseUrl && (!configuredApiBase || legacyProductionApiBase));
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim();
const BASE_URL = configuredApiBase && !legacyProductionApiBase
  ? configuredApiBase.replace(/\/+$/, "")
  : supabaseUrl
    ? `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/api`
    : "/api";

function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {})
  };
  if (usesSupabaseEdgeApi) {
    if (!supabaseAnonKey) {
      throw new Error("VITE_SUPABASE_ANON_KEY must be configured to call the Supabase API.");
    }
    headers.apikey = supabaseAnonKey;
    if (!Object.keys(headers).some(header => header.toLowerCase() === "authorization")) {
      headers.Authorization = `Bearer ${supabaseAnonKey}`;
    }
  }
  return fetch(url, { ...options, headers });
}

const GUEST_ACCESS_TOKEN_KEY = "nexus_guest_token";
const GUEST_REFRESH_TOKEN_KEY = "nexus_guest_refresh_token";

function getGuestStorage(): Storage | undefined {
  return typeof sessionStorage === "undefined" ? undefined : sessionStorage;
}

function getAccessToken(): string {
  return getGuestStorage()?.getItem(GUEST_ACCESS_TOKEN_KEY) || localStorage.getItem("nexus_token") || "";
}

function getRefreshToken(): string {
  return getGuestStorage()?.getItem(GUEST_REFRESH_TOKEN_KEY) || localStorage.getItem("nexus_refresh_token") || "";
}

function storeTokens(data: { token?: string; refreshToken?: string }, guest = false): void {
  const storage = guest ? getGuestStorage() : localStorage;
  if (!storage) throw new Error("Guest sessions require browser session storage.");
  const accessTokenKey = guest ? GUEST_ACCESS_TOKEN_KEY : "nexus_token";
  const refreshTokenKey = guest ? GUEST_REFRESH_TOKEN_KEY : "nexus_refresh_token";
  if (data.token) storage.setItem(accessTokenKey, data.token);
  if (data.refreshToken) storage.setItem(refreshTokenKey, data.refreshToken);
}

function clearStoredSession(guest = false): void {
  const storage = guest ? getGuestStorage() : localStorage;
  if (!storage) return;
  storage.removeItem(guest ? GUEST_ACCESS_TOKEN_KEY : "nexus_token");
  storage.removeItem(guest ? GUEST_REFRESH_TOKEN_KEY : "nexus_refresh_token");
}

function notifySessionExpired(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("nexus-session-expired"));
}

export function clearAuthSession(): void {
  clearStoredSession();
  clearStoredSession(true);
}

export function hasAuthSession(): boolean {
  return Boolean(getAccessToken());
}

export async function ensureAuthToken(): Promise<string> {
  return getAccessToken();
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const guestSession = Boolean(getGuestStorage()?.getItem(GUEST_ACCESS_TOKEN_KEY));
  let token = getAccessToken();
  if (!token) {
    token = await ensureAuthToken();
  }

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {})
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res = await apiFetch(url, { ...options, headers });

  // Do not silently authenticate a demo identity. Expired sessions must be re-established explicitly.
  if (res.status === 401 || res.status === 403) {
    const refreshToken = getRefreshToken();
    if (refreshToken) {
      try {
        const refreshRes = await apiFetch(`${BASE_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken })
        });
        if (refreshRes.ok) {
          const refreshed = await refreshRes.json();
          storeTokens(refreshed, guestSession);
          headers["Authorization"] = `Bearer ${refreshed.token}`;
          res = await apiFetch(url, { ...options, headers });
        } else {
          clearStoredSession(guestSession);
          notifySessionExpired();
        }
      } catch {
        clearStoredSession(guestSession);
        notifySessionExpired();
      }
    } else {
      clearStoredSession(guestSession);
      notifySessionExpired();
    }
  }

  return res;
}

export async function startGuestSession(): Promise<UserProfile> {
  const res = await apiFetch(`${BASE_URL}/auth/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not start a guest session.");
  if (!data.token || !data.refreshToken || !data.user?.isGuest) {
    throw new Error("The server did not create a private guest workspace.");
  }
  localStorage.removeItem("nexus_token");
  localStorage.removeItem("nexus_refresh_token");
  storeTokens(data, true);
  return data.user;
}

export async function registerUser(name: string, email: string, password: string, role = "Student") {
  const res = await apiFetch(`${BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password, role })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || "Could not create account.");
  }
  if (data.token) storeTokens(data);
  return data;
}

export async function loginUser(email: string, password: string) {
  const res = await apiFetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || "Could not sign in.");
  }
  if (data.token) storeTokens(data);
  return data;
}

export async function logoutUser(): Promise<void> {
  const guestToken = getGuestStorage()?.getItem(GUEST_ACCESS_TOKEN_KEY);
  if (guestToken) {
    const res = await apiFetch(`${BASE_URL}/auth/end-guest`, {
      method: "POST",
      headers: { Authorization: `Bearer ${guestToken}` },
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || "Could not securely delete the guest workspace.");
    clearStoredSession(true);
    return;
  }

  const token = getAccessToken();
  const refreshToken = getRefreshToken();
  try {
    if (token) {
      const res = await apiFetch(`${BASE_URL}/auth/logout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ refreshToken })
      });
      if (!res.ok) throw new Error("Could not sign out. Please try again.");
    }
  } finally {
    clearStoredSession();
  }
}

export async function fetchCurrentUser(): Promise<UserProfile> {
  const res = await authFetch(`${BASE_URL}/auth/me`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load your profile.");
  return data;
}

export async function updateUserProfile(profile: { name?: string; avatarUrl?: string }): Promise<UserProfile> {
  const res = await authFetch(`${BASE_URL}/auth/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update profile.");
  return data.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/auth/password`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not change password.");
}

export async function deleteAccount(): Promise<void> {
  const res = await authFetch(`${BASE_URL}/auth/account`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not delete account.");
  clearStoredSession();
}

export async function fetchDashboardData(): Promise<{
  stats: DashboardStats;
  fileTypeDistribution: { type: string; count: number; percentage: number; color: string }[];
  mostSearchedTopics: { topic: string; percentage: number; queries: number }[];
  recentDocuments: DocumentItem[];
  recentActivities: RecentActivity[];
  modelSettings?: ModelSettingsState;
  dailyUsage?: { day: string; queries: number }[];
}> {
  const res = await authFetch(`${BASE_URL}/dashboard/stats`);
  return res.json();
}

export async function fetchDocuments(params?: { search?: string; category?: string; fileType?: string }): Promise<DocumentItem[]> {
  const query = new URLSearchParams();
  if (params?.search) query.append("search", params.search);
  if (params?.category) query.append("category", params.category);

  const res = await authFetch(`${BASE_URL}/documents?${query.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load your documents.");
  return data.documents || [];
}

export interface DocumentUploadFailure {
  fileIndex: number;
  fileName: string;
  reason: string;
}

export class DocumentUploadBatchError extends Error {
  constructor(
    readonly uploadedDocuments: DocumentItem[],
    readonly uploadedFileIndexes: number[],
    readonly failures: DocumentUploadFailure[]
  ) {
    super(`Some files could not be uploaded: ${failures.map(file => `${file.fileName}: ${file.reason}`).join("; ")}`);
    this.name = "DocumentUploadBatchError";
  }
}

export async function uploadDocuments(
  files: File[],
  category = "General",
  onFileProcessed?: (completed: number, total: number) => void
): Promise<DocumentItem[]> {
  const uploaded: DocumentItem[] = [];
  const uploadedFileIndexes: number[] = [];
  const failures: DocumentUploadFailure[] = [];

  for (const [fileIndex, file] of files.entries()) {
    try {
      const signedUploadRes = await authFetch(`${BASE_URL}/documents/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          fileSizeBytes: file.size,
          contentType: resolveDocumentContentType(file),
        }),
      });
      const signedUpload = await signedUploadRes.json().catch(() => null);
      if (!signedUploadRes.ok) {
        throw new Error(signedUpload?.error || `Could not prepare ${file.name} for upload.`);
      }
      if (!signedUpload?.documentId || !signedUpload?.objectPath || !signedUpload?.token) {
        throw new Error(`The server did not provide a secure upload link for ${file.name}.`);
      }

      const parsed = await parseBrowserDocument(file);
      await uploadToSignedDocumentPath(signedUpload.objectPath, signedUpload.token, file);

      const res = await authFetch(`${BASE_URL}/documents/complete-upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: signedUpload.documentId,
          objectPath: signedUpload.objectPath,
          fileName: file.name,
          fileSizeBytes: file.size,
          contentType: resolveDocumentContentType(file),
          category,
          pages: parsed.pages,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `Could not process ${file.name}.`);
      if (!data?.document) throw new Error(`The server did not confirm that ${file.name} was indexed.`);
      uploaded.push(data.document);
      uploadedFileIndexes.push(fileIndex);
    } catch (error) {
      failures.push({
        fileIndex,
        fileName: file.name,
        reason: error instanceof Error ? error.message : "Upload failed."
      });
    }
    onFileProcessed?.(fileIndex + 1, files.length);
  }

  if (failures.length > 0) {
    throw new DocumentUploadBatchError(uploaded, uploadedFileIndexes, failures);
  }

  return uploaded;
}

export async function deleteDocument(id: string): Promise<boolean> {
  const res = await authFetch(`${BASE_URL}/documents/${id}`, {
    method: "DELETE"
  });
  return res.ok;
}

export async function reprocessDocument(id: string): Promise<{ totalChunks: number; status: string }> {
  const details = await fetchDocumentDetails(id);
  const fileResponse = await authFetch(`${BASE_URL}/documents/${id}/download`);
  if (!fileResponse.ok) {
    const fileData = await fileResponse.json().catch(() => null);
    throw new Error(fileData?.error || "Could not load the original document for reprocessing.");
  }
  const blob = await fileResponse.blob();
  const file = new File([blob], details.document.fileName || `document-${id}`, {
    type: blob.type || "application/octet-stream",
  });
  const parsed = await parseBrowserDocument(file);
  const res = await authFetch(`${BASE_URL}/documents/${id}/reprocess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pages: parsed.pages }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not reprocess document.");
  return data;
}

export async function renameDocument(id: string, updates: { title?: string; category?: string; tags?: string[] }): Promise<void> {
  const res = await authFetch(`${BASE_URL}/documents/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update document.");
}

export async function downloadDocument(id: string, fileName: string): Promise<void> {
  const token = await ensureAuthToken();
  const res = await apiFetch(`${BASE_URL}/documents/${id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) throw new Error("Could not download document.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export async function fetchDocumentDetails(id: string, pageNumber?: number | null): Promise<{
  document: DocumentItem;
  chunksCount: number;
  sampleChunks: DocumentChunk[];
}> {
  const query = pageNumber ? `?page=${encodeURIComponent(pageNumber)}` : "";
  const res = await authFetch(`${BASE_URL}/documents/${id}${query}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load this document.");
  return data;
}

export async function askAI(
  question: string,
  conversationId?: string,
  documentFilter?: string
): Promise<{
  answer: string;
  citations: any[];
  sources: string[];
  confidence: number;
  responseTime: number;
  relatedQuestions: string[];
  conversationId: string;
}> {
  const res = await authFetch(`${BASE_URL}/chat/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: question,
      conversationId,
      documentId: documentFilter
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "The document question could not be answered.");
  const citations = data.message?.citations || data.citations || [];
  const sources = citations.map((c: any) => c.documentTitle || c.fileName || "Document Source");

  return {
    answer: data.message?.content || data.answer || "No response.",
    citations,
    sources: Array.from(new Set(sources)) as string[],
    confidence: data.message?.confidence ?? 0,
    responseTime: data.message?.responseTime ?? 0,
    relatedQuestions: data.message?.relatedQuestions || [],
    conversationId: data.conversationId || conversationId || ""
  };
}

export async function* askAIStream(
  question: string,
  conversationId?: string,
  documentFilter?: string,
  collectionFilter?: string,
  signal?: AbortSignal,
  knowledgeBaseFilter?: string
): AsyncGenerator<Record<string, any>> {
  const token = await ensureAuthToken();
  if (!token) throw new Error("Please login before using the AI chat.");

  const res = await apiFetch(`${BASE_URL}/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ message: question, conversationId, documentId: documentFilter, collectionId: collectionFilter, knowledgeBaseId: knowledgeBaseFilter }),
    signal
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Could not stream the answer.");
  }
  if (!res.body) throw new Error("Streaming is unavailable in this browser.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";
    for (const frame of frames) {
      const line = frame.startsWith("data: ") ? frame.slice(6) : "";
      if (!line) continue;
      yield JSON.parse(line);
    }
  }
}

export async function fetchKnowledgeGraph(): Promise<KnowledgeGraphData> {
  const res = await authFetch(`${BASE_URL}/knowledge-graph`);
  return res.json();
}

export async function fetchConversations(): Promise<Conversation[]> {
  const res = await authFetch(`${BASE_URL}/conversations`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load conversations.");
  return (Array.isArray(data) ? data : []).map((conversation: any) => ({
    id: conversation.id,
    title: conversation.title || "Research chat",
    updatedAt: conversation.updatedAt || conversation.updated_at || "",
    lastMessage: conversation.lastMessage || conversation.last_message || undefined
  }));
}

export async function createConversation(title = "New research chat"): Promise<Conversation> {
  const res = await authFetch(`${BASE_URL}/conversations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not start a new conversation.");
  return {
    id: data.id,
    title: data.title || title,
    updatedAt: data.updatedAt || data.updated_at || new Date().toISOString()
  };
}

export async function fetchConversationMessages(convId: string): Promise<ChatMessage[]> {
  const res = await authFetch(`${BASE_URL}/conversations/${convId}/messages`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load messages.");
  return Array.isArray(data) ? data : [];
}

export async function renameConversation(id: string, title: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/conversations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not rename conversation.");
}

export async function deleteConversation(id: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/conversations/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not delete conversation.");
}

export async function fetchCollections(): Promise<CollectionItem[]> {
  const res = await authFetch(`${BASE_URL}/collections`);
  return res.json();
}

export async function createCollection(name: string, description?: string, colorHex?: string): Promise<CollectionItem> {
  const res = await authFetch(`${BASE_URL}/collections`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, description, colorHex })
  });
  return res.json();
}

export async function fetchCollectionDocuments(collectionId: string): Promise<DocumentItem[]> {
  const res = await authFetch(`${BASE_URL}/collections/${encodeURIComponent(collectionId)}/documents`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load collection documents.");
  return Array.isArray(data) ? data : [];
}

export async function addDocumentToCollection(collectionId: string, documentId: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/collections/documents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ collectionId, documentId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not add document to collection.");
}

export async function removeDocumentFromCollection(collectionId: string, documentId: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/collections/documents`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ collectionId, documentId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not remove document from collection.");
}

export async function fetchCitations(): Promise<any[]> {
  const res = await authFetch(`${BASE_URL}/citations`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load citations.");
  return Array.isArray(data) ? data : [];
}

export async function fetchKnowledgeBases(): Promise<any[]> {
  const res = await authFetch(`${BASE_URL}/knowledge-bases`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load knowledge bases.");
  return Array.isArray(data) ? data : [];
}

export async function createKnowledgeBase(name: string, description = ""): Promise<any> {
  const res = await authFetch(`${BASE_URL}/knowledge-bases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, description })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not create knowledge base.");
  return data;
}

export async function deleteKnowledgeBase(id: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/knowledge-bases/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not delete knowledge base.");
}

export async function fetchKnowledgeBaseDocuments(id: string): Promise<DocumentItem[]> {
  const res = await authFetch(`${BASE_URL}/knowledge-bases/${encodeURIComponent(id)}/documents`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load knowledge base documents.");
  return Array.isArray(data) ? data : [];
}

export async function updateKnowledgeBaseDocument(knowledgeBaseId: string, documentId: string, add: boolean): Promise<void> {
  const res = await authFetch(`${BASE_URL}/knowledge-bases/documents`, {
    method: add ? "POST" : "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ knowledgeBaseId, documentId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update knowledge base documents.");
}

export async function generateStudyContent(topic: string, type: "mcq" | "flashcards" | "plan"): Promise<{
  mcqs?: MCQQuestion[];
  flashcards?: Flashcard[];
  plan?: StudyPlanDay[];
}> {
  if (type === "mcq") {
    const res = await authFetch(`${BASE_URL}/study/mcq`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, count: 4 })
    });
    const mcqs = await res.json();
    if (!res.ok) throw new Error(mcqs.error || "Could not generate MCQs.");
    if (!Array.isArray(mcqs)) throw new Error("The study service returned an invalid MCQ response.");
    return { mcqs };
  }

  if (type === "flashcards") {
    const res = await authFetch(`${BASE_URL}/study/flashcards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic })
    });
    const flashcards = await res.json();
    if (!res.ok) throw new Error(flashcards.error || "Could not generate flashcards.");
    if (!Array.isArray(flashcards)) throw new Error("The study service returned an invalid flashcard response.");
    return { flashcards };
  }

  const res = await authFetch(`${BASE_URL}/study/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ examName: topic, days: 7 })
  });
  const plan = await res.json();
  if (!res.ok) throw new Error(plan.error || "Could not generate a study plan.");
  if (!Array.isArray(plan)) throw new Error("The study service returned an invalid study plan response.");
  return {
    plan: plan.map(item => ({
      ...item,
      estimatedHours: Number(item.estimatedHours ?? item.durationHours ?? 2)
    }))
  };
}

export async function generateChapterSummary(chapter: string, documentId?: string): Promise<string> {
  const res = await authFetch(`${BASE_URL}/study/chapter-summary`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chapter, documentId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not generate chapter summary.");
  return data.summary || "";
}

export async function runResearch(topic: string): Promise<{
  summary: string;
  findings: ResearchFinding[];
  contradictions: ResearchContradiction[];
  sourcesUsed: string[];
}> {
  const res = await authFetch(`${BASE_URL}/research/deep`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic })
  });
  const data = await res.json();
  return {
    summary: data.executiveSummary || "Research completed across retrieved documents.",
    findings: data.findings || [],
    contradictions: data.contradictions || [],
    sourcesUsed: Array.isArray(data.sourcesUsed) ? data.sourcesUsed : []
  };
}

export async function fetchModelSettings(): Promise<ModelSettingsState> {
  const res = await authFetch(`${BASE_URL}/settings/model`);
  return res.json();
}

export async function updateModelSettings(settings: Partial<ModelSettingsState>): Promise<ModelSettingsState> {
  const res = await authFetch(`${BASE_URL}/settings/model`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update model settings.");
  return settings as ModelSettingsState;
}

export async function fetchNotificationSettings(): Promise<{ system: boolean; study: boolean; upload: boolean }> {
  const res = await authFetch(`${BASE_URL}/settings/notifications`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load notification settings.");
  return data;
}

export async function updateNotificationSettings(settings: { system: boolean; study: boolean; upload: boolean }): Promise<void> {
  const res = await authFetch(`${BASE_URL}/settings/notifications`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update notification settings.");
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const res = await authFetch(`${BASE_URL}/notifications`);
  return res.json();
}

export async function markNotificationRead(id: string): Promise<void> {
  await authFetch(`${BASE_URL}/notifications/${id}/read`, {
    method: "PUT"
  });
}

export async function inviteTeamMember(email: string, role: "Admin" | "Editor" | "Viewer"): Promise<TeamMember> {
  const res = await authFetch(`${BASE_URL}/workspace/invite`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, role })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not send invitation.");
  return data;
}

export async function fetchTeamMembers(): Promise<{ members: TeamMember[]; workspaceName: string }> {
  const res = await authFetch(`${BASE_URL}/workspace/members`);
  return res.json();
}

export async function acceptWorkspaceInvitation(token: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/workspace/invitations/accept`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not accept invitation.");
}

export async function updateTeamMember(userId: string, role: "Admin"|"Editor"|"Viewer"): Promise<void> {
  const res = await authFetch(`${BASE_URL}/workspace/members`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId, role })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update member.");
}

export async function removeTeamMember(userId: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/workspace/members`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not remove member.");
}

export async function fetchAutomationTasks(): Promise<AutomationTask[]> {
  const res = await authFetch(`${BASE_URL}/automation/tasks`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load automation tasks.");
  return data;
}

export async function runAutomationTask(id: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/automation/tasks/${id}/run`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not run automation task.");
}

export async function createAutomation(input: { name: string; triggerType?: string; actionType?: string; frequency?: string; isActive?: boolean }): Promise<AutomationTask> {
  const res = await authFetch(`${BASE_URL}/automation/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not create automation.");
  return data;
}

export async function updateAutomation(
  id: string,
  input: Partial<{ name: string; triggerType: string; actionType: string; frequency: string; isActive: boolean }>
): Promise<void> {
  const res = await authFetch(`${BASE_URL}/automation/tasks/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not update automation.");
}

export async function deleteAutomation(id: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/automation/tasks/${id}`, { method: "DELETE" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not delete automation.");
}

export async function fetchAutomationHistory(): Promise<any[]> {
  const res = await authFetch(`${BASE_URL}/automation/history`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load automation history.");
  return Array.isArray(data) ? data : [];
}

export async function saveStudyAttempt(input: { attemptType: "mcq"|"flashcard"|"plan"; score?: number|null; totalItems?: number; correctItems?: number; content?: any }): Promise<void> {
  const res = await authFetch(`${BASE_URL}/study/attempts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not save study attempt.");
}

export async function fetchStudyHistory(): Promise<any[]> {
  const res = await authFetch(`${BASE_URL}/study/history`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load study history.");
  return Array.isArray(data) ? data : [];
}

export async function fetchIntegrations(): Promise<any[]> {
  const res = await authFetch(`${BASE_URL}/integrations`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load integrations.");
  return Array.isArray(data) ? data : [];
}

export async function disconnectIntegration(provider: string): Promise<void> {
  const res = await authFetch(`${BASE_URL}/integrations/${provider}/disconnect`, { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not disconnect integration.");
}

export async function getGitHubAuthorizationUrl(): Promise<string> {
  const res = await authFetch(`${BASE_URL}/integrations/github/authorize`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not start GitHub OAuth.");
  return data.url;
}
