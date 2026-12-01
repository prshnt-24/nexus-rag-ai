import React from "react";
import {
  LayoutDashboard,
  MessageSquareText,
  Files,
  Database,
  FlaskConical,
  GraduationCap,
  FolderKanban,
  FileCheck2,
  BarChart3,
  Boxes,
  Users,
  Cpu,
  Settings,
  Crown,
  ChevronRight,
  BrainCircuit,
  ArrowRight,
  House,
  Compass
} from "lucide-react";

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  storageUsedGB: number;
  storageLimitGB: number;
  onOpenUpgradeModal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  storageUsedGB,
  storageLimitGB,
  onOpenUpgradeModal
}) => {
  const percentage = Math.min(100, Math.round((storageUsedGB / storageLimitGB) * 100));

  const navItems = [
    { id: "home", label: "Home", icon: House, hasArrow: false },
    { id: "overview", label: "Overview", icon: Compass, hasArrow: false },
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, hasArrow: false },
    { id: "ai_chat", label: "AI Chat", icon: MessageSquareText, hasArrow: true },
    { id: "documents", label: "Documents", icon: Files, hasArrow: true },
    { id: "knowledge_base", label: "Knowledge Base", icon: Database, hasArrow: false },
    { id: "research_lab", label: "Research Lab", icon: FlaskConical, hasArrow: false },
    { id: "study_assistant", label: "Study Assistant", icon: GraduationCap, hasArrow: false },
    { id: "collections", label: "Collections", icon: FolderKanban, hasArrow: false },
    { id: "sources_citations", label: "Sources & Citations", icon: FileCheck2, hasArrow: false },
    { id: "analytics", label: "Analytics", icon: BarChart3, hasArrow: true },
    { id: "integrations", label: "Integrations", icon: Boxes, hasArrow: true },
    { id: "team_workspace", label: "Team Workspace", icon: Users, hasArrow: true },
    { id: "automation", label: "Automation", icon: Cpu, hasArrow: false },
    { id: "settings", label: "Settings", icon: Settings, hasArrow: true }
  ];

  return (
    <aside
      id="nexus-sidebar"
      className="w-[230px] min-h-screen bg-[#0a0714]/90 border-r border-indigo-900/25 flex flex-col justify-between p-3 select-none z-30"
    >
      {/* Top Header / Logo */}
      <div className="space-y-4">
        <div
          id="nexus-logo"
          onClick={() => onSelectTab("home")}
          className="flex items-center gap-3 px-3 py-2 cursor-pointer group"
        >
          {/* Glowing Emblem */}
          <div className="relative w-9 h-9 rounded-xl bg-gradient-to-tr from-purple-600 via-indigo-500 to-cyan-400 p-[1.5px] shadow-[0_0_20px_rgba(147,51,234,0.45)] group-hover:scale-105 transition-transform duration-300">
            <div className="w-full h-full bg-[#070b19] rounded-[10px] flex items-center justify-center">
              <BrainCircuit className="w-5 h-5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-sm tracking-wider text-white">NEXUS RAG AI</span>
            </div>
            <p className="text-[10px] text-slate-400 tracking-tight">Your Knowledge. Supercharged.</p>
          </div>
        </div>

        {/* Navigation list */}
        <nav className="space-y-0.5" aria-label="Main Navigation">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;

            return (
              <button
                key={item.id}
                id={`nav-item-${item.id}`}
                data-active={isActive}
                onClick={() => onSelectTab(item.id)}
                className={`nexus-nav-item relative w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200 group ${
                  isActive
                    ? "bg-gradient-to-r from-purple-600/90 via-indigo-600/80 to-blue-600/70 text-white shadow-[0_4px_20px_-2px_rgba(124,58,237,0.45)] border border-purple-400/30"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-900/50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive ? "text-white" : "text-slate-400 group-hover:text-purple-400"
                    }`}
                  />
                  <span className="tracking-wide">{item.label}</span>
                </div>
                {item.hasArrow && (
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform ${
                      isActive ? "text-white/80" : "text-slate-600 group-hover:text-slate-300 group-hover:translate-x-0.5"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom section */}
      <div className="space-y-3 pt-3 border-t border-slate-800/60">
        {/* Upgrade to Pro Card */}
        <div
          id="upgrade-to-pro-card"
          className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-950/40 via-purple-950/30 to-[#090d1f] p-3.5 border border-purple-500/20 shadow-[0_8px_25px_-5px_rgba(139,92,246,0.18)]"
        >
          <div className="flex items-center gap-2.5 mb-1.5">
            <div className="w-7 h-7 rounded-lg bg-purple-600/30 border border-purple-400/30 flex items-center justify-center text-purple-300">
              <Crown className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-white tracking-wide">Upgrade to Pro</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed mb-3">
            Unlock advanced features and get the most out of NEXUS RAG AI.
          </p>
          <button
            id="upgrade-now-button"
            onClick={onOpenUpgradeModal}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-[11px] font-semibold tracking-wide shadow-[0_4px_16px_rgba(139,92,246,0.35)] transition-all active:scale-95"
          >
            <span>Upgrade Now</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Storage Usage Bar */}
        <div id="storage-usage-widget" className="px-1.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Storage Usage</span>
            <span className="text-slate-300 font-semibold">{percentage}%</span>
          </div>
          <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500 rounded-full transition-all duration-500"
              style={{ width: `${percentage}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>{storageUsedGB.toFixed(1)} GB / {storageLimitGB} GB</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
