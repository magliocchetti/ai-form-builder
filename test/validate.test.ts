// Unit tests for lib/validate.ts — the answer-correctness core shared by the
// traditional form UI, the submission API, the AI agent, and the offline agent.
// Pure functions, no I/O; import the real module directly.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateAnswer,
  isAnswered,
  matchOption,
  missingRequired,
  answeredCount,
  formatValue,
} from '../lib/validate';
import type { FormDef, Question, QuestionType } from '../lib/types';

// --- fixtures ---------------------------------------------------------------
const q = (type: QuestionType, over: Partial<Question> = {}): Question => ({
  id: over.id ?? type,
  label: over.label ?? type,
  type,
  required: over.required ?? false,
  options: over.options,
  help: over.help,
  format: over.format,
  min: over.min,
  max: over.max,
  futureOnly: over.futureOnly,
});

const OCCASION = ['Birthday', 'Corporate event', 'Holiday party', 'Bachelor/Bachelorette', 'Graduation', 'Other'];
const RATING = ['Amazing', 'Good', 'Okay', 'Not great'];
const FOOD = ['Seated dinner', 'Passed appetizers', 'Open bar', 'Drink tickets', 'Wine and beer'];

// A ValidationResult that is ok — narrow + return the value for assertions.
function okValue(r: ReturnType<typeof validateAnswer>) {
  assert.equal(r.ok, true, `expected ok result, got ${JSON.stringify(r)}`);
  return (r as { ok: true; value: unknown }).value;
}
function expectError(r: ReturnType<typeof validateAnswer>) {
  assert.equal(r.ok, false, `expected error result, got ${JSON.stringify(r)}`);
}

// ---------------------------------------------------------------------------
// short_text / long_text
// ---------------------------------------------------------------------------
test('short_text trims and clears empty', () => {
  assert.equal(okValue(validateAnswer(q('short_text'), '  Sam  ')), 'Sam');
  assert.equal(okValue(validateAnswer(q('short_text'), '   ')), null);
  assert.equal(okValue(validateAnswer(q('long_text'), '  hi there ')), 'hi there');
  assert.equal(okValue(validateAnswer(q('long_text'), '')), null);
});

// ---------------------------------------------------------------------------
// number — strips $ and commas, rejects non-numeric, passes 0 through
// ---------------------------------------------------------------------------
test('number strips $ and commas', () => {
  const n = q('number');
  assert.equal(okValue(validateAnswer(n, '$90')), 90);
  assert.equal(okValue(validateAnswer(n, '1,200')), 1200);
  assert.equal(okValue(validateAnswer(n, '$1,250.50')), 1250.5);
  assert.equal(okValue(validateAnswer(n, 42)), 42);
  assert.equal(okValue(validateAnswer(n, 0)), 0); // 0 is a valid number
});

test('number rejects non-numeric', () => {
  const n = q('number');
  expectError(validateAnswer(n, 'abc'));
  expectError(validateAnswer(n, 'ten dollars'));
  expectError(validateAnswer(n, 'N/A'));
});

// ---------------------------------------------------------------------------
// date — canonical YYYY-MM-DD, timezone-safe (no day drift), rejects garbage
// ---------------------------------------------------------------------------
test('date canonicalizes M/D/YYYY to YYYY-MM-DD without drift', () => {
  const d = q('date');
  // The whole point of the local-component formatting: an "8/14/2026"-style
  // value must land on 2026-08-14 regardless of the server's timezone.
  assert.equal(okValue(validateAnswer(d, '8/14/2026')), '2026-08-14');
  assert.equal(okValue(validateAnswer(d, '12/1/2026')), '2026-12-01');
});

test('date passes an already-ISO value through unchanged', () => {
  const d = q('date');
  assert.equal(okValue(validateAnswer(d, '2026-08-14')), '2026-08-14');
  assert.equal(okValue(validateAnswer(d, '2027-01-05')), '2027-01-05');
});

