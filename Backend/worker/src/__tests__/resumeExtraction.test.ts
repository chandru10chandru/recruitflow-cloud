import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { extractResumeContent } from '../processors/resumeExtractor.js';

async function createSampleDocxBuffer(paragraphs: string[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  const body = paragraphs
    .map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`)
    .join('');
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Resume Extractor (DOCX & Unreadable Handling)', () => {
  it('extracts structured text, technologies, and sections from a valid DOCX', async () => {
    const buffer = await createSampleDocxBuffer([
      'Senior Full Stack Engineer',
      'Skills',
      'TypeScript, React, Node.js, MongoDB, Docker, Redis',
      'Experience',
      'Built distributed recruitment APIs using Express, BullMQ, and MongoDB for 5 years.',
      'Education',
      'B.S. in Computer Science, State University',
    ]);

    const result = await extractResumeContent(buffer, 'docx');
    expect(result.isScannedOrUnreadable).toBe(false);
    expect(result.extractedPages).toHaveLength(1);
    expect(result.extractedText).toContain('Senior Full Stack Engineer');
    expect(result.structuredProfile.technologies).toContain('TypeScript');
    expect(result.structuredProfile.technologies).toContain('React');
    expect(result.structuredProfile.technologies).toContain('MongoDB');
    expect(result.structuredProfile.experience.length).toBeGreaterThan(0);
    expect(result.structuredProfile.education.length).toBeGreaterThan(0);
  });

  it('flags empty or scanned DOCX gracefully without inventing text', async () => {
    const buffer = await createSampleDocxBuffer(['   ']);
    const result = await extractResumeContent(buffer, 'docx');
    expect(result.isScannedOrUnreadable).toBe(true);
    expect(result.structuredProfile.skills).toEqual([]);
  });
});
