import { Request, Response } from "express";
import { dbQuery, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";

export async function listCollections(req: Request, res: Response) {
  try {
    const userId = req.user?.id || "usr-rahul-001";
    const collections = await dbQuery<any>(
      `SELECT c.id, c.name, c.description, c.color_hex as colorHex, c.created_at as createdAt, c.updated_at as updatedAt,
              (SELECT COUNT(*) FROM collection_documents WHERE collection_id = c.id) as documentCount
       FROM collections c
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [userId]
    );

    res.json(collections);
  } catch (err: any) {
    console.error("[Collections] listCollections error:", err);
    res.status(500).json({ error: "Failed to list collections." });
  }
}

export async function createCollection(req: Request, res: Response) {
  try {
    const { name, description = "", colorHex = "#8b5cf6" } = req.body;
    const userId = req.user?.id || "usr-rahul-001";

    if (!name || typeof name !== "string") {
      return res.status(400).json({ error: "Collection name is required." });
    }

    const colId = makeId("col");
    await dbExecute(
      `INSERT INTO collections (id, user_id, name, description, color_hex)
       VALUES (?, ?, ?, ?, ?)`,
      [colId, userId, name.trim(), description.trim(), colorHex]
    );

    res.status(201).json({
      id: colId,
      name: name.trim(),
      description: description.trim(),
      colorHex,
      documentCount: 0,
      createdAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.error("[Collections] createCollection error:", err);
    res.status(500).json({ error: "Failed to create collection." });
  }
}

export async function addDocumentToCollection(req: Request, res: Response) {
  try {
    const { collectionId, documentId } = req.body;
    const userId = req.user?.id || "usr-rahul-001";

    if (!collectionId || !documentId) {
      return res.status(400).json({ error: "Collection ID and Document ID are required." });
    }
    const ownedCollection = await dbQuery<any>("SELECT id FROM collections WHERE id = ? AND user_id = ?", [collectionId, userId]);
    const ownedDocument = await dbQuery<any>("SELECT id FROM documents WHERE id = ? AND user_id = ?", [documentId, userId]);
    if (!ownedCollection.length || !ownedDocument.length) {
      return res.status(404).json({ error: "Collection or document not found." });
    }

    await dbExecute(
      `INSERT INTO collection_documents (collection_id, document_id)
       VALUES (?, ?) ON CONFLICT DO NOTHING`,
      [collectionId, documentId]
    );

    res.json({ message: "Document added to collection successfully." });
  } catch (err: any) {
    console.error("[Collections] addDocumentToCollection error:", err);
    res.status(500).json({ error: "Failed to add document to collection." });
  }
}

export async function removeDocumentFromCollection(req: Request, res: Response) {
  try {
    const { collectionId, documentId } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const ownedCollection = await dbQuery<any>(
      "SELECT id FROM collections WHERE id = ? AND user_id = ?",
      [collectionId, userId]
    );
    if (!ownedCollection.length) return res.status(404).json({ error: "Collection not found." });
    await dbExecute(
      "DELETE FROM collection_documents WHERE collection_id = ? AND document_id = ?",
      [collectionId, documentId]
    );
    res.json({ message: "Document removed from collection successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to remove document from collection." });
  }
}

export async function listCollectionDocuments(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const collection = await dbQuery<any>(
      "SELECT id FROM collections WHERE id = ? AND user_id = ?",
      [req.params.id, userId]
    );
    if (!collection.length) return res.status(404).json({ error: "Collection not found." });

    const documents = await dbQuery<any>(
      `SELECT d.id, d.title, d.file_name as fileName, d.file_type as fileType,
              d.file_size_bytes as fileSizeBytes, d.status, d.category,
              d.total_pages as totalPages, d.total_chunks as totalChunks,
              d.created_at as createdAt
       FROM collection_documents cd
       JOIN documents d ON d.id = cd.document_id
       WHERE cd.collection_id = ? AND d.user_id = ?
       ORDER BY cd.added_at DESC`,
      [req.params.id, userId]
    );
    res.json(documents);
  } catch (err: any) {
    console.error("[Collections] listCollectionDocuments error:", err);
    res.status(500).json({ error: "Failed to list collection documents." });
  }
}

export async function listKnowledgeBases(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const rows = await dbQuery<any>(
      `SELECT kb.id, kb.name, kb.description, kb.created_at as createdAt, kb.updated_at as updatedAt,
              COUNT(kbd.document_id) as documentCount
       FROM knowledge_bases kb
       LEFT JOIN knowledge_base_documents kbd ON kbd.knowledge_base_id = kb.id
       WHERE kb.user_id = ?
       GROUP BY kb.id
       ORDER BY kb.updated_at DESC`,
      [userId]
    );
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to list knowledge bases." });
  }
}

export async function createKnowledgeBase(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name) return res.status(400).json({ error: "Knowledge base name is required." });
    const id = makeId("kb");
    await dbExecute(
      "INSERT INTO knowledge_bases (id, user_id, name, description) VALUES (?, ?, ?, ?)",
      [id, userId, name.slice(0, 150), typeof req.body.description === "string" ? req.body.description.trim() : ""]
    );
    res.status(201).json({ id, name, description: req.body.description || "", documentCount: 0 });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to create knowledge base." });
  }
}

export async function deleteKnowledgeBase(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const result = await dbExecute(
      "DELETE FROM knowledge_bases WHERE id = ? AND user_id = ?",
      [req.params.id, userId]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Knowledge base not found." });
    res.json({ message: "Knowledge base deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to delete knowledge base." });
  }
}

export async function updateKnowledgeBase(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const description = typeof req.body.description === "string" ? req.body.description.trim() : "";
    if (!name && !description) return res.status(400).json({ error: "Name or description is required." });
    const updates: string[] = [];
    const params: any[] = [];
    if (name) { updates.push("name = ?"); params.push(name.slice(0, 150)); }
    if (typeof req.body.description === "string") { updates.push("description = ?"); params.push(description); }
    params.push(req.params.id, userId);
    const result = await dbExecute(`UPDATE knowledge_bases SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`, params);
    if (!result.affectedRows) return res.status(404).json({ error: "Knowledge base not found." });
    res.json({ message: "Knowledge base updated successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update knowledge base." });
  }
}

export async function updateKnowledgeBaseDocument(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { knowledgeBaseId, documentId } = req.body;
    if (!knowledgeBaseId || !documentId) return res.status(400).json({ error: "Knowledge base and document IDs are required." });
    const owned = await dbQuery<any>(
      "SELECT id FROM knowledge_bases WHERE id = ? AND user_id = ?",
      [knowledgeBaseId, userId]
    );
    if (!owned.length) return res.status(404).json({ error: "Knowledge base not found." });
    const ownedDocument = await dbQuery<any>(
      "SELECT id FROM documents WHERE id = ? AND user_id = ?",
      [documentId, userId]
    );
    if (!ownedDocument.length) return res.status(404).json({ error: "Document not found." });
    if (req.method === "DELETE") {
      await dbExecute(
        "DELETE FROM knowledge_base_documents WHERE knowledge_base_id = ? AND document_id = ?",
        [knowledgeBaseId, documentId]
      );
    } else {
      await dbExecute(
        "INSERT INTO knowledge_base_documents (knowledge_base_id, document_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
        [knowledgeBaseId, documentId]
      );
    }
    res.json({ message: req.method === "DELETE" ? "Document removed." : "Document added." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update knowledge base documents." });
  }
}

export async function listKnowledgeBaseDocuments(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const owned = await dbQuery<any>("SELECT id FROM knowledge_bases WHERE id = ? AND user_id = ?", [req.params.id, userId]);
    if (!owned.length) return res.status(404).json({ error: "Knowledge base not found." });
    const documents = await dbQuery<any>(
      `SELECT d.id, d.title, d.file_name as fileName, d.file_type as fileType, d.category, d.status
       FROM knowledge_base_documents kbd
       JOIN documents d ON d.id = kbd.document_id
       WHERE kbd.knowledge_base_id = ? AND d.user_id = ?
       ORDER BY d.created_at DESC`,
      [req.params.id, userId]
    );
    res.json(documents);
  } catch {
    res.status(500).json({ error: "Failed to list knowledge base documents." });
  }
}