test('date rejects impossible and non-date values', () => {
  const d = q('date');
  expectError(validateAnswer(d, '2026-13-40')); // month 13, day 40
  expectError(validateAnswer(d, '2026-02-30')); // Feb 30 does not exist
  expectError(validateAnswer(d, 'not a date'));
});

// ---------------------------------------------------------------------------
// yes_no — synonyms both ways, boolean passthrough, garbage rejected
// ---------------------------------------------------------------------------
test('yes_no accepts affirmative synonyms', () => {
  const y = q('yes_no');
  for (const v of ['yes', 'y', 'yep', 'true', '1', 'YES', 'Yeah', 'sure']) {
    assert.equal(okValue(validateAnswer(y, v)), true, `"${v}" should be true`);
  }
  assert.equal(okValue(validateAnswer(y, true)), true); // boolean passthrough
});

test('yes_no accepts negative synonyms', () => {
  const y = q('yes_no');
  for (const v of ['no', 'n', 'nope', 'false', '0', 'NO', 'nah']) {
    assert.equal(okValue(validateAnswer(y, v)), false, `"${v}" should be false`);
  }
  assert.equal(okValue(validateAnswer(y, false)), false);
});

test('yes_no rejects garbage', () => {
  const y = q('yes_no');
  expectError(validateAnswer(y, 'maybe'));
  expectError(validateAnswer(y, 'banana'));
});

// ---------------------------------------------------------------------------
// single_select / dropdown — exact + word-boundary; false-positive guards
// ---------------------------------------------------------------------------
test('single_select / dropdown accept exact and word-boundary matches', () => {
  const occ = q('dropdown', { options: OCCASION });
  assert.equal(okValue(validateAnswer(occ, 'birthday')), 'Birthday'); // case-insensitive exact
  assert.equal(okValue(validateAnswer(occ, 'Corporate event')), 'Corporate event');
  const occ2 = q('single_select', { options: OCCASION });
  // Whole phrase appears as words in the message → matches.
  assert.equal(okValue(validateAnswer(occ2, 'we are planning a corporate event')), 'Corporate event');
});

test('matchOption does NOT bind bare "event" to "Corporate event"', () => {
  const occ = q('dropdown', { options: OCCASION });
  assert.equal(matchOption(occ, 'event'), null);
  expectError(validateAnswer(occ, 'event'));
});

test('matchOption does NOT bind "not good" to "Good"', () => {
  const rating = q('single_select', { options: RATING });
  assert.equal(matchOption(rating, 'not good'), null);
  expectError(validateAnswer(rating, 'not good'));
  // sanity: the un-negated word still binds
  assert.equal(matchOption(rating, 'good'), 'Good');
  assert.equal(matchOption(rating, 'it was pretty good'), 'Good');
});

// ---------------------------------------------------------------------------
// multi_select — splitting, whole-value options, dedupe, empty -> null
// ---------------------------------------------------------------------------
test('multi_select splits a comma list into each option', () => {
  const food = q('multi_select', { options: FOOD });
  assert.deepEqual(okValue(validateAnswer(food, 'open bar, passed appetizers')), ['Open bar', 'Passed appetizers']);
  // " and " is also a separator
  assert.deepEqual(okValue(validateAnswer(food, 'open bar and drink tickets')), ['Open bar', 'Drink tickets']);
});

test('multi_select keeps an exact whole-value option that contains a delimiter word', () => {
  const food = q('multi_select', { options: FOOD });
  // "Wine and beer" equals an option exactly → must stay whole, not split on " and ".
  assert.deepEqual(okValue(validateAnswer(food, 'Wine and beer')), ['Wine and beer']);
});

test('multi_select dedupes and treats empty as null', () => {
  const food = q('multi_select', { options: FOOD });
  assert.deepEqual(okValue(validateAnswer(food, ['Open bar', 'Open bar', 'Drink tickets'])), ['Open bar', 'Drink tickets']);
  assert.equal(okValue(validateAnswer(food, '')), null);
  assert.equal(okValue(validateAnswer(food, [])), null);
});

test('multi_select rejects an item that is not an option', () => {
  const food = q('multi_select', { options: FOOD });
  expectError(validateAnswer(food, 'open bar, unicorn rides'));
});

