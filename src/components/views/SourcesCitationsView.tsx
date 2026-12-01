import React, { useEffect, useState } from "react";
import { FileCheck2, Search, ExternalLink, ShieldCheck, FileText } from "lucide-react";
import { Citation } from "../../types.ts";
import { fetchCitations } from "../../services/api.ts";

interface SourcesCitationsViewProps {
  onOpenDocViewer: (docId: string) => void;
}

export const SourcesCitationsView: React.FC<SourcesCitationsViewProps> = ({ onOpenDocViewer }) => {
  const [search, setSearch] = useState("");
  const [citations, setCitations] = useState<(Citation & { documentCategory: string; dateCited: string })[]>([]);

  useEffect(() => {
    fetchCitations()
      .then(rows => setCitations(rows.map(row => ({
        ...row,
        documentCategory: row.documentCategory || "General",
        dateCited: row.createdAt ? new Date(row.createdAt).toLocaleString() : "Recently"
      }))))
      .catch(() => setCitations([]));
  }, []);

  const filtered = citations.filter(c =>
    (c.fileName || "").toLowerCase().includes(search.toLowerCase()) ||
    (c.snippet || "").toLowerCase().includes(search.toLowerCase()) ||
    (c.documentCategory || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div id="sources-citations-view" className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
          <FileCheck2 className="w-5 h-5 text-purple-400" />
          <span>Verifiable Sources & Citations Index</span>
        </h2>
        <p className="text-xs text-slate-400">
          Trace every AI assertion directly back to its source document page, paragraph, and vector chunk.
        </p>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search citations by text excerpt, document, or category..."
          className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-900 border border-indigo-900/50 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
        />
      </div>

      <div className="space-y-3">
        {filtered.map((cit, idx) => (
          <div
            key={idx}
            className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 hover:border-purple-500/40 transition-all space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-bold text-white">{cit.fileName}</span>
                <span className="px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 text-[10px] border border-purple-500/30">
                  Page {cit.pageNumber}
                </span>
                <span className="text-[10px] text-slate-400">
                  Chunk #{cit.chunkIndex}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/30 font-mono">
                  <ShieldCheck className="w-3 h-3" />
                  {Math.round(cit.relevanceScore * 100)}% Match
                </span>
                <button
                  onClick={() => onOpenDocViewer(cit.documentId)}
                  className="text-xs text-purple-400 hover:text-purple-300 flex items-center gap-1 ml-2 font-medium"
                >
                  <span>Open Source</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>

            <blockquote className="p-3 rounded-xl bg-slate-900/70 border-l-2 border-purple-500 text-xs text-slate-300 italic leading-relaxed">
              "{cit.snippet}"
            </blockquote>

            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>Category: {cit.documentCategory}</span>
              <span>Cited: {cit.dateCited}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
