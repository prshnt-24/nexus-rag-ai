import React, { useState, useEffect } from "react";
import { Folder, FileText, Plus, MessageSquare, Trash2 } from "lucide-react";
import { CollectionItem, DocumentItem } from "../../types.ts";
import {
  fetchCollections,
  createCollection,
  fetchCollectionDocuments,
  fetchDocuments,
  addDocumentToCollection,
  removeDocumentFromCollection
} from "../../services/api.ts";

interface CollectionsViewProps {
  onQueryCollection: (collectionId: string, collectionName: string) => void;
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({ onQueryCollection }) => {
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState("");
  const [collectionDocuments, setCollectionDocuments] = useState<DocumentItem[]>([]);
  const [availableDocuments, setAvailableDocuments] = useState<DocumentItem[]>([]);

  useEffect(() => {
    fetchCollections().then(setCollections);
    fetchDocuments().then(setAvailableDocuments).catch(() => setAvailableDocuments([]));
  }, []);

  const openCollection = async (collectionId: string) => {
    setSelectedCollectionId(collectionId);
    try {
      setCollectionDocuments(await fetchCollectionDocuments(collectionId));
    } catch {
      setCollectionDocuments([]);
    }
  };

  const handleAddDocument = async (documentId: string) => {
    await addDocumentToCollection(selectedCollectionId, documentId);
    await openCollection(selectedCollectionId);
  };

  const handleRemoveDocument = async (documentId: string) => {
    await removeDocumentFromCollection(selectedCollectionId, documentId);
    await openCollection(selectedCollectionId);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const col = await createCollection(newName, newDesc);
    setCollections(prev => [...prev, col]);
    setNewName("");
    setNewDesc("");
    setIsCreating(false);
  };

  return (
    <div id="collections-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <Folder className="w-5 h-5 text-purple-400" />
            <span>Document Collections</span>
          </h2>
          <p className="text-xs text-slate-400">
            Group related documents into dedicated RAG knowledge clusters.
          </p>
        </div>

        <button
          onClick={() => setIsCreating(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>New Collection</span>
        </button>
      </div>

      {isCreating && (
        <form onSubmit={handleCreate} className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-3">
          <h3 className="text-xs font-bold text-white">Create New Collection</h3>
          <input
            type="text"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="Collection Name (e.g. 'Operating Systems - Semester 4')"
            className="w-full px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
          />
          <input
            type="text"
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
            placeholder="Short Description"
            className="w-full px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
            >
              Create
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {collections.map(col => (
          <div
            key={col.id}
            className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 hover:border-purple-500/40 transition-all space-y-3 flex flex-col justify-between group"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: `${col.colorHex}22`, color: col.colorHex }}
                >
                  <Folder className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {col.documentCount} Documents
                </span>
              </div>
              <h4 className="text-xs font-bold text-white group-hover:text-purple-300">
                {col.name}
              </h4>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                {col.description}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
              <button
                onClick={() => onQueryCollection(col.id, col.name)}
                className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 font-medium"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Ask AI</span>
              </button>
              <button
                onClick={() => openCollection(col.id)}
                className="text-[10px] text-slate-400 hover:text-white"
              >
                Manage Documents
              </button>
            </div>
          </div>
        ))}
      </div>

      {selectedCollectionId && (
        <div className="rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Collection Documents</h3>
            <button onClick={() => setSelectedCollectionId("")} className="text-xs text-slate-400 hover:text-white">Close</button>
          </div>

          <div className="grid gap-2 md:grid-cols-2">
            {collectionDocuments.map(document => (
              <div key={document.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{document.title || document.fileName}</p>
                  <p className="text-[10px] text-slate-500">{document.fileType} · {document.category}</p>
                </div>
                <button
                  onClick={() => handleRemoveDocument(document.id)}
                  className="ml-3 text-red-400 hover:text-red-300"
                  aria-label={`Remove ${document.fileName}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {collectionDocuments.length === 0 && (
              <p className="text-xs text-slate-500">No documents in this collection yet.</p>
            )}
          </div>

          <div className="border-t border-slate-800 pt-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Add from Documents</p>
            <div className="grid gap-2 md:grid-cols-2">
              {availableDocuments
                .filter(document => !collectionDocuments.some(item => item.id === document.id))
                .map(document => (
                  <button
                    key={document.id}
                    onClick={() => handleAddDocument(document.id)}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/30 p-3 text-left hover:border-purple-500/40"
                  >
                    <span className="min-w-0 truncate text-xs text-slate-300">{document.title || document.fileName}</span>
                    <Plus className="ml-3 h-4 w-4 shrink-0 text-purple-400" />
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
