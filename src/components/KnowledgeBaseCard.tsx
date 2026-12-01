import React from "react";
import { ArrowRight, Database, FileText } from "lucide-react";
import { DocumentItem } from "../types.ts";

interface KnowledgeBaseCardProps {
  totalDocuments: number;
  mostSearchedTopics: { topic: string; percentage: number; queries: number }[];
  documents: DocumentItem[];
  onPreview: (document: DocumentItem) => void;
  onViewAll: () => void;
}

export const KnowledgeBaseCard: React.FC<KnowledgeBaseCardProps> = ({
  totalDocuments,
  mostSearchedTopics,
  documents,
  onPreview,
  onViewAll
}) => {
  return (
    <div
      id="knowledge-base-analytics-card"
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-purple-400" />
          <h3 className="text-xs font-bold text-white tracking-wide">Knowledge Base</h3>
        </div>
        <button
          id="view-all-knowledge-base-button"
          onClick={onViewAll}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
        <span>Recent uploads</span>
        <span>{totalDocuments} documents</span>
      </div>
      <div className="space-y-1">
        {documents.slice(0, 4).map(document => (
          <button
            key={document.id}
            type="button"
            onClick={() => onPreview(document)}
            className="flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-purple-500/10"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-purple-400/20 bg-purple-500/10">
              <FileText className="h-3.5 w-3.5 text-purple-300" />
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-200">{document.title || document.fileName}</span>
            <span className="shrink-0 text-[9px] uppercase text-slate-500">{document.fileType || "FILE"}</span>
          </button>
        ))}
        {documents.length === 0 && (
          <p className="rounded-xl px-2.5 py-3 text-[11px] text-slate-500">Your uploaded files will appear here.</p>
        )}
      </div>

      {/* Most Searched Topics */}
      <div className="mt-2 pt-2.5 border-t border-slate-800/60">
        <p className="text-[10px] font-bold text-slate-400 tracking-wider uppercase mb-2">
          Most Searched Topics
        </p>
        <div className="flex flex-wrap gap-1.5">
          {mostSearchedTopics.slice(0, 4).map(topic => (
            <button
              key={topic.topic}
              type="button"
              onClick={onViewAll}
              className="rounded-full border border-purple-300/15 bg-white/[0.03] px-2.5 py-1 text-[10px] text-slate-300 hover:border-purple-300/40 hover:text-white"
            >
              {topic.topic} <span className="text-purple-300">{topic.percentage}%</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
