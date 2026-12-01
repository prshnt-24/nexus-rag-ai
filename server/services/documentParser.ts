import fs from "fs";
import os from "os";
import path from "path";
import mammoth from "mammoth";
import { parse as parseCsv } from "csv-parse/sync";
import Tesseract from "tesseract.js";
import { ENV } from "../config/env.ts";

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  text: string;
  totalPages: number;
  pages: ParsedPage[];
}

/**
 * Universal document parser for PDF, DOCX, CSV, TXT, and Markdown files
 */
export async function parseDocument(filePath: string, fileType?: string): Promise<ParsedDocument> {
  const normalizedType = (fileType || path.extname(filePath).replace(".", "") || "TXT").toUpperCase();

  switch (normalizedType) {
    case "PDF":
      return await parsePdf(filePath);
    case "DOCX":
      return await parseDocx(filePath);
    case "CSV":
      return parseCsvFile(filePath);
    case "MD":
    case "MARKDOWN":
      return parseMarkdown(filePath);
    case "TXT":
    default:
      return parsePlainText(filePath);
  }
}

/**
 * Robust PDF parsing supporting pdf-parse v2+ (class-based) and v1.x (function-based)
 */
async function parsePdf(filePath: string): Promise<ParsedDocument> {
  let parser: any;
  try {
    const dataBuffer = fs.readFileSync(filePath);
    const pdfModule: any = await import("pdf-parse");
    const PDFParse = pdfModule.PDFParse;

    if (!PDFParse) {
      const parseFn = typeof pdfModule === "function" ? pdfModule : (pdfModule.default || null);
      if (typeof parseFn !== "function") throw new Error("PDF text parser is unavailable.");
      const parsed = await parseFn(dataBuffer);
      const text = String(parsed?.text || "").trim();
      if (!text) throw new Error("This PDF has no selectable text. It may be scanned or image-only; OCR is required before it can be searched.");
      if (Number(parsed?.numpages || 1) > 1) {
        throw new Error("This PDF parser could not preserve physical page boundaries. Use a searchable PDF so page citations stay exact.");
      }
      return { text, totalPages: 1, pages: [{ pageNumber: 1, text }] };
    }

    parser = new PDFParse({ data: dataBuffer });
    const result = await parser.getText();
    const parsedPages = Array.isArray(result?.pages) ? result.pages : [];
    const pages: ParsedPage[] = parsedPages.map((page: any, index: number) => ({
      pageNumber: Number.isInteger(Number(page?.num)) && Number(page.num) > 0 ? Number(page.num) : index + 1,
      text: typeof page?.text === "string" ? page.text.trim() : "",
    }));
    await runOcrOnEmptyPages(parser, pages);
    const searchablePages = pages.filter(page => page.text.length > 0);
    if (searchablePages.length === 0) {
      throw new Error("No readable text could be extracted from this PDF, even after OCR. The pages may be blank or too low resolution.");
    }

    return {
      text: searchablePages.map(page => page.text).join("\n\n"),
      totalPages: Number(result?.total) || pages.length,
      pages,
    };
  } catch (err: any) {
    console.error("[Parser] Error parsing PDF:", err?.message || err);
    const parseError: any = new Error(err?.message || "Could not extract text from this PDF.");
    parseError.status = 422;
    throw parseError;
  } finally {
    if (typeof parser?.destroy === "function") {
      try { await parser.destroy(); } catch { /* parser cleanup is best-effort */ }
    }
  }
}

async function runOcrOnEmptyPages(parser: any, pages: ParsedPage[]): Promise<void> {
  const pagesToRecognize = pages.filter(page => !page.text.trim());
  if (pagesToRecognize.length === 0) return;
  if (pagesToRecognize.length > ENV.PDF_OCR_MAX_PAGES) {
    throw new Error(`This PDF has ${pagesToRecognize.length} scanned pages, above the OCR limit of ${ENV.PDF_OCR_MAX_PAGES}. Split the PDF into smaller files and upload again.`);
  }

  let worker: Tesseract.Worker | undefined;
  try {
    worker = await Tesseract.createWorker(ENV.PDF_OCR_LANGUAGE, 1, {
      cachePath: path.join(os.tmpdir(), "nexus-rag-ai-tesseract"),
    });
  } catch (error: any) {
    throw new Error(`Could not start PDF OCR. Check server internet access for the first OCR model download and verify PDF_OCR_LANGUAGE (${ENV.PDF_OCR_LANGUAGE}). ${error?.message || ""}`.trim());
  }

  try {
    for (const page of pagesToRecognize) {
      try {
        const screenshot = await parser.getScreenshot({
          partial: [page.pageNumber],
          desiredWidth: 2200,
          imageBuffer: true,
          imageDataUrl: false,
        });
        const renderedPage = screenshot.pages?.find((candidate: any) => candidate.pageNumber === page.pageNumber);
        if (!renderedPage?.data?.length) {
          throw new Error("The PDF page could not be rendered as an image.");
        }

        const result = await worker.recognize(Buffer.from(renderedPage.data));
        page.text = String(result.data.text || "").trim();
      } catch (error: any) {
        throw new Error(`OCR failed on PDF page ${page.pageNumber}. ${error?.message || "Please check the PDF quality and try again."}`);
      }
    }
  } finally {
    try { await worker.terminate(); } catch { /* OCR worker cleanup is best-effort */ }
  }
}
async function parseDocx(filePath: string): Promise<ParsedDocument> {
  try {
    const result = await mammoth.extractRawText({ path: filePath });
    const fullText = (result.value || "").trim();

    // Approximate page count: 350 words per standard page
    const words = fullText.split(/\s+/).filter(w => w.length > 0);
    const wordsPerPage = 350;
    const totalPages = Math.max(1, Math.ceil(words.length / wordsPerPage));
    const pages: ParsedPage[] = [];

    for (let i = 0; i < totalPages; i++) {
      const pageWords = words.slice(i * wordsPerPage, (i + 1) * wordsPerPage);
      pages.push({
        pageNumber: i + 1,
        text: pageWords.join(" ")
      });
    }

    return {
      text: fullText,
      totalPages,
      pages
    };
  } catch (err: any) {
    console.error("[Parser] Error parsing DOCX:", err.message);
    const parseError: any = new Error(`Could not extract text from this DOCX. ${err?.message || ""}`.trim());
    parseError.status = 422;
    throw parseError;
  }
}

