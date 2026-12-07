/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { StartupIntro } from "./components/CinematicStartupIntro.tsx";
import { MotionEffects } from "./components/MotionEffects.tsx";
import { Navbar } from "./components/Navbar.tsx";
import { DashboardView } from "./components/views/DashboardView.tsx";
import { AIChatView } from "./components/views/AIChatView.tsx";
import { DocumentsView } from "./components/views/DocumentsView.tsx";
import { KnowledgeBaseView } from "./components/views/KnowledgeBaseView.tsx";
import { ResearchLabView } from "./components/views/ResearchLabView.tsx";
import { StudyAssistantView } from "./components/views/StudyAssistantView.tsx";
import { CollectionsView } from "./components/views/CollectionsView.tsx";
import { SourcesCitationsView } from "./components/views/SourcesCitationsView.tsx";
import { AnalyticsView } from "./components/views/AnalyticsView.tsx";
import { IntegrationsView } from "./components/views/IntegrationsView.tsx";
import { TeamWorkspaceView } from "./components/views/TeamWorkspaceView.tsx";
import { AutomationView } from "./components/views/AutomationView.tsx";
import { SettingsView } from "./components/views/SettingsView.tsx";
import { HomeView } from "./components/views/HomeView.tsx";
import { OverviewView } from "./components/views/OverviewView.tsx";

// Modals
import { DocumentUploadModal } from "./components/DocumentUploadModal.tsx";
import { DocumentViewerModal } from "./components/DocumentViewerModal.tsx";
import { GlobalSearchModal } from "./components/GlobalSearchModal.tsx";
import { NotificationsModal } from "./components/NotificationsModal.tsx";
import { UpgradeModal } from "./components/UpgradeModal.tsx";

import {
  UserProfile,
  DashboardStats,
  DocumentItem,
  RecentActivity,
  KnowledgeGraphData,
  Conversation,
  ModelSettingsState,
  NotificationItem
} from "./types.ts";
import {
  fetchDashboardData,
  fetchDocuments,
  fetchKnowledgeGraph,
  fetchConversations,
  fetchNotifications,
  fetchCurrentUser,
  hasAuthSession,
  loginUser,
  startGuestSession,
  clearAuthSession,
  deleteDocument,
  logoutUser
} from "./services/api.ts";

const publicDashboardStats: DashboardStats = {
  totalDocuments: 0,
  totalChunks: 0,
  totalQueries: 0,
  groundedAnswersRate: 0,
  storageUsedGB: 0,
  storageLimitGB: 0,
  searchAccuracy: 0,
  responseQuality: 0,
  avgResponseTime: 0,
  systemUptime: 0
};

