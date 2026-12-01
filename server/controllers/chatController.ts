import { Request, Response } from "express";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { executeRAG, type RAGCitation } from "../services/ragService.ts";
import { resolveTextModel } from "../services/geminiService.ts";
import { makeId } from "../utils/id.ts";
import { publicErrorMessage } from "../utils/errors.ts";

async function saveCitations(userId: string, messageId: string, citations: RAGCitation[]): Promise<void> {
  const documentIds = Array.from(new Set(citations.map(citation => citation.documentId)));
  if (documentIds.length === 0) return;

  const ownedDocuments = await dbQuery<{ id: string }>(
    `SELECT id FROM documents WHERE user_id = ? AND id IN (${documentIds.map(() => "?").join(",")})`,
    [userId, ...documentIds]
  );
  const ownedDocumentIds = new Set(ownedDocuments.map(document => document.id));
  const rows = citations.filter(citation => ownedDocumentIds.has(citation.documentId));
  if (rows.length === 0) return;

  await dbExecute(
    `INSERT INTO citations (id, message_id, document_id, page_number, relevance_score, snippet)
     VALUES ${rows.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}`,
    rows.flatMap(citation => [
      makeId("cit"),
      messageId,
      citation.documentId,
      citation.pageNumber || 1,
      Math.min(99.99, Math.max(0, citation.relevanceScore * 100)),
      citation.snippet || "",
    ])
  );
}

