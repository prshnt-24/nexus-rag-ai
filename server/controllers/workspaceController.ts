import { Request, Response } from "express";
import crypto from "crypto";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import { publicErrorMessage } from "../utils/errors.ts";
import {
  createAutomationNotification,
  executeAutomationAction,
  recordAutomationFailure
} from "../services/automationService.ts";

export async function createWorkspace(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name) return res.status(400).json({ error: "Workspace name is required." });
    const id = makeId("ws");
    await dbExecute(
      "INSERT INTO team_workspaces (id, name, owner_id, plan) VALUES (?, ?, ?, 'Pro')",
      [id, name.slice(0, 150), userId]
    );
    await dbExecute(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'Owner') ON CONFLICT DO NOTHING",
      [id, userId]
    );
    res.status(201).json({ id, name, ownerId: userId });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to create workspace." });
  }
}

export async function getTeamMembers(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const users = await dbQuery<any>(
      `SELECT DISTINCT u.id, u.name, u.email,
              CASE WHEN tw.owner_id = u.id THEN 'Owner' ELSE COALESCE(wm.role, 'Viewer') END as role,
              u.avatar_url as avatarUrl, COALESCE(wm.joined_at, tw.created_at) as joinedAt
       FROM team_workspaces tw
       JOIN users u ON u.id = tw.owner_id OR u.id IN (
         SELECT member.user_id FROM workspace_members member WHERE member.workspace_id = tw.id
       )
       LEFT JOIN workspace_members wm ON wm.workspace_id = tw.id AND wm.user_id = u.id
       WHERE tw.id IN (
         SELECT owned.id FROM team_workspaces owned WHERE owned.owner_id = ?
         UNION
         SELECT member.workspace_id FROM workspace_members member WHERE member.user_id = ?
       )
       ORDER BY joinedAt ASC`,
      [userId, userId]
    );

    res.json({
      workspaceName: "CS Honours & Research Lab",
      members: users.map(u => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        avatarUrl: u.avatarUrl || "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
        joinedAt: new Date(u.joinedAt).toLocaleDateString()
      }))
    });
  } catch (err: any) {
    console.error("[Workspace] getTeamMembers error:", err);
    res.status(500).json({ error: "Failed to fetch team members." });
  }
}

