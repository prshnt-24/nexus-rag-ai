import React, { useState } from "react";
import {
  FlaskConical,
  Search,
  AlertTriangle,
  FileCheck2,
  Download,
  Loader2,
  Sparkles,
  ShieldCheck,
  ChevronRight
} from "lucide-react";
import { runResearch } from "../../services/api.ts";
import { ResearchFinding, ResearchContradiction } from "../../types.ts";

export const ResearchLabView: React.FC = () => {
  const [topic, setTopic] = useState("Distributed Transactions vs Eventual Consistency in Microservices");
  const [isRunning, setIsRunning] = useState(false);
  const [report, setReport] = useState<{
    summary: string;
    findings: ResearchFinding[];
    contradictions: ResearchContradiction[];
    sourcesUsed: string[];
  } | null>(null);

  const handleStartResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || isRunning) return;

    setIsRunning(true);
    try {
      const res = await runResearch(topic);
      setReport(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div id="research-lab-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-purple-400" />
            <span>Autonomous Research & Contradiction Lab</span>
          </h2>
          <p className="text-xs text-slate-400">
            Cross-examine multiple papers, synthesize consensus, and detect contradictions between sources.
          </p>
        </div>

        {report && (
          <div className="flex gap-2">
          <button
            onClick={() => {
              const markdown = `# Research Report: ${topic}\n\n## Executive Summary\n${report.summary}\n\n## Findings\n${report.findings.map(f => `- ${f.claim || f.description || ""}\n  Evidence: ${f.evidenceSnippet || ""}\n  Source: ${f.sourceDocument || "Unknown"}`).join("\n")}\n\n## Sources\n${report.sourcesUsed.map(s => `- ${s}`).join("\n")}\n`;
              const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
              const link = document.createElement("a");
              link.href = url;
              link.download = "nexus-research-report.md";
              link.click();
              URL.revokeObjectURL(url);
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs border border-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs border border-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
          </div>
        )}
      </div>

      {/* Input Form */}
      <form onSubmit={handleStartResearch} className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-3">
        <label className="text-xs font-semibold text-slate-300">
          Research Hypothesis or Query
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="e.g., Two-Phase Commit vs Saga Pattern in High-Throughput Fintech"
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-indigo-900/50 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          <button
            type="submit"
            disabled={isRunning || !topic.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 disabled:opacity-40 transition-all"
          >
            {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isRunning ? "Synthesizing..." : "Run Deep Research"}</span>
          </button>
        </div>
      </form>

      {/* Report Display */}
      {report && (
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Executive Summary */}
          <div className="p-5 rounded-2xl bg-[#080d24] border border-indigo-900/40 space-y-2">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>Multi-Source Executive Synthesis</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {report.summary}
            </p>
            <div className="pt-2 flex flex-wrap gap-2 text-[10px] text-slate-400">
              <span className="font-semibold text-purple-400">Sources Analyzed:</span>
              {report.sourcesUsed.map((s, i) => (
                <span key={i} className="px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                  {s}
                </span>
              ))}
            </div>
          </div>

          {/* Key Findings */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider text-slate-400">
              Key Evidentiary Findings ({report.findings.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.findings.map(f => (
                <div
                  key={f.id}
                  className="p-4 rounded-xl bg-[#060a1c] border border-indigo-950/80 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-white">{f.claim}</span>
                    <span className="text-emerald-400 bg-emerald-950/40 px-1.5 py-0.5 rounded font-mono text-[10px] border border-emerald-500/30">
                      {typeof (f.confidenceScore ?? f.confidence) === "number"
                        ? `${Math.round((f.confidenceScore ?? f.confidence ?? 0) * 100)}% Match`
                        : "Source-grounded"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {f.evidenceSnippet}
                  </p>
                  <div className="text-[10px] text-purple-400 flex items-center gap-1 font-mono">
                    <span>Source: {f.sourceDocument}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Contradictions Detected */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span>Contradictions & Trade-off Discrepancies ({report.contradictions.length})</span>
            </h3>
            <div className="space-y-3">
              {report.contradictions.map(c => (
                <div
                  key={c.id}
                  className="p-4 rounded-xl bg-amber-950/10 border border-amber-500/25 space-y-3"
                >
                  <h4 className="text-xs font-bold text-white">{c.pointOfConflict}</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                      <p className="text-[10px] font-bold text-blue-400 mb-1">{c.sourceA}</p>
                      <p className="text-slate-300 text-[11px] leading-relaxed">"{c.claimA}"</p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800">
                      <p className="text-[10px] font-bold text-purple-400 mb-1">{c.sourceB}</p>
                      <p className="text-slate-300 text-[11px] leading-relaxed">"{c.claimB}"</p>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-950/20 border border-emerald-500/30 text-xs">
                    <p className="text-[10px] font-bold text-emerald-400 mb-0.5">Synthesis / Resolution</p>
                    <p className="text-slate-200 text-[11px] leading-relaxed">{c.synthesis}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