// ---------------------------------------------------------------------------
// isAnswered semantics — 0 and false ARE answered; ''/[]/null are NOT
// ---------------------------------------------------------------------------
test('isAnswered counts 0 and false but not empty', () => {
  assert.equal(isAnswered(0), true);
  assert.equal(isAnswered(false), true);
  assert.equal(isAnswered('x'), true);
  assert.equal(isAnswered(['a']), true);
  assert.equal(isAnswered(''), false);
  assert.equal(isAnswered('   '), false);
  assert.equal(isAnswered([]), false);
  assert.equal(isAnswered(null), false);
  assert.equal(isAnswered(undefined), false);
});

// ---------------------------------------------------------------------------
// missingRequired + answeredCount
// ---------------------------------------------------------------------------
test('missingRequired and answeredCount respect required + isAnswered', () => {
  const form: FormDef = {
    id: 'f',
    title: 'T',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [
      q('short_text', { id: 'name', required: true }),
      q('number', { id: 'size', required: true }),
      q('yes_no', { id: 'room', required: true }),
      q('short_text', { id: 'notes', required: false }),
    ],
  };
  // room=false is answered; size unanswered; notes empty (optional).
  const answers = { name: 'Sam', size: null, room: false, notes: '' };
  const missing = missingRequired(form, answers);
  assert.deepEqual(missing.map((m) => m.id), ['size']);
  assert.equal(answeredCount(form, answers), 2); // name + room(false)
});

// ---------------------------------------------------------------------------
// formatValue — human rendering used by recaps/tables
// ---------------------------------------------------------------------------
test('formatValue renders booleans, arrays, and the unanswered placeholder', () => {
  assert.equal(formatValue(q('yes_no'), true), 'Yes');
  assert.equal(formatValue(q('yes_no'), false), 'No');
  assert.equal(formatValue(q('multi_select', { options: FOOD }), ['Open bar', 'Drink tickets']), 'Open bar, Drink tickets');
  assert.equal(formatValue(q('number'), 0), '0');
  assert.equal(formatValue(q('short_text'), null), '—');
});

// ---------------------------------------------------------------------------
// short_text format:'email' / format:'phone' — opt-in contact validation
// ---------------------------------------------------------------------------
test('short_text format:"email" accepts a valid address and rejects garbage', () => {
  const email = q('short_text', { format: 'email' });
  assert.equal(okValue(validateAnswer(email, 'sam@example.com')), 'sam@example.com');
  expectError(validateAnswer(email, 'hello'));
});

test('short_text format:"phone" accepts a plausible number and rejects letters', () => {
  const phone = q('short_text', { format: 'phone' });
  assert.equal(okValue(validateAnswer(phone, '(212) 555-0134')), '(212) 555-0134');
  assert.equal(okValue(validateAnswer(phone, '+1 212-555-0134')), '+1 212-555-0134');
  expectError(validateAnswer(phone, 'call me maybe'));
});

test('short_text with no format is unaffected (plain trim)', () => {
  const plain = q('short_text');
  assert.equal(okValue(validateAnswer(plain, 'not an email')), 'not an email');
});

// ---------------------------------------------------------------------------
// number min/max — opt-in inclusive bounds
// ---------------------------------------------------------------------------
test('number enforces min/max when set, and accepts values within range', () => {
  const bounded = q('number', { min: 10, max: 100 });
  expectError(validateAnswer(bounded, 5)); // below min
  expectError(validateAnswer(bounded, 200)); // above max
  assert.equal(okValue(validateAnswer(bounded, 10)), 10); // inclusive min
  assert.equal(okValue(validateAnswer(bounded, 100)), 100); // inclusive max
  assert.equal(okValue(validateAnswer(bounded, 42)), 42);
});

test('number with no min/max is unaffected (existing behavior)', () => {
  const plain = q('number');
  assert.equal(okValue(validateAnswer(plain, -50)), -50);
  assert.equal(okValue(validateAnswer(plain, 1000000)), 1000000);
});