export async function inviteMember(req: Request, res: Response) {
  try {
    const inviterId = req.user?.id;
    if (!inviterId) return res.status(401).json({ error: "Authentication required." });
    const { email, role = "Editor" } = req.body;
    if (!email) {
      return res.status(400).json({ error: "Email is required." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const name = normalizedEmail.split("@")[0];
    const workspace = await dbQueryOne<{ id: string; owner_id: string }>(
      `SELECT id, owner_id FROM team_workspaces
       WHERE owner_id = ? OR id IN (SELECT workspace_id FROM workspace_members WHERE user_id = ?)
       ORDER BY created_at ASC LIMIT 1`,
      [inviterId, inviterId]
    );
    if (!workspace) return res.status(404).json({ error: "Workspace not found." });
    if (workspace.owner_id !== inviterId) {
      const inviterMembership = await dbQueryOne<{ role: string }>(
        "SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
        [workspace.id, inviterId]
      );
      if (!inviterMembership || inviterMembership.role !== "Admin") {
        return res.status(403).json({ error: "Only workspace owners and admins can invite members." });
      }
    }

    const inviteId = makeId("inv");
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const safeRole = ["Admin", "Editor", "Viewer"].includes(role) ? role : "Viewer";
    await dbExecute(
      `INSERT INTO workspace_invitations
       (id, workspace_id, invited_by, email, role, token_hash, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [inviteId, workspace.id, inviterId, normalizedEmail, safeRole, tokenHash]
    );

    res.status(201).json({
      id: inviteId,
      name,
      email: normalizedEmail,
      role: safeRole,
      avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
      invitationToken: token,
      pendingAcceptance: true,
      joinedAt: "Just now"
    });
  } catch (err: any) {
    console.error("[Workspace] inviteMember error:", err);
    res.status(500).json({ error: "Failed to invite member." });
  }
}

export async function acceptInvitation(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const token = typeof req.body.token === "string" ? req.body.token.trim() : "";
    if (!token) return res.status(400).json({ error: "Invitation token is required." });
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const invite = await dbQueryOne<{ id: string; workspace_id: string; email: string; role: "Admin"|"Editor"|"Viewer" }>(
      "SELECT id, workspace_id, email, role FROM workspace_invitations WHERE token_hash = ? AND status = 'Pending' AND expires_at > NOW()",
      [tokenHash]
    );
    if (!invite) return res.status(404).json({ error: "Invitation is invalid or expired." });
    const user = await dbQueryOne<{ email: string }>("SELECT email FROM users WHERE id = ?", [userId]);
    if (!user || user.email.toLowerCase() !== invite.email.toLowerCase()) {
      return res.status(403).json({ error: "This invitation belongs to a different account." });
    }
    await dbExecute(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      [invite.workspace_id, userId, invite.role]
    );
    await dbExecute(
      "UPDATE workspace_invitations SET status = 'Accepted', accepted_at = NOW() WHERE id = ?",
      [invite.id]
    );
    res.json({ message: "Invitation accepted.", workspaceId: invite.workspace_id });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to accept invitation." });
  }
}

export async function updateWorkspaceMember(req: Request, res: Response) {
  try {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "Authentication required." });
    const workspace = await dbQueryOne<{ id: string }>(
      "SELECT id FROM team_workspaces WHERE owner_id = ? LIMIT 1",
      [ownerId]
    );
    if (!workspace) return res.status(404).json({ error: "Workspace not found." });
    const { userId, role } = req.body;
    if (!userId) return res.status(400).json({ error: "Member user ID is required." });
    if (!["Admin","Editor","Viewer"].includes(role)) return res.status(400).json({ error: "Invalid member role." });
    const result = await dbExecute(
      "UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?",
      [role, workspace.id, userId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Workspace member not found." });
    res.json({ message: "Member role updated." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update workspace member." });
  }
}

export async function removeWorkspaceMember(req: Request, res: Response) {
  try {
    const ownerId = req.user?.id;
    if (!ownerId) return res.status(401).json({ error: "Authentication required." });
    const workspace = await dbQueryOne<{ id: string }>(
      "SELECT id FROM team_workspaces WHERE owner_id = ? LIMIT 1",
      [ownerId]
    );
    if (!workspace) return res.status(404).json({ error: "Workspace not found." });
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: "Member user ID is required." });
    const result = await dbExecute(
      "DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?",
      [workspace.id, userId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Workspace member not found." });
    res.json({ message: "Member removed." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to remove workspace member." });
  }
}

export async function getNotifications(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const prefs = await dbQueryOne<{ notification_system: number; notification_study: number; notification_upload: number }>(
      "SELECT notification_system, notification_study, notification_upload FROM user_settings WHERE user_id = ?",
      [userId]
    ).catch(() => null);
    const typeConditions: string[] = [];
    if (!prefs || Boolean(prefs.notification_system)) typeConditions.push("n.notification_type = 'system'");
    if (!prefs || Boolean(prefs.notification_study)) typeConditions.push("n.notification_type = 'study'");
    if (!prefs || Boolean(prefs.notification_upload)) typeConditions.push("n.notification_type = 'upload'");
    if (typeConditions.length === 0) return res.json([]);
    const notifs = await dbQuery<any>(
      `SELECT n.id, n.title, n.message, n.is_read as isRead, n.notification_type as type, n.created_at as timestamp
       FROM notifications n
       WHERE n.user_id = ? AND (${typeConditions.join(" OR ")})
       ORDER BY created_at DESC
       LIMIT 20`,
      [userId]
    );

    res.json(notifs.map(n => ({
      id: n.id,
      title: n.title,
      message: n.message,
      isRead: Boolean(n.isRead),
      type: n.type || "system",
      timestamp: new Date(n.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    })));
  } catch (err: any) {
    console.error("[Workspace] getNotifications error:", err);
    res.status(500).json({ error: "Failed to fetch notifications." });
  }
}

export async function markNotificationRead(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id || "usr-rahul-001";
    await dbExecute("UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?", [id, userId]);
    res.json({ message: "Notification marked as read." });
  } catch (err: any) {
    console.error("[Workspace] markNotificationRead error:", err);
    res.status(500).json({ error: "Failed to mark notification as read." });
  }
}

export async function getAutomationHistory(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const rows = await dbQuery<any>(
      `SELECT ae.id, ae.status, ae.error_message as errorMessage, ae.started_at as startedAt, ae.completed_at as completedAt,
              a.name as automationName
       FROM automation_executions ae
       JOIN automations a ON a.id = ae.automation_id
       WHERE ae.user_id = ?
       ORDER BY ae.started_at DESC
       LIMIT 100`,
      [userId]
    );
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load automation history." });
  }
}

export async function getAutomationTasks(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const tasks = await dbQuery<any>(
      `SELECT id, name, trigger_type as triggerType, action_type as actionType, frequency, is_active as isActive, last_run as lastRun
       FROM automations
       WHERE user_id = ?`,
      [userId]
    );

    res.json(tasks.map(t => ({
      id: t.id,
      name: t.name,
      trigger: t.triggerType,
      status: t.isActive ? "active" : "idle",
      lastRun: t.lastRun ? new Date(t.lastRun).toLocaleString() : "Never",
      action: t.actionType
    })));
  } catch (err: any) {
    console.error("[Workspace] getAutomationTasks error:", err);
    res.status(500).json({ error: "Failed to fetch automation tasks." });
  }
}

export async function createAutomation(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { name, triggerType = "Schedule", actionType = "Index Documents", frequency = "Daily", isActive = true } = req.body;
    if (!name || typeof name !== "string") return res.status(400).json({ error: "Automation name is required." });
    const id = makeId("auto");
    await dbExecute(
      "INSERT INTO automations (id, user_id, name, trigger_type, action_type, frequency, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [id, userId, name.trim().slice(0,150), String(triggerType).slice(0,100), String(actionType).slice(0,100), String(frequency).slice(0,50), Boolean(isActive)]
    );
    res.status(201).json({ id, name, trigger: triggerType, action: actionType, frequency, status: isActive ? "active":"idle" });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to create automation." });
  }
}

export async function updateAutomation(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { name, triggerType, actionType, frequency, isActive } = req.body;
    const updates: string[] = [];
    const params: any[] = [];
    if (typeof name === "string") { updates.push("name = ?"); params.push(name.trim().slice(0,150)); }
    if (typeof triggerType === "string") { updates.push("trigger_type = ?"); params.push(triggerType); }
    if (typeof actionType === "string") { updates.push("action_type = ?"); params.push(actionType); }
    if (typeof frequency === "string") { updates.push("frequency = ?"); params.push(frequency); }
    if (typeof isActive === "boolean") { updates.push("is_active = ?"); params.push(isActive); }
    if (updates.length === 0) return res.status(400).json({ error: "No automation fields provided." });
    params.push(req.params.id, userId);
    const result = await dbExecute(`UPDATE automations SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`, params);
    if (!result.affectedRows) return res.status(404).json({ error: "Automation not found." });
    res.json({ message: "Automation updated successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update automation." });
  }
}

export async function deleteAutomation(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const result = await dbExecute("DELETE FROM automations WHERE id = ? AND user_id = ?", [req.params.id, userId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Automation not found." });
    res.json({ message: "Automation deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete automation." });
  }
}

export async function runAutomationTask(req: Request, res: Response) {
  let executionId: string | null = null;
  let userId: string | undefined;
  try {
    const { id } = req.params;
    userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const task = await dbQueryOne<{ name: string; action_type: string }>(
      "SELECT name, action_type FROM automations WHERE id = ? AND user_id = ?",
      [id, userId]
    );
    if (!task) return res.status(404).json({ error: "Automation task not found." });
    executionId = makeId("aex");
    await dbExecute(
      "INSERT INTO automation_executions (id, automation_id, user_id, status) VALUES (?, ?, ?, 'Running')",
      [executionId, id, userId]
    );
    const actionSummary = await executeAutomationAction(userId, task.action_type);
    await dbExecute(
      "UPDATE automations SET last_run = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
      [id, userId]
    );
    await dbExecute(
      "UPDATE automation_executions SET status = 'Completed', completed_at = NOW() WHERE id = ?",
      [executionId]
    );
    await createAutomationNotification(userId, "Automation Completed", `${task.name}: ${actionSummary}`);
    res.json({ message: "Automation task completed.", executionId, actionSummary });
  } catch (err: any) {
    console.error("[Workspace] runAutomationTask error:", err);
    if (executionId && userId) {
      try {
        const message = await recordAutomationFailure(executionId, err);
        await createAutomationNotification(userId, "Automation Failed", message);
      } catch (recordError) {
        console.error("[Workspace] Could not record automation failure:", recordError);
      }
    }
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to trigger automation task.") });
  }
}
