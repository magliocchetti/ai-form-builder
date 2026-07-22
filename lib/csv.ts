// ============================================================================
// CSV serialization for submission exports. Pure, dependency-free functions so
// the RFC-4180 quoting / BOM / blank-cell rules can be unit-tested directly.
// Consumed by app/api/forms/[id]/export/route.ts. Behavior is intentionally
// identical to the previous inline implementation.
// ============================================================================

import type { AnswerValue, FormDef, Question, Submission } from './types';
import { formatValue, isAnswered } from './validate';

// RFC 4180: quote any field containing a comma, quote, or newline; double up
// embedded quotes.
export function csvField(raw: string): string {
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
}

// multi_select gets '; ' (formatValue's default ', ' would be ambiguous next
// to comma-delimited CSV columns); everything else uses the shared formatter.
// Unanswered cells are blank, not formatValue's '—' placeholder — a CSV is
// meant for spreadsheet consumption, where an em-dash reads as data.
export function cellValue(q: Question, v: AnswerValue | undefined): string {
  if (!isAnswered(v)) return '';
  if (q.type === 'multi_select' && Array.isArray(v)) return v.join('; ');
  return formatValue(q, v);
}

// UTF-8 BOM so Excel on Windows detects the encoding and renders apostrophes/
// dashes correctly instead of mangling them as Latin-1.
export const BOM = '﻿';

export function buildCsv(form: FormDef, submissions: Submission[]): string {
  const header = ['Submitted at', 'Source', ...form.questions.map((q) => q.label)];
  const rows = submissions.map((s) => [
    s.createdAt,
    s.source,
    ...form.questions.map((q) => cellValue(q, s.answers[q.id])),
  ]);
  return BOM + [header, ...rows].map((row) => row.map(csvField).join(',')).join('\r\n') + '\r\n';
}
