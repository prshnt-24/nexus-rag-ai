import React from "react";
import { ArrowRight, Activity } from "lucide-react";

interface SystemPerformanceCardProps {
  searchAccuracy: number; // 92
  responseQuality: number; // 87
  avgResponseTime: number; // 1.2
  systemUptime: number; // 99.9
  onViewDetails: () => void;
}

export const SystemPerformanceCard: React.FC<SystemPerformanceCardProps> = ({
  searchAccuracy,
  responseQuality,
  avgResponseTime,
  systemUptime,
  onViewDetails
}) => {
  const rings = [
    {
      label: "Search Accuracy",
      value: `${searchAccuracy}%`,
      percentage: searchAccuracy,
      color: "#06b6d4",
      strokeDash: 2 * Math.PI * 26 * (searchAccuracy / 100)
    },
    {
      label: "Response Quality",
      value: `${responseQuality}%`,
      percentage: responseQuality,
      color: "#3b82f6",
      strokeDash: 2 * Math.PI * 26 * (responseQuality / 100)
    },
    {
      label: "Avg. Response Time",
      value: `${avgResponseTime}s`,
      percentage: avgResponseTime > 0 ? Math.max(0, Math.min(100, 100 - avgResponseTime * 10)) : 0,
      color: "#8b5cf6",
      strokeDash: 2 * Math.PI * 26 * (avgResponseTime > 0 ? Math.max(0, Math.min(1, 1 - avgResponseTime / 10)) : 0)
    },
    {
      label: "System Uptime",
      value: `${systemUptime}%`,
      percentage: systemUptime,
      color: "#10b981",
      strokeDash: 2 * Math.PI * 26 * (systemUptime / 100)
    }
  ];

  const circumference = 2 * Math.PI * 26;

  return (
    <div
      id="system-performance-card"
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-bold text-white tracking-wide">System Performance</h3>
        </div>
        <button
          id="view-details-performance-button"
          onClick={onViewDetails}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View Details</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-1">
        {rings.map((ring, idx) => (
          <div key={idx} className="flex flex-col items-center text-center">
            {/* Circular Progress */}
            <div className="relative w-16 h-16 flex items-center justify-center mb-1.5">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  stroke="#1e293b"
                  strokeWidth="5"
                  fill="none"
                />
                <circle
                  cx="32"
                  cy="32"
                  r="26"
                  stroke={ring.color}
                  strokeWidth="5"
                  strokeDasharray={`${ring.strokeDash} ${circumference}`}
                  strokeLinecap="round"
                  fill="none"
                  className="nexus-ring-arc transition-all duration-700"
                />
              </svg>
              <span className="absolute text-xs font-extrabold text-white font-mono">
                {ring.value}
              </span>
            </div>
            <span className="text-[10px] font-medium text-slate-400 leading-tight">
              {ring.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
