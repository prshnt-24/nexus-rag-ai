import { Request, Response } from "express";
import os from "node:os";
import path from "path";
import fs from "fs";
import { Readable } from "node:stream";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { deleteVectorsByDocumentId } from "../config/vectorStore.ts";
import { parseDocument } from "../services/documentParser.ts";
import { indexDocumentChunks } from "../services/ragService.ts";
import { reprocessOwnedDocument } from "../services/documentIndexService.ts";
import { generateText, resolveTextModel } from "../services/geminiService.ts";
import { makeId } from "../utils/id.ts";
import { validateFileSignature } from "../middleware/upload.ts";
import { publicErrorMessage } from "../utils/errors.ts";
import {
  createSignedDocumentUploadUrl,
  deleteStoredDocument,
  downloadStoredDocument,
  uploadStoredDocument,
} from "../services/documentStorage.ts";

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const allowedUploadExtensions = new Set([".pdf", ".docx", ".txt", ".md", ".csv"]);
const allowedUploadMimeTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/csv",
]);

function safeStoredFileName(fileName: string): string {
  return path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function createDocumentUploadUrl(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim() : "";
  const fileSizeBytes = Number(req.body?.fileSizeBytes);
  const contentType = typeof req.body?.contentType === "string" ? req.body.contentType : "";
  const extension = path.extname(fileName).toLowerCase();

  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (
    !fileName ||
    fileName.length > 255 ||
    !allowedUploadExtensions.has(extension) ||
    !Number.isSafeInteger(fileSizeBytes) ||
    fileSizeBytes < 1 ||
    fileSizeBytes > MAX_UPLOAD_BYTES ||
    (contentType && !allowedUploadMimeTypes.has(contentType))
  ) {
    res.status(400).json({ error: "The file name, type, or size is not supported." });
    return;
  }

  try {
    const documentId = makeId("doc");
    const { objectPath, token } = await createSignedDocumentUploadUrl(userId, documentId, fileName);
    res.status(201).json({ documentId, objectPath, token });
  } catch (error) {
    res.status(503).json({
      error: error instanceof Error ? error.message : "Could not prepare the document upload.",
    });
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function parseDocumentTags(value: unknown): string[] {
  if (!value) return [];
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed.map(tag => String(tag)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/**
 * Handle document upload, parsing, semantic chunking, and Supabase persistence.
 */
export async function uploadDocument(
  req: Request,
  res: Response,
  preuploaded?: { documentId: string; objectPath: string }
) {
  let uploadedFilePath: string | null = null;
  let storageObjectPath: string | null = null;
  let documentRecordCreated = false;
  let createdDocumentId: string | null = null;
  let documentOwnerId: string | null = null;
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: "No file provided for upload." });
    }
    uploadedFilePath = file.path;
    storageObjectPath = preuploaded?.objectPath || null;
    const extForValidation = (path.extname(file.originalname).replace(".", "") || "pdf").toLowerCase();
    if (!validateFileSignature(file.path, extForValidation)) {
      const error: any = new Error("The file content does not match its declared file type.");
      error.status = 422;
      throw error;
    }

    const userId = req.user?.id || "usr-rahul-001";
    documentOwnerId = userId;
    const { category = "General" } = req.body;

    const originalName = file.originalname || "document.pdf";
    const ext = (path.extname(originalName).replace(".", "") || "PDF").toUpperCase();
    const docId = preuploaded?.documentId || makeId("doc");
    createdDocumentId = docId;
    const title = path.basename(originalName, path.extname(originalName)).replace(/[_-]/g, " ").trim() || "Untitled Document";

    // 1. Parse document text & pages (PDF, DOCX, CSV, TXT, MD)
    const parsed = await parseDocument(file.path, ext);
    if (!parsed.text.trim() || !parsed.pages.some(page => page.text.trim())) {
      const error: any = new Error("No searchable text was extracted from this file.");
      error.status = 422;
      throw error;
    }

    // Generate the optional summary alongside indexing so it does not add its
    // full model latency to the document-processing time.
    const fallbackSummary = parsed.text.slice(0, 250).trim() + (parsed.text.length > 250 ? "..." : "");
    const summaryPromise = parsed.text.length > 60
      ? generateText(
          `Provide a concise, 2-sentence academic/technical summary of the following document:\n\n${parsed.text.slice(0, 2000)}`,
          "You are an academic indexing assistant. Summarize the text accurately in 2 clear sentences.",
          resolveTextModel()
        ).catch((error: unknown) => {
          console.warn("[Docs] Optional upload summary generation failed:", error instanceof Error ? error.message : error);
          return null;
        })
      : Promise.resolve(null);
    const summary = fallbackSummary;

    storageObjectPath = preuploaded?.objectPath
      || await uploadStoredDocument(file.path, userId, docId, originalName, file.mimetype);

    // 3. Save document metadata in Supabase Postgres.
    await dbExecute(
      `INSERT INTO documents (id, user_id, title, file_name, file_type, file_size_bytes, file_path, status, category, total_pages, total_chunks, summary)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Indexing', ?, ?, 0, ?)`,
      [docId, userId, title, originalName, ext, file.size, storageObjectPath, category, parsed.totalPages, summary]
    );
    documentRecordCreated = true;

    // 4. Index chunks and embeddings in Supabase Postgres/pgvector.
    const totalChunks = await indexDocumentChunks(
      docId,
      title,
      originalName,
      category,
      parsed.pages,
      userId
    );

    // 5. Update document status to Ready and finalize chunk count
    await dbExecute(
      "UPDATE documents SET total_chunks = ?, status = 'Ready', summary = ? WHERE id = ?",
      [totalChunks, summary, docId]
    );

    void summaryPromise.then(async generatedSummary => {
      if (!generatedSummary || generatedSummary === summary) return;
      try {
        await dbExecute(
          "UPDATE documents SET summary = ? WHERE id = ? AND user_id = ? AND status = 'Ready'",
          [generatedSummary, docId, userId]
        );
      } catch (error) {
        console.error("[Docs] Could not save the optional generated summary:", error);
      }
    });

    // 6. Update the user's used storage in Supabase Postgres.
    await dbExecute(
      "UPDATE users SET storage_used_bytes = storage_used_bytes + ? WHERE id = ?",
      [file.size, userId]
    );

    // 7. Log upload activity.
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, ?, ?, 'upload')`,
      [
        activityId,
        userId,
        `Uploaded ${originalName}`,
        `Parsed ${parsed.totalPages} page(s) and indexed ${totalChunks} vector chunk(s) into Supabase pgvector`
      ]
    );

    // 8. Add notification.
    const notifId = makeId("notif");
    await dbExecute(
      `INSERT INTO notifications (id, user_id, title, message, notification_type)
       VALUES (?, ?, 'Document Indexing Completed', ?, 'system')`,
      [notifId, userId, `${originalName} (${totalChunks} chunks) is ready for grounded RAG search.`]
    );

    res.status(201).json({
      message: "Document uploaded and indexed successfully.",
      document: {
        id: docId,
        title,
        fileName: originalName,
        fileType: ext,
        fileSizeBytes: file.size,
        formattedSize: formatBytes(file.size),
        status: "Ready",
        category,
        totalPages: parsed.totalPages,
        totalChunks,
        summary,
        createdAt: new Date().toISOString()
      }
    });
  } catch (err: any) {
    console.error("[Docs] Upload error:", err);
    if (documentRecordCreated && createdDocumentId && documentOwnerId) {
      try {
        await dbExecute(
          "UPDATE documents SET status = 'Failed' WHERE id = ? AND user_id = ? AND status <> 'Ready'",
          [createdDocumentId, documentOwnerId]
        );
      } catch (statusError) {
        console.error("[Docs] Could not mark the failed upload:", statusError);
      }
    }
    if (!documentRecordCreated && uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      try { fs.unlinkSync(uploadedFilePath); } catch { /* clean-up is best-effort */ }
    }
    if (!documentRecordCreated && storageObjectPath) {
      try {
        await deleteStoredDocument(storageObjectPath);
      } catch (cleanupError) {
        console.error("[Docs] Could not clean up the failed Supabase Storage upload:", cleanupError);
      }
    }
    const status = Number(err?.status);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err?.message || "Failed to process and index document."
    });
  } finally {
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      try { fs.unlinkSync(uploadedFilePath); } catch (cleanupError) {
        console.warn("[Docs] Could not remove temporary upload:", cleanupError);
      }
    }
  }
}

export async function completeDocumentUpload(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  const documentId = typeof req.body?.documentId === "string" ? req.body.documentId : "";
  const objectPath = typeof req.body?.objectPath === "string" ? req.body.objectPath : "";
  const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim() : "";
  const fileSizeBytes = Number(req.body?.fileSizeBytes);
  const contentType = typeof req.body?.contentType === "string" ? req.body.contentType : "application/octet-stream";
  const extension = path.extname(fileName).toLowerCase();

  if (!userId) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  if (
    !/^doc-[a-zA-Z0-9-]{8,80}$/.test(documentId) ||
    !fileName ||
    fileName.length > 255 ||
    !allowedUploadExtensions.has(extension) ||
    !Number.isSafeInteger(fileSizeBytes) ||
    fileSizeBytes < 1 ||
    fileSizeBytes > MAX_UPLOAD_BYTES ||
    objectPath !== `${userId}/${documentId}/${safeStoredFileName(fileName)}`
  ) {
    res.status(400).json({ error: "The uploaded document metadata is invalid." });
    return;
  }

  let temporaryPath: string | null = null;
  try {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM documents WHERE id = ? AND user_id = ?",
      [documentId, userId]
    );
    if (existing) {
      res.status(409).json({ error: "This document upload has already been processed." });
      return;
    }

    const contents = await downloadStoredDocument(objectPath);
    if (contents.length !== fileSizeBytes || contents.length > MAX_UPLOAD_BYTES) {
      throw Object.assign(new Error("Uploaded file size does not match the requested size."), { status: 422 });
    }

    temporaryPath = path.join(os.tmpdir(), `nexus-upload-${makeId("tmp")}${extension}`);
    await fs.promises.writeFile(temporaryPath, contents, { flag: "wx" });
    req.body = { category: typeof req.body?.category === "string" ? req.body.category : "General" };
    req.file = {
      fieldname: "file",
      originalname: fileName,
      encoding: "7bit",
      mimetype: contentType,
      size: contents.length,
      stream: Readable.from(contents),
      destination: os.tmpdir(),
      filename: path.basename(temporaryPath),
      path: temporaryPath,
      buffer: contents,
    };
    await uploadDocument(req, res, { documentId, objectPath });
  } catch (error) {
    if (temporaryPath) await fs.promises.rm(temporaryPath, { force: true });
    await deleteStoredDocument(objectPath).catch(cleanupError => {
      console.warn("[Docs] Could not clean up an incomplete signed upload:", cleanupError);
    });
    const status = Number((error as { status?: number })?.status);
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: error instanceof Error ? error.message : "Could not process the uploaded document.",
    });
  }
}

/**
 * List documents stored in Supabase Postgres with search, category filtering, and pagination
 */
export async function listDocuments(req: Request, res: Response) {
  try {
    const { category, search, page = "1", limit = "50" } = req.query;
    const userId = req.user?.id || "usr-rahul-001";

    const conditions: string[] = ["user_id = ?"];
    const params: any[] = [userId];

    if (category && category !== "All") {
      conditions.push("LOWER(category) = LOWER(?)");
      params.push(category as string);
    }

    if (search && typeof search === "string" && search.trim().length > 0) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push("(LOWER(title) LIKE ? OR LOWER(file_name) LIKE ? OR LOWER(summary) LIKE ?)");
      params.push(q, q, q);
    }

    const whereClause = conditions.join(" AND ");

    // Total count query
    const countResult = await dbQueryOne<{ total: number }>(
      `SELECT COUNT(*) as total FROM documents WHERE ${whereClause}`,
      params
    );
    const total = countResult?.total || 0;

    // Paginated list query
    const pageNum = Math.max(1, parseInt(page as string) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 50));
    const offset = (pageNum - 1) * limitNum;

    const listParams = [...params, limitNum, offset];
    const docs = await dbQuery<{
      id: string;
      title: string;
      file_name: string;
      file_type: string;
      file_size_bytes: number;
      status: string;
      category: string;
      total_pages: number;
      total_chunks: number;
      summary: string;
      tags_json: string | null;
      created_at: string;
    }>(
      `      SELECT id, title, file_name, file_type, file_size_bytes, status, category, total_pages, total_chunks, summary, tags_json, created_at
       FROM documents
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      listParams
    );

    const formatted = (docs || []).map(d => ({
      id: d.id,
      title: d.title || d.file_name || "Document",
      fileName: d.file_name || "document.pdf",
      fileType: d.file_type || (path.extname(d.file_name || "").replace(".", "") || "PDF").toUpperCase(),
      fileSizeBytes: Number(d.file_size_bytes) || 0,
      formattedSize: formatBytes(Number(d.file_size_bytes) || 0),
      status: d.status || "Ready",
      category: d.category || "General",
      totalPages: d.total_pages || 1,
      totalChunks: d.total_chunks || 0,
      summary: d.summary || "",
      tags: parseDocumentTags(d.tags_json),
      createdAt: d.created_at || new Date().toISOString()
    }));

    res.json({
      documents: formatted,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum) || 1
    });
  } catch (err: any) {
    console.error("[Docs] ListDocuments error:", err);
    res.status(500).json({ error: "Failed to list documents." });
  }
}

