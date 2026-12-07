import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  CloudUpload,
  FileText,
  GitBranch,
  Layers3,
  Play,
  Sparkles,
} from "lucide-react";
import {
  Conversation,
  AutomationTask,
  DashboardStats,
  DocumentItem,
  KnowledgeGraphData,
  ModelSettingsState,
  RecentActivity,
} from "../../types.ts";
import { fetchAutomationTasks, runAutomationTask, updateAutomation } from "../../services/api.ts";
import { AIKnowledgeAssistantCard } from "../AIKnowledgeAssistantCard.tsx";
import "../../styles/dashboard-v2.css";

const DashboardScene = lazy(async () => {
  const module = await import("../ReferenceDashboardPreview.tsx");
  return { default: module.ReferenceDashboardPreview };
});

const PIPELINE_STEPS = ["Document", "Parser", "Chunking", "Embedding", "Retrieval", "Context", "Model", "Answer"];
const TICKER_ITEMS = [
  "SUPABASE PGVECTOR (HNSW)",
  "FAISS",
  "HYBRID SEARCH",
  "TOP-K RETRIEVAL",
  "CITATIONS",
  "LONG CONTEXT",
  "RE-RANKING",
  "NEXUS FLASH",
  "NEXUS PRO",
  "VECTOR EMBEDDINGS",
];
const SOURCE_TICKER_ITEMS = ["PDF", "DOCX", "TXT", "MARKDOWN", "CSV", "GOOGLE DRIVE", "NOTION", "SLACK", "GITHUB", "AUTO-INDEX"];
const FEATURES = [
  { title: "AI Chat", caption: "Grounded answers in plain language", glyph: "◌", tab: "ai_chat", isNew: false },
  { title: "Documents", caption: "Upload, index and manage files", glyph: "▤", tab: "documents", isNew: false },
  { title: "Knowledge Base", caption: "Your files as one searchable brain", glyph: "◎", tab: "knowledge_base", isNew: false },
  { title: "Research Lab", caption: "Ranked passages across all docs", glyph: "⌕", tab: "research_lab", isNew: false },
  { title: "Study Assistant", caption: "Flashcards and quizzes", glyph: "✎", tab: "study_assistant", isNew: true },
  { title: "Collections", caption: "Group documents by topic", glyph: "▣", tab: "collections", isNew: true },
  { title: "Sources & Citations", caption: "Exact file and page, every time", glyph: "❝", tab: "sources_citations", isNew: true },
  { title: "Analytics", caption: "Usage, types and chunks", glyph: "◔", tab: "analytics", isNew: true },
  { title: "Integrations", caption: "Drive, Notion, Slack, GitHub", glyph: "⚡", tab: "integrations", isNew: true },
  { title: "Team Workspace", caption: "Roles and invites", glyph: "☰", tab: "team_workspace", isNew: true },
  { title: "Automation", caption: "Auto-index and weekly digests", glyph: "⟳", tab: "automation", isNew: true },
  { title: "Settings", caption: "Models, vector DB, top-k", glyph: "⚙", tab: "settings", isNew: true },
];

