import multer from "multer";
import path from "path";
import fs from "fs";
import os from "os";

const UPLOADS_DIR = path.join(os.tmpdir(), "nexus-rag-ai-uploads");

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e4)}`;
    cb(null, `${uniqueSuffix}-${cleanName}`);
  }
});

const fileFilter = (req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExtensions = [".pdf", ".docx", ".txt", ".md", ".csv"];
  const allowedMimeTypes = new Set([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "text/markdown",
    "text/csv",
    "application/csv"
  ]);

  if (allowedExtensions.includes(ext) && (!file.mimetype || allowedMimeTypes.has(file.mimetype))) {
    cb(null, true);
  } else {
    cb(new Error(`Unsupported file type: ${ext}. Supported: PDF, DOCX, TXT, MD, CSV.`));
  }
};

export function validateFileSignature(filePath: string, extension: string): boolean {
  const signature = fs.readFileSync(filePath).subarray(0, 512);
  const normalized = extension.toLowerCase();
  if (normalized === "pdf") return signature.subarray(0, 5).toString("ascii").startsWith("%PDF-");
  if (normalized === "docx") return signature.subarray(0, 4).equals(Buffer.from([0x50, 0x4B, 0x03, 0x04]));
  if (normalized === "txt" || normalized === "md" || normalized === "csv") {
    const bytes = [...signature];
    return bytes.every(byte => byte === 9 || byte === 10 || byte === 13 || byte >= 32);
  }
  return false;
}

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024 // 50 MB
  }
});
