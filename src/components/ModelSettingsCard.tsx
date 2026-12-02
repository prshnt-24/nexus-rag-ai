import React, { useState } from "react";
import { ArrowRight, Cpu, Layers, Database, Sliders, Check } from "lucide-react";
import { ModelSettingsState } from "../types.ts";

interface ModelSettingsCardProps {
  settings: ModelSettingsState;
  onUpdateSettings: (newSettings: Partial<ModelSettingsState>) => void;
  onViewAll: () => void;
}

export const ModelSettingsCard: React.FC<ModelSettingsCardProps> = ({
  settings,
  onUpdateSettings,
  onViewAll
}) => {
  const [localSettings, setLocalSettings] = useState(settings);

  const handleToggle = (key: keyof ModelSettingsState) => {
    const updated = {
      ...localSettings,
      [key]: !localSettings[key]
    };
    setLocalSettings(updated);
    onUpdateSettings({ [key]: updated[key] });
  };

  const handleSelect = (key: keyof ModelSettingsState, value: string) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    onUpdateSettings({ [key]: value });
  };

  return (
    <div
      id="model-settings-card"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-purple-400" />
          <h3 className="text-xs font-bold text-white tracking-wide">Model Settings</h3>
        </div>
        <button
          id="view-all-model-settings-button"
          onClick={onViewAll}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="space-y-2.5">
        {/* LLM Model selector */}
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Cpu className="w-3 h-3 text-indigo-400" />
            <span>LLM Model</span>
          </label>
          <select
            value={localSettings.llmModel}
            onChange={e => handleSelect("llmModel", e.target.value)}
            className="w-full text-[11px] bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-purple-500"
          >
            <option value="gemini-flash-latest">NEXUS Neural Flash (Active)</option>
            <option value="gemini-3.1-pro-preview">NEXUS Neural Pro (Deep Reasoning)</option>
            <option value="gemini-3.1-flash-lite">NEXUS Neural Lite (Fast)</option>
          </select>
        </div>

        {/* Embedding Model */}
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3 h-3 text-blue-400" />
            <span>Embedding Model</span>
          </label>
          <select
            value={localSettings.embeddingModel}
            onChange={e => handleSelect("embeddingModel", e.target.value)}
            className="w-full text-[11px] bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-purple-500"
          >
            <option value="gemini-embedding-2-preview">Neural Vector (gemini-embedding-2)</option>
          </select>
        </div>

        {/* Vector Database */}
        <div className="space-y-1">
          <label className="text-[10px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Database className="w-3 h-3 text-cyan-400" />
            <span>Vector Database</span>
          </label>
          <select
            value={localSettings.vectorDatabase}
            onChange={e => handleSelect("vectorDatabase", e.target.value)}
            className="w-full text-[11px] bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white focus:outline-none focus:border-purple-500"
          >
            <option value="Supabase pgvector">Supabase pgvector (HNSW)</option>
            <option value="Pinecone">Pinecone Vector Serverless</option>
            <option value="pgvector">PostgreSQL pgvector</option>
          </select>
        </div>

        {/* Toggles */}
        <div className="pt-2 border-t border-slate-800/60 space-y-2">
          {[
            { key: "hybridSearch" as const, label: "Hybrid Search" },
            { key: "reranking" as const, label: "Reranking" },
            { key: "citations" as const, label: "Citations" },
            { key: "longContext" as const, label: "Long Context (128k)" }
          ].map(toggle => (
            <div key={toggle.key} className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-medium">{toggle.label}</span>
              <button
                type="button"
                onClick={() => handleToggle(toggle.key)}
                className={`relative inline-flex h-4 w-8 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                  localSettings[toggle.key] ? "bg-purple-600 shadow-[0_0_8px_rgba(147,51,234,0.7)]" : "bg-slate-800"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out mt-0.5 ${
                    localSettings[toggle.key] ? "translate-x-4 ml-0.5" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
