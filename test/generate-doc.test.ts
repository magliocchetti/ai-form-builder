// Deterministic OFFLINE tests for document-driven form generation + extraction
// merging. Forced offline (no API key, no persisted traces) so these run free
// and never touch the network. Live paths are covered by scripts/eval.ts +
// manual verification, not here.

process.env.AFB_NO_TRACE = '1';
delete process.env.ANTHROPIC_API_KEY;

import test from 'node:test';
import assert from 'node:assert/strict';
import { generateFormFromDocument, type GenDocFile } from '../lib/ai/generate';
import { extractFromDocument, type DocFile } from '../lib/ai/extract';
import type { FormDef } from '../lib/types';

test('generateFormFromDocument (offline) returns a well-formed GeneratedForm from multiple text files', async () => {
  const files: GenDocFile[] = [
    { name: 'brief-a.txt', mediaType: 'text/plain', bytes: Buffer.from('We need a form to collect volunteer sign-ups.') },
    { name: 'brief-b.txt', mediaType: 'text/plain', bytes: Buffer.from('Also ask for shirt size and availability.') },
  ];

  const { form, usage } = await generateFormFromDocument(files);

  assert.equal(typeof form.title, 'string');
  assert.ok(form.title.trim().length > 0);
  assert.ok(Array.isArray(form.questions));
  assert.ok(form.questions.length >= 1 && form.questions.length <= 12);
  for (const q of form.questions) {
    assert.equal(typeof q.label, 'string');
    assert.ok(q.label.trim().length > 0);
    assert.equal(typeof q.type, 'string');
    assert.equal(typeof q.required, 'boolean');
  }
  assert.equal(usage.live, false);
});

test('generateFormFromDocument (offline) never throws on a single small text file', async () => {
  const files: GenDocFile[] = [{ name: 'solo.txt', mediaType: 'text/plain', bytes: Buffer.from('name, email, date needed.') }];
  const { form, usage } = await generateFormFromDocument(files);
  assert.ok(form.questions.length >= 1);
  assert.equal(usage.live, false);
});

test('extractFromDocument (offline) merges answers found across two text documents', async () => {
  const form: FormDef = {
    id: 'merge-form',
    title: 'Merge test',
    description: '',
    questions: [
      { id: 'name', label: 'Name', type: 'short_text', required: true },
      { id: 'email', label: 'Email', type: 'short_text', required: true },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const files: DocFile[] = [
    { name: 'doc1.txt', mediaType: 'text/plain', bytes: Buffer.from("I'm Sam") },
    { name: 'doc2.txt', mediaType: 'text/plain', bytes: Buffer.from('sam@x.com') },
  ];

  const result = await extractFromDocument(form, {}, files);
  assert.equal(result.usage.live, false);
  assert.ok(typeof result.note === 'string' && result.note.length > 0);
  assert.ok(Array.isArray(result.missingRequired));
  // Each doc contributes a different field — confirms the two are actually merged.
  assert.equal(result.proposed.name?.value, 'Sam');
  assert.equal(result.proposed.email?.value, 'sam@x.com');
  assert.equal(result.missingRequired.length, 0);
});
