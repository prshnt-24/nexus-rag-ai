import React, { useEffect, useState } from "react";
import { Check, Clock3, Copy, ExternalLink, FileText, LoaderCircle, ShieldCheck } from "lucide-react";
import { askAI } from "../services/api.ts";
import { Citation } from "../types.ts";

interface AIKnowledgeAssistantCardProps {
  onOpenDocViewer?: (docId: string) => void;
  onNavigateToChat?: (initialQuery?: string) => void;
}

const QUICK_PROMPTS = [
  "What is BCNF normalization?",
  "Explain K-means",
  "What is deadlock?",
  "What is overfitting?",
];

export const AIKnowledgeAssistantCard: React.FC<AIKnowledgeAssistantCardProps> = ({
  onOpenDocViewer,
  onNavigateToChat,
}) => {
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState<{
    answer: string;
    citations: Citation[];
    confidence: number;
    responseTime: number;
  } | null>(null);
  const [displayedAnswer, setDisplayedAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!response?.answer) {
      setDisplayedAnswer("");
      return;
    }
    const text = response.answer;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayedAnswer(text);
      return;
    }
    let position = 0;
    setDisplayedAnswer("");
    const timer = window.setInterval(() => {
      position = Math.min(text.length, position + 3);
      setDisplayedAnswer(text.slice(0, position));
      if (position >= text.length) window.clearInterval(timer);
    }, 13);
    return () => window.clearInterval(timer);
  }, [response?.answer]);

  const handleAsk = async (prompt = query) => {
    const question = prompt.trim();
    if (!question || isLoading) return;
    setQuery(question);
    setError(null);
    setResponse(null);
    setIsLoading(true);
    try {
      const result = await askAI(question);
      setResponse({
        answer: result.answer,
        citations: result.citations,
        confidence: result.confidence,
        responseTime: result.responseTime,
      });
    } catch (requestError) {
      console.error("Ask AI error:", requestError);
      setError(requestError instanceof Error ? requestError.message : "Could not get an answer. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!response) return;
    try {
      await navigator.clipboard.writeText(response.answer);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (copyError) {
      console.error("Could not copy the answer:", copyError);
      setError("Could not copy the answer to your clipboard.");
    }
  };

  const confidence = response ? Math.max(0, Math.min(1, response.confidence)) : 0;
  const grounded = Boolean(response?.citations.length && confidence >= 0.45);

  return (
    <section className="nexus-dashboard-v2__card nexus-dashboard-v2__ask-card nexus-motion-card rv" data-reveal data-tilt>
      <div className="nexus-dashboard-v2__ask-heading">
        <div>
          <h2>Ask your documents</h2>
          <p>Answers come from your files, with the page cited.</p>
        </div>
      </div>

      <form className="nexus-dashboard-v2__ask-form" onSubmit={event => {
        event.preventDefault();
        void handleAsk();
      }}>
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Ask a question..."
          aria-label="Ask your documents"
          disabled={isLoading}
        />
        <button type="submit" disabled={!query.trim() || isLoading} aria-label="Ask question">
          {isLoading ? <LoaderCircle size={16} className="spin" /> : "Ask"}
        </button>
      </form>

      <div className="nexus-dashboard-v2__prompt-row">
        <span>TRY</span>
        {QUICK_PROMPTS.map(prompt => (
          <button type="button" key={prompt} disabled={isLoading} onClick={() => void handleAsk(prompt)}>{prompt}</button>
        ))}
      </div>

      {isLoading && (
        <div className="nexus-dashboard-v2__answer-loading" role="status">
          <span /><span /><span /> Searching your indexed documents…
        </div>
      )}
      {error && <div className="nexus-dashboard-v2__ask-error" role="alert">{error}</div>}
      {response && !isLoading && (
        <div className="nexus-dashboard-v2__answer-panel">
          <span className="nexus-dashboard-v2__confidence">
            <svg viewBox="0 0 64 64" aria-label={`${Math.round(confidence * 100)} percent confidence`}>
              <circle cx="32" cy="32" r="28" fill="none" stroke="#222229" strokeWidth="3" />
              <circle
                cx="32" cy="32" r="28" fill="none" stroke={grounded ? "#34d399" : "#ffb347"} strokeWidth="3"
                strokeDasharray={`${confidence * 175.9} 175.9`}
                strokeLinecap="round"
                transform="rotate(-90 32 32)"
              />
            </svg>
            <b>{Math.round(confidence * 100)}%</b>
          </span>
          <div className="nexus-dashboard-v2__answer-content">
            <div className="nexus-dashboard-v2__answer-meta">
              <span className={grounded ? "answer-grounded" : "answer-weak"}>
                <ShieldCheck size={14} /> {grounded ? "GROUNDED ANSWER" : "INSUFFICIENT EVIDENCE"}
              </span>
              <span className="nexus-dashboard-v2__answer-time"><Clock3 size={12} /> {response.responseTime}s</span>
            </div>
            <p className="nexus-dashboard-v2__answer-text">{displayedAnswer}{displayedAnswer.length < response.answer.length && <i />}</p>
            {response.citations.length > 0 && (
              <div className="nexus-dashboard-v2__citations">
                <span className="nexus-dashboard-v2__mini-label">SOURCES</span>
                {response.citations.map((citation, index) => (
                  <button
                    type="button"
                    key={`${citation.documentId}-${citation.pageNumber}-${index}`}
                    onClick={() => onOpenDocViewer?.(citation.documentId)}
                    title={`Open ${citation.fileName}, page ${citation.pageNumber}`}
                  >
                    <FileText size={12} /><strong>{citation.fileName}</strong><i>p. {citation.pageNumber}</i>
                  </button>
                ))}
              </div>
            )}
            <div className="nexus-dashboard-v2__answer-actions">
              <button type="button" onClick={() => void handleCopy()}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy"}</button>
              {onNavigateToChat && <button type="button" onClick={() => onNavigateToChat(query)}>Continue in chat <ExternalLink size={12} /></button>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
