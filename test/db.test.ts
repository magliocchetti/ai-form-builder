// Unit tests for lib/db.ts updateForm/deleteForm (works against whichever
// backend is active — sqlite or memory — since both implement the same Repo
// interface with identical semantics). Uses throwaway forms created and torn
// down within each test so nothing leaks into the persisted dataset.

import test from 'node:test';
import assert from 'node:assert/strict';
import { getRepo } from '../lib/db';
import type { Question } from '../lib/types';

const QUESTIONS: Question[] = [{ id: 'q1', label: 'Q1', type: 'short_text', required: false }];

test('updateForm changes fields but preserves id and createdAt', () => {
  const repo = getRepo();
  const created = repo.createForm({ title: 'Original Title', description: 'orig desc', questions: QUESTIONS });
  try {
    const newQuestions: Question[] = [
      { id: 'q1', label: 'Q1 relabeled', type: 'short_text', required: true },
      { id: 'q2', label: 'Q2', type: 'number', required: false },
    ];
    const updated = repo.updateForm(created.id, { title: 'New Title', description: 'new desc', questions: newQuestions });
    assert.ok(updated);
    assert.equal(updated!.id, created.id); // preserved
    assert.equal(updated!.createdAt, created.createdAt); // preserved
    assert.equal(updated!.title, 'New Title');
    assert.equal(updated!.description, 'new desc');
    assert.deepEqual(updated!.questions, newQuestions);

    // Re-fetch confirms the persisted state, not just the returned object.
    const refetched = repo.getForm(created.id);
    assert.deepEqual(refetched, updated);
  } finally {
    repo.deleteForm(created.id);
  }
});

test('updateForm returns null for a form that does not exist', () => {
  const repo = getRepo();
  const result = repo.updateForm('no-such-id', { title: 'X', description: '', questions: [] });
  assert.equal(result, null);
});

test('deleteForm removes the form and its submissions; returns false when absent', () => {
  const repo = getRepo();
  const created = repo.createForm({ title: 'Temp Form', description: '', questions: QUESTIONS });
  repo.createSubmission({ formId: created.id, answers: { q1: 'hi' }, source: 'manual', meta: {} });
  repo.createSubmission({ formId: created.id, answers: { q1: 'bye' }, source: 'manual', meta: {} });
  assert.equal(repo.listSubmissions(created.id).length, 2);

  const deleted = repo.deleteForm(created.id);
  assert.equal(deleted, true);
  assert.equal(repo.getForm(created.id), null);
  assert.deepEqual(repo.listSubmissions(created.id), []);

  // Deleting again (already gone) reports false, not an error.
  assert.equal(repo.deleteForm(created.id), false);
});
