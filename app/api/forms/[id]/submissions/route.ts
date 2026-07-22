import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/db';
import { missingRequired, validateAnswer } from '@/lib/validate';
import type { AnswerSource, Answers, AnswerValue, FilledBy, SubmissionMeta, SubmissionSource } from '@/lib/types';

type Params = { params: Promise<{ id: string }> };

const ANSWER_SOURCES: readonly AnswerSource[] = ['manual', 'assistant', 'document'];

const isAnswerValue = (v: unknown): v is AnswerValue =>
  v === null ||
  typeof v === 'string' ||
  typeof v === 'number' ||
  typeof v === 'boolean' ||
  (Array.isArray(v) && v.every((x) => typeof x === 'string'));

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  const form = repo.getForm(id);
  if (!form) return NextResponse.json({ error: 'Form not found' }, { status: 404 });

  let body: { answers?: unknown; meta?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const rawAnswers = body.answers;
  if (typeof rawAnswers !== 'object' || rawAnswers === null || Array.isArray(rawAnswers)) {
    return NextResponse.json({ error: '`answers` must be an object' }, { status: 400 });
  }

  // Re-validate everything server-side with the same rules the UI uses.
  const byId = new Map(form.questions.map((q) => [q.id, q]));
  const answers: Answers = {};
  const fieldErrors: Record<string, string> = {};
  for (const [qid, raw] of Object.entries(rawAnswers)) {
    const q = byId.get(qid);
    if (!q) return NextResponse.json({ error: `Unknown question id: ${qid}` }, { status: 400 });
    if (!isAnswerValue(raw)) {
      fieldErrors[qid] = `${q.label}: unsupported value type`;
      continue;
    }
    const res = validateAnswer(q, raw);
    if (!res.ok) fieldErrors[qid] = `${q.label}: ${res.error}`;
    else if (res.value !== null) answers[qid] = res.value;
  }
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { error: `Invalid answers — ${Object.values(fieldErrors).join('; ')}`, fieldErrors },
      { status: 400 },
    );
  }

  const missing = missingRequired(form, answers);
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Missing required: ${missing.map((q) => q.label).join(', ')}` },
      { status: 400 },
    );
  }

  const meta = sanitizeMeta(body.meta, answers);
  const sources = new Set(
    Object.keys(answers)
      .map((qid) => meta.filledBy?.[qid])
      .filter((s): s is AnswerSource => s !== undefined),
  );
  const source: SubmissionSource =
    sources.size === 0 ? 'manual' : sources.size === 1 ? [...sources][0]! : 'mixed';

  const submission = repo.createSubmission({ formId: form.id, answers, source, meta });
  return NextResponse.json(submission, { status: 201 });
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  if (!repo.getForm(id)) return NextResponse.json({ error: 'Form not found' }, { status: 404 });
  return NextResponse.json(repo.listSubmissions(id));
}

// Keep only known SubmissionMeta keys, and provenance only for answered fields.
function sanitizeMeta(raw: unknown, answers: Answers): SubmissionMeta {
  const meta: SubmissionMeta = {};
  if (typeof raw !== 'object' || raw === null) return meta;
  const m = raw as Record<string, unknown>;

  if (typeof m.filledBy === 'object' && m.filledBy !== null) {
    const filledBy: FilledBy = {};
    for (const [qid, src] of Object.entries(m.filledBy as Record<string, unknown>)) {
      if (qid in answers && ANSWER_SOURCES.includes(src as AnswerSource)) {
        filledBy[qid] = src as AnswerSource;
      }
    }
    if (Object.keys(filledBy).length > 0) meta.filledBy = filledBy;
  }
  if (typeof m.docName === 'string' && m.docName) meta.docName = m.docName;
  if (typeof m.assistantTurns === 'number' && Number.isFinite(m.assistantTurns)) {
    meta.assistantTurns = m.assistantTurns;
  }
  if (typeof m.costUsd === 'number' && Number.isFinite(m.costUsd)) meta.costUsd = m.costUsd;
  return meta;
}
