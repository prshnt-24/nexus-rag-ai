import test from "node:test";
import assert from "node:assert/strict";
import type { DocumentItem } from "../src/types.ts";
import { DocumentUploadBatchError, uploadDocuments } from "../src/services/api.ts";

test("multi-file upload preserves completed documents when a later file fails", async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let requestCount = 0;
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
  globalThis.fetch = async (_input, init) => {
    requestCount += 1;
    assert.ok(init?.body instanceof FormData);
    assert.equal((init?.headers as Record<string, string>)?.Authorization, "Bearer test-token");
    if (requestCount === 1) {
      return new Response(JSON.stringify({ document: uploadedDocument }), { status: 201 });
    }
    return new Response(JSON.stringify({ error: "Unsupported content" }), { status: 422 });
  };

  try {
    await assert.rejects(
      uploadDocuments([
        createFile("first.txt"),
        createFile("second.txt")
      ], "General", completed => processedCounts.push(completed)),
      error => {
        assert.ok(error instanceof DocumentUploadBatchError);
        assert.deepEqual(error.uploadedDocuments, [uploadedDocument]);
        assert.deepEqual(error.uploadedFileIndexes, [0]);
        assert.deepEqual(error.failures.map(failure => failure.fileIndex), [1]);
        return true;
      }
    );
    assert.deepEqual(processedCounts, [1, 2]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorage) {
      Object.defineProperty(globalThis, "localStorage", originalStorage);
    } else {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  }
});
