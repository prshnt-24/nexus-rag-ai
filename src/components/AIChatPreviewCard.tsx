import React from "react";
import { ArrowRight, MessageSquareText, Clock } from "lucide-react";
import { Conversation } from "../types.ts";

interface AIChatPreviewCardProps {
  conversations: Conversation[];
  onOpenConversation: (id: string) => void;
  onViewAll: () => void;
}

export const AIChatPreviewCard: React.FC<AIChatPreviewCardProps> = ({
  conversations,
  onOpenConversation,
  onViewAll
}) => {
  return (
    <div
      id="ai-chat-preview-card"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold text-white tracking-wide">AI Chat Preview</h3>
        <button
          id="view-all-chats-button"
          onClick={onViewAll}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="space-y-2">
        {conversations.slice(0, 5).map(conv => (
          <div
            key={conv.id}
            onClick={() => onOpenConversation(conv.id)}
            className="flex items-center justify-between p-2 rounded-xl bg-slate-900/40 hover:bg-slate-800/70 border border-slate-800/40 cursor-pointer transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-indigo-950/60 border border-indigo-500/20 flex items-center justify-center shrink-0 text-purple-400">
                <MessageSquareText className="w-3.5 h-3.5" />
              </div>
              <p className="text-[11px] font-semibold text-slate-200 truncate group-hover:text-purple-300 transition-colors">
                {conv.title}
              </p>
            </div>
            <span className="text-[10px] text-slate-500 shrink-0 ml-2 font-mono">
              {conv.updatedAt}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