export async function sendMessage(req: Request, res: Response) {
  try {
    const rawMessage = req.body.message || req.body.content;
    const { conversationId, documentId, collectionId, knowledgeBaseId, model = resolveTextModel() } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });

    if (!rawMessage || typeof rawMessage !== "string") {
      return res.status(400).json({ error: "Message content is required." });
    }
    const message = rawMessage;

    // 1. Resolve or create conversation in MySQL
    let convId = conversationId;
    if (!convId) {
      convId = makeId("conv");
      const title = message.slice(0, 40) + (message.length > 40 ? "..." : "");
      await dbExecute(
        "INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)",
        [convId, userId, title]
      );
    } else {
      // Ensure conversation exists in MySQL
      const existing = await dbQueryOne<{ id: string }>(
        "SELECT id FROM conversations WHERE id = ? AND user_id = ?",
        [convId, userId]
      );
      if (!existing) {
        return res.status(404).json({ error: "Conversation not found." });
      }
      await dbExecute(
        "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
        [convId, userId]
      );
    }

    if (documentId) {
      const document = await dbQueryOne<{ id: string }>(
        "SELECT id FROM documents WHERE id = ? AND user_id = ?",
        [documentId, userId]
      );
      if (!document) return res.status(404).json({ error: "Document not found." });
    }

    // 2. Save User Message into MySQL
    const userMsgId = makeId("msg-u");
    await dbExecute(
      "INSERT INTO messages (id, conversation_id, role, content) VALUES (?, ?, 'user', ?)",
      [userMsgId, convId, message]
    );

    // Load recent conversation messages and pass them to the RAG orchestrator for coherent follow-up answers.
    const historyRows = await dbQuery<{ role: string; content: string }>(
      `SELECT role, content
       FROM messages
       WHERE conversation_id = ?
       ORDER BY sequence_id DESC
      LIMIT 20`,
      [convId]
    );
    const conversationHistory = historyRows.reverse().map(row =>
      `${row.role === "user" ? "User" : "Assistant"}: ${row.content.slice(0, 1200)}`
    );

    // 3. Execute Real RAG Pipeline (Gemini Embeddings + Qdrant Vector Search + Gemini Synthesis)
    const ragResult = await executeRAG(message, model, userId, documentId, conversationHistory, collectionId, knowledgeBaseId);

    // 4. Save Assistant Message with confidence & response time into MySQL
    const assistantMsgId = makeId("msg-a");
    const responseTimeMs = Math.round((ragResult.responseTime || 1) * 1000);
    const confidenceScore = Math.min(99.99, Math.max(0, ragResult.confidence * 100));

    await dbExecute(
      `INSERT INTO messages (id, conversation_id, role, content, response_time_ms, confidence_score)
       VALUES (?, ?, 'assistant', ?, ?, ?)`,
      [assistantMsgId, convId, ragResult.answer, responseTimeMs, confidenceScore]
    );

    // Validate ownership once, then persist all citations in one database round trip.
    await saveCitations(userId, assistantMsgId, ragResult.citations);

    // 6. Log Activity in MySQL
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, ?, ?, 'query')`,
      [
        activityId,
        userId,
        `RAG Query: "${message.slice(0, 30)}..."`,
        `Grounded synthesis (${ragResult.citations.length} citations, ${ragResult.responseTime}s)`
      ]
    );

    // 7. Record search history for analytics
    await dbExecute(
      `INSERT INTO search_history (id, user_id, query, category, results_count, response_time_ms)
       VALUES (?, ?, ?, 'RAG', ?, ?)`,
      [makeId("search"), userId, message.slice(0, 500), ragResult.citations.length, Math.round(ragResult.responseTime * 1000)]
    );

    res.json({
      conversationId: convId,
      message: {
        id: assistantMsgId,
        role: "assistant",
        content: ragResult.answer,
        createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        citations: ragResult.citations,
        confidence: ragResult.confidence,
        responseTime: ragResult.responseTime,
        relatedQuestions: ragResult.relatedQuestions
      }
    });
  } catch (err: any) {
    console.error("[Chat] Error in sendMessage:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to process RAG chat request.") });
  }
}

export async function streamMessage(req: Request, res: Response) {
  const rawMessage = req.body.message || req.body.content;
  const { conversationId, documentId, collectionId, knowledgeBaseId, model = resolveTextModel() } = req.body;
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Authentication required." });
  if (!rawMessage || typeof rawMessage !== "string") {
    return res.status(400).json({ error: "Message content is required." });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  try {
    let convId = conversationId;
    if (!convId) {
      convId = makeId("conv");
      await dbExecute(
        "INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)",
        [convId, userId, rawMessage.slice(0, 40)]
      );
    } else {
      const existing = await dbQueryOne<{ id: string }>(
        "SELECT id FROM conversations WHERE id = ? AND user_id = ?",
        [convId, userId]
      );
      if (!existing) {
        res.write(`data: ${JSON.stringify({ error: "Conversation not found." })}\n\n`);
        return res.end();
      }
    }

    await dbExecute(
      "INSERT INTO messages (id, conversation_id, role, content) VALUES (?, ?, 'user', ?)",
      [makeId("msg-u"), convId, rawMessage]
    );

    const historyRows = await dbQuery<{ role: string; content: string }>(
      "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY sequence_id DESC LIMIT 20",
      [convId]
    );
    const history = historyRows.reverse().map(row =>
      `${row.role === "user" ? "User" : "Assistant"}: ${row.content.slice(0, 1200)}`
    );
    const ragResult = await executeRAG(rawMessage, model, userId, documentId, history, collectionId, knowledgeBaseId);

    const assistantMsgId = makeId("msg-a");
    await dbExecute(
      `INSERT INTO messages (id, conversation_id, role, content, response_time_ms, confidence_score)
       VALUES (?, ?, 'assistant', ?, ?, ?)`,
      [
        assistantMsgId,
        convId,
        ragResult.answer,
        Math.round(ragResult.responseTime * 1000),
        Math.round(ragResult.confidence * 100)
      ]
    );

    await saveCitations(userId, assistantMsgId, ragResult.citations);

    const chunkSize = 24;
    for (let index = 0; index < ragResult.answer.length; index += chunkSize) {
      res.write(`data: ${JSON.stringify({ delta: ragResult.answer.slice(index, index + chunkSize) })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({
      done: true,
      conversationId: convId,
      citations: ragResult.citations,
      confidence: ragResult.confidence,
      responseTime: ragResult.responseTime,
      relatedQuestions: ragResult.relatedQuestions
    })}\n\n`);
    res.end();
  } catch (err: any) {
    res.write(`data: ${JSON.stringify({ error: err?.message || "Failed to process chat request." })}\n\n`);
    res.end();
  }
}

export async function listConversations(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const conversations = await dbQuery<any>(
      `SELECT c.id, c.user_id, c.title, c.updated_at,
              (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY sequence_id DESC LIMIT 1) as last_message
       FROM conversations c
       WHERE c.user_id = ?
       ORDER BY c.updated_at DESC`,
      [userId]
    );

    res.json(conversations);
  } catch (err: any) {
    console.error("[Chat] listConversations error:", err);
    res.status(500).json({ error: "Failed to fetch conversations." });
  }
}

export async function getConversationMessages(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const conversation = await dbQueryOne<{ id: string }>(
      "SELECT id FROM conversations WHERE id = ? AND user_id = ?",
      [id, userId]
    );
    if (!conversation) return res.status(404).json({ error: "Conversation not found." });
    const messages = await dbQuery<any>(
      `SELECT m.id, m.role, m.content, m.created_at, m.confidence_score, m.response_time_ms
       FROM messages m
       WHERE m.conversation_id = ?
       ORDER BY m.sequence_id ASC`,
      [id]
    );

    // Fetch citations for assistant messages in this conversation
    const formatted = await Promise.all(
      messages.map(async m => {
        let citations: any[] = [];
        if (m.role === "assistant") {
          citations = await dbQuery<any>(
            `SELECT c.id, c.document_id as documentId, d.title as documentTitle, d.file_name as fileName,
                    c.page_number as pageNumber, (c.relevance_score / 100) as relevanceScore, c.snippet
             FROM citations c
             JOIN documents d ON c.document_id = d.id
             WHERE c.message_id = ?`,
            [m.id]
          );
        }

        return {
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          citations: citations.length > 0 ? citations : undefined,
          confidence: m.confidence_score ? m.confidence_score / 100 : undefined,
          responseTime: m.response_time_ms ? m.response_time_ms / 1000 : undefined
        };
      })
    );

    res.json(formatted);
  } catch (err: any) {
    console.error("[Chat] getConversationMessages error:", err);
    res.status(500).json({ error: "Failed to retrieve conversation messages." });
  }
}

export async function createConversation(req: Request, res: Response) {
  try {
    const { title = "New Research Chat" } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const newId = makeId("conv");

    await dbExecute(
      "INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)",
      [newId, userId, title]
    );

    res.status(201).json({
      id: newId,
      user_id: userId,
      title,
      updated_at: new Date().toISOString()
    });
  } catch (err: any) {
    console.error("[Chat] createConversation error:", err);
    res.status(500).json({ error: "Failed to create conversation." });
  }
}

export async function renameConversation(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const title = typeof req.body.title === "string" ? req.body.title.trim() : "";
    if (!title) return res.status(400).json({ error: "Conversation title is required." });
    const result = await dbExecute(
      "UPDATE conversations SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
      [title.slice(0, 255), id, userId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Conversation not found." });
    res.json({ message: "Conversation renamed successfully.", title: title.slice(0, 255) });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to rename conversation." });
  }
}

export async function deleteConversation(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const result = await dbExecute("DELETE FROM conversations WHERE id = ? AND user_id = ?", [id, userId]);
    if (!result.affectedRows) return res.status(404).json({ error: "Conversation not found." });
    res.json({ message: "Conversation deleted successfully." });
  } catch (err: any) {
    console.error("[Chat] deleteConversation error:", err);
    res.status(500).json({ error: "Failed to delete conversation." });
  }
}
