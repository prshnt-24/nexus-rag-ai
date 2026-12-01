import React from "react";
import { Crown, X, Check, ArrowRight, Zap } from "lucide-react";

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const proFeatures = [
    "500 GB High-Throughput Vector Storage",
    "NEXUS Pro Deep Research & Reasoning Engine",
    "Unlimited Semantic RAG Search & Chunk Processing",
    "Real-time Contradiction Detection across 100+ Papers",
    "Automated Syllabus Deconstruction & 7-Day Study Plans",
    "Full Team RBAC Workspace with Collaborative Knowledge Graphs"
  ];

  return (
    <div className="nexus-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        id="upgrade-pro-modal"
        className="nexus-modal-panel relative w-full max-w-lg rounded-3xl bg-gradient-to-b from-[#0e163b] via-[#090e24] to-[#040816] border border-purple-500/40 p-6 shadow-2xl space-y-5"
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-white bg-slate-900/60 border border-slate-800"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center space-y-2 pt-2">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 border border-purple-400/40 flex items-center justify-center mx-auto text-white shadow-[0_0_25px_rgba(168,85,247,0.5)]">
            <Crown className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-white tracking-wide">
            Upgrade to NEXUS RAG Pro
          </h2>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Supercharge your academic research, exam prep, and enterprise document intelligence.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 flex items-baseline justify-center gap-1.5">
          <span className="text-3xl font-extrabold text-white">$19</span>
          <span className="text-xs text-slate-400 font-medium">/ month (billed annually)</span>
        </div>

        <div className="space-y-2.5">
          {proFeatures.map((feat, idx) => (
            <div key={idx} className="flex items-center gap-2.5 text-xs text-slate-200">
              <div className="w-4 h-4 rounded-full bg-purple-600/30 border border-purple-400/40 flex items-center justify-center text-purple-300 shrink-0">
                <Check className="w-3 h-3" />
              </div>
              <span>{feat}</span>
            </div>
          ))}
        </div>

        <div className="pt-2">
          <button
            onClick={() => {
              alert("Congratulations! Upgraded to NEXUS RAG Pro with 500GB storage.");
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white font-bold text-xs tracking-wide shadow-[0_0_25px_rgba(147,51,234,0.4)] flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <span>Activate NEXUS Pro Plan</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