export default function App() {
  const [currentTab, setCurrentTab] = useState<string>("home");
  const autoGuestAttempted = useRef(false);
  const [showStartupIntro, setShowStartupIntro] = useState(true);
  const completeStartupIntro = useCallback(() => setShowStartupIntro(false), []);
  useEffect(() => {
    const handleExpiredSession = () => {
      clearAuthSession();
      setAuthReady(false);
      setCurrentTab("home");
    };
    window.addEventListener("nexus-session-expired", handleExpiredSession);
    return () => window.removeEventListener("nexus-session-expired", handleExpiredSession);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (showStartupIntro || currentTab === "dashboard" || currentTab === "overview" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const timer = window.setTimeout(() => {
      const heading = document.querySelector<HTMLElement>(".nexus-route-content h1");
      if (!heading) return;

      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      const textNodes: { node: Text; value: string }[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node instanceof Text) textNodes.push({ node, value: node.nodeValue ?? "" });
      }
      const totalLength = textNodes.reduce((total, entry) => total + entry.value.length, 0);
      const alphabet = "01<>/#$%&*+=";
      const startedAt = performance.now();
      const animateHeading = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / 1100);
        let visibleCharacters = Math.floor(totalLength * progress);
        textNodes.forEach(({ node, value }) => {
          node.nodeValue = Array.from(value, character => {
            if (character === " " || visibleCharacters > 0) {
              if (character !== " ") visibleCharacters -= 1;
              return character;
            }
            return alphabet[Math.floor(Math.random() * alphabet.length)];
          }).join("");
        });
        if (progress < 1) frame = window.requestAnimationFrame(animateHeading);
        else textNodes.forEach(({ node, value }) => { node.nodeValue = value; });
      };
      frame = window.requestAnimationFrame(animateHeading);
    }, 320);

    return () => {
      window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [currentTab, showStartupIntro]);
  const [authReady, setAuthReady] = useState(hasAuthSession);
  const [isLocalPreview, setIsLocalPreview] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [guestError, setGuestError] = useState("");
  const [sessionEndError, setSessionEndError] = useState("");
  const [isStartingGuest, setIsStartingGuest] = useState(false);

  // User Profile
  const [user, setUser] = useState<UserProfile>({
    id: "usr-rahul-01",
    name: "Rahul",
    email: "rahul@university.edu",
    role: "Student",
    avatarUrl: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=120&auto=format&fit=crop&q=80",
    storageUsedGB: 12.6,
    storageLimitGB: 50
  });

  // Dashboard state
  const [stats, setStats] = useState<DashboardStats>({
    totalDocuments: 128,
    totalChunks: 12450,
    totalQueries: 2348,
    groundedAnswersRate: 94.8,
    storageUsedGB: 12.6,
    storageLimitGB: 50,
    searchAccuracy: 92,
    responseQuality: 87,
    avgResponseTime: 1.2,
    systemUptime: 0
  });

  const [fileTypes, setFileTypes] = useState<
    { type: string; count: number; percentage: number; color: string }[]
  >([
    { type: "PDF", count: 58, percentage: 45, color: "#8b5cf6" },
    { type: "DOCX", count: 32, percentage: 25, color: "#3b82f6" },
    { type: "TXT", count: 18, percentage: 14, color: "#06b6d4" },
    { type: "MD", count: 12, percentage: 9, color: "#ec4899" },
    { type: "CSV", count: 8, percentage: 7, color: "#f59e0b" }
  ]);

  const [mostSearchedTopics, setMostSearchedTopics] = useState<
    { topic: string; percentage: number; queries: number }[]
  >([
    { topic: "DBMS", percentage: 32, queries: 751 },
    { topic: "React", percentage: 24, queries: 563 },
    { topic: "Operating Systems", percentage: 18, queries: 422 },
    { topic: "Computer Networks", percentage: 12, queries: 281 },
    { topic: "JavaScript", percentage: 8, queries: 187 },
    { topic: "Others", percentage: 6, queries: 140 }
  ]);
  const [dailyUsage, setDailyUsage] = useState<{ day: string; queries: number }[]>([]);

  const [recentDocuments, setRecentDocuments] = useState<DocumentItem[]>([]);
  const [recentActivities, setRecentActivities] = useState<RecentActivity[]>([]);
  const [graphData, setGraphData] = useState<KnowledgeGraphData>({ nodes: [], edges: [] });
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [modelSettings, setModelSettings] = useState<ModelSettingsState>({
    llmModel: "gemini-flash-latest",
    embeddingModel: "gemini-embedding-2-preview",
    vectorDatabase: "Supabase pgvector",
    hybridSearch: true,
    reranking: true,
    citations: true,
    longContext: false,
    topK: 5,
    temperature: 0.2
  });

  // Modals state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [selectedDocForViewer, setSelectedDocForViewer] = useState<DocumentItem | null>(null);
  const [selectedDocPage, setSelectedDocPage] = useState<number | undefined>();
  const [chatDocumentId, setChatDocumentId] = useState("");
  const [chatCollectionId, setChatCollectionId] = useState("");
  const [chatKnowledgeBaseId, setChatKnowledgeBaseId] = useState("");
  const [initialChatQuery, setInitialChatQuery] = useState("");
  const clearInitialChatQuery = useCallback(() => setInitialChatQuery(""), []);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Initial Data Fetch
  useEffect(() => {
    if (!authReady) return;
    fetchCurrentUser().then(currentUser => {
      setUser(currentUser);
      setCurrentTab("dashboard");
    }).catch(() => {
      clearAuthSession();
      setAuthReady(false);
    });
    loadDashboard();
    loadDocuments();
    loadGraph();
    loadConversations();
    loadNotifications();
  }, [authReady]);

  const loadDashboard = async () => {
    try {
      const data = await fetchDashboardData();
      if (data.stats) setStats(data.stats);
      if (data.fileTypeDistribution) setFileTypes(data.fileTypeDistribution);
      if (data.mostSearchedTopics) setMostSearchedTopics(data.mostSearchedTopics);
      if (data.dailyUsage) setDailyUsage(data.dailyUsage);
      if (data.recentDocuments) setRecentDocuments(data.recentDocuments);
      if (data.recentActivities) setRecentActivities(data.recentActivities);
      if (data.modelSettings) setModelSettings(data.modelSettings);
    } catch (err) {
      console.error("Dashboard fetch error:", err);
    }
  };

  const loadDocuments = async () => {
    try {
      const docs = await fetchDocuments();
      setRecentDocuments(docs);
    } catch (err) {
      console.error("Documents fetch error:", err);
    }
  };

  const loadGraph = async () => {
    try {
      const g = await fetchKnowledgeGraph();
      setGraphData(g);
    } catch (err) {
      console.error("Graph fetch error:", err);
    }
  };

  const loadConversations = async () => {
    try {
      const convs = await fetchConversations();
      setConversations(convs);
    } catch (err) {
      console.error("Conversations fetch error:", err);
    }
  };

  const loadNotifications = async () => {
    try {
      const notifs = await fetchNotifications();
      setNotifications(Array.isArray(notifs) ? notifs : []);
    } catch (err) {
      console.error("Notifications fetch error:", err);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    if (confirm("Are you sure you want to delete this document from the vector store?")) {
      await deleteDocument(id);
      setRecentDocuments(prev => prev.filter(d => d.id !== id));
      setStats(prev => ({
        ...prev,
        totalDocuments: Math.max(0, prev.totalDocuments - 1)
      }));
    }
  };

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    try {
      const data = await loginUser(authEmail, authPassword);
      if (data.confirmationRequired) {
        setAuthMessage(data.message || "Check your email to confirm your account.");
        setAuthPassword("");
        return;
      }
      if (!data.token) throw new Error(data.error || "Authentication failed.");
      setAuthReady(true);
      setCurrentTab("dashboard");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Authentication failed.");
    }
  };

  const openAuth = () => {
    setAuthError("");
    setCurrentTab("sign_in");
  };

  const handleContinueAsGuest = async (destination = "dashboard") => {
    if (isStartingGuest) return;
    setGuestError("");
    const hasSupabaseConfig = Boolean(
      import.meta.env.VITE_SUPABASE_URL?.trim() && import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
    );
    const hasConfiguredApi = Boolean(import.meta.env.VITE_API_BASE_URL?.trim());
    if (import.meta.env.DEV && !hasSupabaseConfig && !hasConfiguredApi) {
      setUser({
        id: "local-preview",
        name: "Local Preview",
        email: "",
        role: "Student",
        avatarUrl: "",
        storageUsedGB: 0,
        storageLimitGB: 0,
      });
      setStats(publicDashboardStats);
      setFileTypes([]);
      setMostSearchedTopics([]);
      setDailyUsage([]);
      setRecentDocuments([]);
      setRecentActivities([]);
      setGraphData({ nodes: [], edges: [] });
      setConversations([]);
      setNotifications([]);
      setIsLocalPreview(true);
      setCurrentTab(destination);
      return;
    }
    setIsStartingGuest(true);
    try {
      const guestUser = await startGuestSession();
      setUser(guestUser);
      setAuthReady(true);
      setCurrentTab(destination);
    } catch (error) {
      setGuestError(error instanceof Error ? error.message : "Could not start a guest session.");
    } finally {
      setIsStartingGuest(false);
    }
  };

  useEffect(() => {
    if (authReady || autoGuestAttempted.current || currentTab === "sign_in") return;
    autoGuestAttempted.current = true;
    void handleContinueAsGuest();
  }, []);

  const handlePublicTabSelect = (tab: string) => {
    if (tab === "dashboard") {
      void handleContinueAsGuest(tab);
      return;
    }
    setCurrentTab(tab);
  };

  const handleLogout = async () => {
    setSessionEndError("");
    try {
      await logoutUser();
      setAuthReady(false);
      setCurrentTab("home");
    } catch (error) {
      setSessionEndError(error instanceof Error ? error.message : "Could not end the session.");
      if (!user.isGuest) {
        setAuthReady(false);
        setCurrentTab("home");
      }
    }
  };

  if (!authReady && currentTab === "sign_in") {
    return (
      <div className="nexus-auth-screen min-h-screen bg-[#02040a] text-slate-100 flex items-center justify-center px-4">
        <form onSubmit={handleAuthSubmit} className="nexus-auth-card w-full max-w-sm rounded-2xl border border-indigo-900/50 bg-[#060a1c] p-6 shadow-2xl space-y-4">
          <div>
            <h1 className="text-lg font-bold text-white">NEXUS RAG AI</h1>
            <p className="mt-1 text-xs text-slate-400">
              Sign in to your knowledge workspace.
            </p>
          </div>
          <input
            type="email"
            value={authEmail}
            onChange={event => setAuthEmail(event.target.value)}
            placeholder="Email address"
            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5 text-xs text-white"
            required
          />
          <input
            type="password"
            value={authPassword}
            onChange={event => setAuthPassword(event.target.value)}
            placeholder="Password"
            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2.5 text-xs text-white"
            minLength={6}
            required
          />
          {authError && <p className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">{authError}</p>}
          {authMessage && <p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">{authMessage}</p>}
          <button type="submit" className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-xs font-semibold text-white">
            Sign In
          </button>
          <button type="button" onClick={() => setCurrentTab("home")} className="w-full text-xs text-slate-400 hover:text-white">
            Back to home
          </button>
        </form>
      </div>
    );
  }

  if (!authReady && !isLocalPreview) {
    return (
      <div className="min-h-screen bg-[#02040a] text-slate-100">
        <header className="relative z-20 mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 md:flex-nowrap md:px-8">
          <button type="button" onClick={() => setCurrentTab("home")} className="text-sm font-bold tracking-widest text-white">
            NEXUS <span className="text-cyan-300">RAG AI</span>
          </button>
          <nav className="order-3 flex w-full items-center justify-center gap-1 md:order-none md:w-auto" aria-label="Main navigation">
            {[
              { id: "home", label: "Home" },
              { id: "overview", label: "Overview" },
              { id: "dashboard", label: "Dashboard" },
            ].map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => handlePublicTabSelect(item.id)}
                disabled={item.id === "dashboard" && isStartingGuest}
                aria-current={currentTab === item.id ? "page" : undefined}
                className={`rounded-full px-3 py-2 text-xs transition-colors disabled:opacity-60 ${
                  currentTab === item.id
                    ? "bg-indigo-500/20 text-cyan-200"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                {item.id === "dashboard" && isStartingGuest ? "Starting..." : item.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleContinueAsGuest()}
              disabled={isStartingGuest}
              aria-busy={isStartingGuest}
              className="rounded-full border border-slate-700 px-2 py-2 text-xs text-slate-200 hover:border-cyan-400 hover:text-white disabled:opacity-60 sm:px-4"
            >
              {isStartingGuest ? "Starting..." : <><span className="hidden sm:inline">Continue as guest</span><span className="sm:hidden">Guest</span></>}
            </button>
            <button type="button" onClick={() => openAuth()} className="rounded-full px-4 py-2 text-xs text-slate-300 hover:text-white">
              Sign in
            </button>
          </div>
        </header>
        {guestError && (
          <p role="alert" className="mx-auto mt-2 max-w-3xl rounded-lg border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm text-red-200">
            {guestError}
          </p>
        )}
        <main>
          {currentTab === "overview"
            ? <OverviewView stats={publicDashboardStats} onSelectTab={handlePublicTabSelect} />
            : <HomeView onSelectTab={handlePublicTabSelect} />}
        </main>
        <footer className="px-4 py-6 text-center text-xs text-slate-500">
          Answers you can check.
        </footer>
        {showStartupIntro && <StartupIntro onComplete={completeStartupIntro} />}
      </div>
    );
  }

  return (
    <div id="nexus-app-shell" className={`isolate relative min-h-screen bg-black text-slate-100 flex flex-col font-sans selection:bg-cyan-400 selection:text-black ${showStartupIntro ? "nexus-app-enter-waiting" : "nexus-app-enter"}`}>
      <MotionEffects />
      <div className="relative z-10 flex flex-1">
        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Navbar */}
          <Navbar
            user={user}
            stats={stats}
            onUpdateUser={updatedUser => setUser(prev => ({ ...prev, ...updatedUser }))}
            notifications={notifications}
            currentTab={currentTab}
            onOpenSearch={() => setIsGlobalSearchOpen(true)}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
            onOpenProfile={() => setCurrentTab("settings")}
            onOpenUpload={() => setIsUploadModalOpen(true)}
            onOpenUpgrade={() => setIsUpgradeModalOpen(true)}
            onSelectTab={tab => setCurrentTab(tab)}
            onLogout={() => { void handleLogout(); }}
          />

          {/* View Container */}
          {isLocalPreview && (
            <div role="status" className="mx-4 mt-4 rounded-lg border border-amber-500/30 bg-amber-950/25 px-4 py-3 text-sm text-amber-100 md:mx-6 lg:mx-7">
              Local dashboard preview only: Supabase is not configured in .env. Uploads and data changes need a working backend.
            </div>
          )}
          {user.isGuest && (
            <div className="mx-4 mt-4 rounded-lg border border-amber-500/30 bg-amber-950/25 px-4 py-3 text-sm text-amber-100 md:mx-6 lg:mx-7">
              Guest workspace: private to this session and limited to 100 MB. End the guest session to delete its files; inactive access expires after 24 hours.
            </div>
          )}
          {sessionEndError && (
            <p role="alert" className="mx-4 mt-3 rounded-lg border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm text-red-200 md:mx-6 lg:mx-7">
              {sessionEndError}
            </p>
          )}
          <main className={`flex-1 w-full mx-auto ${currentTab === "home" || currentTab === "overview" ? "" : currentTab === "dashboard" ? "pt-20 pb-0" : "px-4 md:px-6 lg:px-7 pt-20 pb-8"}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={currentTab}
                className="nexus-route-content"
                initial={{ opacity: 0, y: 9, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -5, filter: "blur(3px)" }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
            {currentTab === "dashboard" && (
              <DashboardView
                userName={user.name}
                isLocalPreview={isLocalPreview}
                stats={stats}
                mostSearchedTopics={mostSearchedTopics}
                recentDocuments={recentDocuments}
                recentActivities={recentActivities}
                fileTypeDistribution={fileTypes}
                dailyUsage={dailyUsage}
                graphData={graphData}
                conversations={conversations}
                modelSettings={modelSettings}
                onUpdateModelSettings={newS => setModelSettings(prev => ({ ...prev, ...newS }))}
                onSelectTab={tab => {
                  if (tab === "ai_chat") {
                    setChatDocumentId("");
                    setChatCollectionId("");
                    setChatKnowledgeBaseId("");
                  } else {
                    setInitialChatQuery("");
                  }
                  setCurrentTab(tab);
                }}
                onUploadClick={() => setIsUploadModalOpen(true)}
                onOpenDocViewer={docId => {
                  const doc = recentDocuments.find(item => item.id === docId);
                  if (doc) { setSelectedDocPage(undefined); setSelectedDocForViewer(doc); }
                }}
                onAskAIWithDoc={doc => {
                  setInitialChatQuery("");
                  setChatDocumentId(doc.id);
                  setChatCollectionId("");
                  setChatKnowledgeBaseId("");
                  setCurrentTab("ai_chat");
                }}
                onDeleteDoc={handleDeleteDocument}
                onOpenConversation={id => {
                  setInitialChatQuery("");
                  setChatDocumentId("");
                  setChatCollectionId("");
                  setChatKnowledgeBaseId("");
                  setCurrentTab("ai_chat");
                }}
                onSelectTopic={topic => {
                  setInitialChatQuery(topic);
                  setChatDocumentId("");
                  setChatCollectionId("");
                  setChatKnowledgeBaseId("");
                  setCurrentTab("ai_chat");
                }}
              />
            )}

            {currentTab === "home" && <HomeView onSelectTab={tab => setCurrentTab(tab)} />}

            {currentTab === "overview" && <OverviewView stats={stats} onSelectTab={tab => setCurrentTab(tab)} />}

            {currentTab === "ai_chat" && (
              <AIChatView
                initialQuery={initialChatQuery}
                initialDocumentId={chatDocumentId}
                initialCollectionId={chatCollectionId}
                initialKnowledgeBaseId={chatKnowledgeBaseId}
                onInitialQueryConsumed={clearInitialChatQuery}
                onOpenDocViewer={(docId, pageNumber) => {
                  const d = recentDocuments.find(x => x.id === docId);
                  if (d) { setSelectedDocPage(pageNumber); setSelectedDocForViewer(d); }
                }}
              />
            )}

            {currentTab === "documents" && (
              <DocumentsView
                documents={recentDocuments}
                onUploadClick={() => setIsUploadModalOpen(true)}
                onPreview={doc => { setSelectedDocPage(undefined); setSelectedDocForViewer(doc); }}
                onAskAI={doc => {
                  setChatDocumentId(doc.id);
                  setChatCollectionId("");
                  setChatKnowledgeBaseId("");
                  setCurrentTab("ai_chat");
                }}
                onDelete={handleDeleteDocument}
              />
            )}

            {currentTab === "knowledge_base" && (
              <KnowledgeBaseView
                graphData={graphData}
                onQueryTopic={topic => setCurrentTab("ai_chat")}
                onQueryBase={baseId => {
                  setChatKnowledgeBaseId(baseId);
                  setChatCollectionId("");
                  setChatDocumentId("");
                  setCurrentTab("ai_chat");
                }}
              />
            )}

            {currentTab === "research_lab" && <ResearchLabView />}

            {currentTab === "study_assistant" && <StudyAssistantView />}

            {currentTab === "collections" && (
              <CollectionsView
                onQueryCollection={(collectionId) => {
                  setChatCollectionId(collectionId);
                  setChatKnowledgeBaseId("");
                  setChatDocumentId("");
                  setCurrentTab("ai_chat");
                }}
              />
            )}

            {currentTab === "sources_citations" && (
              <SourcesCitationsView
                onOpenDocViewer={docId => {
                  const d = recentDocuments.find(x => x.id === docId);
                  if (d) { setSelectedDocPage(undefined); setSelectedDocForViewer(d); }
                }}
              />
            )}

            {currentTab === "analytics" && (
              <AnalyticsView
                stats={stats}
                mostSearchedTopics={mostSearchedTopics}
                fileTypeDistribution={fileTypes}
                dailyUsage={dailyUsage}
              />
            )}

            {currentTab === "integrations" && <IntegrationsView />}

            {currentTab === "team_workspace" && <TeamWorkspaceView />}

            {currentTab === "automation" && <AutomationView />}

            {currentTab === "settings" && (
              <SettingsView
                modelSettings={modelSettings}
                user={user}
                onUpdateUser={u => setUser(prev => ({ ...prev, ...u }))}
                onUpdateModelSettings={s => setModelSettings(prev => ({ ...prev, ...s }))}
              />
            )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {currentTab !== "dashboard" && (
        <footer className="nexus-ref-footer">
          <span><b>NEXUS</b> RAG AI</span>
          <span>
            <button type="button" className="nexus-ref-replay" onClick={() => setShowStartupIntro(true)}>▶ Replay intro</button>
            <span>Answers you can check.</span>
          </span>
        </footer>
      )}

      {/* Global Modals */}
      <DocumentUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onUploadSuccess={newDocs => {
          setRecentDocuments(prev => [...newDocs, ...prev]);
          setStats(prev => ({
            ...prev,
            totalDocuments: prev.totalDocuments + newDocs.length
          }));
        }}
      />

      <DocumentViewerModal
        document={selectedDocForViewer}
        initialPageNumber={selectedDocPage}
        onClose={() => { setSelectedDocForViewer(null); setSelectedDocPage(undefined); }}
        onDelete={handleDeleteDocument}
      />

      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
        documents={recentDocuments}
        conversations={conversations}
        onSelectDocument={doc => setSelectedDocForViewer(doc)}
        onSelectConversation={id => setCurrentTab("ai_chat")}
        onSelectTab={tab => setCurrentTab(tab)}
      />

      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={notifications}
        onRefresh={loadNotifications}
      />

      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
      />

      {showStartupIntro && <StartupIntro onComplete={completeStartupIntro} />}
    </div>
  );
}