/**
 * Retrieve document details and its verified chunks from Supabase Postgres
 */
export async function getDocument(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id || "usr-rahul-001";

    const doc = await dbQueryOne<{
      id: string;
      user_id: string;
      title: string;
      file_name: string;
      file_type: string;
      file_size_bytes: number;
      status: string;
      category: string;
      total_pages: number;
      total_chunks: number;
      summary: string;
      tags_json: string | null;
      created_at: string;
    }>("SELECT * FROM documents WHERE id = ? AND user_id = ?", [id, userId]);

    if (!doc) {
      return res.status(404).json({ error: "Document not found." });
    }

    const chunksCountResult = await dbQueryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM document_chunks WHERE document_id = ?",
      [id]
    );

    const requestedPage = Number.parseInt(String(req.query.page || ""), 10);
    const pageFilter = Number.isInteger(requestedPage) && requestedPage > 0;
    const chunkParams: any[] = [id];
    const pageCondition = pageFilter ? " AND page_number = ?" : "";
    if (pageFilter) chunkParams.push(requestedPage);
    chunkParams.push(25);

    const chunks = await dbQuery<{
      id: string;
      chunk_index: number;
      page_number: number;
      content: string;
      token_count: number;
    }>(
      `SELECT id, chunk_index, page_number, content, token_count
       FROM document_chunks
       WHERE document_id = ?${pageCondition}
       ORDER BY chunk_index ASC
       LIMIT ?`,
      chunkParams
    );

    res.json({
      document: {
        id: doc.id,
        title: doc.title || doc.file_name || "Document",
        fileName: doc.file_name || "document.pdf",
        fileType: doc.file_type || (path.extname(doc.file_name || "").replace(".", "") || "PDF").toUpperCase(),
        fileSizeBytes: Number(doc.file_size_bytes) || 0,
        formattedSize: formatBytes(Number(doc.file_size_bytes) || 0),
        status: doc.status || "Ready",
        category: doc.category || "General",
        totalPages: doc.total_pages,
        totalChunks: doc.total_chunks,
        summary: doc.summary,
        tags: parseDocumentTags(doc.tags_json),
        createdAt: doc.created_at
      },
      chunksCount: chunksCountResult?.count || chunks?.length || 0,
      sampleChunks: (chunks || []).map(c => ({
        id: c.id,
        chunkIndex: c.chunk_index,
        pageNumber: c.page_number,
        content: c.content,
        tokenCount: c.token_count
      }))
    });
  } catch (err: any) {
    console.error("[Docs] GetDocument error:", err);
    res.status(500).json({ error: "Failed to retrieve document details." });
  }
}