function AmbientSpace() {
  const backgroundRef = useRef<HTMLCanvasElement>(null);
  const sparksRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const background = backgroundRef.current;
    const sparksCanvas = sparksRef.current;
    const backgroundContext = background?.getContext("2d");
    const sparksContext = sparksCanvas?.getContext("2d");
    if (!background || !sparksCanvas || !backgroundContext || !sparksContext) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stars = Array.from({ length: 150 }, () => ({
      x: Math.random() * 2 - 1,
      y: Math.random() * 2 - 1,
      depth: Math.random(),
    }));
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
    let width = 0;
    let height = 0;
    let mouseX = 0;
    let mouseY = 0;
    let cursorX = window.innerWidth / 2;
    let cursorY = window.innerHeight / 2;
    let targetX = cursorX;
    let targetY = cursorY;
    let frameId = 0;

    const resize = () => {
      width = background.width = sparksCanvas.width = window.innerWidth;
      height = background.height = sparksCanvas.height = window.innerHeight;
    };
    const move = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      mouseX = event.clientX / Math.max(1, width) - 0.5;
      mouseY = event.clientY / Math.max(1, height) - 0.5;
    };
    const burst = (event: PointerEvent) => {
      if (reducedMotion) return;
      for (let index = 0; index < 18; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3;
        sparks.push({
          x: event.clientX,
          y: event.clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          color: index % 3 ? "#38e0ff" : "#ffb347",
        });
      }
    };
    const paint = () => {
      backgroundContext.fillStyle = "#000";
      backgroundContext.fillRect(0, 0, width, height);
      stars.forEach((star, index) => {
        if (!reducedMotion) star.depth -= 0.0012;
        if (star.depth <= 0.02) star.depth = 1;
        const scale = 1 / star.depth;
        backgroundContext.globalAlpha = Math.min(1, (1 - star.depth) * 1.2);
        backgroundContext.fillStyle = index % 7 ? "#8fe9ff" : "#ffb347";
        backgroundContext.beginPath();
        backgroundContext.arc(
          width / 2 + (star.x + mouseX * 0.05) * scale * width * 0.18,
          height / 2 + (star.y + mouseY * 0.05) * scale * height * 0.18,
          Math.min(2.2, 0.5 + scale * 0.08),
          0,
          Math.PI * 2,
        );
        backgroundContext.fill();
      });
      backgroundContext.globalAlpha = 1;

      cursorX += (targetX - cursorX) * 0.12;
      cursorY += (targetY - cursorY) * 0.12;
      if (cursorRef.current) cursorRef.current.style.transform = `translate(${cursorX}px, ${cursorY}px)`;

      sparksContext.clearRect(0, 0, width, height);
      sparksContext.globalCompositeOperation = "lighter";
      for (let index = sparks.length - 1; index >= 0; index -= 1) {
        const spark = sparks[index];
        spark.x += spark.vx;
        spark.y += spark.vy;
        spark.vy += 0.1;
        spark.life -= 0.022;
        if (spark.life <= 0) {
          sparks.splice(index, 1);
          continue;
        }
        sparksContext.globalAlpha = spark.life;
        sparksContext.fillStyle = spark.color;
        sparksContext.beginPath();
        sparksContext.arc(spark.x, spark.y, 1.5 + spark.life * 2.5, 0, Math.PI * 2);
        sparksContext.fill();
      }
      sparksContext.globalAlpha = 1;
      sparksContext.globalCompositeOperation = "source-over";
    };
    const animate = () => {
      paint();
      if (!reducedMotion) frameId = window.requestAnimationFrame(animate);
    };
    const handleResize = () => {
      resize();
      if (reducedMotion) paint();
    };

    resize();
    animate();
    window.addEventListener("resize", handleResize);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", burst);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", burst);
    };
  }, []);

  return (
    <>
      <canvas ref={backgroundRef} className="nexus-dashboard-v2__starfield" aria-hidden="true" />
      <div ref={cursorRef} className="nexus-dashboard-v2__cursor-glow" aria-hidden="true" />
      <canvas ref={sparksRef} className="nexus-dashboard-v2__sparks" aria-hidden="true" />
    </>
  );
}

function ScrollProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const updateProgress = () => {
      const root = document.documentElement;
      const scrollable = root.scrollHeight - window.innerHeight;
      setProgress(scrollable > 0 ? Math.min(100, window.scrollY / scrollable * 100) : 0);
    };
    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  return <div className="nexus-dashboard-v2__scroll-progress" style={{ width: `${progress}%` }} aria-hidden="true" />;
}

interface DashboardViewProps {
  userName: string;
  isLocalPreview?: boolean;
  stats: DashboardStats;
  mostSearchedTopics: { topic: string; percentage: number; queries: number }[];
  recentDocuments: DocumentItem[];
  recentActivities: RecentActivity[];
  fileTypeDistribution?: { type: string; count: number; percentage: number; color: string }[];
  dailyUsage?: { day: string; queries: number }[];
  graphData?: KnowledgeGraphData;
  conversations?: Conversation[];
  modelSettings?: ModelSettingsState;
  onUpdateModelSettings?: (settings: Partial<ModelSettingsState>) => void;
  onSelectTab: (tab: string) => void;
  onUploadClick?: () => void;
  onOpenDocViewer?: (docId: string) => void;
  onAskAIWithDoc?: (doc: DocumentItem) => void;
  onDeleteDoc?: (docId: string) => void;
  onOpenConversation?: (id: string) => void;
  onSelectTopic?: (topic: string) => void;
}

