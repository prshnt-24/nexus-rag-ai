import React from "react";
import { Bell, X, CheckCheck, Info, Sparkles, AlertCircle } from "lucide-react";
import { NotificationItem } from "../types.ts";
import { markNotificationRead } from "../services/api.ts";

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onRefresh: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onRefresh
}) => {
  if (!isOpen) return null;

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    onRefresh();
  };

  return (
    <div className="nexus-modal-backdrop fixed inset-0 z-50 flex items-start justify-end p-4 pt-16 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        id="notifications-modal"
        className="nexus-modal-panel nexus-modal-panel--corner w-full max-w-sm rounded-2xl bg-[#090e24] border border-indigo-900/60 shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-[#060a1c]">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-purple-400" />
            <h3 className="text-xs font-bold text-white">Notifications</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-800/60">
          {notifications.map(n => (
            <div
              key={n.id}
              onClick={() => handleMarkRead(n.id)}
              className={`p-3.5 text-xs transition-colors cursor-pointer ${
                n.isRead ? "bg-transparent text-slate-400" : "bg-purple-950/20 text-slate-200 font-medium"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-white font-semibold text-[11px]">{n.title}</p>
                <span className="text-[9px] text-slate-500 font-mono shrink-0">{n.timestamp}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{n.message}</p>
            </div>
          ))}

          {notifications.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">
              No notifications yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