/**
 * CSV parsing with structured row formatting
 */
function parseCsvFile(filePath: string): Promise<ParsedDocument> {
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    const records: string[][] = parseCsv(content, {
      skip_empty_lines: true,
      relax_column_count: true
    });

    if (records.length === 0) {
      return Promise.resolve({
        text: "",
        totalPages: 1,
        pages: [{ pageNumber: 1, text: "Empty CSV file" }]
      });
    }

    const headers = records[0];
    const headerStr = headers.join(" | ");
    const formattedRows = records.slice(1).map((row, idx) => {
      const rowStr = row.map((val, i) => `${headers[i] || `Col${i + 1}`}: ${val}`).join(", ");
      return `Row ${idx + 1}: ${rowStr}`;
    });

    const fullText = `Headers: ${headerStr}\n\n` + formattedRows.join("\n");

    const rowsPerPage = 40;
    const totalPages = Math.max(1, Math.ceil(formattedRows.length / rowsPerPage));
    const pages: ParsedPage[] = [];

    for (let i = 0; i < totalPages; i++) {
      const chunkRows = formattedRows.slice(i * rowsPerPage, (i + 1) * rowsPerPage);
      pages.push({
        pageNumber: i + 1,
        text: `Page ${i + 1} (Rows ${i * rowsPerPage + 1} to ${Math.min((i + 1) * rowsPerPage, formattedRows.length)}):\n` + chunkRows.join("\n")
      });
    }

    return Promise.resolve({
      text: fullText,
      totalPages,
      pages
    });
  } catch (err: any) {
    console.error("[Parser] Error parsing CSV:", err.message);
    const raw = fs.readFileSync(filePath, "utf-8");
    return Promise.resolve({
      text: raw,
      totalPages: 1,
      pages: [{ pageNumber: 1, text: raw }]
    });
  }
}

/**
 * Markdown parser preserving sections and headings
 */
function parseMarkdown(filePath: string): Promise<ParsedDocument> {
  const fullText = fs.readFileSync(filePath, "utf-8");
  const sections = fullText.split(/\n(?=#{1,3}\s)/g);

  const pages: ParsedPage[] = [];
  let currentPageText = "";
  let pageNumber = 1;

  for (const sec of sections) {
    if ((currentPageText.length + sec.length > 2500) && currentPageText.length > 0) {
      pages.push({
        pageNumber: pageNumber++,
        text: currentPageText.trim()
      });
      currentPageText = sec;
    } else {
      currentPageText += (currentPageText.length > 0 ? "\n\n" : "") + sec;
    }
  }

  if (currentPageText.trim().length > 0) {
    pages.push({
      pageNumber: pageNumber,
      text: currentPageText.trim()
    });
  }

  return Promise.resolve({
    text: fullText,
    totalPages: Math.max(1, pages.length),
    pages: pages.length > 0 ? pages : [{ pageNumber: 1, text: fullText }]
  });
}

/**
 * Plain text parser with semantic paragraph chunking
 */
function parsePlainText(filePath: string): Promise<ParsedDocument> {
  const fullText = fs.readFileSync(filePath, "utf-8");
  const lines = fullText.split(/\r?\n/);
  const linesPerPage = 45;
  const totalPages = Math.max(1, Math.ceil(lines.length / linesPerPage));
  const pages: ParsedPage[] = [];

  for (let i = 0; i < totalPages; i++) {
    pages.push({
      pageNumber: i + 1,
      text: lines.slice(i * linesPerPage, (i + 1) * linesPerPage).join("\n").trim()
    });
  }

  return Promise.resolve({
    text: fullText,
    totalPages: Math.max(1, pages.length),
    pages: pages.length > 0 ? pages : [{ pageNumber: 1, text: fullText }]
  });
}