function Counter({ value, suffix = "", decimals = 0 }: { value: number; suffix?: string; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let frame = 0;
    let startedAt = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const duration = 1200;
      const animate = (now: number) => {
        if (!startedAt) startedAt = now;
        const progress = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setShown(value * eased);
        if (progress < 1) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }, { threshold: 0.3 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [value]);

  return <span ref={ref}>{shown.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</span>;
}

function Sparkline({ color, points }: { color: string; points: string }) {
  const gradientId = `spark-${color.replace("#", "")}`;
  return (
    <svg className="nexus-dashboard-v2__sparkline" viewBox="0 0 100 30" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".25" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,30 ${points} 100,30`} fill={`url(#${gradientId})`} />
      <polyline points={points} pathLength={1} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function FlowStrip() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setActive(index => (index + 1) % PIPELINE_STEPS.length), 700);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="nexus-dashboard-v2__flow-card nexus-motion-card rv" data-reveal data-tilt>
      <div className="nexus-dashboard-v2__flow" aria-label="RAG pipeline steps">
        {PIPELINE_STEPS.map((step, index) => (
          <React.Fragment key={step}>
            <div className={`nexus-dashboard-v2__flow-step${index === active ? " is-active" : ""}`}>
              <i>{index + 1}</i>{step}
            </div>
            {index < PIPELINE_STEPS.length - 1 && <span className="nexus-dashboard-v2__flow-arrow" aria-hidden="true" />}
          </React.Fragment>
        ))}
      </div>
    </section>
  );
}

function SectionHeading({ title, subtitle }: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="nexus-dashboard-v2__section-heading">
      <h2>{title}</h2>
      <p>{subtitle}</p>
    </div>
  );
}

function formatDocumentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function RecentDocumentsCard({ documents, onOpen, onUpload, onAsk, onDelete }: {
  documents: DocumentItem[];
  onOpen?: (id: string) => void;
  onUpload?: () => void;
  onAsk?: (doc: DocumentItem) => void;
  onDelete?: (docId: string) => void;
}) {
  const latest = documents.slice(0, 4);
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__recent-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Recent documents" subtitle="Indexed and ready" />
      {latest.length === 0 ? (
        <div className="nexus-dashboard-v2__empty">
          <FileText size={23} />
          <span>No documents indexed yet</span>
          {onUpload && <button type="button" onClick={onUpload}><CloudUpload size={14} /> Upload a document</button>}
        </div>
      ) : (
        <div className="nexus-dashboard-v2__document-list">
          {latest.map((document) => {
            const extension = document.fileType.toUpperCase();
            return (
              <div className="nexus-dashboard-v2__document-row" key={document.id}>
                <button
                  type="button"
                  className={`nexus-dashboard-v2__file-icon file-${extension.toLowerCase()}`}
                  onClick={() => onOpen?.(document.id)}
                  aria-label={`Open ${document.title}`}
                >
                  {extension.slice(0, 3)}
                </button>
                <button type="button" className="nexus-dashboard-v2__document-info" onClick={() => onOpen?.(document.id)}>
                  <strong title={document.title}>{document.title}</strong>
                  <span>{document.totalChunks} chunks <i /> {formatDocumentSize(document.fileSizeBytes)}</span>
                </button>
                <span className={`nexus-dashboard-v2__doc-status status-${document.status.toLowerCase()}`}>
                  <i />{document.status}
                </span>
                {onAsk && (
                  <button type="button" className="nexus-dashboard-v2__doc-action" onClick={() => onAsk(document)} aria-label={`Ask AI about ${document.title}`}>
                    <Sparkles size={14} />
                  </button>
                )}
                {onDelete && (
                  <button type="button" className="nexus-dashboard-v2__doc-action" onClick={() => onDelete(document.id)} aria-label={`Delete ${document.title}`}>
                    ×
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function AnalyticsCard({ distribution, documents }: {
  distribution: NonNullable<DashboardViewProps["fileTypeDistribution"]>;
  documents: DocumentItem[];
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [chartReady, setChartReady] = useState(false);
  const totalFiles = distribution.reduce((sum, item) => sum + item.count, 0);
  const colors = distribution.map((item, index) => item.color || ["#65e6d0", "#7198ff", "#ffae6c", "#bd88ff"][index % 4]);
  const maxChunks = Math.max(1, ...documents.slice(0, 4).map(document => document.totalChunks));
  let dashOffset = 0;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setChartReady(true);
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className="nexus-dashboard-v2__card nexus-dashboard-v2__analytics-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Analytics" subtitle="File types and chunks" />
      <div className="nexus-dashboard-v2__analytics-body">
        <div className="nexus-dashboard-v2__donut-wrap">
          <svg className="nexus-dashboard-v2__donut" viewBox="0 0 40 40" role="img" aria-label={`${totalFiles} documents by file type`}>
            <circle cx="20" cy="20" r="15.9" fill="none" stroke="#1b2342" strokeWidth="4.3" />
            {distribution.map((item, index) => {
              const share = totalFiles ? item.count / totalFiles * 100 : 0;
              const offset = dashOffset;
              dashOffset += share;
              return (
                <circle
                  key={item.type}
                  cx="20" cy="20" r="15.9" fill="none"
                  stroke={colors[index]}
                  strokeWidth="4.3"
                  strokeDasharray={chartReady ? `${share} ${100 - share}` : "0 100"}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 20 20)"
                />
              );
            })}
          </svg>
          <div className="nexus-dashboard-v2__donut-total">
            <strong>{totalFiles}</strong>
            <span>FILES</span>
          </div>
        </div>
        <div className="nexus-dashboard-v2__legend">
          {distribution.length ? distribution.slice(0, 4).map((item, index) => (
            <div key={item.type}>
              <span><i style={{ backgroundColor: colors[index] }} />{item.type}</span>
              <b>{item.count}</b>
            </div>
          )) : <span className="nexus-dashboard-v2__muted">No file type data yet</span>}
        </div>
      </div>
      <div className="nexus-dashboard-v2__chunk-list">
        <div className="nexus-dashboard-v2__mini-label"><span>DOCUMENT CHUNKS</span><span>COUNT</span></div>
        {documents.slice(0, 4).map(document => (
          <div className="nexus-dashboard-v2__chunk-row" key={document.id} title={document.title}>
            <span>{document.title}</span>
            <i><b style={{ width: chartReady ? `${document.totalChunks / maxChunks * 100}%` : "0%" }} /></i>
            <strong>{document.totalChunks}</strong>
          </div>
        ))}
        {documents.length === 0 && <span className="nexus-dashboard-v2__muted">Indexed document chunks will appear here.</span>}
      </div>
    </section>
  );
}

const FLASHCARDS = [
  { question: "What does BCNF stand for?", answer: "Boyce–Codd Normal Form" },
  { question: "K-means needs which input?", answer: "The number of clusters, k" },
  { question: "Name one deadlock condition", answer: "Circular wait" },
  { question: "Overfitting fix?", answer: "Regularization or more data" },
];

function StudyCard() {
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const next = () => {
    setFlipped(false);
    setCardIndex(index => (index + 1) % FLASHCARDS.length);
  };
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__study-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Study assistant" subtitle="Tap the card to flip it" />
      <button
        type="button"
        className={`nexus-dashboard-v2__flashcard${flipped ? " is-flipped" : ""}`}
        onClick={() => setFlipped(value => !value)}
        aria-pressed={flipped}
        aria-label={flipped ? "Show question" : "Reveal answer"}
      >
        <span className="nexus-dashboard-v2__flashcard-inner">
          <span className="nexus-dashboard-v2__flashcard-face flashcard-front">
            <strong>{FLASHCARDS[cardIndex].question}</strong>
          </span>
          <span className="nexus-dashboard-v2__flashcard-face flashcard-back">
            <strong>{FLASHCARDS[cardIndex].answer}</strong>
          </span>
        </span>
      </button>
      <div className="nexus-dashboard-v2__study-controls">
        <button type="button" onClick={next}>Next card →</button>
        <span>{cardIndex + 1} / {FLASHCARDS.length}</span>
      </div>
    </section>
  );
}

const INTEGRATION_NAMES = ["Google Drive", "Notion", "Slack", "GitHub"];

function IntegrationsCard() {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__integrations-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Integrations" subtitle="Connect your sources" />
      <div className="nexus-dashboard-v2__integration-chips">
        {INTEGRATION_NAMES.map(name => {
          const enabled = selected.includes(name);
          return (
            <button type="button" className={`nexus-dashboard-v2__integration-chip${enabled ? " is-active" : ""}`} key={name} aria-pressed={enabled} onClick={() => {
              setSelected(current => enabled ? current.filter(item => item !== name) : [...current, name]);
            }}>
              {name}{enabled ? " ✓" : ""}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function AutomationCard({ onOpen, isLocalPreview = false }: { onOpen: () => void; isLocalPreview?: boolean }) {
  const [tasks, setTasks] = useState<AutomationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isLocalPreview) {
      setLoading(false);
      return;
    }
    let active = true;
    fetchAutomationTasks()
      .then(items => {
        if (active) setTasks(items);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load automations.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isLocalPreview]);

  const toggleTask = async (task: AutomationTask) => {
    const isActive = !(task.isActive ?? task.status === "active");
    setPendingId(task.id);
    setError("");
    try {
      await updateAutomation(task.id, { isActive });
      setTasks(current => current.map(item => item.id === task.id
        ? { ...item, isActive, status: isActive ? "active" : "idle" }
        : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update automation.");
    } finally {
      setPendingId(null);
    }
  };

  const runNow = async () => {
    const task = tasks[0];
    if (!task) {
      onOpen();
      return;
    }
    setRunning(true);
    setError("");
    try {
      await runAutomationTask(task.id);
      setTasks(current => current.map(item => item.id === task.id
        ? { ...item, lastRun: "Just now", status: "completed" }
        : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not run automation.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__automation-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Automation" subtitle="Runs in the background" />
      <div className="nexus-dashboard-v2__automation-list">
        {loading && <span className="nexus-dashboard-v2__automation-message">Loading automations…</span>}
        {!loading && !error && tasks.length === 0 && (
          <span className="nexus-dashboard-v2__automation-message">
            {isLocalPreview ? "Automations need a configured backend." : "No automations configured yet."}
          </span>
        )}
        {tasks.slice(0, 3).map(task => {
          const enabled = task.isActive ?? task.status === "active";
          return (
            <button
              type="button"
              className="nexus-dashboard-v2__automation-row"
              key={task.id}
              role="switch"
              aria-checked={enabled}
              disabled={pendingId === task.id}
              onClick={() => void toggleTask(task)}
            >
              <span><i className={enabled ? "is-enabled" : ""} />{task.name}</span>
              <span className={`nexus-dashboard-v2__switch${enabled ? " is-on" : ""}`}><i /></span>
            </button>
          );
        })}
      </div>
      {error && <p className="nexus-dashboard-v2__automation-error" role="alert">{error}</p>}
      <button type="button" className="nexus-dashboard-v2__run-button" onClick={() => void runNow()} disabled={isLocalPreview || running || loading}>
        <Play size={13} fill="currentColor" /> {running ? "Running…" : tasks.length ? "Run now" : "Create automation"}
      </button>
    </section>
  );
}

function TeamCard({ userName }: { userName: string }) {
  const nameParts = userName.trim().split(/\s+/).filter(Boolean);
  const initials = nameParts.slice(0, 2).map(part => part[0]).join("").toUpperCase() || "N";
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__team-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Team workspace" subtitle={userName || "Workspace members"} />
      <div className="nexus-dashboard-v2__avatars" aria-label="Workspace members">
        <span className="avatar-current">{initials}</span>
        <span className="avatar-blue">A</span>
        <span className="avatar-pink">M</span>
        <span className="avatar-plus">+</span>
      </div>
    </section>
  );
}

function CollectionsCard({ documents, stats, onOpen, onOpenDoc }: {
  documents: DocumentItem[];
  stats: DashboardStats;
  onOpen: () => void;
  onOpenDoc?: (id: string) => void;
}) {
  const featured = documents.slice(0, 2);
  const readyCount = documents.filter(document => document.status === "Ready").length;
  const indexedPercent = documents.length ? Math.round(readyCount / documents.length * 100) : 0;
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__collections-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Collections" subtitle={`${stats.totalDocuments.toLocaleString()} documents in your workspace`} />
      <button type="button" className="nexus-dashboard-v2__collection" onClick={onOpen}>
        <span className="nexus-dashboard-v2__collection-icon"><Layers3 size={19} /></span>
        <span className="nexus-dashboard-v2__collection-main">
          <strong>Workspace library</strong>
          <span>{stats.totalDocuments.toLocaleString()} documents <i /> {stats.totalChunks.toLocaleString()} chunks</span>
        </span>
        <ChevronRight size={15} />
      </button>
      <div className="nexus-dashboard-v2__collection-docs">
        {featured.length ? featured.map(document => (
          <button type="button" key={document.id} title={document.title} onClick={() => onOpenDoc?.(document.id)}>
            <FileText size={12} />{document.title}
          </button>
        )) : <span className="nexus-dashboard-v2__muted">Upload documents to start a collection.</span>}
      </div>
      <div className="nexus-dashboard-v2__collection-progress">
        <span>Indexed documents</span><b>{indexedPercent}%</b>
        <i><span style={{ width: `${indexedPercent}%` }} /></i>
      </div>
    </section>
  );
}

function LiveActivityCard({ dailyUsage, stats }: {
  dailyUsage: NonNullable<DashboardViewProps["dailyUsage"]>;
  stats: DashboardStats;
}) {
  const chartValues = dailyUsage.slice(-20).map(item => item.queries);
  const queryRate = dailyUsage.length
    ? dailyUsage.reduce((sum, item) => sum + item.queries, 0) / (dailyUsage.length * 24 * 60 * 60)
    : 0;
  const latency = Math.max(0, stats.avgResponseTimeSec ?? stats.avgResponseTime ?? 0) * 1000;
  const max = Math.max(1, ...chartValues);
  const points = chartValues.length > 1
    ? chartValues.map((value, index) => `${(index / (chartValues.length - 1)) * 100},${94 - value / max * 76}`).join(" ")
    : chartValues.length === 1 ? "0,70 100,70" : "0,94 100,94";
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__activity-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Live activity" subtitle="Recent query volume" />
      <div className="nexus-dashboard-v2__activity-summary">
        <div><strong>{Math.round(latency)} ms</strong><span>Latency</span></div>
        <div><strong>{queryRate.toFixed(1)}</strong><span>Queries/s</span></div>
        <span className="nexus-dashboard-v2__period"><i /> Live</span>
      </div>
      <div className="nexus-dashboard-v2__activity-chart">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Daily query volume">
          <defs>
            <linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#5ee8da" stopOpacity=".2" />
              <stop offset="100%" stopColor="#5ee8da" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`M ${points.replace(/ /g, " L ")} L 100 100 L 0 100 Z`} fill="url(#activity-fill)" />
          <polyline points={points} fill="none" stroke={chartValues.length ? "#62e8dd" : "#59647e"} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
          {chartValues.length > 1 && <polyline className="nexus-dashboard-v2__activity-pulse" points={points} fill="none" stroke="#f3f5f8" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="nexus-dashboard-v2__chart-grid"><i /><i /><i /></div>
        {!chartValues.length && <span className="nexus-dashboard-v2__chart-empty">No query activity recorded yet</span>}
      </div>
    </section>
  );
}

function EngineLogCard({ activities }: { activities: RecentActivity[] }) {
  const events = activities.slice(0, 7);
  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__engine-log-card nexus-motion-card rv" data-reveal data-tilt>
      <SectionHeading title="Engine log" subtitle="Recent workspace activity" />
      <div className="nexus-dashboard-v2__event-log">
        {events.length ? events.map(event => (
         <div key={event.id}>
           <i className={`event-${event.activityType}`} />
           <span>{event.title}</span>
           <time>{event.timeAgo || event.timestamp}</time>
         </div>
        )) : <p>Your workspace events will appear here as you use NEXUS.</p>}
      </div>
    </section>
  );
}

function KnowledgeCore({ stats, documentCount, nodeCount, modelSettings }: {
  stats: DashboardStats;
  documentCount: number;
  nodeCount: number;
  modelSettings?: ModelSettingsState;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [barsVisible, setBarsVisible] = useState(false);
  const ready = Math.max(0, Math.min(100, stats.groundedAnswersRate || 0));
  const accuracy = Math.max(0, Math.min(100, stats.searchAccuracyRate ?? stats.searchAccuracy ?? 0));
  const freshness = documentCount ? Math.round(Math.max(0, Math.min(100, stats.totalDocuments ? documentCount / stats.totalDocuments * 100 : 0))) : 0;
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setBarsVisible(true);
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className="nexus-dashboard-v2__core-section nexus-motion-card rv" data-reveal data-tilt>
      <div className="nexus-dashboard-v2__core-scene" aria-hidden="true">
        <div className="nexus-dashboard-v2__core-cube">
          <span>◌</span><span>▤</span><span>◎</span><span>⌕</span><span>✎</span><span>❝</span>
        </div>
        <i className="nexus-dashboard-v2__core-orbit orbit-cyan" />
        <i className="nexus-dashboard-v2__core-orbit orbit-violet" />
        <i className="nexus-dashboard-v2__core-orbit orbit-amber" />
      </div>
      <div className="nexus-dashboard-v2__core-copy">
        <span className="nexus-dashboard-v2__eyebrow">KNOWLEDGE CORE</span>
        <h2>Every file, one searchable brain</h2>
        <p>
          {modelSettings?.hybridSearch ? "Hybrid search" : "Semantic search"}, {modelSettings?.reranking ? "ranking" : "retrieval"} and
          {modelSettings?.citations ? " citations" : " source verification"} work together on your indexed passages.
        </p>
        <div className="nexus-dashboard-v2__core-count"><GitBranch size={14} /> {nodeCount.toLocaleString()} knowledge graph nodes</div>
        <div className="nexus-dashboard-v2__core-metrics">
          <div><span>Retrieval accuracy</span><strong>{accuracy.toFixed(1)}%</strong><i><b style={{ width: barsVisible ? `${accuracy}%` : "0%" }} /></i></div>
          <div><span>Citation coverage</span><strong>{ready.toFixed(1)}%</strong><i><b style={{ width: barsVisible ? `${ready}%` : "0%" }} /></i></div>
          <div><span>Index freshness</span><strong>{freshness}%</strong><i><b style={{ width: barsVisible ? `${freshness}%` : "0%" }} /></i></div>
        </div>
      </div>
    </section>
  );
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  userName,
  isLocalPreview = false,
  stats,
  recentDocuments,
  recentActivities,
  fileTypeDistribution = [],
  dailyUsage = [],
  graphData,
  modelSettings,
  onSelectTab,
  onUploadClick,
  onOpenDocViewer,
  onAskAIWithDoc,
  onDeleteDoc,
  onSelectTopic,
}) => {
  const featureGridRef = useRef<HTMLElement>(null);
  const firstName = userName.trim().split(/\s+/)[0] || "there";
  const averageLatency = Math.max(0, stats.avgResponseTimeSec ?? stats.avgResponseTime ?? 0) * 1000;

  useEffect(() => {
    const appShell = document.getElementById("nexus-app-shell");
    appShell?.classList.add("nexus-dashboard-active");
    return () => appShell?.classList.remove("nexus-dashboard-active");
  }, []);

  const showFeatures = () => {
    featureGridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div id="nexus-dashboard-view" className="nexus-dashboard-v2">
      <ScrollProgress />
      <AmbientSpace />
      <div className="nexus-dashboard-v2__ambient ambient-one" />
      <div className="nexus-dashboard-v2__ambient ambient-two" />
      <div className="nexus-dashboard-v2__ambient ambient-three" />
      <div className="nexus-dashboard-v2__wrap">
        <header className="nexus-dashboard-v2__hero rv" data-reveal>
          <div>
            <span className="nexus-dashboard-v2__eyebrow">Dashboard</span>
            <h1 aria-label={`Welcome back, ${firstName}`}>
              Welcome back, <em>{firstName}</em>
            </h1>
          </div>
          <div className="nexus-dashboard-v2__hero-actions">
            <button type="button" className="nexus-dashboard-v2__all-features" onClick={showFeatures}>
              ✦ All features
            </button>
            <span className="nexus-dashboard-v2__online">
              <i /> {isLocalPreview ? "Backend unavailable" : "RAG engine online"}
            </span>
          </div>
        </header>

        <Suspense fallback={<div className="nexus-dashboard-v2__scene-loading"><span /> Preparing the RAG pipeline…</div>}>
          <DashboardScene />
        </Suspense>
        <FlowStrip />

        <section className="nexus-dashboard-v2__metrics" aria-label="Workspace metrics">
          <article className="nexus-dashboard-v2__metric nexus-motion-card rv" data-reveal data-tilt>
            <small>Documents</small>
            <strong><Counter value={stats.totalDocuments} /></strong>
            <Sparkline color="#66e5d7" points="0,23 12,20 22,22 34,14 46,18 59,10 72,13 84,6 100,9" />
          </article>
          <article className="nexus-dashboard-v2__metric nexus-motion-card rv" data-reveal data-tilt>
            <small>Queries</small>
            <strong><Counter value={stats.totalQueries} /></strong>
            <Sparkline color="#66e5d7" points="0,26 15,18 30,24 45,10 60,14 75,6 100,8" />
          </article>
          <article className="nexus-dashboard-v2__metric nexus-motion-card rv" data-reveal data-tilt>
            <small>Grounded answers</small>
            <strong><Counter value={stats.groundedAnswersRate} suffix="%" decimals={1} /></strong>
            <Sparkline color="#66e5d7" points="0,20 15,22 30,12 45,16 60,8 75,10 100,5" />
          </article>
          <article className="nexus-dashboard-v2__metric nexus-motion-card rv" data-reveal data-tilt>
            <small>Avg. response</small>
            <strong><Counter value={averageLatency} suffix=" ms" /></strong>
            <Sparkline color="#66e5d7" points="0,6 15,12 30,8 45,18 60,14 75,22 100,24" />
          </article>
        </section>

        <div className="nexus-dashboard-v2__primary-grid">
          <AIKnowledgeAssistantCard
            onOpenDocViewer={onOpenDocViewer}
            onNavigateToChat={query => {
              if (query) onSelectTopic?.(query);
              onSelectTab("ai_chat");
            }}
          />
          <RecentDocumentsCard
            documents={recentDocuments}
            onOpen={id => id ? onOpenDocViewer?.(id) : onSelectTab("documents")}
            onUpload={onUploadClick}
            onAsk={onAskAIWithDoc}
            onDelete={onDeleteDoc}
          />
        </div>

        <div className="nexus-dashboard-v2__cards-grid">
          <AnalyticsCard distribution={fileTypeDistribution} documents={recentDocuments} />
          <StudyCard />
          <AutomationCard isLocalPreview={isLocalPreview} onOpen={() => onSelectTab("automation")} />
        </div>
        <div className="nexus-dashboard-v2__cards-grid nexus-dashboard-v2__workspace-grid">
          <IntegrationsCard />
          <TeamCard userName={userName} />
          <CollectionsCard
            documents={recentDocuments}
            stats={stats}
            onOpen={() => onSelectTab("collections")}
            onOpenDoc={onOpenDocViewer}
          />
        </div>

        <section ref={featureGridRef} id="all-features" className="nexus-dashboard-v2__feature-section">
          <h2>Everything in NEXUS</h2>
          <p>All 12 features, one tap away.</p>
          <div className="nexus-dashboard-v2__feature-grid">
            {FEATURES.map(({ title, caption, glyph, tab, isNew }) => (
              <button
                type="button"
                key={tab}
                className="nexus-dashboard-v2__feature-card nexus-motion-card rv"
                data-reveal data-tilt
                onClick={() => onSelectTab(tab)}
              >
                <span className="nexus-dashboard-v2__feature-icon">{glyph}</span>
                {isNew && <span className="nexus-dashboard-v2__feature-new">NEW</span>}
                <strong>{title}</strong>
                <span>{caption}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="nexus-dashboard-v2__activity-grid">
          <LiveActivityCard dailyUsage={dailyUsage} stats={stats} />
          <EngineLogCard activities={recentActivities} />
        </div>

        <KnowledgeCore
          stats={stats}
          documentCount={recentDocuments.filter(document => document.status === "Ready").length}
          nodeCount={graphData?.nodes.length ?? 0}
          modelSettings={modelSettings}
        />

        <div className="nexus-dashboard-v2__ticker" aria-label="NEXUS capabilities">
          <div>{[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, index) => <span key={`a-${index}`}>{item}</span>)}</div>
          <div>{[...SOURCE_TICKER_ITEMS, ...SOURCE_TICKER_ITEMS].map((item, index) => <span key={`b-${index}`}>{item}</span>)}</div>
        </div>

        <section className="nexus-dashboard-v2__timeline nexus-motion-card rv" data-reveal data-tilt>
          <p className="nexus-dashboard-v2__timeline-kicker">How NEXUS works</p>
          <h2>Four steps from files to a cited answer</h2>
          <div className="nexus-dashboard-v2__timeline-track">
            <span className="nexus-dashboard-v2__timeline-line" aria-hidden="true" />
            {[
              { title: "Upload", description: "Add PDF, DOCX, TXT or MD files." },
              { title: "Index", description: "Text is chunked and embedded." },
              { title: "Ask", description: "Question in plain language." },
              { title: "Verify", description: "See the exact file and page." },
            ].map(({ title, description }, index) => (
              <article className="nexus-dashboard-v2__timeline-step" key={title}>
                <b>{index + 1}</b>
                <strong>{title}</strong>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <div className="nexus-dashboard-v2__closing rv" data-reveal>
          <h2>Answers you can <em>check.</em></h2>
          <p>NEXUS RAG AI · Upload · Ask · Verify</p>
        </div>
      </div>
    </div>
  );
};
