import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import JSZip from 'jszip';

export type SupportedResumeType = 'pdf' | 'docx';

export interface FileValidationResult {
  valid: boolean;
  fileType?: SupportedResumeType;
  fileHash?: string;
  sanitizedOriginalName?: string;
  error?: string;
}

const PDF_MAGIC = Buffer.from('%PDF-');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const MAX_ZIP_ENTRIES = 500;
const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50MB decompression ceiling
const MAX_COMPRESSION_RATIO = 100;

export function sanitizeFilename(filename: string): string {
  const base = path
    .basename(filename)
    .split('')
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? '_' : ch))
    .join('')
    .replace(/[<>:"/\\|?*]/g, '_');
  return base.slice(0, 180) || 'resume';
}

export function generateStorageKey(organizationId: string, fileType: SupportedResumeType): string {
  const safeOrg = organizationId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeOrg) {
    throw new Error('Invalid organizationId for storage key');
  }
  return `orgs/${safeOrg}/resumes/${randomUUID()}.${fileType}`;
}

export async function validateResumeFile(
  buffer: Buffer,
  originalFilename: string,
  maxBytes: number
): Promise<FileValidationResult> {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }

  if (buffer.length > maxBytes) {
    return {
      valid: false,
      error: `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  if (originalFilename.includes('..') || originalFilename.includes('\0')) {
    return { valid: false, error: 'Invalid filename detected.' };
  }

  const sanitizedOriginalName = sanitizeFilename(originalFilename);
  const ext = path.extname(sanitizedOriginalName).toLowerCase();

  if (ext !== '.pdf' && ext !== '.docx') {
    return { valid: false, error: 'Unsupported file extension. Only .pdf and .docx are accepted.' };
  }

  if (ext === '.pdf') {
    if (buffer.subarray(0, PDF_MAGIC.length).compare(PDF_MAGIC) !== 0) {
      return {
        valid: false,
        error: 'File signature mismatch: file does not have a valid PDF header.',
      };
    }
    const fileHash = createHash('sha256').update(buffer).digest('hex');
    return { valid: true, fileType: 'pdf', fileHash, sanitizedOriginalName };
  }

  // DOCX verification + zip bomb / archive abuse protection
  if (buffer.subarray(0, ZIP_MAGIC.length).compare(ZIP_MAGIC) !== 0) {
    return {
      valid: false,
      error: 'File signature mismatch: file does not have a valid DOCX archive signature.',
    };
  }

  try {
    const zip = await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files);

    if (entries.length > MAX_ZIP_ENTRIES) {
      return { valid: false, error: 'DOCX archive exceeds maximum entry count.' };
    }

    const hasContentTypes = Boolean(zip.file('[Content_Types].xml'));
    const hasWordDoc = Boolean(zip.file('word/document.xml'));
    if (!hasContentTypes || !hasWordDoc) {
      return {
        valid: false,
        error: 'Archive is not a valid DOCX document (missing required Word XML parts).',
      };
    }

    // Check for macro-enabled / suspicious binary payloads and zip bomb expansion
    let totalUncompressed = 0;
    for (const entry of entries) {
      if (entry.name.includes('..') || path.isAbsolute(entry.name)) {
        return { valid: false, error: 'DOCX archive contains unsafe entry paths.' };
      }
      if (entry.name.toLowerCase().endsWith('vbaproject.bin')) {
        return { valid: false, error: 'Macro-enabled documents are rejected for security.' };
      }
      if (!entry.dir) {
        const content = await entry.async('uint8array');
        totalUncompressed += content.byteLength;
        if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
          return { valid: false, error: 'DOCX archive exceeds safe decompression limit.' };
        }
      }
    }

    if (totalUncompressed / Math.max(1, buffer.length) > MAX_COMPRESSION_RATIO) {
      return { valid: false, error: 'Suspicious compression ratio detected in DOCX archive.' };
    }
  } catch {
    return { valid: false, error: 'Corrupted or malformed DOCX archive.' };
  }

  const fileHash = createHash('sha256').update(buffer).digest('hex');
  return { valid: true, fileType: 'docx', fileHash, sanitizedOriginalName };
}
