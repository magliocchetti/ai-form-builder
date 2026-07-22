// ============================================================================
// Single source of truth for answer validation & normalization. Used by the
// traditional form UI, the submission API, the AI agent's tools, and the
// offline agent — so a value the model proposes is held to exactly the same
// rules as one typed into the form.
// ============================================================================

import type { Answers, AnswerValue, FormDef, Question } from './types';

export function isAnswered(v: AnswerValue | undefined): v is Exclude<AnswerValue, null> {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true; // numbers (incl. 0) and booleans (incl. false) count as answered
}

const norm = (s: string) => s.trim().toLowerCase();
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Contact-field formats (opt-in via q.format on short_text questions).
// Reasonable, not RFC-exhaustive: one @, a dotted domain, no whitespace.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Lenient phone: only digits and common separators, with at least ~7 digits
// (and an upper bound so absurd values don't sneak through). Deliberately loose
// — international/extension formats vary wildly and we're not the phone police.
const PHONE_CHARS_RE = /^[+\d\s().\-]+$/;
function isValidPhone(s: string): boolean {
  if (!PHONE_CHARS_RE.test(s)) return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

// Words that negate the option immediately following them: "not good" must not
// bind "Good". Kept small and explicit. The offline parser feeds *exact* option
// strings through matchOption (handled by the exact branch below), so this
// negation guard only ever affects free-text values (live agent / API input).
const NEGATORS = new Set(['not', 'no', 'never', 'without', 'non', "isn't", "wasn't", "aren't", "don't", "doesn't"]);

// True iff `needle` occurs in `haystack` as a whole word/phrase at least once
// and that occurrence is NOT immediately preceded by a negation word.
function containsUnnegated(haystack: string, needle: string): boolean {
  const re = new RegExp(`\\b${escapeRegex(needle)}\\b`, 'gi');
  for (const m of haystack.matchAll(re)) {
    const prevWord = haystack.slice(0, m.index).trimEnd().split(/\s+/).pop() ?? '';
    if (!NEGATORS.has(prevWord)) return true;
  }
  return false;
}

// Match a free-text value against a question's options: exact match first, then
// a word-boundary containment check (the option's full text must appear in the
// message as a whole word/phrase, not merely as a substring). This deliberately
// drops the old "option contains the short value" direction — that's what let
// bare "event" bind "Corporate event". The negation guard additionally rejects
// a negated occurrence, so "not good" never binds "Good".
export function matchOption(q: Question, raw: string): string | null {
  const options = q.options ?? [];
  const n = norm(raw);
  if (!n) return null;
  const exact = options.find((o) => norm(o) === n);
  if (exact) return exact;
  const partial = options.find((o) => containsUnnegated(n, norm(o)));
  return partial ?? null;
}

export type ValidationResult =
  | { ok: true; value: AnswerValue }
  | { ok: false; error: string };

// Normalize + validate one answer. `null` always means "clear this answer".
export function validateAnswer(q: Question, value: AnswerValue): ValidationResult {
  if (value === null) return { ok: true, value: null };

  switch (q.type) {
    case 'short_text': {
      const s = String(value).trim();
      if (!s) return { ok: true, value: null };
      // Opt-in contact-field validation; no format -> unchanged (plain trim).
      if (q.format === 'email' && !EMAIL_RE.test(s)) {
        return { ok: false, error: `"${s}" doesn't look like an email address` };
      }
      if (q.format === 'phone' && !isValidPhone(s)) {
        return { ok: false, error: `"${s}" doesn't look like a phone number` };
      }
      return { ok: true, value: s };
    }
    case 'long_text': {
      const s = String(value).trim();
      return s ? { ok: true, value: s } : { ok: true, value: null };
    }
    case 'number': {
      const n = typeof value === 'number' ? value : Number(String(value).replace(/[$,]/g, ''));
      if (!Number.isFinite(n)) return { ok: false, error: `"${value}" is not a number` };
      // Opt-in bounds; enforced only after we know n is a finite number.
      if (typeof q.min === 'number' && n < q.min) return { ok: false, error: `must be at least ${q.min}` };
      if (typeof q.max === 'number' && n > q.max) return { ok: false, error: `must be at most ${q.max}` };
      return { ok: true, value: n };
    }
    case 'date': {
      const s = String(value).trim();
      // Canonical form is YYYY-MM-DD (what <input type="date"> produces).
      // Never round-trip through toISOString(): that converts local midnight
      // to UTC, which can shift the calendar date back a day on servers in
      // positive-UTC-offset timezones. Format from local Y/M/D components instead.
      const isoMatch = /^\d{4}-\d{2}-\d{2}$/.exec(s);
      if (isoMatch) {
        const [y, m, d] = s.split('-').map(Number);
        const check = new Date(y, m - 1, d);
        const valid = check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d;
        if (!valid) return { ok: false, error: `"${s}" is not a date` };
        return { ok: true, value: s };
      }
      const d = new Date(s);
      if (Number.isNaN(d.getTime())) return { ok: false, error: `"${s}" is not a date` };
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return { ok: true, value: `${y}-${mo}-${day}` };
    }
    case 'yes_no': {
      if (typeof value === 'boolean') return { ok: true, value };
      const s = norm(String(value));
      if (['yes', 'y', 'true', '1', 'yep', 'yeah', 'sure'].includes(s)) return { ok: true, value: true };
      if (['no', 'n', 'false', '0', 'nope', 'nah'].includes(s)) return { ok: true, value: false };
      return { ok: false, error: `"${value}" is not yes/no` };
    }
    case 'single_select':
    case 'dropdown': {
      const m = matchOption(q, String(value));
      if (!m) return { ok: false, error: `"${value}" is not one of: ${(q.options ?? []).join(', ')}` };
      return { ok: true, value: m };
    }
    case 'multi_select': {
      // A string value might itself be an option's literal text (e.g. "Wine
      // and beer", "Salt, pepper") — if it EXACTLY equals an option
      // (case-insensitive), keep it whole; otherwise split on separators. Exact
      // (not fuzzy) equality here so a free-text list like "open bar and passed
      // apps" still falls through to splitting instead of greedily matching one.
      const whole = Array.isArray(value) ? null : String(value).trim();
      const wholeIsOption = whole !== null && (q.options ?? []).some((o) => norm(o) === norm(whole));
      const items = Array.isArray(value)
        ? value
        : wholeIsOption ? [whole!] : whole!.split(/,|;| and /i);
      const matched: string[] = [];
      const bad: string[] = [];
      for (const item of items.map(String)) {
        if (!item.trim()) continue;
        const m = matchOption(q, item);
        if (m) { if (!matched.includes(m)) matched.push(m); } else bad.push(item.trim());
      }
      if (bad.length) return { ok: false, error: `"${bad.join('", "')}" not among: ${(q.options ?? []).join(', ')}` };
      return { ok: true, value: matched.length ? matched : null };
    }
  }
}

export function missingRequired(form: FormDef, answers: Answers): Question[] {
  return form.questions.filter((q) => q.required && !isAnswered(answers[q.id]));
}

export function answeredCount(form: FormDef, answers: Answers): number {
  return form.questions.filter((q) => isAnswered(answers[q.id])).length;
}

// Human-readable rendering of a value (chat recaps, submission tables).
export function formatValue(q: Question, v: AnswerValue | undefined): string {
  if (!isAnswered(v)) return '—';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.join(', ');
  if (q.type === 'number') return String(v);
  return String(v);
}
