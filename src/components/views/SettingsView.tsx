import React, { useState } from "react";
import { Settings, Cpu, Layers, Database, User, ShieldCheck, Check } from "lucide-react";
import { ModelSettingsState, UserProfile } from "../../types.ts";
import { changePassword, deleteAccount, fetchNotificationSettings, updateModelSettings, updateNotificationSettings, updateUserProfile } from "../../services/api.ts";

interface SettingsViewProps {
  modelSettings: ModelSettingsState;
  user: UserProfile;
  onUpdateUser: (updated: Partial<UserProfile>) => void;
  onUpdateModelSettings: (newSettings: Partial<ModelSettingsState>) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  modelSettings,
  user,
  onUpdateUser,
  onUpdateModelSettings
}) => {
  const [activeSubTab, setActiveSubTab] = useState<"model" | "profile" | "notifications">("model");
  const [localSettings, setLocalSettings] = useState(modelSettings);
  const [userName, setUserName] = useState(user.name);
  const [userRole, setUserRole] = useState(user.role);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notificationSettings, setNotificationSettings] = useState({ system: true, study: true, upload: true });

  React.useEffect(() => {
    fetchNotificationSettings().then(setNotificationSettings).catch(() => undefined);
  }, []);

  const handleSaveModel = async () => {
    await updateModelSettings(localSettings);
    onUpdateModelSettings(localSettings);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleSaveProfile = async () => {
    const updated = await updateUserProfile({ name: userName });
    onUpdateUser({ name: updated.name });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div id="settings-view" className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <Settings className="w-5 h-5 text-purple-400" />
            <span>Platform Configuration & Profile</span>
          </h2>
          <p className="text-xs text-slate-400">
            Fine-tune generative AI parameters, vector embeddings, and account preferences.
          </p>
        </div>

        {/* Tab selector */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
          <button
            onClick={() => setActiveSubTab("model")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              activeSubTab === "model" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            RAG & AI Models
          </button>
          <button
            onClick={() => setActiveSubTab("profile")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              activeSubTab === "profile" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            User Profile
          </button>
          <button
            onClick={() => setActiveSubTab("notifications")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              activeSubTab === "notifications" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"
            }`}
          >
            Notifications
          </button>
        </div>
      </div>

      {activeSubTab === "model" && (
        <div className="space-y-4 p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">LLM Inference Model</label>
              <select
                value={localSettings.llmModel}
                onChange={e => setLocalSettings({ ...localSettings, llmModel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              >
                <option value="gemini-flash-latest">NEXUS Neural Flash (Active - Low Latency & Grounded)</option>
                <option value="gemini-3.1-pro-preview">NEXUS Neural Pro (Deep Complex Synthesis)</option>
                <option value="gemini-3.1-flash-lite">NEXUS Neural Lite (High Throughput)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Embedding Vector Model</label>
              <select
                value={localSettings.embeddingModel}
                onChange={e => setLocalSettings({ ...localSettings, embeddingModel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              >
                <option value="gemini-embedding-2-preview">Neural Vector Embeddings (gemini-embedding-2 • 768-dim)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Vector Store Engine</label>
              <select
                value={localSettings.vectorDatabase}
                onChange={e => setLocalSettings({ ...localSettings, vectorDatabase: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              >
                <option value="Supabase pgvector">Supabase pgvector (HNSW Cosine Indexing)</option>
                <option value="Pinecone">Pinecone Vector Serverless</option>
                <option value="pgvector">PostgreSQL pgvector</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Top-K Retrieval Limit</label>
              <input
                type="number"
                min="1"
                max="20"
                value={localSettings.topK}
                onChange={e => setLocalSettings({ ...localSettings, topK: parseInt(e.target.value) || 5 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2">
            <input
              type="password"
              value={currentPassword}
              onChange={event => setCurrentPassword(event.target.value)}
              placeholder="Current password"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
            <input
              type="password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              placeholder="New password"
              className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!currentPassword || newPassword.length < 6) return;
              await changePassword(currentPassword, newPassword);
              setCurrentPassword("");
              setNewPassword("");
              setSavedSuccess(true);
              setTimeout(() => setSavedSuccess(false), 2500);
            }}
            className="rounded-xl border border-purple-500/30 px-4 py-2 text-xs text-purple-300"
          >
            Change Password
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!confirm("Delete your account and all owned data? This cannot be undone.")) return;
              await deleteAccount();
              window.location.reload();
            }}
            className="rounded-xl border border-red-500/40 px-4 py-2 text-xs text-red-300"
          >
            Delete Account
          </button>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
            {savedSuccess ? (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>Settings updated successfully</span>
              </span>
            ) : <span />}
            <button
              onClick={handleSaveModel}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md transition-all active:scale-95"
            >
              Save Model Configuration
            </button>
          </div>
        </div>
      )}

      {activeSubTab === "profile" && (
        <div className="space-y-4 p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80">
          <div className="flex items-center gap-4 mb-4">
            <img
              src={user.avatarUrl}
              alt={user.name}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-purple-500/40"
            />
            <div>
              <h3 className="text-sm font-bold text-white">{user.name}</h3>
              <p className="text-xs text-slate-400">{user.email}</p>
              <span className="text-[10px] text-purple-300 bg-purple-950/60 px-2 py-0.5 rounded border border-purple-500/30 inline-block mt-1">
                {user.role} Member
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Display Name</label>
              <input
                type="text"
                value={userName}
                onChange={e => setUserName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Role / Title</label>
              <input
                type="text"
                value={userRole}
                onChange={e => setUserRole(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
            {savedSuccess ? (
              <span className="text-xs text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>Profile updated successfully</span>
              </span>
            ) : <span />}
            <button
              onClick={handleSaveProfile}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-md transition-all active:scale-95"
            >
              Update Profile
            </button>
          </div>
        </div>
      )}

      {activeSubTab === "notifications" && (
        <div className="space-y-4 p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80">
          {([
            ["system", "System & Automation"],
            ["study", "Study Progress"],
            ["upload", "Document Upload"]
          ] as const).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-3">
              <span className="text-xs font-semibold text-slate-300">{label}</span>
              <input
                type="checkbox"
                checked={notificationSettings[key]}
                onChange={event => setNotificationSettings(prev => ({ ...prev, [key]: event.target.checked }))}
                className="h-4 w-4 accent-purple-600"
              />
            </label>
          ))}
          <div className="flex justify-end">
            <button
              onClick={async () => {
                await updateNotificationSettings(notificationSettings);
                setSavedSuccess(true);
                setTimeout(() => setSavedSuccess(false), 2500);
              }}
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white"
            >
              Save Notification Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
