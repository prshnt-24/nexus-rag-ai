import React, { useEffect, useState } from "react";
import { Database, Share2, Layers, Cpu, Search, Sparkles } from "lucide-react";
import { DocumentItem, KnowledgeGraphData } from "../../types.ts";
import { KnowledgeGraphCard } from "../KnowledgeGraphCard.tsx";
import { createKnowledgeBase, deleteKnowledgeBase, fetchDocuments, fetchKnowledgeBaseDocuments, fetchKnowledgeBases, updateKnowledgeBaseDocument } from "../../services/api.ts";

interface KnowledgeBaseViewProps {
  graphData: KnowledgeGraphData;
  onQueryTopic: (topic: string) => void;
  onQueryBase: (baseId: string) => void;
}

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  graphData,
  onQueryTopic,
  onQueryBase
}) => {
  const [bases, setBases] = useState<any[]>([]);
  const [allDocuments, setAllDocuments] = useState<DocumentItem[]>([]);
  const [selectedBase, setSelectedBase] = useState<any | null>(null);
  const [baseDocuments, setBaseDocuments] = useState<DocumentItem[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([fetchKnowledgeBases(), fetchDocuments()])
      .then(([knowledgeBases, documents]) => { setBases(knowledgeBases); setAllDocuments(documents); })
      .catch(() => setError("Could not load your knowledge bases and documents."));
  }, []);
  const openBase = async (base: any) => {
    setSelectedBase(base);
    setError("");
    try { setBaseDocuments(await fetchKnowledgeBaseDocuments(base.id)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not load this knowledge base."); }
  };
  const changeMembership = async (document: DocumentItem, add: boolean) => {
    if (!selectedBase) return;
    try {
      await updateKnowledgeBaseDocument(selectedBase.id, document.id, add);
      const next = add ? [...baseDocuments, document] : baseDocuments.filter(item => item.id !== document.id);
      setBaseDocuments(next);
      setBases(current => current.map(base => base.id === selectedBase.id ? { ...base, documentCount: next.length } : base));
      setSelectedBase((current: any) => current ? { ...current, documentCount: next.length } : current);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update this knowledge base."); }
  };
  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const created = await createKnowledgeBase(name);
    setBases(prev => [created, ...prev]);
    setName("");
  };
  return (
    <div id="knowledge-base-view" className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-white tracking-wide">Knowledge Base & Semantic Graph</h2>
        <p className="text-xs text-slate-400">
          Explore the multidimensional semantic web linking all your documents, concepts, and citations.
        </p>
      </div>

      <form onSubmit={handleCreate} className="flex gap-2 rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-4">
        <input
          value={name}
          onChange={event => setName(event.target.value)}
          placeholder="New knowledge base name"
          className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
        />
        <button className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white">Create</button>
      </form>
      {bases.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {bases.map(base => (
            <div key={base.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3">
              <div>
                <p className="text-xs font-bold text-white">{base.name}</p>
                <p className="text-[10px] text-slate-400">{base.documentCount || 0} documents</p>
              </div>
              <div className="flex gap-3">
              <button onClick={() => onQueryBase(base.id)} className="text-xs text-purple-300">Ask AI</button>
              <button onClick={() => void openBase(base)} className="text-xs text-slate-300">Manage</button>
              <button
                onClick={async () => {
                  if (!window.confirm(`Delete ${base.name}?`)) return;
                  await deleteKnowledgeBase(base.id);
                  setBases(prev => prev.filter(item => item.id !== base.id));
                }}
                className="text-xs text-red-400"
              >
                Delete
              </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {selectedBase && (
        <section className="space-y-3 rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">{selectedBase.name} · Documents</h3>
            <button onClick={() => setSelectedBase(null)} className="text-xs text-slate-400">Close</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {baseDocuments.map(document => <div key={document.id} className="flex items-center justify-between rounded-lg border border-slate-800 p-2 text-xs text-slate-200">
              <span className="truncate">{document.title || document.fileName}</span>
              <button onClick={() => void changeMembership(document, false)} className="ml-2 text-red-300">Remove</button>
            </div>)}
            {baseDocuments.length === 0 && <p className="text-xs text-slate-500">No documents added yet.</p>}
          </div>
          <label className="block text-[10px] font-bold uppercase tracking-wide text-slate-500">Add a document</label>
          <select defaultValue="" onChange={event => {
            const document = allDocuments.find(item => item.id === event.target.value);
            if (document) void changeMembership(document, true);
            event.target.value = "";
          }} className="w-full rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs text-white">
            <option value="">Choose an uploaded document</option>
            {allDocuments.filter(document => document.status === "Ready" && !baseDocuments.some(item => item.id === document.id)).map(document =>
              <option key={document.id} value={document.id}>{document.title || document.fileName}</option>
            )}
          </select>
        </section>
      )}

      {/* Main Graph Component Expanded */}
      <div className="rounded-2xl bg-[#060a1c] border border-indigo-900/40 p-5 shadow-2xl">
        <KnowledgeGraphCard
          graphData={graphData}
          onOpenFullGraph={() => {}}
          onSelectTopic={onQueryTopic}
        />
      </div>

      {/* Entities and Clusters Grid */}
      <div>
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Layers className="w-4 h-4 text-purple-400" />
          <span>Semantic Clusters & Entities</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {graphData.nodes.map(node => (
            <div
              key={node.id}
              onClick={() => onQueryTopic(node.label)}
              className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 hover:border-purple-500/40 cursor-pointer transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <span
                  className="w-3 h-3 rounded-full shadow-[0_0_8px_currentColor]"
                  style={{ backgroundColor: node.color, color: node.color }}
                />
                <span className="text-[10px] text-slate-500 font-mono">
                  {node.documentsCount} Docs
                </span>
              </div>
              <h4 className="text-xs font-bold text-white group-hover:text-purple-300">
                {node.label}
              </h4>
              <p className="text-[11px] text-slate-400 mt-1">
                {node.chunksCount.toLocaleString()} vector embeddings indexed in Supabase pgvector.
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
