import React, { useEffect, useState } from "react";
import { disconnectIntegration, fetchIntegrations, getGitHubAuthorizationUrl } from "../../services/api.ts";
import { Boxes, Check, RefreshCw, ExternalLink } from "lucide-react";

interface IntegrationItem {
  id: string;
  name: string;
  description: string;
  connected: boolean;
  lastSync: string;
  iconBg: string;
  iconText: string;
}

export const IntegrationsView: React.FC = () => {
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([
    {
      id: "gdrive",
      name: "Google Drive",
      description: "Auto-index shared folders, lecture slides, and PDF documents.",
      connected: false,
      lastSync: "Not connected",
      iconBg: "bg-blue-600/20 text-blue-400 border-blue-500/30",
      iconText: "GD"
    },
    {
      id: "github",
      name: "GitHub Repositories",
      description: "Index READMEs, code repositories, Markdown docs, and wiki pages.",
      connected: false,
      lastSync: "Not connected",
      iconBg: "bg-purple-600/20 text-purple-400 border-purple-500/30",
      iconText: "GH"
    },
    {
      id: "notion",
      name: "Notion Workspace",
      description: "Import study notes, subject databases, and class summaries.",
      connected: false,
      lastSync: "Never",
      iconBg: "bg-slate-700/20 text-slate-300 border-slate-600/30",
      iconText: "NO"
    },
    {
      id: "onedrive",
      name: "Microsoft OneDrive",
      description: "Synchronize Word DOCX handbooks and PowerPoint files.",
      connected: false,
      lastSync: "Never",
      iconBg: "bg-cyan-600/20 text-cyan-400 border-cyan-500/30",
      iconText: "OD"
    }
  ]);

  useEffect(() => {
    fetchIntegrations().then(rows => {
      setIntegrations(prev => prev.map(item => {
        const live = rows.find(row => row.id === item.id);
        return live ? {
          ...item,
          connected: Boolean(live.connected),
          lastSync: live.lastSync || "Never"
        } : item;
      }));
    }).catch(() => undefined);
  }, []);

  const toggleConnect = async (id: string) => {
    const item = integrations.find(integration => integration.id === id);
    if (!item?.connected) return;
    await disconnectIntegration(id);
    setIntegrations(prev => prev.map(integration =>
      integration.id === id
        ? { ...integration, connected: false, lastSync: "Disconnected" }
        : integration
    ));
  };

  return (
    <div id="integrations-view" className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
          <Boxes className="w-5 h-5 text-purple-400" />
          <span>Cloud Storage & Notes Integrations</span>
        </h2>
        <p className="text-xs text-slate-400">
          Seamlessly ingest files from your existing cloud providers and study tools.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {integrations.map(int => (
          <div
            key={int.id}
            className="p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80 hover:border-purple-500/40 transition-all space-y-4 flex flex-col justify-between"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm border ${int.iconBg}`}
                >
                  {int.iconText}
                </div>
                <div>
                  <h3 className="text-xs font-bold text-white">{int.name}</h3>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                    {int.description}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 text-xs">
              <span className="text-[10px] text-slate-400 font-mono">
                Last synced: {int.lastSync}
              </span>

              <button
                onClick={async () => {
                  if (int.connected) {
                    await toggleConnect(int.id);
                    return;
                  }
                  if (int.id !== "github") return;
                  try {
                    const url = await getGitHubAuthorizationUrl();
                    window.location.assign(url);
                  } catch (error) {
                    window.alert(error instanceof Error ? error.message : "GitHub OAuth is unavailable.");
                  }
                }}
                title="OAuth credentials are not configured"
                disabled={!int.connected && int.id !== "github"}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                  int.connected
                    ? "bg-emerald-950/60 text-emerald-300 border border-emerald-500/40 hover:bg-red-950/50 hover:text-red-300 hover:border-red-500/40"
                    : "bg-purple-600 hover:bg-purple-500 text-white"
                }`}
              >
                {int.connected ? "Connected (Syncing)" : int.id === "github" ? "Connect GitHub" : "OAuth Setup Required"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
