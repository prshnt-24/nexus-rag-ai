import test from "node:test";
import assert from "node:assert/strict";
import type { DocumentItem } from "../src/types.ts";
import { DocumentUploadBatchError, uploadDocuments } from "../src/services/api.ts";

test("multi-file upload preserves completed documents when a later file fails", async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const originalSupabaseUrl = process.env.VITE_SUPABASE_URL;
  const originalSupabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY;
  let requestCount = 0;
  let storageUploadCount = 0;
  const processedCounts: number[] = [];
  const uploadedDocument: DocumentItem = {
    id: "doc-test",
    title: "First file",
    fileName: "first.txt",
    fileType: "TXT",
    fileSizeBytes: 4,
    formattedSize: "4 B",
    status: "Ready",
    category: "General",
    totalPages: 1,
    totalChunks: 1,
    summary: "Test file",
    createdAt: new Date(0).toISOString()
  };
  const createFile = (name: string): File => new globalThis.File(["text"], name, { type: "text/plain" });

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => "test-token", removeItem: () => undefined, setItem: () => undefined }
  });
  process.env.VITE_SUPABASE_URL = "https://example.supabase.co";
  process.env.VITE_SUPABASE_ANON_KEY = "test-anon-key";
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/documents/upload-url")) {
      requestCount += 1;
      assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer test-token");
      if (requestCount === 1) {
        return new Response(JSON.stringify({
          documentId: "doc-1",
          objectPath: "user-1/doc-1/first.txt",
          token: "signed-upload-token"
        }), { status: 201 });
      }
      return new Response(JSON.stringify({ error: "Unsupported content" }), { status: 422 });
    }
    if (url.includes("/storage/v1/object/upload/sign/")) {
      storageUploadCount += 1;
      return new Response(JSON.stringify({ Key: "documents/user-1/doc-1/first.txt" }), { status: 200 });
    }
    if (url.includes("/documents/complete-upload")) {
      assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer test-token");
      return new Response(JSON.stringify({ document: uploadedDocument }), { status: 201 });
    }
    throw new Error(`Unexpected fetch request: ${url}`);
  };

  try {
    await assert.rejects(
      uploadDocuments([
        createFile("first.txt"),
        createFile("second.txt")
      ], "General", completed => processedCounts.push(completed)),
      error => {
        assert.ok(error instanceof DocumentUploadBatchError);
        assert.deepEqual(error.uploadedDocuments, [uploadedDocument], error.message);
        assert.deepEqual(error.uploadedFileIndexes, [0]);
        assert.deepEqual(error.failures.map(failure => failure.fileIndex), [1]);
        return true;
      }
    );
    assert.deepEqual(processedCounts, [1, 2]);
    assert.equal(storageUploadCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalSupabaseUrl === undefined) delete process.env.VITE_SUPABASE_URL;
    else process.env.VITE_SUPABASE_URL = originalSupabaseUrl;
    if (originalSupabaseAnonKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = originalSupabaseAnonKey;
    if (originalStorage) {
      Object.defineProperty(globalThis, "localStorage", originalStorage);
    } else {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  }
});
