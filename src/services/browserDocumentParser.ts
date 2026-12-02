export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  pages: ParsedPage[];
  totalPages: number;
}

function splitByWordCount(text: string, wordsPerPage: number): ParsedPage[] {
  const words = text.split(/\s+/).filter(Boolean);
  const totalPages = Math.max(1, Math.ceil(words.length / wordsPerPage));
  return Array.from({ length: totalPages }, (_, index) => ({
    pageNumber: index + 1,
    text: words.slice(index * wordsPerPage, (index + 1) * wordsPerPage).join(" "),
  }));
}

async function parseCsvText(text: string): Promise<ParsedPage[]> {
  const { parse: parseCsv } = await import("csv-parse/sync");
  const records = parseCsv(text, { skip_empty_lines: true, relax_column_count: true }) as string[][];
  if (records.length === 0) return [{ pageNumber: 1, text: "" }];
  const headers = records[0];
  const formattedRows = records.slice(1).map((row, index) => {
    const values = row.map((value, column) => `${headers[column] || `Col${column + 1}`}: ${value}`);
    return `Row ${index + 1}: ${values.join(", ")}`;
  });
  const rowsPerPage = 40;
  const totalPages = Math.max(1, Math.ceil(formattedRows.length / rowsPerPage));
  return Array.from({ length: totalPages }, (_, index) => ({
    pageNumber: index + 1,
    text: [
      index === 0 ? `Headers: ${headers.join(" | ")}` : "",
      ...formattedRows.slice(index * rowsPerPage, (index + 1) * rowsPerPage),
    ].filter(Boolean).join("\n"),
  }));
}

async function parsePdf(file: File): Promise<ParsedDocument> {
  const [pdfjs, workerAsset] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerAsset.default;
  const pdf = await pdfjs.getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: true,
  }).promise;
  const totalPages = pdf.numPages;
  try {
    const pages: ParsedPage[] = [];
    const scannedPages: number[] = [];

    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map(item => "str" in item ? item.str : "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      pages.push({ pageNumber, text });
      if (!text) scannedPages.push(pageNumber);
    }

    const maxOcrPages = Number(import.meta.env?.VITE_PDF_OCR_MAX_PAGES || 100);
    if (scannedPages.length > maxOcrPages) {
      throw new Error(`This PDF has ${scannedPages.length} scanned pages, above the OCR limit of ${maxOcrPages}. Split the PDF into smaller files and upload again.`);
    }
    if (scannedPages.length > 0) {
      const language = import.meta.env?.VITE_PDF_OCR_LANGUAGE?.trim() || "eng";
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(language);
      try {
        for (const pageNumber of scannedPages) {
          const page = await pdf.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = window.document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d");
          if (!context) throw new Error(`Could not render PDF page ${pageNumber} for OCR.`);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          pages[pageNumber - 1].text = result.data.text.trim();
          canvas.width = 0;
          canvas.height = 0;
        }
      } finally {
        await worker.terminate();
      }
    }
    if (!pages.some(page => page.text.trim())) {
      throw new Error("No readable text could be extracted from this PDF, even after OCR.");
    }
    return { pages, totalPages };
  } finally {
    await pdf.destroy();
  }
}

export async function parseBrowserDocument(file: File): Promise<ParsedDocument> {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  let pages: ParsedPage[];

  if (extension === "pdf") {
    return parsePdf(file);
  }
  if (extension === "docx") {
    const mammothModule = await import("mammoth");
    const mammoth = mammothModule.default;
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    pages = splitByWordCount(result.value.trim(), 350);
  } else {
    const text = await file.text();
    if (extension === "csv") {
      pages = await parseCsvText(text);
    } else if (extension === "md") {
      const sections = text.split(/\n(?=#{1,3}\s)/g);
      pages = [];
      let current = "";
      for (const section of sections) {
        if (current.length + section.length > 2500 && current.length > 0) {
          pages.push({ pageNumber: pages.length + 1, text: current.trim() });
          current = section;
        } else {
          current += `${current ? "\n\n" : ""}${section}`;
        }
      }
      if (current.trim()) pages.push({ pageNumber: pages.length + 1, text: current.trim() });
      if (!pages.length) pages = [{ pageNumber: 1, text }];
    } else {
      const lines = text.split(/\r?\n/);
      pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / 45)) }, (_, index) => ({
        pageNumber: index + 1,
        text: lines.slice(index * 45, (index + 1) * 45).join("\n").trim(),
      }));
    }
  }

  const searchablePages = pages.filter(page => page.text.trim());
  if (!searchablePages.length) throw new Error("No searchable text was extracted from this file.");
  return { pages: searchablePages, totalPages: Math.max(1, pages.length) };
}
