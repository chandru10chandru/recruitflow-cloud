import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface StructuredResumeProfile {
  skills: string[];
  technologies: string[];
  experience: string[];
  education: string[];
  certifications: string[];
  projects: string[];
  achievements: string[];
}

export interface ResumeExtractionResult {
  extractedText: string;
  extractedPages: ExtractedPage[];
  structuredProfile: StructuredResumeProfile;
  isScannedOrUnreadable: boolean;
}

const KNOWN_TECH_KEYWORDS = [
  'TypeScript',
  'JavaScript',
  'React',
  'Next.js',
  'Node.js',
  'Express',
  'Python',
  'Java',
  'Go',
  'Rust',
  'MongoDB',
  'PostgreSQL',
  'MySQL',
  'Redis',
  'BullMQ',
  'Docker',
  'Kubernetes',
  'AWS',
  'GCP',
  'Azure',
  'Tailwind CSS',
  'GraphQL',
  'REST',
  'CI/CD',
  'GitHub Actions',
  'Terraform',
  'Linux',
];

function extractSectionsFromText(text: string): StructuredResumeProfile {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const lowerText = text.toLowerCase();
  const technologies = KNOWN_TECH_KEYWORDS.filter((kw) => {
    const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lowerText);
  });

  const experience: string[] = [];
  const education: string[] = [];
  const certifications: string[] = [];
  const projects: string[] = [];
  const achievements: string[] = [];
  const skills: string[] = [...technologies];

  let activeSection: keyof StructuredResumeProfile | null = null;

  for (const line of lines) {
    const cleanHeader = line.toLowerCase().replace(/[:\-_]/g, '').trim();
    if (/^(work\s+)?experience|employment(\s+history)?$/.test(cleanHeader)) {
      activeSection = 'experience';
      continue;
    }
    if (/^education|academic(\s+background)?$/.test(cleanHeader)) {
      activeSection = 'education';
      continue;
    }
    if (/^certifications?|licenses?$/.test(cleanHeader)) {
      activeSection = 'certifications';
      continue;
    }
    if (/^projects?|key\s+projects?$/.test(cleanHeader)) {
      activeSection = 'projects';
      continue;
    }
    if (/^achievements?|awards?|honors?$/.test(cleanHeader)) {
      activeSection = 'achievements';
      continue;
    }
    if (/^(technical\s+)?skills?|core\s+competencies$/.test(cleanHeader)) {
      activeSection = 'skills';
      continue;
    }

    if (activeSection === 'skills') {
      const tokens = line
        .split(/[,|•·]/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && t.length <= 45);
      for (const token of tokens) {
        if (!skills.includes(token) && skills.length < 35) {
          skills.push(token);
        }
      }
    } else if (activeSection && line.length >= 6) {
      const target =
        activeSection === 'experience'
          ? experience
          : activeSection === 'education'
            ? education
            : activeSection === 'certifications'
              ? certifications
              : activeSection === 'projects'
                ? projects
                : achievements;
      if (target.length < 25) {
        target.push(line.slice(0, 300));
      }
    }
  }

  return {
    skills,
    technologies,
    experience,
    education,
    certifications,
    projects,
    achievements,
  };
}

export async function extractResumeContent(
  buffer: Buffer,
  fileType: 'pdf' | 'docx'
): Promise<ResumeExtractionResult> {
  const pages: ExtractedPage[] = [];
  let rawText = '';

  if (fileType === 'pdf') {
    let currentPage = 0;
    const parsed = await pdfParse(buffer, {
      pagerender: async (pageData: {
        getTextContent: () => Promise<{ items: Array<{ str: string; transform: number[] }> }>;
      }) => {
        currentPage += 1;
        const textContent = await pageData.getTextContent();
        let lastY: number | undefined;
        let pageText = '';
        for (const item of textContent.items) {
          const y = item.transform[5];
          if (lastY === y || lastY === undefined) {
            pageText += item.str;
          } else {
            pageText += '\n' + item.str;
          }
          lastY = y;
        }
        const cleaned = pageText.replaceAll('\0', '').trim();
        pages.push({ pageNumber: currentPage, text: cleaned });
        return cleaned;
      },
    });
    rawText = (parsed.text || pages.map((p) => p.text).join('\n\n')).trim();
  } else {
    const result = await mammoth.extractRawText({ buffer });
    rawText = (result.value || '').replaceAll('\0', '').trim();
    if (rawText) {
      pages.push({ pageNumber: 1, text: rawText });
    }
  }

  const alphaNumericCount = rawText.replace(/[^a-zA-Z0-9]/g, '').length;
  const isScannedOrUnreadable = alphaNumericCount < 40;

  if (isScannedOrUnreadable) {
    return {
      extractedText: rawText,
      extractedPages: pages,
      structuredProfile: {
        skills: [],
        technologies: [],
        experience: [],
        education: [],
        certifications: [],
        projects: [],
        achievements: [],
      },
      isScannedOrUnreadable: true,
    };
  }

  return {
    extractedText: rawText,
    extractedPages: pages,
    structuredProfile: extractSectionsFromText(rawText),
    isScannedOrUnreadable: false,
  };
}
