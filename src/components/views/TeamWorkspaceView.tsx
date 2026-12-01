import React, { useState, useEffect } from "react";
import { Users, UserPlus, Shield, ShieldCheck, Mail, Check } from "lucide-react";
import { TeamMember } from "../../types.ts";
import { acceptWorkspaceInvitation, fetchTeamMembers, inviteTeamMember, removeTeamMember, updateTeamMember } from "../../services/api.ts";

export const TeamWorkspaceView: React.FC = () => {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [workspaceName, setWorkspaceName] = useState("CS Honours & Research Lab");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"Admin" | "Editor" | "Viewer">("Editor");
  const [invitedSuccess, setInvitedSuccess] = useState(false);
  const [inviteToken, setInviteToken] = useState("");

  useEffect(() => {
    fetchTeamMembers().then(data => {
      setMembers(data.members);
      if (data.workspaceName) setWorkspaceName(data.workspaceName);
    });
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const newMember = await inviteTeamMember(inviteEmail, inviteRole);
    setMembers(prev => [...prev, newMember]);
    setInviteEmail("");
    setInvitedSuccess(true);
    setTimeout(() => setInvitedSuccess(false), 3000);
  };

  return (
    <div id="team-workspace-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" />
            <span>Team Workspace: {workspaceName}</span>
          </h2>
          <p className="text-xs text-slate-400">
            Collaborative knowledge base with role-based access control (RBAC).
          </p>
        </div>
      </div>

      {/* Invite Member Form */}
      <form onSubmit={handleInvite} className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-3">
        <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-purple-400" />
          <span>Invite New Collaborator</span>
        </h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="email"
            value={inviteEmail}
            onChange={e => setInviteEmail(e.target.value)}
            placeholder="colleague@university.edu"
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          <select
            value={inviteRole}
            onChange={e => setInviteRole(e.target.value as any)}
            className="px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white text-xs focus:outline-none focus:border-purple-500"
          >
            <option value="Admin">Admin (Full Control)</option>
            <option value="Editor">Editor (Upload & Query)</option>
            <option value="Viewer">Viewer (Read-Only)</option>
          </select>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 transition-all"
          >
            Send Invite
          </button>
        </div>
        {invitedSuccess && (
          <p className="text-xs text-emerald-400 flex items-center gap-1">
            <Check className="w-3.5 h-3.5" />
            <span>Invitation sent successfully!</span>
          </p>
        )}
      </form>

      <form
        onSubmit={async event => {
          event.preventDefault();
          if (!inviteToken.trim()) return;
          await acceptWorkspaceInvitation(inviteToken);
          setInviteToken("");
          const data = await fetchTeamMembers();
          setMembers(data.members);
        }}
        className="flex gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-950/10 p-4"
      >
        <input
          value={inviteToken}
          onChange={event => setInviteToken(event.target.value)}
          placeholder="Paste workspace invitation token"
          className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white"
        />
        <button className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">Accept Invitation</button>
      </form>

      {/* Members List */}
      <div className="rounded-2xl bg-[#060a1c] border border-indigo-950/80 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Workspace Members ({members.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-800/60">
          {members.map(m => (
            <div key={m.id} className="p-4 flex items-center justify-between hover:bg-slate-900/40 transition-colors">
              <div className="flex items-center gap-3">
                {m.role !== "Owner" && (
                  <>
                    <select
                      value={m.role}
                      onChange={async event => {
                        const role = event.target.value as "Admin"|"Editor"|"Viewer";
                        await updateTeamMember(m.id, role);
                        setMembers(prev => prev.map(member => member.id === m.id ? { ...member, role } : member));
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300"
                    >
                      <option value="Admin">Admin</option>
                      <option value="Editor">Editor</option>
                      <option value="Viewer">Viewer</option>
                    </select>
                    <button
                      onClick={async () => {
                        if (!confirm(`Remove ${m.name}?`)) return;
                        await removeTeamMember(m.id);
                        setMembers(prev => prev.filter(member => member.id !== m.id));
                      }}
                      className="text-[10px] text-red-400"
                    >
                      Remove
                    </button>
                  </>
                )}
                <img
                  src={m.avatarUrl}
                  alt={m.name}
                  className="w-9 h-9 rounded-full object-cover border border-purple-500/30"
                />
                <div>
                  <p className="text-xs font-bold text-white">{m.name}</p>
                  <p className="text-[11px] text-slate-400 font-mono">{m.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border ${
                    m.role === "Owner"
                      ? "bg-purple-950/60 text-purple-300 border-purple-500/40"
                      : m.role === "Admin"
                      ? "bg-blue-950/60 text-blue-300 border-blue-500/40"
                      : "bg-slate-900 text-slate-300 border-slate-800"
                  }`}
                >
                  {m.role}
                </span>
                <span className="text-[10px] text-slate-500 hidden sm:inline">
                  Joined {m.joinedAt}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
