import React, { useState, useEffect } from "react";
import { Search, X, FileText, MessageSquare, Share2, Sparkles, ArrowRight } from "lucide-react";
import { DocumentItem, Conversation } from "../types.ts";

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentItem[];
  conversations: Conversation[];
  onSelectDocument: (doc: DocumentItem) => void;
  onSelectConversation: (convId: string) => void;
  onSelectTab: (tab: string) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  documents,
  conversations,
  onSelectDocument,
  onSelectConversation,
  onSelectTab
}) => {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        // Toggle handled by parent
      } else if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredDocs = (documents || []).filter(d =>
    (d.title || "").toLowerCase().includes(query.toLowerCase()) ||
    (d.fileName || "").toLowerCase().includes(query.toLowerCase()) ||
    (d.category || "").toLowerCase().includes(query.toLowerCase())
  );

  const filteredChats = (conversations || []).filter(c =>
    (c.title || "").toLowerCase().includes(query.toLowerCase())
  );

  const quickNav = [
    { label: "AI Chat", tab: "ai_chat", icon: MessageSquare },
    { label: "Knowledge Graph", tab: "knowledge_base", icon: Share2 },
    { label: "Research Lab", tab: "research_lab", icon: Sparkles },
    { label: "Study Assistant", tab: "study_assistant", icon: Sparkles }
  ];

  return (
    <div className="nexus-modal-backdrop fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        id="global-search-dialog"
        className="nexus-modal-panel w-full max-w-2xl rounded-2xl bg-[#090e24] border border-indigo-900/60 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Input */}
        <div className="flex items-center gap-3 p-4 border-b border-indigo-950/80 bg-[#060a1b]">
          <Search className="w-5 h-5 text-purple-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search documents, topics, chats, and actions (e.g., 'DBMS', 'Normalization')..."
            className="w-full bg-transparent text-white text-sm placeholder:text-slate-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Results */}
        <div className="p-4 max-h-96 overflow-y-auto space-y-4">
          {/* Quick Navigation Commands */}
          {!query && (
            <div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                Quick Navigation
              </p>
              <div className="grid grid-cols-2 gap-2">
                {quickNav.map(n => {
                  const Icon = n.icon;
                  return (
                    <button
                      key={n.tab}
                      onClick={() => {
                        onSelectTab(n.tab);
                        onClose();
                      }}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/50 hover:bg-slate-800/80 border border-slate-800 text-xs text-slate-200 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-purple-400" />
                        <span>{n.label}</span>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Documents Found */}
          {filteredDocs.length > 0 && (
            <div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                Documents ({filteredDocs.length})
              </p>
              <div className="space-y-1.5">
                {filteredDocs.map(doc => (
                  <div
                    key={doc.id}
                    onClick={() => {
                      onSelectDocument(doc);
                      onClose();
                    }}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/40 hover:bg-slate-800/70 border border-slate-800/60 cursor-pointer text-xs group"
                  >
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 text-purple-400" />
                      <div>
                        <p className="text-white font-medium group-hover:text-purple-300">
                          {doc.fileName}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {doc.category} • {doc.formattedSize}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] text-purple-400 bg-purple-950/60 px-2 py-0.5 rounded">
                      Open Preview
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Conversations Found */}
          {filteredChats.length > 0 && (
            <div>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                Conversations ({filteredChats.length})
              </p>
              <div className="space-y-1.5">
                {filteredChats.map(conv => (
                  <div
                    key={conv.id}
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onClose();
                    }}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/40 hover:bg-slate-800/70 border border-slate-800/60 cursor-pointer text-xs group"
                  >
                    <div className="flex items-center gap-2.5">
                      <MessageSquare className="w-4 h-4 text-cyan-400" />
                      <span className="text-white font-medium group-hover:text-cyan-300">
                        {conv.title}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">{conv.updatedAt}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {query && filteredDocs.length === 0 && filteredChats.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-400">
              No matching documents or conversations found for "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
