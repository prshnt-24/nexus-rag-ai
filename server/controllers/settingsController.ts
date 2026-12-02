import { Request, Response } from "express";
import { dbQueryOne, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import { ENV } from "../config/env.ts";

export async function getModelSettings(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const settings = await dbQueryOne<any>(
      `      SELECT llm_model, embedding_model, vector_database, hybrid_search, reranking, citations_enabled, long_context_128k, top_k, temperature
       FROM user_settings
       WHERE user_id = ?`,
      [userId]
    );

    res.json({
      llmModel: settings?.llm_model || ENV.GEMINI_MODEL,
      embeddingModel: settings?.embedding_model || ENV.GEMINI_EMBEDDING_MODEL,
      vectorDatabase: settings?.vector_database || "Supabase pgvector",
      hybridSearch: settings ? Boolean(settings.hybrid_search) : true,
      reranking: settings ? Boolean(settings.reranking) : true,
      citations: settings ? Boolean(settings.citations_enabled) : true,
      longContext: settings ? Boolean(settings.long_context_128k) : true,
      topK: settings?.top_k || 6,
      temperature: settings?.temperature ? Number(settings.temperature) : 0.2
    });
  } catch (err: any) {
    console.error("[Settings] getModelSettings error:", err);
    res.status(500).json({ error: "Failed to get model settings." });
  }
}

export async function updateModelSettings(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const {
      llmModel = ENV.GEMINI_MODEL,
      embeddingModel = ENV.GEMINI_EMBEDDING_MODEL,
      vectorDatabase = "Supabase pgvector",
      hybridSearch = true,
      reranking = true,
      citations = true,
      longContext = true,
      topK = 6,
      temperature = 0.2
    } = req.body;

    // Check if record exists
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM user_settings WHERE user_id = ?",
      [userId]
    );

    if (existing) {
      await dbExecute(
        `UPDATE user_settings
         SET llm_model = ?, embedding_model = ?, vector_database = ?, hybrid_search = ?, reranking = ?, citations_enabled = ?, long_context_128k = ?, top_k = ?, temperature = ?
         WHERE user_id = ?`,
        [llmModel, embeddingModel, vectorDatabase, hybridSearch, reranking, citations, longContext, Math.min(20, Math.max(1, Number(topK) || 6)), Math.min(1, Math.max(0, Number(temperature) || 0.2)), userId]
      );
    } else {
      const settingId = makeId("set");
      await dbExecute(
        `INSERT INTO user_settings (id, user_id, llm_model, embedding_model, vector_database, hybrid_search, reranking, citations_enabled, long_context_128k, top_k, temperature)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [settingId, userId, llmModel, embeddingModel, vectorDatabase, hybridSearch, reranking, citations, longContext, Math.min(20, Math.max(1, Number(topK) || 6)), Math.min(1, Math.max(0, Number(temperature) || 0.2))]
      );
    }

    res.json({ message: "Settings updated successfully." });
  } catch (err: any) {
    console.error("[Settings] updateModelSettings error:", err);
    res.status(500).json({ error: "Failed to update model settings." });
  }
}

export async function getNotificationSettings(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const settings = await dbQueryOne<any>(
      `SELECT notification_system, notification_study, notification_upload
       FROM user_settings WHERE user_id = ?`,
      [userId]
    );
    res.json({
      system: settings ? Boolean(settings.notification_system) : true,
      study: settings ? Boolean(settings.notification_study) : true,
      upload: settings ? Boolean(settings.notification_upload) : true
    });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load notification settings." });
  }
}

export async function updateNotificationSettings(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const system = req.body.system !== false;
    const study = req.body.study !== false;
    const upload = req.body.upload !== false;
    await dbExecute(
      `INSERT INTO user_settings (id, user_id, notification_system, notification_study, notification_upload)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET
         notification_system = EXCLUDED.notification_system,
         notification_study = EXCLUDED.notification_study,
         notification_upload = EXCLUDED.notification_upload`,
      [makeId("set"), userId, system, study, upload]
    );
    res.json({ system, study, upload });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update notification settings." });
  }
}
