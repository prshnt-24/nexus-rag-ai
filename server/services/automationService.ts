import { dbExecute, dbQuery } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import { reprocessOwnedDocument } from "./documentIndexService.ts";
import { detectUserContradictions } from "./researchService.ts";

export async function executeAutomationAction(userId: string, actionType: string): Promise<string> {
  if (/contradiction/i.test(actionType)) {
    const result = await detectUserContradictions(userId);
    if (result.mode === "extractive") {
      return `Conservative extractive contradiction scan completed with ${result.contradictions.length} explicit finding(s). ${result.notice || "AI analysis is unavailable; implicit conflicts may be missed."}`;
    }
    return `AI contradiction scan completed with ${result.contradictions.length} supported finding(s).`;
  }

  if (/study|digest/i.test(actionType)) {
    const sources = await dbQuery<{ title: string; summary: string; file_name: string }>(
      `SELECT title, summary, file_name FROM documents
       WHERE user_id = ? AND status = 'Ready'
       ORDER BY created_at DESC LIMIT 20`,
      [userId]
    );
    const modules = await dbQuery<{ title: string; topic: string }>(
      "SELECT title, topic FROM study_modules WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [userId]
    );
    if (sources.length === 0 && modules.length === 0) {
      throw new Error("Cannot prepare a study digest until you have indexed documents or saved study modules.");
    }
    const digest = [
      "# Study digest",
      ...sources.map(source => `## ${source.title || source.file_name}\n${source.summary || "No summary is available yet."}`),
      ...modules.map(module => `## ${module.title}\nTopic: ${module.topic}`)
    ].join("\n\n");
    const title = "Automated Study Digest";
    await dbExecute(
      `INSERT INTO study_modules (id, user_id, title, topic, module_type, content_json)
       VALUES (?, ?, ?, ?, 'notes', ?)`,
      [makeId("mod"), userId, title, "Study digest", JSON.stringify({ summary: digest })]
    );
    return `Study digest saved from ${sources.length} document(s) and ${modules.length} existing module(s).`;
  }

  const documents = await dbQuery<{ id: string }>(
    "SELECT id FROM documents WHERE user_id = ? ORDER BY created_at DESC",
    [userId]
  );
  let totalChunks = 0;
  for (const document of documents) {
    const result = await reprocessOwnedDocument(document.id, userId);
    totalChunks += result.totalChunks;
  }
  return `Index pipeline refreshed ${documents.length} document(s) and ${totalChunks} passage(s).`;
}

export async function recordAutomationFailure(executionId: string, error: unknown): Promise<string> {
  const message = error instanceof Error ? error.message : "Automation failed for an unknown reason.";
  await dbExecute(
    "UPDATE automation_executions SET status = 'Failed', error_message = ?, completed_at = NOW() WHERE id = ?",
    [message.slice(0, 2000), executionId]
  );
  return message;
}

export async function createAutomationNotification(userId: string, title: string, message: string): Promise<void> {
  await dbExecute(
    "INSERT INTO notifications (id, user_id, title, message, notification_type) VALUES (?, ?, ?, ?, 'system')",
    [makeId("notif"), userId, title, message]
  );
}
