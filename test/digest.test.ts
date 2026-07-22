// Unit tests for the digest caching signature (lib/db.submissionsSignature) and
// the offline digest computation (lib/ai/digest.digestSubmissions). Both run
// without a network or a live model.

// Force the deterministic path and keep the offline digest from booting a repo
// to persist a trace. Set BEFORE importing the modules under test — traced()
// reads AFB_NO_TRACE at call time, and digestSubmissions reads the API key via
// isLive() at call time, so this is belt-and-suspenders but explicit.
process.env.AFB_NO_TRACE = '1';
delete process.env.ANTHROPIC_API_KEY;

import test from 'node:test';
import assert from 'node:assert/strict';
import { submissionsSignature } from '../lib/db';
import { digestSubmissions } from '../lib/ai/digest';
import type { FormDef, Submission } from '../lib/types';

const sub = (id: string, answers: Submission['answers'] = {}): Submission => ({
  id,
  formId: 'form1',
  answers,
  source: 'manual',
  createdAt: '2026-07-01T00:00:00.000Z',
  meta: {},
});

// ---------------------------------------------------------------------------
// submissionsSignature — stable, order-independent, changes when the set grows
// ---------------------------------------------------------------------------
test('submissionsSignature is identical for identical submission sets', () => {
  const a = [sub('aaa'), sub('bbb'), sub('ccc')];
  const b = [sub('aaa'), sub('bbb'), sub('ccc')];
  assert.equal(submissionsSignature(a), submissionsSignature(b));
});

test('submissionsSignature is order-independent', () => {
  const forward = [sub('aaa'), sub('bbb'), sub('ccc')];
  const shuffled = [sub('ccc'), sub('aaa'), sub('bbb')];
  assert.equal(submissionsSignature(forward), submissionsSignature(shuffled));
});

test('submissionsSignature changes when a submission is added', () => {
  const before = [sub('aaa'), sub('bbb')];
  const after = [sub('aaa'), sub('bbb'), sub('ccc')];
  assert.notEqual(submissionsSignature(before), submissionsSignature(after));
});

test('submissionsSignature of the empty set is a stable non-empty hash', () => {
  assert.equal(submissionsSignature([]), submissionsSignature([]));
  assert.match(submissionsSignature([]), /^[0-9a-f]{64}$/); // sha256 hex
});

// ---------------------------------------------------------------------------
// offline digest — deterministic stats, $0, offline usage
// ---------------------------------------------------------------------------
test('digestSubmissions (offline) computes deterministic stats at zero cost', async () => {
  const form: FormDef = {
    id: 'form1',
    title: 'Group Event Inquiry',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    questions: [
      { id: 'party_size', label: 'Number of guests', type: 'number', required: true },
      { id: 'private_room', label: 'Private room?', type: 'yes_no', required: false },
      { id: 'occasion', label: 'Occasion', type: 'dropdown', required: true, options: ['Birthday', 'Corporate event'] },
    ],
  };
  const submissions: Submission[] = [
    sub('s1', { party_size: 10, private_room: true, occasion: 'Birthday' }),
    sub('s2', { party_size: 20, private_room: true, occasion: 'Corporate event' }),
    sub('s3', { party_size: 30, private_room: false, occasion: 'Birthday' }),
  ];

  const { summary, usage } = await digestSubmissions(form, submissions);

  // Offline usage: free, not live, offline-rules model.
  assert.equal(usage.costUsd, 0);
  assert.equal(usage.live, false);
  assert.equal(usage.model, 'offline-rules');

  // Deterministic computed stats appear in the brief.
  assert.match(summary, /3 submissions/);
  assert.match(summary, /min 10, median 20, max 30/); // number question
  assert.match(summary, /2 of 3 yes/); // yes_no question
  assert.match(summary, /Birthday \(2\)/); // most-common option first
});
