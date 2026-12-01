import React, { useState } from "react";
import {
  Search,
  Upload,
  Filter,
  FileText,
  Eye,
  Trash2,
  MessageSquare,
  Download,
  Plus
} from "lucide-react";
import { DocumentItem } from "../../types.ts";
import { downloadDocument, reprocessDocument } from "../../services/api.ts";

interface DocumentsViewProps {
  documents: DocumentItem[];
  onUploadClick: () => void;
  onPreview: (doc: DocumentItem) => void;
  onAskAI: (doc: DocumentItem) => void;
  onDelete: (id: string) => void;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  documents,
  onUploadClick,
  onPreview,
  onAskAI,
  onDelete
}) => {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedType, setSelectedType] = useState("All");

  const categories = ["All", "DBMS", "Operating Systems", "Computer Networks", "Web Development", "Research", "Artificial Intelligence"];
  const fileTypes = ["All", "PDF", "DOCX", "TXT", "MD", "CSV"];

  const filteredDocs = documents.filter(doc => {
    const docTitle = doc?.title || "";
    const docFileName = doc?.fileName || "";
    const docCategory = doc?.category || "";
    const docFileType = doc?.fileType || "";

    const matchesSearch =
      docTitle.toLowerCase().includes(search.toLowerCase()) ||
      docFileName.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      selectedCategory === "All" || docCategory.toLowerCase() === selectedCategory.toLowerCase();
    const matchesType =
      selectedType === "All" || docFileType.toUpperCase() === selectedType.toUpperCase();
    return matchesSearch && matchesCategory && matchesType;
  });

  return (
    <div id="documents-view" data-motion-stagger className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide">Document Repository</h2>
          <p className="text-xs text-slate-400">
            Manage, inspect, and index files into your RAG knowledge vector base.
          </p>
        </div>

        <button
          onClick={onUploadClick}
          className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
        >
          <Upload className="w-4 h-4" />
          <span>Upload Document</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#060a1c] border border-indigo-950/80">
        <div className="flex-1 min-w-[240px] relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search documents by name or keyword..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors shrink-0 ${
                selectedCategory === cat
                  ? "bg-purple-600 text-white shadow-sm"
                  : "bg-slate-900/60 text-slate-400 hover:text-slate-200 border border-slate-800"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Documents Table */}
      <div className="rounded-2xl bg-[#060a1c] border border-indigo-950/80 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#090e24] text-slate-400 border-b border-slate-800 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Document</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-4">Pages</th>
                <th className="py-3 px-4">Chunks</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filteredDocs.map(doc => (
                <tr key={doc.id} className="hover:bg-slate-900/40 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-950/60 border border-indigo-500/20 flex items-center justify-center text-purple-400">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-white">{doc.title}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{doc.fileName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-950/70 text-indigo-300 border border-indigo-500/30 text-[11px] font-medium">
                      {doc.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{doc.formattedSize}</td>
                  <td className="py-3 px-4">{doc.totalPages}</td>
                  <td className="py-3 px-4 font-mono text-purple-300">{doc.totalChunks}</td>
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${doc.status === "Ready" ? "text-emerald-400 bg-emerald-950/40 border-emerald-500/30" : "text-amber-300 bg-amber-950/40 border-amber-500/30"}`}>
                      ● {doc.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => onPreview(doc)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                        title="Preview & Summary"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onAskAI(doc)}
                        className="p-1.5 rounded-lg text-purple-400 hover:text-purple-300 hover:bg-purple-950/40"
                        title="Query with AI"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => downloadDocument(doc.id, doc.fileName).catch(console.error)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-cyan-950/30"
                        title="Download document"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      {doc.status !== "Ready" && (
                        <button
                          onClick={() => reprocessDocument(doc.id).catch(console.error)}
                          className="px-2 py-1 rounded-lg text-[10px] text-amber-300 border border-amber-500/30"
                          title="Retry processing"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        onClick={() => onDelete(doc.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/30"
                        title="Delete document"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredDocs.length === 0 && (
          <div className="py-12 text-center text-xs text-slate-400">
            No documents match your search filters.
          </div>
        )}
      </div>
    </div>
  );
};
