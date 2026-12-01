import test from "node:test";
import assert from "node:assert/strict";
import { buildExtractiveContradictions } from "../server/services/extractiveContradictions.ts";

test("extractive contradiction scan flags explicit opposite claims across sources", () => {
  const findings = buildExtractiveContradictions([
    {
      title: "DBSCAN",
      file_name: "source-a.txt",
      page_number: 2,
      content: "A larger DBSCAN eps value increases the density of points within each neighborhood.",
    },
    {
      title: "DBSCAN",
      file_name: "source-b.txt",
      page_number: 4,
      content: "A larger DBSCAN eps value decreases the density of points within each neighborhood.",
    },
  ]);

  assert.equal(findings.length, 1);
  assert.match(findings[0].pointOfConflict, /DBSCAN/);
  assert.equal(findings[0].sourceA, "source-a.txt, page 2");
  assert.equal(findings[0].sourceB, "source-b.txt, page 4");
  assert.match(findings[0].synthesis, /cannot determine which claim applies/);
});

test("extractive contradiction scan ignores same-source and unrelated claims", () => {
  const findings = buildExtractiveContradictions([
    {
      title: "DBSCAN",
      file_name: "source-a.txt",
      page_number: 1,
      content: "A larger DBSCAN eps value increases the density of points within each neighborhood.",
    },
    {
      title: "DBSCAN",
      file_name: "source-a.txt",
      page_number: 2,
      content: "A larger DBSCAN eps value decreases the density of points within each neighborhood.",
    },
    {
      title: "Cloud storage",
      file_name: "source-b.txt",
      page_number: 1,
      content: "Cloud storage is more available when object replication is distributed across regions.",
    },
  ]);

  assert.deepEqual(findings, []);
});

test("extractive contradiction scan does not treat matching negated claims as conflicts", () => {
  const findings = buildExtractiveContradictions([
    {
      title: "Configuration",
      file_name: "source-a.txt",
      page_number: 1,
      content: "The service is not required to enable caching for routine read requests.",
    },
    {
      title: "Configuration",
      file_name: "source-b.txt",
      page_number: 1,
      content: "The service is not required to enable caching for routine read requests.",
    },
  ]);

  assert.deepEqual(findings, []);
});
