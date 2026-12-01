import React, { useState, useEffect } from "react";
import { Cpu, Play, CheckCircle2, Clock, Plus, Zap } from "lucide-react";
import { AutomationTask } from "../../types.ts";
import { createAutomation, deleteAutomation, fetchAutomationHistory, fetchAutomationTasks, runAutomationTask, updateAutomation } from "../../services/api.ts";

export const AutomationView: React.FC = () => {
  const [tasks, setTasks] = useState<AutomationTask[]>([]);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    fetchAutomationTasks().then(setTasks);
    fetchAutomationHistory().then(setHistory).catch(() => setHistory([]));
  }, []);

  const handleRunNow = async (taskId: string) => {
    setExecutingId(taskId);
    try {
      await runAutomationTask(taskId);
      setTasks(prev =>
        prev.map(t =>
          t.id === taskId
            ? { ...t, lastRun: "Just now", status: "completed" as const }
            : t
        )
      );
    } finally {
      setExecutingId(null);
    }
  };

  return (
    <div id="automation-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <Cpu className="w-5 h-5 text-purple-400" />
            <span>Autonomous Knowledge Pipelines</span>
          </h2>
          <p className="text-xs text-slate-400">
            Configure automated indexing, scheduled contradiction scans, and weekly exam study digests.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(value => !value)}
          className="flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4" /> Create Automation
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={async event => {
            event.preventDefault();
            if (!name.trim()) return;
            const created = await createAutomation({ name, triggerType: "Schedule", actionType: "Knowledge Pipeline", frequency: "Daily", isActive: true });
            setTasks(prev => [...prev, created as any]);
            setName("");
            setShowCreate(false);
          }}
          className="flex gap-2 rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-4"
        >
          <input value={name} onChange={event => setName(event.target.value)} placeholder="Automation name" className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white" />
          <button className="rounded-xl bg-purple-600 px-4 py-2 text-xs font-semibold text-white">Create</button>
        </form>
      )}

      <div className="space-y-3">
        {tasks.map(task => (
          <div
            key={task.id}
            className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 hover:border-purple-500/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300 shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white">{task.name}</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Trigger: <span className="text-purple-300 font-mono">{task.trigger}</span>
                </p>
                <div className="flex items-center gap-3 text-[10px] text-slate-500 mt-1 font-mono">
                  <span>Last run: {task.lastRun}</span>
                  <span>Next scheduled: {task.nextRun}</span>
                </div>
                {history.length > 0 && (
                  <div className="rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-4">
                    <h3 className="mb-3 text-xs font-bold text-white">Execution History</h3>
                    <div className="space-y-2">
                      {history.slice(0,10).map(item => (
                        <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-[11px]">
                          <span className="text-slate-300">{item.automationName}</span>
                          <span className={item.status === "Completed" ? "text-emerald-400" : "text-amber-300"}>{item.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-center">
              <button
                onClick={async () => {
                  const active = task.status !== "active";
                  await updateAutomation(task.id, { isActive: active });
                  setTasks(prev => prev.map(item => item.id === task.id ? { ...item, status: active ? "active" : "idle" } : item));
                }}
                className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
              >
                {task.status === "active" ? "Disable" : "Enable"}
              </button>
              <button
                onClick={async () => {
                  if (!confirm(`Delete ${task.name}?`)) return;
                  await deleteAutomation(task.id);
                  setTasks(prev => prev.filter(item => item.id !== task.id));
                }}
                className="rounded-xl border border-red-500/30 px-3 py-1.5 text-xs text-red-300"
              >
                Delete
              </button>
              <button
                onClick={() => handleRunNow(task.id)}
                disabled={executingId === task.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-purple-400 text-xs font-semibold border border-purple-500/30 hover:border-purple-500/60 transition-all disabled:opacity-40"
              >
                <Play className="w-3 h-3" />
                <span>{executingId === task.id ? "Running..." : "Run Now"}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
