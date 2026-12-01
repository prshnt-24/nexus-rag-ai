import { Fragment, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import type { DashboardStats } from "../../types.ts";

interface OverviewViewProps {
  stats: DashboardStats;
  onSelectTab: (tab: string) => void;
}

interface OverviewFeature {
  id: string;
  title: string;
  description: string;
  icon: string;
  symbol: string;
  details: string[];
}

const features: OverviewFeature[] = [
  { id: "ai_chat", title: "AI Chat", description: "Ask in plain language and get grounded answers.", icon: "M4 5h16v11H9l-5 4z", symbol: "◌", details: ["Answers name the file and page", "Works on every text file you upload", "Sources and top-k follow your settings"] },
  { id: "documents", title: "Documents", description: "Upload and manage your files.", icon: "M7 3h7l4 4v14H7zM14 3v4h4", symbol: "▤", details: ["Upload .txt and .md to index them", "PDF and DOCX are listed only", "Delete files any time"] },
  { id: "knowledge_base", title: "Knowledge Base", description: "See how your files are stored and searched.", icon: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6", symbol: "◎", details: ["File type split", "Chunks per document", "The document to answer pipeline"] },
  { id: "research_lab", title: "Research Lab", description: "Rank passages across all your documents.", icon: "M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3", symbol: "⌕", details: ["Ranked passages with scores", "Compare the top two sources", "Send a result to chat"] },
  { id: "study_assistant", title: "Study Assistant", description: "Flashcards and quizzes from your notes.", icon: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5", symbol: "✎", details: ["Flip flashcards", "Five-question quiz", "Score at the end"] },
  { id: "collections", title: "Collections", description: "Group files by subject or exam.", icon: "M3 6h6l2 2h10v11H3z", symbol: "▣", details: ["Create collections", "Add and remove files", "Keep exam material together"] },
  { id: "sources_citations", title: "Sources & Citations", description: "Every source your answers used.", icon: "M7 7h4v5a4 4 0 0 1-4 4M15 7h4v5a4 4 0 0 1-4 4", symbol: "❝", details: ["Copy a citation", "See the exact passage", "Newest first"] },
  { id: "analytics", title: "Analytics", description: "Accuracy, speed and recent activity.", icon: "M5 20V10M12 20V4M19 20v-7", symbol: "◔", details: ["Grounded answer rate", "Average response time", "Recent questions"] },
  { id: "integrations", title: "Integrations", description: "Connect your tools.", icon: "M13 2L5 14h6l-1 8 8-12h-6z", symbol: "⚡", details: ["Drive, Notion, Slack and GitHub", "Demo toggles only"] },
  { id: "team_workspace", title: "Team Workspace", description: "Share a knowledge base.", icon: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 20c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M17 15c2.5 0 4 1.8 4 4", symbol: "☰", details: ["Member list and roles", "Invite by email", "Demo only"] },
  { id: "automation", title: "Automation", description: "Rules that run on your files.", icon: "M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5", symbol: "⟳", details: ["Auto-index and digest rules", "Run now with a log"] },
  { id: "settings", title: "Settings", description: "Models and search options.", icon: "M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4", symbol: "⚙", details: ["Pick models", "Hybrid search, ranking and citations", "Sources per answer"] },
];

const stages = ["Document", "Parser", "Chunking", "Embedding", "Retrieval", "Context", "Model", "Answer"];
const isDemo = (feature: OverviewFeature) => /integ|team|auto/.test(feature.id);
const formatCount = (value: number, precision: number, suffix: string) =>
  `${value.toFixed(precision)}${suffix}`;

export function OverviewView({ stats }: OverviewViewProps) {
  const [activeStage, setActiveStage] = useState(0);
  const [selectedFeature, setSelectedFeature] = useState<OverviewFeature | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const overviewRef = useRef<HTMLDivElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const summary = [
    { label: "Documents", value: stats.totalDocuments, precision: 0, suffix: "" },
    { label: "Chunks", value: stats.totalChunks, precision: 0, suffix: "" },
    { label: "Queries", value: stats.totalQueries, precision: 0, suffix: "" },
    { label: "Grounded", value: stats.groundedAnswersRate, precision: 1, suffix: "%" },
    { label: "Storage", value: stats.storageUsedGB, precision: 1, suffix: " GB" },
  ];

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => setActiveStage(stage => (stage + 1) % stages.length), 700);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    const heading = overviewRef.current?.querySelector("h1");
    if (!heading) return;
    const text = heading.textContent || "";
    const alphabet = "01<>/#$%&*+=";
    const startedAt = performance.now();
    let frame = 0;
    const scramble = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 1100);
      heading.textContent = Array.from(text, (character, index) =>
        character === " " || index < text.length * progress
          ? character
          : alphabet[Math.floor(Math.random() * alphabet.length)]
      ).join("");
      if (progress < 1) frame = window.requestAnimationFrame(scramble);
      else heading.textContent = text;
    };
    frame = window.requestAnimationFrame(scramble);
    return () => {
      window.cancelAnimationFrame(frame);
      heading.textContent = text;
    };
  }, [reducedMotion]);

  const updateCardTilt = (event: ReactPointerEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    event.currentTarget.style.setProperty("--ry", `${(x - 0.5) * 14}deg`);
    event.currentTarget.style.setProperty("--rx", `${(0.5 - y) * 14}deg`);
    event.currentTarget.style.setProperty("--mx", `${x * 100}%`);
    event.currentTarget.style.setProperty("--my", `${y * 100}%`);
  };

  const resetCardTilt = (event: ReactPointerEvent<HTMLElement>) => {
    event.currentTarget.style.setProperty("--rx", "0deg");
    event.currentTarget.style.setProperty("--ry", "0deg");
  };

  useEffect(() => {
    const root = overviewRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>(".nexus-ref-stat, .nexus-ref-feature, .nexus-ref-flow"));
    const formatTarget = (card: HTMLElement) => {
      const value = card.querySelector<HTMLElement>("[data-count]");
      if (!value) return;
      value.textContent = formatCount(
        Number(value.dataset.count),
        Number(value.dataset.precision),
        value.dataset.suffix || ""
      );
    };

    if (reducedMotion) {
      targets.forEach(target => {
        target.classList.add("in");
        formatTarget(target);
      });
      return;
    }

    let frames: number[] = [];
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const card = entry.target as HTMLElement;
        card.classList.add("in");
        const value = card.querySelector<HTMLElement>("[data-count]");
        if (value) {
          const target = Number(value.dataset.count);
          const precision = Number(value.dataset.precision);
          const suffix = value.dataset.suffix || "";
          const startedAt = performance.now() + 200;
          const animate = (now: number) => {
            const progress = Math.max(0, Math.min(1, (now - startedAt) / 1400));
            const eased = 1 - Math.pow(1 - progress, 3);
            value.textContent = formatCount(target * eased, precision, suffix);
            if (progress < 1) frames.push(window.requestAnimationFrame(animate));
          };
          frames.push(window.requestAnimationFrame(animate));
        }
        observer.unobserve(card);
      });
    }, { threshold: 0.15 });

    targets.forEach(target => observer.observe(target));
    return () => {
      observer.disconnect();
      frames.forEach(frame => window.cancelAnimationFrame(frame));
    };
  }, [
    reducedMotion,
    stats.totalDocuments,
    stats.totalChunks,
    stats.totalQueries,
    stats.groundedAnswersRate,
    stats.storageUsedGB,
  ]);

  useEffect(() => {
    if (!selectedFeature) return;
    closeButtonRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedFeature(null);
        window.requestAnimationFrame(() => lastTriggerRef.current?.focus());
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedFeature]);

  useEffect(() => {
    let frame = 0;
    const updateProgress = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
        setScrollProgress(scrollableHeight > 0 ? window.scrollY / scrollableHeight * 100 : 0);
      });
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    updateProgress();
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const closeFeature = () => {
    setSelectedFeature(null);
    window.requestAnimationFrame(() => lastTriggerRef.current?.focus());
  };

  return (
    <>
      <div id="nexus-overview-view" className="nexus-ref-overview nexus-ref-wrap" ref={overviewRef}>
        <div className="nexus-ref-overview__scroll-progress" style={{ width: `${scrollProgress}%` }} aria-hidden="true" />
        <section className="nexus-ref-overview__hero">
          <div>
            <p className="nexus-ref-kicker">Overview</p>
            <h1 className="nexus-ref-section-title nexus-ref-overview__title">Everything NEXUS can do</h1>
            <p className="nexus-ref-muted">All features in one place. Open a workspace feature to use your connected account and data.</p>
          </div>
          <div
            className="nexus-ref-overview__scene"
            aria-hidden="true"
            onPointerMove={event => {
              const x = event.clientX / window.innerWidth - 0.5;
              const y = event.clientY / window.innerHeight - 0.5;
              event.currentTarget.style.setProperty("--ry", `${x * 40}deg`);
              event.currentTarget.style.setProperty("--rx", `${y * -40}deg`);
            }}
            onPointerLeave={event => {
              event.currentTarget.style.setProperty("--rx", "0deg");
              event.currentTarget.style.setProperty("--ry", "0deg");
            }}
          >
            <div className="nexus-ref-overview__cube">
              {["◌", "▤", "◎", "⌕", "✎", "❝"].map((symbol, index) => <span key={index}>{symbol}</span>)}
            </div>
            <i className="nexus-ref-overview__orbit nexus-ref-overview__orbit--one" />
            <i className="nexus-ref-overview__orbit nexus-ref-overview__orbit--two" />
            <i className="nexus-ref-overview__orbit nexus-ref-overview__orbit--three" />
          </div>
        </section>

        <div className="nexus-ref-stats">
          {summary.map((item, index) => (
            <div className="nexus-ref-card nexus-ref-stat rv" onPointerMove={updateCardTilt} onPointerLeave={resetCardTilt} style={{ transitionDelay: `${index * 80}ms` }} key={item.label}>
              <small>{item.label}</small>
              <b
                data-count={item.value}
                data-precision={item.precision}
                data-suffix={item.suffix}
              >
                {reducedMotion ? formatCount(item.value, item.precision, item.suffix) : `0${item.suffix}`}
              </b>
              <i aria-hidden="true" />
            </div>
          ))}
        </div>

        <div className="nexus-ref-feature-grid">
          {features.map((feature, index) => {
            const demoOnly = isDemo(feature);
            return (
              <button
                type="button"
                className="nexus-ref-card nexus-ref-feature"
                key={feature.id}
                style={{ "--order": index % 4 } as CSSProperties}
                onPointerMove={updateCardTilt}
                onPointerLeave={resetCardTilt}
                onClick={event => {
                  lastTriggerRef.current = event.currentTarget;
                  setSelectedFeature(feature);
                }}
              >
                <em className={`nexus-ref-feature__status ${demoOnly ? "is-demo" : ""}`}>{demoOnly ? "Demo" : "Live"}</em>
                <span className="nexus-ref-feature__icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={feature.icon} /></svg>
                </span>
                <b>{feature.title}</b>
                <span className="nexus-ref-feature__description">{feature.description}</span>
                <span className="nexus-ref-feature__link">Open feature →</span>
              </button>
            );
          })}
        </div>

        <div className="nexus-ref-overview__ticker" aria-hidden="true">
          {[features, [...features].reverse()].map((row, rowIndex) => (
            <div className={rowIndex === 1 ? "is-reverse" : ""} key={rowIndex}>
              {[...row, ...row].map((feature, index) => <span key={`${feature.id}-${index}`}>{feature.title}</span>)}
            </div>
          ))}
        </div>

        <section className="nexus-ref-card nexus-ref-flow rv" onPointerMove={updateCardTilt} onPointerLeave={resetCardTilt} style={{ transitionDelay: "160ms" }}>
          <h2>From document to grounded answer</h2>
          <div className="nexus-ref-flow__stages" aria-label="RAG processing pipeline">
            {stages.map((stage, index) => (
              <Fragment key={stage}>
                {index > 0 && <span className="nexus-ref-flow__arrow" aria-hidden="true" />}
                <div className={`nexus-ref-flow__stage ${index === activeStage ? "is-active" : ""}`}>
                  <i>{index + 1}</i>{stage}
                </div>
              </Fragment>
            ))}
          </div>
        </section>
      </div>

      {selectedFeature && (
        <div
          className="nexus-ref-overview__overlay"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closeFeature();
          }}
        >
          <section className="nexus-ref-card nexus-ref-overview__dialog" role="dialog" aria-modal="true" aria-labelledby="nexus-overview-dialog-title">
            <span className={`nexus-ref-overview__tag ${isDemo(selectedFeature) ? "is-demo" : ""}`}>
              {isDemo(selectedFeature) ? "Demo" : "Live"}
            </span>
            <h2 id="nexus-overview-dialog-title">{selectedFeature.title}</h2>
            <p>{selectedFeature.description}</p>
            <ul>{selectedFeature.details.map(detail => <li key={detail}>{detail}</li>)}</ul>
            <button type="button" className="nexus-ref-overview__close" onClick={closeFeature} ref={closeButtonRef}>Close</button>
          </section>
        </div>
      )}
    </>
  );
}
