// Light sanity checks for the offline agent's pure helpers. The golden evals
// (scripts/eval.ts) exercise agent behavior end-to-end; these only confirm the
// two pure, cheaply-importable functions are wired correctly.

// Deterministic + free: no live model, no persisted traces.
process.env.AFB_NO_TRACE = '1';
delete process.env.ANTHROPIC_API_KEY;

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFormMessage, monthDayToISO } from '../lib/ai/agent';
import { seedForms } from '../lib/seed';
import type { FormDef } from '../lib/types';

const form: FormDef = {
  id: 'eval-form',
  title: seedForms[0].title,
  description: seedForms[0].description,
  questions: seedForms[0].questions,
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('monthDayToISO resolves an explicit year deterministically', () => {
  assert.equal(monthDayToISO(12, 25, 2026), '2026-12-25');
  assert.equal(monthDayToISO(1, 5, 2027), '2027-01-05');
});

test('parseFormMessage extracts multiple facts from one message', () => {
  const answers = parseFormMessage(form, "Birthday for 25 people on 2026-08-14, I'm Sam, sam@x.com, $90 a head");
  assert.equal(answers.name, 'Sam');
  assert.equal(answers.email, 'sam@x.com');
  assert.equal(answers.event_date, '2026-08-14');
  assert.equal(answers.party_size, 25);
  assert.equal(answers.budget_pp, 90);
  assert.equal(answers.occasion, 'Birthday');
});
