import React from "react";
import {
  Upload,
  MessageSquarePlus,
  Search,
  GraduationCap,
  FolderPlus,
  BarChart3
} from "lucide-react";

interface QuickActionsCardProps {
  onUploadDocument: () => void;
  onNewChat: () => void;
  onResearchMode: () => void;
  onStudyAssistant: () => void;
  onCreateCollection: () => void;
  onViewAnalytics: () => void;
}

export const QuickActionsCard: React.FC<QuickActionsCardProps> = ({
  onUploadDocument,
  onNewChat,
  onResearchMode,
  onStudyAssistant,
  onCreateCollection,
  onViewAnalytics
}) => {
  const actions = [
    {
      id: "qa-upload",
      title: "Upload Document",
      desc: "PDF, DOCX, TXT, etc.",
      icon: Upload,
      color: "text-amber-400",
      bg: "bg-amber-950/30 border-amber-500/20",
      onClick: onUploadDocument
    },
    {
      id: "qa-chat",
      title: "New Chat",
      desc: "Start a new conversation",
      icon: MessageSquarePlus,
      color: "text-purple-400",
      bg: "bg-purple-950/30 border-purple-500/20",
      onClick: onNewChat
    },
    {
      id: "qa-research",
      title: "Research Mode",
      desc: "Deep research & analysis",
      icon: Search,
      color: "text-cyan-400",
      bg: "bg-cyan-950/30 border-cyan-500/20",
      onClick: onResearchMode
    },
    {
      id: "qa-study",
      title: "Study Assistant",
      desc: "Generate notes, MCQs, etc.",
      icon: GraduationCap,
      color: "text-pink-400",
      bg: "bg-pink-950/30 border-pink-500/20",
      onClick: onStudyAssistant
    },
    {
      id: "qa-collection",
      title: "Create Collection",
      desc: "Organize your documents",
      icon: FolderPlus,
      color: "text-emerald-400",
      bg: "bg-emerald-950/30 border-emerald-500/20",
      onClick: onCreateCollection
    },
    {
      id: "qa-analytics",
      title: "View Analytics",
      desc: "Track your progress",
      icon: BarChart3,
      color: "text-blue-400",
      bg: "bg-blue-950/30 border-blue-500/20",
      onClick: onViewAnalytics
    }
  ];

  return (
    <div
      id="quick-actions-card"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300"
    >
      <h3 className="text-xs font-bold text-white tracking-wide mb-3">Quick Actions</h3>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {actions.map(act => {
          const Icon = act.icon;
          return (
            <button
              key={act.id}
              id={act.id}
              onClick={act.onClick}
              className="p-3 rounded-xl bg-slate-900/40 hover:bg-slate-800/80 border border-slate-800/60 hover:border-purple-500/40 transition-all text-left flex flex-col justify-between group active:scale-95 shadow-sm"
            >
              <div className={`w-8 h-8 rounded-lg ${act.bg} border flex items-center justify-center ${act.color} mb-2 group-hover:scale-110 transition-transform`}>
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-slate-200 group-hover:text-white leading-tight">
                  {act.title}
                </p>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">
                  {act.desc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
