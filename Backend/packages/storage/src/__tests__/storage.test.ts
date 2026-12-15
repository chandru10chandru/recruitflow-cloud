import { describe, expect, it } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {
  HeuristicMalwareScanner,
  LocalStorageAdapter,
  generateStorageKey,
  validateResumeFile,
} from '../index.js';

describe('Resume File Security & Storage', () => {
  it('validates PDF magic bytes and rejects fake PDF extension', async () => {
    const fakePdf = Buffer.from('Not actually a PDF', 'utf8');
    const bad = await validateResumeFile(fakePdf, 'resume.pdf', 5 * 1024 * 1024);
    expect(bad.valid).toBe(false);

    const realHeader = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n', 'utf8');
    const good = await validateResumeFile(realHeader, 'resume.pdf', 5 * 1024 * 1024);
    expect(good.valid).toBe(true);
    expect(good.fileType).toBe('pdf');
    expect(good.fileHash).toHaveLength(64);
  });

  it('validates real DOCX structure and rejects macro-enabled or fake DOCX', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<Types></Types>');
    zip.file('word/document.xml', '<w:document><w:body><w:p>Jane Doe</w:p></w:body></w:document>');
    const validDocx = await zip.generateAsync({ type: 'nodebuffer' });

    const ok = await validateResumeFile(validDocx, 'cv.docx', 5 * 1024 * 1024);
    expect(ok.valid).toBe(true);
    expect(ok.fileType).toBe('docx');

    zip.file('word/vbaProject.bin', 'macro-bytes');
    const macroDocx = await zip.generateAsync({ type: 'nodebuffer' });
    const rejected = await validateResumeFile(macroDocx, 'cv.docx', 5 * 1024 * 1024);
    expect(rejected.valid).toBe(false);
  });

  it('blocks EICAR malware test signature and path traversal keys', async () => {
    const scanner = new HeuristicMalwareScanner();
    const eicar = Buffer.from(
      'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
    );
    const res = await scanner.scan(eicar);
    expect(res.clean).toBe(false);

    const storage = new LocalStorageAdapter(path.join(os.tmpdir(), 'recruit-storage-test'));
    await expect(storage.putObject('../../etc/passwd', Buffer.from('x'))).rejects.toThrow();
    const key = generateStorageKey('org123', 'pdf');
    expect(key.startsWith('orgs/org123/resumes/')).toBe(true);
  });
});
