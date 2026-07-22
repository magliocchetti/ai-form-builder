import { getRepo } from '@/lib/db';
import { extractFromDocument } from '@/lib/ai/extract';
import type { Answers } from '@/lib/types';

// POST multipart/form-data: file (File — may be repeated for multiple documents),
// formId (string), answers (JSON string). Returns an ExtractResult (proposed
// answers + confidence + missing-required) merged across every document.
// Backward compatible: a single "file" field behaves exactly as before.

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED: Record<string, string> = {
  'application/pdf': 'application/pdf',
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/gif': 'image/gif',
  'image/webp': 'image/webp',
  'text/plain': 'text/plain',
  'text/markdown': 'text/markdown',
  'text/csv': 'text/csv',
};
const EXT_FALLBACK: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
};

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function POST(req: Request) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return fail('Expected multipart form data', 400);
  }

  const files = formData.getAll('file').filter((f): f is File => f instanceof File);
  const formId = formData.get('formId');
  const answersRaw = formData.get('answers');

  if (files.length === 0) return fail('file is required', 400);
  if (typeof formId !== 'string' || !formId) return fail('formId is required', 400);

  const validated: { file: File; mediaType: string }[] = [];
  for (const file of files) {
    if (file.size === 0) return fail('file is empty', 400);
    if (file.size > MAX_BYTES) return fail('file exceeds 8MB', 400);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mediaType = ALLOWED[file.type] ?? EXT_FALLBACK[ext];
    if (!mediaType) return fail('Unsupported file type — allowed: pdf, png, jpg, gif, webp, txt, md, csv', 400);
    validated.push({ file, mediaType });
  }

  let answers: Answers = {};
  if (typeof answersRaw === 'string' && answersRaw.trim()) {
    try {
      const parsed = JSON.parse(answersRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) answers = parsed as Answers;
    } catch {
      return fail('answers must be valid JSON', 400);
    }
  }

  const form = getRepo().getForm(formId);
  if (!form) return fail(`No form ${formId}`, 404);

  try {
    const docs = await Promise.all(
      validated.map(async ({ file, mediaType }) => ({
        name: file.name,
        mediaType,
        bytes: Buffer.from(await file.arrayBuffer()),
      })),
    );
    const result = await extractFromDocument(form, answers, docs);
    return Response.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Extraction failed';
    return fail(message, 500);
  }
}
