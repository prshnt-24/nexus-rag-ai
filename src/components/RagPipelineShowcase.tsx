import { useState } from "react";
import { ArrowRight, Bot, Braces, Database, FileText, Layers3, Search, Sparkles, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const stages: { label: string; detail: string; icon: LucideIcon }[] = [
  { label: "Document", detail: "Your source file enters the knowledge workflow.", icon: FileText },
  { label: "Parser", detail: "Readable content is extracted while page context is retained.", icon: Braces },
  { label: "Chunking", detail: "Text is organized into retrieval sized passages.", icon: Layers3 },
  { label: "Embedding", detail: "Passages are represented as semantic vectors.", icon: Sparkles },
  { label: "Supabase pgvector", detail: "Vector search makes relevant passages discoverable.", icon: Database },
  { label: "Retrieval", detail: "A question finds the closest matching passages.", icon: Search },
  { label: "Context", detail: "Source passages and page references ground the prompt.", icon: Workflow },
  { label: "Gemini", detail: "The configured language model writes from retrieved context.", icon: Bot },
  { label: "Answer", detail: "The response returns with citations when available.", icon: ArrowRight },
];

export function RagPipelineShowcase() {
  const [activeStage, setActiveStage] = useState<number | null>(null);

  return (
    <section className="nexus-pipeline nexus-glass-panel" data-reveal aria-labelledby="nexus-pipeline-title">
      <div className="nexus-pipeline__header">
        <div>
          <p className="nexus-pipeline__eyebrow"><span /> KNOWLEDGE FLOW</p>
          <h2 id="nexus-pipeline-title">From document to grounded answer</h2>
          <p className="nexus-pipeline__subhead">An interactive overview of the NEXUS RAG architecture</p>
        </div>
        <span className="nexus-pipeline__badge">SYSTEM OVERVIEW</span>
      </div>

      <div className="nexus-pipeline__scroller" aria-label="RAG architecture stages">
        <div className="nexus-pipeline__track" aria-hidden="true"><i /><i /><i /></div>
        <div className="nexus-pipeline__stages">
          {stages.map(({ label, detail, icon: Icon }, index) => (
            <button
              key={label}
              className={`nexus-pipeline__stage${activeStage === index ? " is-active" : ""}`}
              type="button"
              aria-label={`${label}: ${detail}`}
              aria-expanded={activeStage === index}
              onFocus={() => setActiveStage(index)}
              onBlur={() => setActiveStage(null)}
              onMouseEnter={() => setActiveStage(index)}
              onMouseLeave={() => setActiveStage(null)}
            >
              <span className="nexus-pipeline__node"><Icon aria-hidden="true" /></span>
              <span className="nexus-pipeline__label">{label}</span>
              <span className="nexus-pipeline__detail">{detail}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="nexus-pipeline__note">Illustrative workflow. Live processing steps are shown in the app only when their actual status is available.</p>
    </section>
  );
}
