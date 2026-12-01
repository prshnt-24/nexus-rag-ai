import React, { useState, useRef } from "react";
import { Upload, X, FileText, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { DocumentUploadBatchError, uploadDocuments } from "../services/api.ts";
import { DocumentItem } from "../types.ts";

interface DocumentUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadSuccess: (newDocs: DocumentItem[]) => void;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  isOpen,
  onClose,
  onUploadSuccess
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const validateFiles = (files: File[]): File[] => {
    const allowed = [".pdf", ".docx", ".txt", ".md", ".csv"];
    const errors: string[] = [];
    const valid = files.filter(file => {
      const normalizedExtension = file.name.toLowerCase().includes(".")
        ? `.${file.name.toLowerCase().split(".").pop()}`
        : "";
      if (!allowed.includes(normalizedExtension)) {
        errors.push(`${file.name} has an unsupported file type.`);
        return false;
      }
      if (file.size > 50 * 1024 * 1024) {
        errors.push(`${file.name} exceeds the 50 MB limit.`);
        return false;
      }
      return true;
    });
    setErrorMessage(errors.length > 0 ? errors.join(" ") : null);
    return valid;
  };

  const addSelectedFiles = (files: File[]) => {
    const validFiles = validateFiles(files);
    setSelectedFiles(previous => {
      const keys = new Set(previous.map(file => `${file.name}:${file.size}:${file.lastModified}`));
      return [...previous, ...validFiles.filter(file => {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (keys.has(key)) return false;
        keys.add(key);
        return true;
      })];
    });
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (isUploading) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addSelectedFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addSelectedFiles(Array.from(e.target.files));
      e.target.value = "";
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0 || isUploading) return;

    setErrorMessage(null);
    setIsUploading(true);
    setUploadProgress(0);
    setStatusMessage("Preparing documents…");

    try {
      const newDocs = await uploadDocuments(selectedFiles, "General", (completed, total) => {
        setUploadProgress(Math.round(completed / total * 100));
        setStatusMessage(`Processed ${completed} of ${total} files…`);
      });

      setUploadProgress(100);
      setStatusMessage("Documents indexed successfully.");

      setTimeout(() => {
        onUploadSuccess(newDocs);
        onClose();
        setSelectedFiles([]);
        setIsUploading(false);
        setUploadProgress(0);
      }, 800);
    } catch (err) {
      setIsUploading(false);
      if (err instanceof DocumentUploadBatchError) {
        if (err.uploadedDocuments.length > 0) {
          onUploadSuccess(err.uploadedDocuments);
          const uploadedIndexes = new Set(err.uploadedFileIndexes);
          setSelectedFiles(previous => previous.filter((_, index) => !uploadedIndexes.has(index)));
          setUploadProgress(100);
          setStatusMessage(`${err.uploadedDocuments.length} file(s) indexed; retry the remaining files.`);
        } else {
          setUploadProgress(0);
          setStatusMessage("");
        }
      } else {
        setUploadProgress(0);
        setStatusMessage("");
      }
      setErrorMessage(err instanceof Error ? err.message : "Upload failed. Please verify the file and try again.");
    }
  };

  return (
    <div className="nexus-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        id="document-upload-modal"
        className="nexus-modal-panel relative w-full max-w-lg rounded-2xl bg-[#090e24] border border-indigo-900/50 shadow-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
              <Upload className="w-4 h-4 text-purple-400" />
              <span>Upload Documents to Knowledge Base</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Supports PDF, DOCX, TXT, MD, CSV (Max 50MB per file)
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drag & Drop Area */}
        <div
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => !isUploading && inputRef.current?.click()}
          className={`nexus-dropzone relative border-2 border-dashed rounded-2xl p-8 text-center transition-all ${isUploading ? "nexus-dropzone--processing cursor-wait" : "cursor-pointer"} ${
            dragActive
              ? "nexus-dropzone--active border-purple-500 bg-purple-950/30 scale-[1.01]"
              : "border-indigo-900/60 hover:border-purple-500/50 bg-[#050917]/70"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            disabled={isUploading}
            accept=".pdf,.docx,.txt,.md,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="w-12 h-12 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mx-auto mb-3 text-purple-300">
            <Upload className="w-6 h-6 animate-bounce" />
          </div>
          <p className="text-xs font-semibold text-white">
            Drag and drop files here, or <span className="text-purple-400">browse files</span>
          </p>
          <p className="text-[10px] text-slate-400 mt-1">
            Files will be automatically chunked and indexed into the RAG vector store
          </p>

          {/* 1-Click Sample Document Loader */}
          <div className="mt-3 pt-3 border-t border-indigo-900/40 flex items-center justify-center">
            <button
              type="button"
              disabled={isUploading}
              onClick={(e) => {
                e.stopPropagation();
                const sampleText = `# Distributed Systems & Consensus Algorithms
Key Principles:
1. CAP Theorem: Consistency, Availability, Partition tolerance.
2. Raft Consensus Algorithm: Leader election, Log replication, Safety guarantees.
3. Byzantine Fault Tolerance (BFT): Handling arbitrary failures and malicious actors.
4. Two-Phase Commit (2PC): Prepare phase and Commit phase for distributed transactions.`;
                const sampleFile = new File([sampleText], "CS702_Distributed_Consensus_Guide.md", { type: "text/markdown" });
                setSelectedFiles(prev => [...prev, sampleFile]);
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-950/80 hover:bg-purple-900/50 border border-indigo-500/40 hover:border-purple-400 text-[11px] text-purple-300 hover:text-white transition-all shadow-sm flex items-center gap-1.5"
            >
              <span>⚡ Load Sample Document (1-Click Test)</span>
            </button>
          </div>
        </div>

        {/* Selected files list */}
        {selectedFiles.length > 0 && (
          <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Selected Files ({selectedFiles.length})
            </p>
            {selectedFiles.map((file, idx) => (
              <div
                key={idx}
                className="nexus-upload-file flex items-center justify-between p-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
              >
                <div className="flex items-center gap-2 truncate">
                  <FileText className="w-4 h-4 text-purple-400 shrink-0" />
                  <span className="text-slate-200 truncate">{file.name}</span>
                  <span className="text-[10px] text-slate-400">
                    ({(file.size / (1024 * 1024)).toFixed(2)} MB)
                  </span>
                </div>
                {!isUploading && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      removeFile(idx);
                    }}
                    className="text-slate-400 hover:text-red-400 p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Upload Progress */}
        {isUploading && (
          <div className="space-y-2 pt-2">
            <div className="flex justify-between text-xs text-slate-300">
              <span>{statusMessage}</span>
              <span className="font-mono text-purple-400 font-bold">{uploadProgress}%</span>
            </div>
            <div className="nexus-upload-progress w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-purple-500 via-indigo-500 to-cyan-400 rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {errorMessage && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs leading-relaxed text-red-200">{errorMessage}</div>}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleUpload}
            disabled={selectedFiles.length === 0 || isUploading}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-40 shadow-[0_4px_16px_rgba(147,51,234,0.3)] transition-all"
          >
            {isUploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isUploading ? "Processing..." : `Process & Index ${selectedFiles.length} File(s)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
