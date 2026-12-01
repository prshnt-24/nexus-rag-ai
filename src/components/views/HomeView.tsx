import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { CSSProperties, PointerEvent } from "react";

interface HomeViewProps {
  onSelectTab: (tab: string) => void;
}

const proofPoints = [
  "PDF, DOCX and Markdown",
  "Hybrid search",
  "Reranked passages",
  "Page-level citations",
  "Ask in your own words",
];

const bookLayers = Array.from({ length: 6 }, (_, index) => index);
const bookPages = Array.from({ length: 5 }, (_, index) => index);

export function HomeView({ onSelectTab }: HomeViewProps) {
  const experienceRef = useRef<HTMLElement>(null);
  const [bookOpen, setBookOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setBookOpen(true), 1300);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const section = experienceRef.current;
    if (!section) return;

    const updateProgress = () => {
      const bounds = section.getBoundingClientRect();
      const scrollable = Math.max(1, section.offsetHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, -bounds.top / scrollable));
      section.style.setProperty("--progress", String(progress));
      section.style.setProperty("--title-a", String(Math.max(0, 1 - progress * 2.2)));
      section.style.setProperty("--title-b", String(Math.max(0, Math.min(1, (progress - 0.35) * 2.2))));
    };

    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("resize", updateProgress);
    };
  }, []);

  const tiltBook = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    event.currentTarget.style.setProperty("--rotate-y", `${-24 + x * 40}deg`);
    event.currentTarget.style.setProperty("--rotate-x", `${-14 - y * 30}deg`);
  };

  const resetBookTilt = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty("--rotate-y", "-24deg");
    event.currentTarget.style.setProperty("--rotate-x", "-14deg");
  };

  return (
    <div id="nexus-home-view" className="nexus-ref-home">
      <section className="nexus-ref-hero">
        <div className="nexus-ref-hero__content">
          <p className="nexus-ref-kicker">Upload, ask and verify</p>
          <h1>Ask your documents anything.<br /><span>Upload. Ask. Verify.</span></h1>
          <p className="nexus-ref-hero__subtitle">
            NEXUS reads your notes, reports and slides, then answers with the exact pages it used.
            Built for students and teams.
          </p>
          <div className="nexus-ref-hero__actions">
            <button type="button" className="nexus-ref-pill" onClick={() => onSelectTab("dashboard")}>
              Open dashboard <b aria-hidden="true">→</b>
            </button>
            <button type="button" className="nexus-ref-pill nexus-ref-pill--outline" onClick={() => onSelectTab("overview")}>
              See all features
            </button>
          </div>
          <div className="nexus-ref-book-scene">
            <div
              className={`nexus-ref-book-wrap ${bookOpen ? "is-open" : ""}`}
              onPointerMove={tiltBook}
              onPointerLeave={resetBookTilt}
              onClick={() => setBookOpen(open => !open)}
              role="button"
              tabIndex={0}
              aria-label={bookOpen ? "Close the NEXUS book" : "Open the NEXUS book"}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setBookOpen(open => !open);
                }
              }}
            >
              <div className="nexus-ref-book">
                <div className="nexus-ref-book__back" />
                <div className="nexus-ref-book__spine" />
                {bookLayers.map(index => <i className="nexus-ref-book__sheet" style={{ "--layer": index } as CSSProperties} key={`sheet-${index}`} />)}
                {bookPages.map(index => (
                  <div className="nexus-ref-book__page" style={{ "--page": index } as CSSProperties} key={`page-${index}`}>
                    <div className="nexus-ref-book__page-front">{Array.from({ length: 7 }, (_, line) => <u key={line} />)}</div>
                    <div className="nexus-ref-book__page-back">{Array.from({ length: 6 }, (_, line) => <u key={line} />)}</div>
                  </div>
                ))}
                <div className="nexus-ref-book__cover">
                  <span className="nexus-ref-book__logo">N</span>
                  <b>NEXUS</b>
                  <small>RAG AI</small>
                </div>
                <div className="nexus-ref-book__inside" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="nexus-ref-wrap">
        <div className="nexus-ref-ticker" aria-label="NEXUS capabilities">
          <div>{[...proofPoints, ...proofPoints].map((point, index) => <span key={`${point}-${index}`}>{point}</span>)}</div>
        </div>
      </div>

      <section className="nexus-ref-experience" ref={experienceRef} aria-label="Explore the NEXUS pipeline">
        <div className="nexus-ref-experience__sticky">
          <div className="nexus-ref-experience__card">
            <div className="nexus-ref-experience__glow" />
            <i className="nexus-ref-page nexus-ref-page--one" />
            <i className="nexus-ref-page nexus-ref-page--two" />
            <i className="nexus-ref-page nexus-ref-page--three" />
            <div className="nexus-ref-experience__title nexus-ref-experience__title--first">
              <h2>Read less. Know more.</h2>
              <span>Scroll to explore</span>
            </div>
            <div className="nexus-ref-experience__title nexus-ref-experience__title--last">
              <h2>Upload. Ask. Verify.</h2>
              <p>Your documents become answers you can check.</p>
              <button type="button" className="nexus-ref-pill" onClick={() => onSelectTab("dashboard")}>
                Watch it work <b aria-hidden="true">→</b>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="nexus-ref-how nexus-ref-wrap">
        <p className="nexus-ref-kicker nexus-ref-center">How NEXUS works</p>
        <h2 className="nexus-ref-section-title nexus-ref-center">Get answers with confidence</h2>
        <p className="nexus-ref-muted nexus-ref-center">Four steps from a pile of files to a cited answer.</p>
        <article className="nexus-ref-step" style={{ "--step": 0 } as CSSProperties}>
          <small>Step 1: Upload</small><h3>Add your documents</h3>
          <p>PDF, DOCX and Markdown files go into one knowledge base.</p>
        </article>
        <article className="nexus-ref-step" style={{ "--step": 1 } as CSSProperties}>
          <small>Step 2: Index</small><h3>NEXUS reads every page</h3>
          <p>Pages are split and embedded so they can be searched by meaning, not just keywords.</p>
        </article>
        <article className="nexus-ref-step" style={{ "--step": 2 } as CSSProperties}>
          <small>Step 3: Ask</small><h3>Ask in your own words</h3>
          <p>Hybrid search and reranking find the best passages.</p>
        </article>
        <article className="nexus-ref-step" style={{ "--step": 3 } as CSSProperties}>
          <small>Step 4: Verify</small><h3>Check the sources</h3>
          <p>Every answer lists the file and page it came from.</p>
        </article>
      </section>

      <div className="nexus-ref-wrap">
        <section className="nexus-ref-cta">
          <h2>When exams are near, answers should be fast.</h2>
          <p>Open the dashboard and watch a question turn into a cited answer.</p>
          <button type="button" className="nexus-ref-pill" onClick={() => onSelectTab("dashboard")}>
            Open dashboard <ArrowRight size={16} aria-hidden="true" />
          </button>
        </section>
      </div>
    </div>
  );
}
