// Unit tests for lib/csv.ts — the pure CSV serialization used by the export
// route (app/api/forms/[id]/export/route.ts). Verifies RFC-4180 quoting, the
// UTF-8 BOM, blank unanswered cells, and multi_select joining.

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCsv, csvField, cellValue, BOM } from '../lib/csv';
import type { FormDef, Question, Submission } from '../lib/types';

const q = (id: string, label: string, type: Question['type'], options?: string[]): Question => ({
  id,
  label,
  type,
  required: false,
  options,
});

const sub = (over: Partial<Submission> & Pick<Submission, 'id' | 'answers'>): Submission => ({
  formId: 'form1',
  source: 'manual',
  createdAt: '2026-07-01T00:00:00.000Z',
  meta: {},
  ...over,
});

// ---------------------------------------------------------------------------
// csvField — RFC 4180 quoting
// ---------------------------------------------------------------------------
test('csvField leaves plain fields unquoted', () => {
  assert.equal(csvField('hello'), 'hello');
  assert.equal(csvField('Open bar; Drink tickets'), 'Open bar; Drink tickets'); // semicolons are safe
});

test('csvField wraps fields with a comma', () => {
  assert.equal(csvField('Alice, Bob'), '"Alice, Bob"');
});

test('csvField doubles inner quotes and wraps', () => {
  assert.equal(csvField('He said "hi"'), '"He said ""hi"""');
});

test('csvField wraps fields containing a newline', () => {
  assert.equal(csvField('line1\nline2'), '"line1\nline2"');
  assert.equal(csvField('a\r\nb'), '"a\r\nb"');
});

// ---------------------------------------------------------------------------
// cellValue — blank unanswered cells (not em-dash), multi_select joining
// ---------------------------------------------------------------------------
test('cellValue renders unanswered as empty string, not an em-dash', () => {
  assert.equal(cellValue(q('n', 'Notes', 'short_text'), undefined), '');
  assert.equal(cellValue(q('n', 'Notes', 'short_text'), null), '');
  assert.equal(cellValue(q('n', 'Notes', 'short_text'), ''), '');
});

test('cellValue joins multi_select with "; "', () => {
  const food = q('food', 'Food', 'multi_select', ['Open bar', 'Drink tickets']);
  assert.equal(cellValue(food, ['Open bar', 'Drink tickets']), 'Open bar; Drink tickets');
});

test('cellValue renders yes_no and number', () => {
  assert.equal(cellValue(q('r', 'Room', 'yes_no'), true), 'Yes');
  assert.equal(cellValue(q('r', 'Room', 'yes_no'), false), 'No');
  assert.equal(cellValue(q('s', 'Size', 'number'), 0), '0');
});

// ---------------------------------------------------------------------------
// buildCsv — full document: BOM, header row, quoting, blanks, joins
// ---------------------------------------------------------------------------
test('buildCsv produces a BOM-prefixed, correctly-quoted document', () => {
  const form: FormDef = {
    id: 'form1',
    title: 'Event',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [
      q('name', 'Name', 'short_text'),
      q('food', 'Food', 'multi_select', ['Open bar', 'Passed appetizers']),
      q('notes', 'Notes', 'long_text'),
    ],
  };
  const submissions: Submission[] = [
    sub({ id: 's1', createdAt: '2026-07-01T00:00:00.000Z', answers: { name: 'Alice, Bob', food: ['Open bar', 'Passed appetizers'] } }),
    sub({ id: 's2', createdAt: '2026-07-02T00:00:00.000Z', source: 'assistant', answers: { name: 'He said "hi"', notes: 'line1\nline2' } }),
  ];

  const csv = buildCsv(form, submissions);

  // UTF-8 BOM prefix.
  assert.ok(csv.startsWith(BOM), 'should start with a BOM');
  assert.equal(BOM, '﻿');

  const lines = csv.split('\r\n');
  // Header row (BOM stripped): question labels after the two fixed columns.
  assert.equal(lines[0].replace(BOM, ''), 'Submitted at,Source,Name,Food,Notes');

  // Row 1: comma in name is quoted; multi_select joined with "; "; unanswered
  // Notes serializes to an EMPTY trailing cell (no em-dash).
  assert.equal(lines[1], '2026-07-01T00:00:00.000Z,manual,"Alice, Bob",Open bar; Passed appetizers,');

  // Row 2 has an embedded LF, so it spans two physical lines. Assert the parts.
  assert.ok(csv.includes('2026-07-02T00:00:00.000Z,assistant,"He said ""hi""",,"line1\nline2"'));

  // Never emit the em-dash placeholder in a CSV.
  assert.ok(!csv.includes('—'), 'CSV must not contain the em-dash placeholder');
  // Document ends with a trailing CRLF.
  assert.ok(csv.endsWith('\r\n'));
});
