import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dbExecute, dbQueryOne } from "../config/db.ts";
import { deleteVectorsByDocumentId } from "../config/vectorStore.ts";
import { parseDocument } from "./documentParser.ts";
import { indexDocumentChunks } from "./ragService.ts";
import { downloadStoredDocument } from "./documentStorage.ts";
import { makeId } from "../utils/id.ts";

export class DocumentIndexError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "DocumentIndexError";
  }
}

export async function reprocessOwnedDocument(documentId: string, userId: string): Promise<{
  totalPages: number;
  totalChunks: number;
}> {
  const document = await dbQueryOne<{
    id: string;
    file_path: string;
    file_name: string;
    title: string;
    file_type: string;
    category: string;
  }>(
    "SELECT id, file_path, file_name, title, file_type, category FROM documents WHERE id = ? AND user_id = ?",
    [documentId, userId]
  );
  if (!document) throw new DocumentIndexError("Document not found.", 404);
  if (!document.file_path) throw new DocumentIndexError("The original file is missing and cannot be reprocessed.", 422);

  const tempFilePath = path.join(os.tmpdir(), `nexus-reprocess-${makeId("tmp")}.${document.file_type.toLowerCase()}`);
  try {
    const file = await downloadStoredDocument(document.file_path);
    await fs.writeFile(tempFilePath, file, { flag: "wx" });
    await dbExecute("UPDATE documents SET status = 'Processing' WHERE id = ? AND user_id = ?", [documentId, userId]);
    await dbExecute("DELETE FROM document_chunks WHERE document_id = ?", [documentId]);

    const parsed = await parseDocument(tempFilePath, document.file_type);
    if (!parsed.text.trim()) {
      throw new DocumentIndexError("No searchable text could be extracted during reprocessing.", 422);
    }

    const totalChunks = await indexDocumentChunks(
      documentId,
      document.title,
      document.file_name,
      document.category,
      parsed.pages,
      userId
    );
    await dbExecute(
      "UPDATE documents SET status = 'Ready', total_pages = ?, total_chunks = ? WHERE id = ? AND user_id = ?",
      [parsed.totalPages, totalChunks, documentId, userId]
    );
    return { totalPages: parsed.totalPages, totalChunks };
  } catch (error) {
    await dbExecute("UPDATE documents SET status = 'Failed' WHERE id = ? AND user_id = ?", [documentId, userId]);
    throw error;
  } finally {
    await fs.rm(tempFilePath, { force: true });
  }
}
