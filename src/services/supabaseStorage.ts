import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
const mimeTypesByExtension: Record<string, string> = {
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  pdf: "application/pdf",
  txt: "text/plain",
};
const allowedMimeTypes = new Set(Object.values(mimeTypesByExtension));

export function resolveDocumentContentType(file: File): string {
  const declaredType = file.type.toLowerCase();
  if (allowedMimeTypes.has(declaredType)) return declaredType;
  return mimeTypesByExtension[file.name.split(".").pop()?.toLowerCase() || ""] || "application/octet-stream";
}

function getStorageClient(): SupabaseClient {
  const runtimeEnv = typeof process === "undefined" ? {} : process.env;
  const url = (import.meta.env?.VITE_SUPABASE_URL || runtimeEnv.VITE_SUPABASE_URL)?.trim();
  const anonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || runtimeEnv.VITE_SUPABASE_ANON_KEY)?.trim();
  if (!url || !anonKey) {
    throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be configured for document uploads.");
  }
  if (!client) {
    client = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return client;
}

export async function uploadToSignedDocumentPath(
  objectPath: string,
  token: string,
  file: File
): Promise<void> {
  const bucket = import.meta.env?.VITE_SUPABASE_STORAGE_BUCKET?.trim() || "documents";
  const { error } = await getStorageClient()
    .storage
    .from(bucket)
    .uploadToSignedUrl(objectPath, token, file, {
      contentType: resolveDocumentContentType(file),
      upsert: false,
    });
  if (error) throw new Error(`Could not upload ${file.name} to Supabase Storage: ${error.message}`);
}
