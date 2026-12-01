import React from "react";
import { BarChart3, TrendingUp, ShieldCheck, Clock, HardDrive, Download } from "lucide-react";
import { DashboardStats } from "../../types.ts";

interface AnalyticsViewProps {
  stats: DashboardStats;
  mostSearchedTopics: { topic: string; percentage: number; queries: number }[];
  fileTypeDistribution: { type: string; count: number; percentage: number; color: string }[];
  dailyUsage: { day: string; queries: number }[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  stats,
  mostSearchedTopics,
  fileTypeDistribution,
  dailyUsage
}) => {
  return (
    <div id="analytics-view" data-motion-stagger className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-purple-400" />
            <span>Telemetry, Usage & RAG Performance</span>
          </h2>
          <p className="text-xs text-slate-400">
            Real-time analytics on queries, grounded accuracy, latency, and vector database efficiency.
          </p>
        </div>

        <button
          onClick={() => {
            const csv = [
              ["metric", "value"],
              ["totalQueries", stats.totalQueries],
              ["groundedAnswersRate", stats.groundedAnswersRate],
              ["avgResponseTime", stats.avgResponseTime],
              ["storageUsedGB", stats.storageUsedGB],
              [],
              ["topic", "queries", "percentage"],
              ...mostSearchedTopics.map(topic => [topic.topic, topic.queries, topic.percentage])
            ].map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = "nexus-analytics.csv";
            link.click();
            URL.revokeObjectURL(url);
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-xs border border-slate-800 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Metrics</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-1">
          <div className="flex justify-between items-center text-slate-400 text-xs">
            <span>Query Volume</span>
            <TrendingUp className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{stats.totalQueries.toLocaleString()}</p>
          <p className="text-[11px] text-emerald-400">All stored user questions</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-1">
          <div className="flex justify-between items-center text-slate-400 text-xs">
            <span>Grounded Accuracy</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{stats.groundedAnswersRate}%</p>
          <p className="text-[11px] text-emerald-400">Percentage of cited assistant answers</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-1">
          <div className="flex justify-between items-center text-slate-400 text-xs">
            <span>Average Latency</span>
            <Clock className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{stats.avgResponseTime}s</p>
          <p className="text-[11px] text-cyan-400">Measured assistant response time</p>
        </div>

        <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-1">
          <div className="flex justify-between items-center text-slate-400 text-xs">
            <span>Storage Used</span>
            <HardDrive className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-extrabold text-white">{stats.storageUsedGB} GB</p>
          <p className="text-[11px] text-slate-400">of {stats.storageLimitGB} GB ({stats.storageLimitGB ? Math.round((stats.storageUsedGB / stats.storageLimitGB) * 100) : 0}%)</p>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-4">
        <h3 className="text-xs font-bold text-white uppercase tracking-wider">Daily Query Volume (30 Days)</h3>
        {dailyUsage.length > 0 ? (
          <div className="flex h-32 items-end gap-1 border-b border-slate-800">
            {dailyUsage.map(item => {
              const max = Math.max(1, ...dailyUsage.map(row => row.queries));
              return (
                <div
                  key={item.day}
                  title={`${item.day}: ${item.queries} queries`}
                  className="flex-1 rounded-t bg-gradient-to-t from-purple-700 to-cyan-400"
                  style={{ height: `${Math.max(4, (item.queries / max) * 100)}%` }}
                />
              );
            })}
          </div>
        ) : (
          <p className="py-8 text-center text-xs text-slate-500">No query activity recorded in the last 30 days.</p>
        )}
      </div>

      {/* Topics Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-4">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Query Frequency by Knowledge Topic
          </h3>
          <div className="space-y-3">
            {mostSearchedTopics.map(t => (
              <div key={t.topic} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">{t.topic}</span>
                  <span className="text-purple-400 font-mono">{t.queries} queries ({t.percentage}%)</span>
                </div>
                <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="nexus-chart-bar h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full"
                    style={{ width: `${t.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-4">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Indexed File Formats
          </h3>
          <div className="space-y-3">
            {fileTypeDistribution.map(f => (
              <div key={f.type} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">{f.type} Documents</span>
                  <span className="text-slate-400 font-mono">{f.count} files ({f.percentage}%)</span>
                </div>
                <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                  <div
                    className="nexus-chart-bar h-full rounded-full"
                    style={{ width: `${f.percentage}%`, backgroundColor: f.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
