// Unit tests for lib/lead.ts — estimated event value from guest-count x
// per-person-budget number questions. Pure functions, no I/O.

import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatedLeadValue, formatUsd } from '../lib/lead';
import type { FormDef } from '../lib/types';

// Mirrors the seeded "Group Event Inquiry" question shape (see lib/seed.ts).
const GROUP_EVENT_FORM: FormDef = {
  id: 'f1',
  title: 'Group Event Inquiry',
  description: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  questions: [
    { id: 'name', label: 'Your name', type: 'short_text', required: true },
    { id: 'email', label: 'Email address', type: 'short_text', required: true },
    { id: 'event_date', label: 'Event date', type: 'date', required: true },
    { id: 'party_size', label: 'Number of guests', type: 'number', required: true },
    { id: 'occasion', label: 'Occasion', type: 'dropdown', required: true, options: ['Birthday', 'Corporate event'] },
    { id: 'budget_pp', label: 'Budget per person (USD)', type: 'number', required: true },
    { id: 'notes', label: 'Anything else?', type: 'long_text', required: false },
  ],
};

test('estimatedLeadValue computes guests x perPerson on the seeded shape', () => {
  // Marcus Lee: 25 guests x $90/pp
  const marcus = estimatedLeadValue(GROUP_EVENT_FORM, { party_size: 25, budget_pp: 90 });
  assert.deepEqual(marcus, { value: 2250, guests: 25, perPerson: 90 });

  // Priya Natarajan: 40 guests x $75/pp
  const priya = estimatedLeadValue(GROUP_EVENT_FORM, { party_size: 40, budget_pp: 75 });
  assert.deepEqual(priya, { value: 3000, guests: 40, perPerson: 75 });
});

test('estimatedLeadValue returns null when either field is missing or zero', () => {
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, { party_size: 25 }), null); // budget missing
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, { budget_pp: 90 }), null); // guests missing
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, { party_size: 0, budget_pp: 90 }), null); // zero guests
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, { party_size: 25, budget_pp: 0 }), null); // zero budget
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, { party_size: null, budget_pp: 90 }), null);
  assert.equal(estimatedLeadValue(GROUP_EVENT_FORM, {}), null);
});

test('estimatedLeadValue returns null on a form with no matching questions', () => {
  const genericForm: FormDef = {
    id: 'f2',
    title: 'Team Offsite Feedback',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [
      { id: 'name', label: 'Name', type: 'short_text', required: false },
      { id: 'rating', label: 'Overall, how was it?', type: 'single_select', required: true, options: ['Amazing', 'Good'] },
    ],
  };
  assert.equal(estimatedLeadValue(genericForm, { name: 'Sam', rating: 'Good' }), null);
});

test('estimatedLeadValue accepts numeric strings defensively', () => {
  const v = estimatedLeadValue(GROUP_EVENT_FORM, { party_size: '25', budget_pp: '$90' });
  assert.deepEqual(v, { value: 2250, guests: 25, perPerson: 90 });
});

test('formatUsd formats whole dollars with thousands separators', () => {
  assert.equal(formatUsd(2700), '$2,700');
  assert.equal(formatUsd(2250), '$2,250');
  assert.equal(formatUsd(3000), '$3,000');
  assert.equal(formatUsd(0), '$0');
  assert.equal(formatUsd(1234.6), '$1,235'); // rounds, no cents
});
