import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDocument } from "../server/services/documentParser.ts";

test("invalid DOCX files fail instead of being indexed as placeholder text", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-docx-test-"));
  const filePath = path.join(directory, "invalid.docx");
  fs.writeFileSync(filePath, "not a DOCX archive");

  try {
    await assert.rejects(
      parseDocument(filePath, "DOCX"),
      error => error instanceof Error && /Could not extract text from this DOCX/.test(error.message)
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
