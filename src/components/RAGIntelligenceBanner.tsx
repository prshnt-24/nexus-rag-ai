import React from "react";
import { BrainCircuit, Layers, Cpu } from "lucide-react";

export const RAGIntelligenceBanner: React.FC = () => {
  return (
    <div
      id="rag-intelligence-banner"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0d1430] via-[#090e24] to-[#0d1028] border border-indigo-500/25 p-5 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4"
    >
      {/* Background glow effects */}
      <div className="absolute -left-12 -top-12 w-48 h-48 rounded-full bg-purple-600/20 blur-3xl pointer-events-none" />
      <div className="absolute -right-12 -bottom-12 w-48 h-48 rounded-full bg-blue-600/20 blur-3xl pointer-events-none" />

      {/* Left visual sphere */}
      <div className="flex items-center gap-4">
        <div className="relative w-14 h-14 rounded-full p-[2px] bg-gradient-to-tr from-purple-500 via-indigo-500 to-cyan-400 shadow-[0_0_30px_rgba(147,51,234,0.5)] shrink-0">
          <div className="w-full h-full rounded-full bg-[#05091a] flex items-center justify-center overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500/40 to-blue-500/40 animate-pulse flex items-center justify-center">
              <BrainCircuit className="w-4 h-4 text-cyan-300" />
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-white tracking-wide">
              RAG—Powered Intelligence
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Your documents. Our AI. Unlimited possibilities.
          </p>
        </div>
      </div>

      {/* Right 3D Isometric Stack Graphic matching screenshot */}
      <div className="relative flex items-center justify-center pr-2">
        <div className="relative w-28 h-20 flex items-center justify-center">
          {/* Layer 3 Bottom */}
          <div className="absolute transform -rotate-12 translate-y-3 w-20 h-10 rounded-xl bg-gradient-to-r from-blue-600/30 to-indigo-600/30 border border-blue-400/40 shadow-lg" />
          {/* Layer 2 Middle */}
          <div className="absolute transform -rotate-12 translate-y-0 w-20 h-10 rounded-xl bg-gradient-to-r from-indigo-600/40 to-purple-600/40 border border-indigo-400/50 shadow-lg" />
          {/* Layer 1 Top */}
          <div className="absolute transform -rotate-12 -translate-y-3 w-20 h-10 rounded-xl bg-gradient-to-r from-purple-600/60 to-cyan-500/60 border border-purple-400/70 shadow-[0_0_20px_rgba(168,85,247,0.4)] flex items-center justify-center">
            <Cpu className="w-4 h-4 text-white" />
          </div>
        </div>
      </div>
    </div>
  );
};
