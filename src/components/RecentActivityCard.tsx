import React from "react";
import { ArrowRight, FileText, Database, MessageSquare, GraduationCap, Clock } from "lucide-react";
import { RecentActivity } from "../types.ts";

interface RecentActivityCardProps {
  activities: RecentActivity[];
  onViewAll: () => void;
}

export const RecentActivityCard: React.FC<RecentActivityCardProps> = ({
  activities,
  onViewAll
}) => {
  const getActivityIcon = (type: string) => {
    switch (type) {
      case "upload":
        return <FileText className="w-3.5 h-3.5 text-blue-400" />;
      case "collection":
        return <Database className="w-3.5 h-3.5 text-purple-400" />;
      case "query":
        return <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />;
      case "study_plan":
        return <GraduationCap className="w-3.5 h-3.5 text-pink-400" />;
      default:
        return <Clock className="w-3.5 h-3.5 text-emerald-400" />;
    }
  };

  return (
    <div
      id="recent-activity-card"
      data-tilt
      data-reveal
      className="nexus-motion-card relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#070c1e] to-[#040816] border border-indigo-900/30 p-4 hover:border-purple-500/35 transition-all duration-300 flex flex-col justify-between"
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold text-white tracking-wide">Recent Activity</h3>
        <button
          id="view-all-activities-button"
          onClick={onViewAll}
          className="text-[11px] text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1 transition-colors"
        >
          <span>View All</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      <div className="space-y-2.5">
        {activities.slice(0, 6).map(act => (
          <div
            key={act.id}
            className="flex items-center justify-between p-2 rounded-xl bg-slate-900/40 hover:bg-slate-800/60 border border-slate-800/40 transition-colors group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-indigo-950/60 border border-indigo-500/20 flex items-center justify-center shrink-0">
                {getActivityIcon(act.activityType)}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-200 truncate group-hover:text-white transition-colors">
                  {act.title}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {act.description}
                </p>
              </div>
            </div>

            {/* Glowing active indicator dot */}
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(6,182,212,0.8)] shrink-0 ml-2" />
          </div>
        ))}
      </div>
    </div>
  );
};
