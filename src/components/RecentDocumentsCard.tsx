import React from "react";
import { ArrowRight, FileText, MoreVertical, Eye, Trash2, MessageSquare } from "lucide-react";
import { DocumentItem } from "../types.ts";

interface RecentDocumentsCardProps {
  documents: DocumentItem[];
  onViewAll: () => void;
  onPreview: (doc: DocumentItem) => void;
  onAskAI: (doc: DocumentItem) => void;
  onDelete: (id: string) => void;
}

export const RecentDocumentsCard: React.FC<RecentDocumentsCardProps> = ({
  documents,
  onViewAll,
  onPreview,
  onAskAI,
  onDelete
}) => {
  const getFileBadgeColor = (type?: string) => {
    switch ((type || "").toUpperCase()) {
      case "PDF":
        return "bg-red-500/20 text-red-300 border-red-500/30";
      case "DOCX":
        return "bg-blue-500/20 text-blue-300 border-blue-500/30";
      case "TXT":
        return "bg-cyan-500/20 text-cyan-300 border-cyan-500/30";
      case "CSV":
        return "bg-amber-500/20 text-amber-300 border-amber-500/30";
      default:
        return "bg-purple-500/20 text-purple-300 border-purple-500/30";
    }
  };

  return (
    <div
      id="recent-documents-card"
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold text-white tracking-wide">Recent Documents</h3>
        <button
          id="view-all-documents-button"
          onClick={onViewAll}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="space-y-2.5">
        {documents.slice(0, 5).map(doc => (
          <div
            key={doc.id}
            className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/40 hover:bg-slate-800/70 border border-slate-800/50 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold border ${getFileBadgeColor(doc.fileType)}`}>
                <FileText className="w-4 h-4" />
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-200 truncate group-hover:text-white">
                  {doc.fileName}
                </p>
                <p className="text-[10px] text-slate-400">
                  {doc.formattedSize} • {doc.category}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-indigo-950/70 text-indigo-300 border border-indigo-500/30">
                {doc.category}
              </span>

              {/* Action buttons */}
              <button
                onClick={() => onPreview(doc)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-700/60 transition-colors"
                title="Preview document"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onAskAI(doc)}
                className="p-1 rounded-md text-purple-400 hover:text-purple-300 hover:bg-purple-950/50 transition-colors"
                title="Ask AI about this"
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