export async function downloadDocument(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const doc = await dbQueryOne<{ file_path: string; file_name: string }>(
      "SELECT file_path, file_name FROM documents WHERE id = ? AND user_id = ?",
      [id, userId]
    );
    if (!doc?.file_path) return res.status(404).json({ error: "Original document file was not found." });
    const contents = await downloadStoredDocument(doc.file_path);
    res.attachment(doc.file_name);
    res.send(contents);
  } catch (error) {
    console.error("[Docs] Supabase Storage download failed:", error);
    res.status(500).json({ error: "Could not download the original document." });
  }
}

export async function renameDocument(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { title, category, tags } = req.body;
    if ((!title || typeof title !== "string") && (!category || typeof category !== "string") && !Array.isArray(tags)) {
      return res.status(400).json({ error: "Provide a title, category, or tags to update." });
    }
    const updates: string[] = [];
    const params: any[] = [];
    if (typeof title === "string" && title.trim()) {
      updates.push("title = ?");
      params.push(title.trim());
    }
    if (typeof category === "string" && category.trim()) {
      updates.push("category = ?");
      params.push(category.trim());
    }
    if (Array.isArray(tags)) {
      updates.push("tags_json = ?");
      params.push(JSON.stringify(tags.map(tag => String(tag).trim()).filter(Boolean).slice(0, 20)));
    }
    params.push(id, userId);
    const result = await dbExecute(
      `UPDATE documents SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`,
      params
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Document not found." });
    res.json({ message: "Document updated successfully." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to update document." });
  }
}

/**
 * Reparse and reindex an existing owned document.
 */
export async function reprocessDocument(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { totalPages, totalChunks } = await reprocessOwnedDocument(id, userId);

    res.json({
      message: "Document reprocessed successfully.",
      totalPages,
      totalChunks,
      status: "Ready"
    });
  } catch (err: any) {
    console.error("[Docs] ReprocessDocument error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to reprocess document.") });
  }
}

