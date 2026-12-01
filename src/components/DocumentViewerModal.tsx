import React, { useEffect, useState } from "react";
import { X, FileText, Download, Sparkles, Send, Copy, Check, ShieldCheck, Clock, AlertCircle, Loader2 } from "lucide-react";
import { Citation, DocumentItem, DocumentChunk } from "../types.ts";
import { askAI, downloadDocument, fetchDocumentDetails, renameDocument, reprocessDocument } from "../services/api.ts";

interface DocumentViewerModalProps {
  document: DocumentItem | null;
  initialPageNumber?: number;
  onClose: () => void;
  onDelete?: (id: string) => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  document,
  initialPageNumber,
  onClose,
  onDelete
}) => {
  const [activeTab, setActiveTab] = useState<"summary" | "chunks" | "chat">("summary");
  const [docQuery, setDocQuery] = useState("");
  const [docConversationId, setDocConversationId] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [docAnswer, setDocAnswer] = useState<string | null>(null);
  const [docCitations, setDocCitations] = useState<Citation[]>([]);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [highlightedPage, setHighlightedPage] = useState<number | null>(initialPageNumber ?? null);

  useEffect(() => {
    if (!document) return;
    let cancelled = false;
    setIsLoadingChunks(true);
    setViewerError(null);
    setChunks([]);
    fetchDocumentDetails(document.id, highlightedPage)
      .then(result => {
        if (!cancelled) setChunks(result.sampleChunks.map(chunk => ({ ...chunk, documentId: document.id })));
      })
      .catch(err => {
        if (!cancelled) setViewerError(err instanceof Error ? err.message : "Could not load extracted document text.");
      })
      .finally(() => { if (!cancelled) setIsLoadingChunks(false); });
    return () => { cancelled = true; };
  }, [document?.id, highlightedPage]);

  useEffect(() => {
    setDocConversationId("");
    setDocQuery("");
    setDocAnswer(null);
    setDocCitations([]);
  }, [document?.id]);

  useEffect(() => {
    setHighlightedPage(initialPageNumber ?? null);
    if (initialPageNumber) setActiveTab("chunks");
  }, [document?.id, initialPageNumber]);

  useEffect(() => {
    if (activeTab !== "chunks" || highlightedPage === null) return;
    window.requestAnimationFrame(() => {
      window.document.getElementById(`source-page-${highlightedPage}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [activeTab, highlightedPage, chunks]);

  if (!document) return null;

  const locationLabel = document.fileType === "PDF"
    ? "PDF page"
    : document.fileType === "DOCX"
      ? "Approx. page"
      : "Source page";

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docQuery.trim() || isAsking) return;
    setIsAsking(true);
    setViewerError(null);
    try {
      const res = await askAI(docQuery, docConversationId || undefined, document.id);
      setDocAnswer(res.answer);
      setDocCitations(res.citations as Citation[]);
      setDocConversationId(res.conversationId);
    } catch (err) {
      console.error(err);
      setViewerError(err instanceof Error ? err.message : "Could not answer this document question.");
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div className="nexus-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div
        id="document-viewer-modal"
        className="nexus-modal-panel relative w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[#080d24] border border-indigo-900/50 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-indigo-950/80 bg-[#050818]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const title = window.prompt("Document title", document.title);
                    if (!title || !title.trim() || title.trim() === document.title) return;
                    try {
                      await renameDocument(document.id, { title: title.trim() });
                      document.title = title.trim();
                    } catch (err) {
                      setViewerError(err instanceof Error ? err.message : "Could not rename document.");
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs border border-slate-800"
                >
                  Rename
                </button>
                {document.status !== "Ready" && (
                  <button
                    onClick={async () => {
                      try {
                        await reprocessDocument(document.id);
                        window.location.reload();
                      } catch (err) {
                        setViewerError(err instanceof Error ? err.message : "Could not reprocess document.");
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-purple-300 text-xs border border-purple-500/30"
                  >
                    Reprocess
                  </button>
                )}
                <h2 className="text-sm font-bold text-white">{document.title}</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 border border-purple-500/30">
                  {document.fileType}
                </span>
                <span className="text-[10px] text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/30">
                  Indexed ({document.status})
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {document.fileName} • {document.formattedSize} • {document.totalPages} Pages • {document.totalChunks} Chunks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => downloadDocument(document.id, document.fileName).catch(err => setViewerError(err instanceof Error ? err.message : "Could not download document."))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs border border-slate-800 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 px-4 pt-3 border-b border-indigo-950/60 bg-[#070b1e]">
          {[
            { id: "summary" as const, label: "AI Executive Summary" },
            { id: "chunks" as const, label: `Extracted Semantic Chunks (${document.totalChunks})` },
            { id: "chat" as const, label: "Document QA Assistant" }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition-all border-b-2 ${
                activeTab === tab.id
                  ? "border-purple-500 text-purple-300 bg-purple-950/20"
                  : "border-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {activeTab === "summary" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800">
                <h3 className="text-xs font-bold text-white mb-2 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-cyan-400" />
                  <span>Executive Synthesis</span>
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {document.summary}
                </p>
              </div>

              {document.tags && document.tags.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Key Topics & Semantic Tags
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {document.tags.map(tag => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 rounded-lg bg-indigo-950/50 text-indigo-300 text-xs border border-indigo-500/30"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "chunks" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Extracted passages are shown with their source location. Select a citation to jump to its page in this list.
              </p>
              {isLoadingChunks && <div className="flex items-center gap-2 text-xs text-purple-300"><Loader2 className="h-4 w-4 animate-spin" />Loading extracted passages...</div>}
              {viewerError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{viewerError}</div>}
              <div className="space-y-2">
                {chunks.map(chunk => (
                  <div
                    id={`source-page-${chunk.pageNumber}`}
                    key={chunk.id}
                    className={`p-3.5 rounded-xl border space-y-2 text-xs ${highlightedPage === chunk.pageNumber ? "bg-purple-950/40 border-purple-400/60" : "bg-slate-900/60 border-slate-800/80"}`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1.5 border-b border-slate-800">
                      <span className="font-semibold text-purple-400">Passage #{chunk.chunkIndex + 1}</span>
                      <span>{locationLabel} {chunk.pageNumber}{chunk.tokenCount ? ` - ${chunk.tokenCount} tokens` : ""}</span>
                    </div>
                    <p className="text-slate-300 font-mono text-[11px] leading-relaxed">{chunk.content}</p>
                  </div>
                ))}
                {!isLoadingChunks && chunks.length === 0 && !viewerError && <p className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">No extracted passages are available for this document.</p>}
              </div>
            </div>
          )}
          {activeTab === "chat" && (
            <div className="space-y-4">
              <form onSubmit={handleAsk} className="flex gap-2">
                <input
                  type="text"
                  value={docQuery}
                  onChange={e => setDocQuery(e.target.value)}
                  placeholder={`Ask questions specifically from ${document.fileName}...`}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-indigo-900/50 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                />
                <button
                  type="submit"
                  disabled={isAsking || !docQuery.trim()}
                  className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md active:scale-95 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              </form>

              {viewerError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{viewerError}</div>}
              {docAnswer && (
                <div className="space-y-3 rounded-xl border border-purple-500/30 bg-slate-900/80 p-4">
                  <div className="whitespace-pre-line text-xs leading-relaxed text-slate-200">{docAnswer}</div>
                  {docCitations.length > 0 && (
                    <div className="border-t border-slate-800 pt-3">
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Source passages</p>
                      <div className="space-y-2">
                        {docCitations.map((citation, index) => (
                          <button
                            key={`${citation.documentId}-${citation.pageNumber}-${index}`}
                            onClick={() => { setHighlightedPage(citation.pageNumber); setActiveTab("chunks"); }}
                            className="block w-full rounded-lg border border-indigo-900/50 bg-slate-950/60 p-3 text-left hover:border-purple-500/50"
                          >
                            <span className="text-[11px] font-semibold text-purple-300">[S{index + 1}] {citation.fileName} · {locationLabel} {citation.pageNumber}</span>
                            <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">{citation.snippet}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {docCitations.length === 0 && <p className="border-t border-slate-800 pt-3 text-[11px] text-amber-300">No matching source passage was found, so this answer has no page citation.</p>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
