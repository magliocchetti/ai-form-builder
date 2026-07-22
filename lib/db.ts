// ============================================================================
// Persistence. SQLite (better-sqlite3) when the native module is available —
// the normal case — with a transparent in-memory fallback so the app always
// boots (e.g. if a reviewer's machine can't build native modules). Forms and
// submissions survive restarts via .data/formbuilder.db.
//
// Deliberately a thin repository interface: swapping SQLite for Postgres in
// production means reimplementing ~6 functions, nothing else changes.
// ============================================================================

import { createRequire } from 'module';
import { createHash, randomUUID } from 'crypto';
import type { AiTrace, Answers, FormDef, FormSummary, Question, Submission, SubmissionMeta, SubmissionSource } from './types';
import { seedForms, seedSubmissions } from './seed';

// A persisted digest: the last summary generated for a form, keyed to the
// signature of the submissions it was generated from (see submissionsSignature).
export interface DigestRecord {
  signature: string;
  summary: string;
  model: string;
  costUsd: number;
  createdAt: string; // ISO 8601
}

export interface Repo {
  backend: 'sqlite' | 'memory';
  listForms(): FormSummary[];
  getForm(id: string): FormDef | null;
  // `id` is for internal seeding use only (gives the seed forms stable,
  // readable ids); regular (user-created) forms never pass it and get a
  // random newId() as before.
  createForm(input: { title: string; description: string; questions: Question[]; id?: string }): FormDef;
  // Update a form in place (id + createdAt preserved). null if it doesn't exist.
  updateForm(id: string, input: { title: string; description: string; questions: Question[] }): FormDef | null;
  // Delete a form and cascade: its submissions, its cached digest, its traces.
  // Returns false if the form didn't exist.
  deleteForm(id: string): boolean;
  listSubmissions(formId: string): Submission[];
  createSubmission(input: {
    formId: string;
    answers: Answers;
    source: SubmissionSource;
    meta: SubmissionMeta;
  }): Submission;
  recordTrace(t: Omit<AiTrace, 'id' | 'at'>): AiTrace;
  listTraces(limit?: number): AiTrace[]; // newest first
  getDigest(formId: string): DigestRecord | null;
  saveDigest(formId: string, input: { signature: string; summary: string; model: string; costUsd: number }): void;
}

// A stable fingerprint of a form's submission set. Submissions are append-only,
// so the sorted ids (plus count, to be safe) change iff the set changes — the
// signature lets us skip regenerating a digest whose inputs haven't moved.
export function submissionsSignature(submissions: Submission[]): string {
  const ids = submissions.map((s) => s.id).sort();
  return createHash('sha256').update(`${ids.length}|${ids.join(',')}`).digest('hex');
}

const DEFAULT_TRACE_LIMIT = 100;
const MAX_TRACES_MEMORY = 500;

export const newId = () => randomUUID().slice(0, 8);

// ---------------------------------------------------------------------------
// SQLite implementation
// ---------------------------------------------------------------------------

