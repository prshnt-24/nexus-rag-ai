import React, { useState, useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Send,
  Plus,
  Trash2,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  ExternalLink,
  Loader2,
  FileText,
  BookOpen,
  AlertCircle,
  Bot,
  ThumbsUp,
  ThumbsDown,
  RotateCcw
} from "lucide-react";
import { Conversation, ChatMessage, DocumentItem } from "../../types.ts";
import { askAIStream, createConversation, deleteConversation, renameConversation, fetchConversations, fetchConversationMessages, fetchDocuments } from "../../services/api.ts";
import { NexusAICore } from "../NexusAICore.tsx";

interface AIChatViewProps {
  initialQuery?: string;
  onInitialQueryConsumed?: () => void;
  initialDocumentId?: string;
  initialCollectionId?: string;
  initialKnowledgeBaseId?: string;
  onOpenDocViewer?: (docId: string, pageNumber?: number) => void;
}

export const AIChatView: React.FC<AIChatViewProps> = ({
  initialQuery,
  onInitialQueryConsumed,
  initialDocumentId,
  initialCollectionId,
  initialKnowledgeBaseId,
  onOpenDocViewer
}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [conversationSearch, setConversationSearch] = useState("");
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState(initialCollectionId || "");
  const [selectedKnowledgeBaseId, setSelectedKnowledgeBaseId] = useState(initialKnowledgeBaseId || "");
  const [input, setInput] = useState(initialQuery || "");
  const [isLoading, setIsLoading] = useState(false);
  const [isCreatingConversation, setIsCreatingConversation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      try {
        const [docs, convs] = await Promise.all([fetchDocuments(), fetchConversations()]);
        if (cancelled) return;
        setDocuments(docs);
        let currentConversation = convs[0];
        if (!currentConversation) currentConversation = await createConversation();
        if (cancelled) return;
        setConversations(currentConversation ? [currentConversation, ...convs.filter(c => c.id !== currentConversation.id)] : convs);
        setActiveConvId(currentConversation?.id || "");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load your chat workspace.");
      }
    };
    void initialize();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    let cancelled = false;
    setMessages([]);
    fetchConversationMessages(activeConvId)
      .then(msgs => { if (!cancelled) setMessages(msgs); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this conversation."); });
    return () => { cancelled = true; };
  }, [activeConvId]);

  useEffect(() => {
    if (!initialQuery) return;
    setInput(initialQuery);
    onInitialQueryConsumed?.();
  }, [initialQuery, onInitialQueryConsumed]);

  useEffect(() => {
    if (initialDocumentId) setSelectedDocumentId(initialDocumentId);
  }, [initialDocumentId]);

  useEffect(() => {
    if (initialCollectionId) setSelectedCollectionId(initialCollectionId);
  }, [initialCollectionId]);

  useEffect(() => {
    if (initialKnowledgeBaseId) {
      setSelectedKnowledgeBaseId(initialKnowledgeBaseId);
      setSelectedCollectionId("");
      setSelectedDocumentId("");
    }
  }, [initialKnowledgeBaseId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: "user",
      content: q,
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    setError(null);
    setInput("");
    setIsLoading(true);
    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    try {
      let conversationId = activeConvId;
      if (!conversationId) {
        const created = await createConversation(q.slice(0, 40));
        conversationId = created.id;
        setActiveConvId(created.id);
        setConversations(prev => [created, ...prev]);
      }
      setMessages(prev => [...prev, userMsg]);
      const aiMsgId = `msg-${Date.now()}`;
      setMessages(prev => [...prev, {
        id: aiMsgId,
        role: "assistant",
        content: "",
        createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      }]);

      for await (const event of askAIStream(q, conversationId, selectedDocumentId || undefined, selectedCollectionId || undefined, abortController.signal, selectedKnowledgeBaseId || undefined)) {
        if (event.error) throw new Error(event.error);
        if (event.delta) {
          setMessages(prev => prev.map(message =>
            message.id === aiMsgId
              ? { ...message, content: message.content + event.delta }
              : message
          ));
        }
        if (event.done) {
          setMessages(prev => prev.map(message =>
            message.id === aiMsgId
              ? {
                  ...message,
                  citations: event.citations,
                  confidence: event.confidence,
                  responseTime: event.responseTime,
                  relatedQuestions: event.relatedQuestions
                }
              : message
          ));
          if (event.conversationId) setActiveConvId(event.conversationId);
        }
      }
    } catch (err) {
      console.error(err);
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : "Could not get an answer. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegenerate = (assistantMessageId: string) => {
    const assistantIndex = messages.findIndex(message => message.id === assistantMessageId);
    if (assistantIndex < 0) return;
    const priorUser = [...messages.slice(0, assistantIndex)].reverse().find(message => message.role === "user");
    if (!priorUser) return;
    setMessages(prev => prev.filter(message => message.id !== assistantMessageId));
    void handleSend(priorUser.content);
  };

  const handleNewChat = async () => {
    if (isCreatingConversation) return;
    setIsCreatingConversation(true);
    setError(null);
    try {
      const newConversation = await createConversation();
      setConversations(prev => [newConversation, ...prev]);
      setActiveConvId(newConversation.id);
      setMessages([]);
      setInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a new conversation.");
    } finally {
      setIsCreatingConversation(false);
    }
  };

  const indexedDocuments = documents.filter(document => document.status === "Ready");

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div id="ai-chat-view" className="flex h-[calc(100vh-5rem)] rounded-2xl overflow-hidden border border-indigo-900/30 bg-[#040816]">
      {/* Chat Sidebar */}
      <div className="w-64 border-r border-indigo-950/80 bg-[#060a1d]/90 flex flex-col justify-between p-3 hidden md:flex">
        <div className="space-y-3">
          <button
            onClick={handleNewChat}
            disabled={isCreatingConversation}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
          >
            {isCreatingConversation ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{isCreatingConversation ? "Starting..." : "New Chat"}</span>
          </button>

          <div className="space-y-1 overflow-y-auto max-h-[calc(100vh-14rem)] pr-1">
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2 py-1">
              Recent Conversations
            </p>
            <input
              value={conversationSearch}
              onChange={event => setConversationSearch(event.target.value)}
              placeholder="Search chats..."
              className="mb-2 w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-[11px] text-white"
            />
            {conversations.filter(c => c.title.toLowerCase().includes(conversationSearch.toLowerCase())).map(c => (
              <div
                key={c.id}
                className={`group w-full p-1.5 rounded-xl text-xs transition-all flex items-center ${
                  activeConvId === c.id
                    ? "bg-purple-950/40 text-white border border-purple-500/30 font-semibold"
                    : "text-slate-400 hover:bg-slate-900/60 hover:text-slate-200"
                }`}
              >
                <button onClick={() => setActiveConvId(c.id)} className="min-w-0 flex-1 text-left px-1.5">
                  <span className="block truncate">{c.title}</span>
                </button>
                <button
                  title="Rename chat"
                  onClick={async () => {
                    const title = window.prompt("Conversation title", c.title);
                    if (!title?.trim()) return;
                    await renameConversation(c.id, title);
                    setConversations(prev => prev.map(item => item.id === c.id ? { ...item, title: title.trim() } : item));
                  }}
                  className="px-1 text-slate-500 hover:text-purple-300"
                >Aa</button>
                <button
                  title="Delete chat"
                  onClick={async () => {
                    if (!window.confirm("Delete this conversation?")) return;
                    await deleteConversation(c.id);
                    setConversations(prev => prev.filter(item => item.id !== c.id));
                    if (activeConvId === c.id) setActiveConvId("");
                  }}
                  className="px-1 text-slate-500 hover:text-red-400"
                ><Trash2 className="h-3 w-3" /></button>
              </div>
            ))}
          </div>
        </div>

        <div className="p-2 border-t border-slate-800 text-[11px] text-slate-400">
          <div className="flex items-center justify-between text-[10px]">
            <span>Active Model:</span>
            <span className="text-purple-400 font-semibold">NEXUS Neural Core</span>
          </div>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col justify-between bg-[#040714]/80">
        {/* Messages list */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
          {messages.length === 0 && !isLoading && (
            <div className="h-full min-h-64 flex flex-col items-center justify-center text-center px-6">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mb-4">
                <BookOpen className="w-6 h-6 text-purple-300" />
              </div>
              <h2 className="text-sm font-semibold text-white">Ask your documents</h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                Choose one indexed file or search across all your documents. Answers include source passages and page numbers when available.
              </p>
            </div>
          )}
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`nexus-chat-message flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-2xl rounded-2xl p-4 text-xs leading-relaxed space-y-2.5 ${
                  msg.role === "user"
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-br-none shadow-md"
                    : "bg-[#080d24] border border-indigo-900/40 text-slate-200 rounded-bl-none shadow-xl"
                }`}
              >
                {/* Header for assistant message */}
                {msg.role === "assistant" && (
                  <div className="flex items-center justify-between pb-2 border-b border-indigo-950/80 text-[10px] text-slate-400">
                    <span className="flex items-center gap-1.5 font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400">
                      <Bot className="w-3.5 h-3.5 text-purple-400" />
                      NEXUS RAG AI
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRegenerate(msg.id)}
                        disabled={isLoading}
                        className="flex items-center gap-1 rounded-md border border-slate-700 px-1.5 py-1 text-slate-400 hover:border-purple-500 hover:text-purple-300 disabled:opacity-40"
                        title="Regenerate response"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Regenerate
                      </button>
                      {msg.confidence !== undefined && msg.citations && msg.citations.length > 0 && (
                        <span className="flex items-center gap-1 text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          {msg.confidence >= 0.45
                            ? `${Math.round(msg.confidence * 100)}% Evidence`
                            : "Insufficient evidence"}
                        </span>
                      )}
                      {msg.responseTime && (
                        <span className="flex items-center gap-1 text-slate-400">
                          <Clock className="w-3 h-3" />
                          {msg.responseTime}s
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Content */}
                <div className="prose prose-invert prose-xs max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>

                {msg.role === "assistant" && (!msg.citations || msg.citations.length === 0) && (
                  <p className="rounded-lg border border-amber-500/20 bg-amber-950/20 px-3 py-2 text-[10px] text-amber-200">
                    No matching source passage was found for this answer, so there is no page citation.
                  </p>
                )}

                {/* Citations if available */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-slate-800">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                      Sources and page references
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.citations.map((c, i) => (
                        <button
                          key={i}
                          data-reveal
                          style={{ transitionDelay: `${i * 45}ms` }}
                          onClick={() => onOpenDocViewer && onOpenDocViewer(c.documentId, c.pageNumber)}
                          className="nexus-source-card flex items-center gap-1.5 px-2 py-1 rounded bg-indigo-950/60 border border-indigo-500/30 text-[10px] text-purple-300 hover:text-white hover:border-purple-400 transition-colors"
                        >
                          <span className="rounded bg-purple-900/70 px-1 text-white">S{i + 1}</span>
                          <FileText className="w-3 h-3" />
                          <span>{c.fileName}</span>
                          <span className="bg-purple-900/60 px-1 rounded text-white">
                            Page {c.pageNumber}
                          </span>
                        </button>
                      ))}
                      {msg.citations.map((citation, i) => citation.snippet && (
                        <p key={`snippet-${i}`} className="w-full mt-1 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
                          <span className="text-purple-300">[S{i + 1}] {citation.fileName}, page {citation.pageNumber}: </span>
                          "{citation.snippet}"
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* Related Questions Pills */}
                {msg.relatedQuestions && msg.relatedQuestions.length > 0 && (
                  <div className="mt-3 pt-2 border-t border-slate-800 space-y-1">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Explore Related Topics
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.relatedQuestions.map((rq, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleSend(rq)}
                          className="text-[10px] px-2.5 py-1 rounded-full bg-slate-900/80 hover:bg-purple-950/50 border border-slate-800 hover:border-purple-500/40 text-slate-300 hover:text-white transition-colors"
                        >
                          {rq}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Footer Controls */}
                {msg.role === "assistant" && (
                  <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500">
                    <span>{msg.createdAt}</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopy(msg.id, msg.content)}
                        className="hover:text-slate-300 flex items-center gap-1"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === msg.id ? "Copied" : "Copy"}</span>
                      </button>
                      <button className="hover:text-emerald-400">
                        <ThumbsUp className="w-3 h-3" />
                      </button>
                      <button className="hover:text-red-400">
                        <ThumbsDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="nexus-thinking-state flex items-center justify-between gap-3 text-xs text-purple-200 p-3 rounded-xl bg-slate-900/40 border border-purple-900/30 max-w-sm" role="status" aria-live="polite">
              <div className="flex items-center gap-3">
                <NexusAICore size="sm" active />
                <span><strong className="block font-semibold">NEXUS is responding</strong><span className="text-[10px] text-slate-400">Streaming from the grounded answer…</span></span>
              </div>
              <button
                type="button"
                onClick={() => streamAbortRef.current?.abort()}
                className="rounded-lg border border-red-500/30 px-2 py-1 text-[10px] text-red-300 hover:bg-red-950/40"
              >
                Stop
              </button>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-indigo-950/80 bg-[#060a1c]">
          {error && (
            <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="chat-document-filter" className="flex shrink-0 items-center gap-2 text-[11px] font-semibold text-slate-300">
              <FileText className="h-4 w-4 text-purple-300" /> {selectedKnowledgeBaseId ? "Knowledge base" : "Answer using"}
            </label>
            <select
              id="chat-document-filter"
              value={selectedDocumentId}
              onChange={e => setSelectedDocumentId(e.target.value)}
              disabled={Boolean(selectedKnowledgeBaseId)}
              className="min-w-0 flex-1 rounded-xl border border-indigo-900/50 bg-slate-900 px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
            >
              <option value="">{selectedKnowledgeBaseId ? "Selected knowledge base" : "All my indexed documents"}</option>
              {indexedDocuments.map(document => (
                <option key={document.id} value={document.id}>{document.fileName}</option>
              ))}
            </select>
            <span className="text-[10px] text-slate-500">
              {selectedKnowledgeBaseId ? "Answers are limited to documents in this knowledge base." : indexedDocuments.length ? "Source snippets show the document and page." : "Upload a document to ask questions about its contents."}
            </span>
          </div>
          <form
            onSubmit={e => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder={selectedDocumentId ? "Ask a question about the selected document..." : "Ask a question about your indexed documents..."}
              className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-indigo-900/50 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 disabled:opacity-40 flex items-center gap-1.5 transition-all"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
