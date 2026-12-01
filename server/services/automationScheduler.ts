import { dbQuery, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import {
  createAutomationNotification,
  executeAutomationAction,
  recordAutomationFailure
} from "./automationService.ts";

let schedulerTimer: ReturnType<typeof setInterval> | null = null;

function frequencyDue(frequency: string, lastRun: Date | null): boolean {
  if (!lastRun) return true;
  const elapsed = Date.now() - lastRun.getTime();
  if (/hour/i.test(frequency)) return elapsed >= 60 * 60 * 1000;
  if (/week/i.test(frequency)) return elapsed >= 7 * 24 * 60 * 60 * 1000;
  return elapsed >= 24 * 60 * 60 * 1000;
}

export async function runDueAutomations(): Promise<number> {
  const tasks = await dbQuery<{ id: string; user_id: string; name: string; action_type: string; frequency: string; last_run: Date | null }>(
    "SELECT id, user_id, name, action_type, frequency, last_run FROM automations WHERE is_active = TRUE"
  );
  let executed = 0;
  for (const task of tasks) {
    if (!frequencyDue(task.frequency || "Daily", task.last_run ? new Date(task.last_run) : null)) continue;
    const executionId = makeId("aex");
    await dbExecute(
      "INSERT INTO automation_executions (id, automation_id, user_id, status) VALUES (?, ?, ?, 'Running')",
      [executionId, task.id, task.user_id]
    );
    await dbExecute("UPDATE automations SET last_run = CURRENT_TIMESTAMP WHERE id = ?", [task.id]);
    try {
      const actionSummary = await executeAutomationAction(task.user_id, task.action_type);
      await dbExecute(
        "UPDATE automation_executions SET status = 'Completed', completed_at = NOW() WHERE id = ?",
        [executionId]
      );
      await createAutomationNotification(
        task.user_id,
        "Scheduled Automation Completed",
        `${task.name}: ${actionSummary}`
      );
      executed++;
    } catch (error) {
      const message = await recordAutomationFailure(executionId, error);
      await createAutomationNotification(
        task.user_id,
        "Scheduled Automation Failed",
        `${task.name}: ${message}`
      );
      console.error(`[Automation] Task ${task.id} failed:`, message);
    }
  }
  return executed;
}

export function startAutomationScheduler(): void {
  if (schedulerTimer) return;
  void runDueAutomations().catch(error => console.warn("[Automation] Initial scheduler check failed:", error.message));
  schedulerTimer = setInterval(() => {
    void runDueAutomations().catch(error => console.warn("[Automation] Scheduler check failed:", error.message));
  }, 60 * 1000);
  schedulerTimer.unref?.();
}
