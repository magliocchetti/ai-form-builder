// ============================================================================
// Shared form-input validation for the create (POST /api/forms) and edit
// (PATCH /api/forms/[id]) paths. Kept in a co-located non-route module because
// Next.js forbids `route.ts` from exporting anything but HTTP handlers + route
// config — this way both routes call ONE validator, so they can never drift.
//
// Pure (types-only import); the routes map its result onto NextResponse.
// ============================================================================

import type { Question, QuestionType } from '@/lib/types';

const QUESTION_TYPES: readonly QuestionType[] = [
  'short_text', 'long_text', 'number', 'date', 'single_select', 'dropdown', 'multi_select', 'yes_no',
];
const SELECT_TYPES: ReadonlySet<QuestionType> = new Set(['single_select', 'dropdown', 'multi_select']);
const CONTACT_FORMATS: ReadonlySet<string> = new Set(['email', 'phone']);

// Readable question ids ("budget_per_person" beats "q_3f9a") make the
// submissions data much nicer to eyeball and export.
function slugify(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
    .replace(/_+$/, '');
  return slug || 'q';
}

// Accept a real number or a numeric string (the builder sends numbers, but we
// stay defensive), else undefined so the field is simply omitted.
function coerceNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export interface ParsedFormInput {
  title: string;
  description: string;
  questions: Question[];
}

export type ParseResult =
  | { ok: true; value: ParsedFormInput }
  | { ok: false; error: string };

// Validate + normalize a create/edit payload, including the optional per-type
// constraints (format / min / max / futureOnly). A question may carry an `id`
// (edit mode threads the original through so it's preserved across an edit,
// keeping existing submissions mapped); otherwise the id is derived from the
// label. Constraints are only kept for the type they apply to and stripped
// everywhere else, so no consumer ever sees a nonsensical field.
export function parseFormInput(body: unknown): ParseResult {
  const { title, description, questions } = (body ?? {}) as {
    title?: unknown;
    description?: unknown;
    questions?: unknown;
  };

  if (typeof title !== 'string' || !title.trim()) return { ok: false, error: 'Title is required' };
  if (description !== undefined && typeof description !== 'string') {
    return { ok: false, error: 'Description must be a string' };
  }
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 50) {
    return { ok: false, error: 'A form needs between 1 and 50 questions' };
  }

  const usedIds = new Set<string>();
  const parsed: Question[] = [];

  for (const [i, raw] of questions.entries()) {
    const q = (raw ?? {}) as Record<string, unknown>;
    const label = typeof q.label === 'string' ? q.label.trim() : '';
    if (!label) return { ok: false, error: `Question ${i + 1} is missing a label` };

    const type = q.type as QuestionType;
    if (!QUESTION_TYPES.includes(type)) return { ok: false, error: `Question ${i + 1} ("${label}") has an invalid type` };

    let options: string[] | undefined;
    if (SELECT_TYPES.has(type)) {
      options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
      if (options.length < 2) return { ok: false, error: `Question ${i + 1} ("${label}") needs at least 2 options` };
    }

    const help = typeof q.help === 'string' && q.help.trim() ? q.help.trim() : undefined;

    // --- Optional constraints, each scoped to the type it makes sense for -----
    let format: 'email' | 'phone' | undefined;
    if (type === 'short_text' && typeof q.format === 'string' && CONTACT_FORMATS.has(q.format)) {
      format = q.format as 'email' | 'phone';
    }
    let min: number | undefined;
    let max: number | undefined;
    if (type === 'number') {
      min = coerceNumber(q.min);
      max = coerceNumber(q.max);
      if (typeof min === 'number' && typeof max === 'number' && min > max) {
        return { ok: false, error: `Question ${i + 1} ("${label}") has a minimum greater than its maximum` };
      }
    }
    let futureOnly: boolean | undefined;
    if (type === 'date' && q.futureOnly === true) futureOnly = true;

    // Prefer a threaded id (edit mode) so unchanged questions keep their id and
    // existing submissions stay mapped; fall back to a slug of the label.
    const providedId = typeof q.id === 'string' && q.id.trim() ? q.id : '';
    const base = slugify(providedId || label);
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}_${n}`;
    usedIds.add(id);

    parsed.push({
      id,
      label,
      type,
      required: Boolean(q.required),
      ...(options && { options }),
      ...(help && { help }),
      ...(format && { format }),
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
      ...(futureOnly && { futureOnly }),
    });
  }

  return {
    ok: true,
    value: { title: title.trim(), description: (description ?? '').trim(), questions: parsed },
  };
}