/**
 * Permanently delete document and its chunks from Supabase.
 */
export async function deleteDocument(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const userId = req.user?.id || "usr-rahul-001";

    const doc = await dbQueryOne<{
      id: string;
      file_path: string;
      file_size_bytes: number;
      user_id: string;
      file_name: string;
    }>("SELECT id, file_path, file_size_bytes, user_id, file_name FROM documents WHERE id = ? AND user_id = ?", [id, userId]);

    if (!doc) {
      return res.status(404).json({ error: "Document not found." });
    }

    if (doc.file_path) await deleteStoredDocument(doc.file_path);
    await deleteVectorsByDocumentId(id);

    // Delete metadata; foreign keys cascade through chunks, mappings, and citations.
    await dbExecute("DELETE FROM documents WHERE id = ? AND user_id = ?", [id, userId]);

    // Decrement the user's used storage.
    if (doc.file_size_bytes > 0) {
      await dbExecute(
        "UPDATE users SET storage_used_bytes = GREATEST(0, storage_used_bytes - ?) WHERE id = ?",
        [doc.file_size_bytes, doc.user_id]
      );
    }

    // Log deletion activity.
    const activityId = makeId("act");
    await dbExecute(
      `INSERT INTO activities (id, user_id, title, description, activity_type)
       VALUES (?, ?, ?, 'Document and chunks deleted permanently', 'upload')`,
      [activityId, userId, `Deleted ${doc.file_name || "Document"}`]
    );

    res.json({ message: "Document and vector chunks deleted successfully." });
  } catch (err: any) {
    console.error("[Docs] DeleteDocument error:", err);
    res.status(500).json({ error: "Failed to delete document." });
  }
}