function trySqlite(): Repo | null {
  try {
    const require_ = createRequire(import.meta.url);
    const Database = require_('better-sqlite3');
    const fs = require_('fs') as typeof import('fs');
    fs.mkdirSync('.data', { recursive: true });
    const db = new Database('.data/formbuilder.db');
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS forms (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        questions_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS submissions (
        id TEXT PRIMARY KEY,
        form_id TEXT NOT NULL REFERENCES forms(id),
        answers_json TEXT NOT NULL,
        source TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_submissions_form ON submissions(form_id);
      CREATE TABLE IF NOT EXISTS traces (
        id TEXT PRIMARY KEY,
        at TEXT NOT NULL,
        kind TEXT NOT NULL,
        model TEXT NOT NULL,
        live INTEGER NOT NULL,
        form_id TEXT,
        input_tokens INTEGER NOT NULL,
        cached_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        duration_ms INTEGER NOT NULL,
        ok INTEGER NOT NULL,
        error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_traces_at ON traces(at);
      CREATE TABLE IF NOT EXISTS digests (
        form_id TEXT PRIMARY KEY,
        signature TEXT NOT NULL,
        summary TEXT NOT NULL,
        model TEXT NOT NULL,
        cost_usd REAL NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const rowToForm = (r: any): FormDef => ({
      id: r.id,
      title: r.title,
      description: r.description,
      questions: JSON.parse(r.questions_json),
      createdAt: r.created_at,
    });
    const rowToSubmission = (r: any): Submission => ({
      id: r.id,
      formId: r.form_id,
      answers: JSON.parse(r.answers_json),
      source: r.source,
      meta: JSON.parse(r.meta_json),
      createdAt: r.created_at,
    });
    const rowToTrace = (r: any): AiTrace => ({
      id: r.id,
      at: r.at,
      kind: r.kind,
      model: r.model,
      live: !!r.live,
      formId: r.form_id ?? undefined,
      inputTokens: r.input_tokens,
      cachedTokens: r.cached_tokens,
      outputTokens: r.output_tokens,
      costUsd: r.cost_usd,
      durationMs: r.duration_ms,
      ok: !!r.ok,
      error: r.error ?? undefined,
    });
    const rowToDigest = (r: any): DigestRecord => ({
      signature: r.signature,
      summary: r.summary,
      model: r.model,
      costUsd: r.cost_usd,
      createdAt: r.created_at,
    });

    const repo: Repo = {
      backend: 'sqlite',
      listForms() {
        return db
          .prepare(
            `SELECT f.*, (SELECT COUNT(*) FROM submissions s WHERE s.form_id = f.id) AS n
             FROM forms f ORDER BY f.created_at DESC`,
          )
          .all()
          .map((r: any) => ({ ...rowToForm(r), submissionCount: r.n as number }));
      },
      getForm(id) {
        const r = db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
        return r ? rowToForm(r) : null;
      },
      createForm({ title, description, questions, id }) {
        const form: FormDef = { id: id ?? newId(), title, description, questions, createdAt: new Date().toISOString() };
        db.prepare('INSERT INTO forms (id, title, description, questions_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
          form.id, form.title, form.description, JSON.stringify(form.questions), form.createdAt,
        );
        return form;
      },
      updateForm(id, { title, description, questions }) {
        const info = db
          .prepare('UPDATE forms SET title = ?, description = ?, questions_json = ? WHERE id = ?')
          .run(title, description, JSON.stringify(questions), id);
        if (info.changes === 0) return null; // no such form
        const r = db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
        return r ? rowToForm(r) : null;
      },
      deleteForm(id) {
        // One transaction: children first, then the form. Success is defined by
        // whether the form row itself existed.
        const tx = db.transaction((formId: string): boolean => {
          const existed = db.prepare('SELECT 1 FROM forms WHERE id = ?').get(formId);
          if (!existed) return false;
          db.prepare('DELETE FROM submissions WHERE form_id = ?').run(formId);
          db.prepare('DELETE FROM traces WHERE form_id = ?').run(formId);
          db.prepare('DELETE FROM digests WHERE form_id = ?').run(formId);
          db.prepare('DELETE FROM forms WHERE id = ?').run(formId);
          return true;
        });
        return tx(id);
      },
      listSubmissions(formId) {
        return db
          .prepare('SELECT * FROM submissions WHERE form_id = ? ORDER BY created_at DESC')
          .all(formId)
          .map(rowToSubmission);
      },
      createSubmission({ formId, answers, source, meta }) {
        const sub: Submission = { id: newId(), formId, answers, source, meta, createdAt: new Date().toISOString() };
        db.prepare(
          'INSERT INTO submissions (id, form_id, answers_json, source, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(sub.id, sub.formId, JSON.stringify(sub.answers), sub.source, JSON.stringify(sub.meta), sub.createdAt);
        return sub;
      },
      recordTrace(t) {
        const trace: AiTrace = { id: newId(), at: new Date().toISOString(), ...t };
        db.prepare(
          `INSERT INTO traces
             (id, at, kind, model, live, form_id, input_tokens, cached_tokens, output_tokens, cost_usd, duration_ms, ok, error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          trace.id, trace.at, trace.kind, trace.model, trace.live ? 1 : 0, trace.formId ?? null,
          trace.inputTokens, trace.cachedTokens, trace.outputTokens, trace.costUsd, trace.durationMs,
          trace.ok ? 1 : 0, trace.error ?? null,
        );
        return trace;
      },
      listTraces(limit = DEFAULT_TRACE_LIMIT) {
        return db.prepare('SELECT * FROM traces ORDER BY at DESC LIMIT ?').all(limit).map(rowToTrace);
      },
      getDigest(formId) {
        const r = db.prepare('SELECT * FROM digests WHERE form_id = ?').get(formId);
        return r ? rowToDigest(r) : null;
      },
      saveDigest(formId, { signature, summary, model, costUsd }) {
        db.prepare(
          `INSERT INTO digests (form_id, signature, summary, model, cost_usd, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(form_id) DO UPDATE SET
             signature = excluded.signature, summary = excluded.summary,
             model = excluded.model, cost_usd = excluded.cost_usd, created_at = excluded.created_at`,
        ).run(formId, signature, summary, model, costUsd, new Date().toISOString());
      },
    };

    // First boot: seed example content so the demo has something to show.
    const count = (db.prepare('SELECT COUNT(*) AS n FROM forms').get() as any).n as number;
    if (count === 0) seed(repo);
    return repo;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// In-memory fallback (same interface; non-persistent, always works)
// ---------------------------------------------------------------------------

function memoryRepo(): Repo {
  const forms = new Map<string, FormDef>();
  const submissions = new Map<string, Submission[]>();
  const digests = new Map<string, DigestRecord>();
  // Ring buffer: newest pushed to the end, capped at MAX_TRACES_MEMORY by
  // dropping from the front — keeps memory bounded for long-running dev sessions.
  const traces: AiTrace[] = [];
  const repo: Repo = {
    backend: 'memory',
    listForms() {
      return [...forms.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((f) => ({ ...f, submissionCount: (submissions.get(f.id) ?? []).length }));
    },
    getForm: (id) => forms.get(id) ?? null,
    createForm({ title, description, questions, id }) {
      const form: FormDef = { id: id ?? newId(), title, description, questions, createdAt: new Date().toISOString() };
      forms.set(form.id, form);
      return form;
    },
    updateForm(id, { title, description, questions }) {
      const existing = forms.get(id);
      if (!existing) return null;
      const updated: FormDef = { ...existing, title, description, questions }; // id + createdAt preserved
      forms.set(id, updated);
      return updated;
    },
    deleteForm(id) {
      if (!forms.has(id)) return false;
      forms.delete(id);
      submissions.delete(id);
      digests.delete(id);
      // Cascade to traces (kept in a flat ring buffer): drop any tied to this form.
      for (let i = traces.length - 1; i >= 0; i--) {
        if (traces[i].formId === id) traces.splice(i, 1);
      }
      return true;
    },
    listSubmissions: (formId) => [...(submissions.get(formId) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    createSubmission({ formId, answers, source, meta }) {
      const sub: Submission = { id: newId(), formId, answers, source, meta, createdAt: new Date().toISOString() };
      submissions.set(formId, [...(submissions.get(formId) ?? []), sub]);
      return sub;
    },
    recordTrace(t) {
      const trace: AiTrace = { id: newId(), at: new Date().toISOString(), ...t };
      traces.push(trace);
      if (traces.length > MAX_TRACES_MEMORY) traces.splice(0, traces.length - MAX_TRACES_MEMORY);
      return trace;
    },
    listTraces(limit = DEFAULT_TRACE_LIMIT) {
      return [...traces].reverse().slice(0, limit);
    },
    getDigest: (formId) => digests.get(formId) ?? null,
    saveDigest(formId, { signature, summary, model, costUsd }) {
      digests.set(formId, { signature, summary, model, costUsd, createdAt: new Date().toISOString() });
    },
  };
  seed(repo);
  return repo;
}

function seed(repo: Repo) {
  for (const f of seedForms) {
    const created = repo.createForm(f);
    for (const s of seedSubmissions.filter((x) => x.seedFormTitle === f.title)) {
      // Remap seed answers (keyed by stable seed question ids) onto the created form.
      repo.createSubmission({ formId: created.id, answers: s.answers, source: s.source, meta: s.meta });
    }
  }
}

// ---------------------------------------------------------------------------
// Singleton (survives Next.js dev hot-reload via globalThis)
// ---------------------------------------------------------------------------

const g = globalThis as unknown as { __formRepo?: Repo };

export function getRepo(): Repo {
  if (!g.__formRepo) g.__formRepo = trySqlite() ?? memoryRepo();
  return g.__formRepo;
}
