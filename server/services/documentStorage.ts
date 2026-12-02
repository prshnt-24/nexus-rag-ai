import fs from "node:fs/promises";
import path from "node:path";
import { ENV } from "../config/env.ts";
import { requireSupabaseAuth } from "../config/supabase.ts";

function storage() {
  return requireSupabaseAuth().admin.storage.from(ENV.SUPABASE.STORAGE_BUCKET);
}

function storedDocumentPath(userId: string, documentId: string, originalName: string): string {
  const safeName = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${userId}/${documentId}/${safeName}`;
}

export async function createSignedDocumentUploadUrl(
  userId: string,
  documentId: string,
  originalName: string
): Promise<{ objectPath: string; token: string }> {
  const objectPath = storedDocumentPath(userId, documentId, originalName);
  const { data, error } = await storage().createSignedUploadUrl(objectPath, { upsert: false });
  if (error || !data?.token) {
    throw new Error(`Could not create a signed document upload URL: ${error?.message || "No upload token returned."}`);
  }
  return { objectPath, token: data.token };
}

export async function uploadStoredDocument(
  localPath: string,
  userId: string,
  documentId: string,
  originalName: string,
  contentType: string
): Promise<string> {
  const objectPath = storedDocumentPath(userId, documentId, originalName);
  const contents = await fs.readFile(localPath);
  const { error } = await storage().upload(objectPath, contents, {
    contentType,
    upsert: false,
  });
  if (error) throw new Error(`Could not upload the document to Supabase Storage: ${error.message}`);
  return objectPath;
}

export async function downloadStoredDocument(objectPath: string): Promise<Buffer> {
  const { data, error } = await storage().download(objectPath);
  if (error || !data) {
    throw new Error(`Could not download the document from Supabase Storage: ${error?.message || "No file returned."}`);
  }
  return Buffer.from(await data.arrayBuffer());
}

export async function deleteStoredDocument(objectPath: string): Promise<void> {
  const { error } = await storage().remove([objectPath]);
  if (error) throw new Error(`Could not delete the document from Supabase Storage: ${error.message}`);
}
