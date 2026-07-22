'use client';

import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import type { FormDef, GeneratedForm, Question, QuestionType } from '@/lib/types';
import { Dropzone } from '@/components/dropzone';

const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: 'short_text', label: 'Short text' },
  { value: 'long_text', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'single_select', label: 'Single choice' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'multi_select', label: 'Multiple choice' },
  { value: 'yes_no', label: 'Yes / No' },
];

const hasOptions = (t: QuestionType) => t === 'single_select' || t === 'dropdown' || t === 'multi_select';

type ContactFormat = 'none' | 'email' | 'phone';

// Local draft shape: options stay as raw textarea text, numeric bounds stay as
// raw strings, until submit.
interface DraftQuestion {
  key: string;       // local-only react key
  id?: string;       // original question id (edit mode) — threaded back so it's preserved
  label: string;
  type: QuestionType;
  required: boolean;
  optionsText: string;
  help: string;
  format: ContactFormat; // short_text contact validation
  minText: string;       // number lower bound (raw)
  maxText: string;       // number upper bound (raw)
  futureOnly: boolean;   // date must be in the future (soft)
}

const blankQuestion = (): DraftQuestion => ({
  key: crypto.randomUUID(),
  label: '',
  type: 'short_text',
  required: false,
  optionsText: '',
  help: '',
  format: 'none',
  minText: '',
  maxText: '',
  futureOnly: false,
});

const draftFromQuestion = (q: Question): DraftQuestion => ({
  key: crypto.randomUUID(),
  id: q.id,
  label: q.label,
  type: q.type,
  required: q.required,
  optionsText: (q.options ?? []).join('\n'),
  help: q.help ?? '',
  format: q.format ?? 'none',
  minText: typeof q.min === 'number' ? String(q.min) : '',
  maxText: typeof q.max === 'number' ? String(q.max) : '',
  futureOnly: q.futureOnly ?? false,
});

const parseOptions = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean);

// Accepted document types for the "build from a document" dropzone — mirrors the
// fill-page assistant-panel dropzone exactly (same allowlist the endpoints use).
const DOC_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv,application/pdf,image/*,text/plain,text/markdown,text/csv';

// Starter prompts for the AI hero — presentational suggestions that pre-fill the
// existing prompt input (no new state, uses the existing setter).
const AI_EXAMPLES: { label: string; prompt: string }[] = [
  {
    label: '🍸 Rooftop birthday',
    prompt:
      'Booking form for a rooftop birthday party for ~20 guests: host contact, preferred date and time, headcount, drink package, dietary needs, budget per person.',
  },
  {
    label: '🎄 Corporate holiday party',
    prompt:
      'Corporate holiday party inquiry: company name, contact email, event date, headcount, seated vs. standing, dietary restrictions, AV needs, total budget.',
  },
  {
    label: '🥂 Bachelorette booking',
    prompt:
      'Bachelorette bottle-service booking: party name, contact, date, group size, table preference, bottle selection, special requests.',
  },
];

// --- Inline icons (presentational, no dependencies) --------------------------
function IconSparkle({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 3l1.7 4.6L18 9l-4.3 1.4L12 15l-1.7-4.6L6 9l4.3-1.4L12 3z" fill="currentColor" />
      <path d="M19 13l.7 1.9L21.5 16l-1.8.6L19 18.5l-.7-1.9L16.5 16l1.8-.6L19 13z" fill="currentColor" opacity="0.85" />
      <path d="M5 14l.6 1.6L7.2 16l-1.6.6L5 18l-.6-1.4L2.8 16l1.6-.4L5 14z" fill="currentColor" opacity="0.7" />
    </svg>
  );
}
function IconWand() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 19l10-10" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M14 5l1 2.4L17.4 8.4 15 9.4 14 12l-1-2.6L10.6 8.4 13 7.4 14 5z" fill="currentColor" />
      <path d="M19.5 13.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4z" fill="currentColor" opacity="0.85" />
    </svg>
  );
}
function IconPlus() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
function IconChevronUp() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M6 15l6-6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconChevronDown() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconTrash() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M4 7h16M9 7V5.5A1.5 1.5 0 0110.5 4h3A1.5 1.5 0 0115 5.5V7m2 0v11.5A1.5 1.5 0 0115.5 20h-7A1.5 1.5 0 017 18.5V7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 11v5M14 11v5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
function IconList() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

// Gradient badge shared by the AI hero + question numbers.
const gradBadge = (size: number): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: size,
  height: size,
  borderRadius: size >= 40 ? 12 : 8,
  flex: '0 0 auto',
  color: '#fff',
  background: 'var(--grad-brand)',
  boxShadow: '0 4px 14px rgba(225,20,105,0.30), 0 1px 3px rgba(122,61,240,0.24)',
});

export interface FormBuilderProps {
  mode: 'create' | 'edit';
  formId?: string;       // required when mode === 'edit'
  initialForm?: FormDef; // pre-fills the editor in edit mode
}

export default function FormBuilder({ mode, formId, initialForm }: FormBuilderProps) {
  const router = useRouter();
  const isEdit = mode === 'edit';

  const [title, setTitle] = useState(initialForm?.title ?? '');
  const [description, setDescription] = useState(initialForm?.description ?? '');
  const [questions, setQuestions] = useState<DraftQuestion[]>(
    initialForm && initialForm.questions.length > 0
      ? initialForm.questions.map(draftFromQuestion)
      : [blankQuestion()],
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const patch = (key: string, changes: Partial<DraftQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, ...changes } : q)));

  const move = (i: number, delta: -1 | 1) =>
    setQuestions((qs) => {
      const j = i + delta;
      if (j < 0 || j >= qs.length) return qs;
      const next = [...qs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const remove = (key: string) => setQuestions((qs) => qs.filter((q) => q.key !== key));

  function validate(): string[] {
    const errs: string[] = [];
    if (!title.trim()) errs.push('Give the form a title.');
    if (questions.length === 0) errs.push('Add at least one question.');
    questions.forEach((q, i) => {
      const name = q.label.trim() ? `"${q.label.trim()}"` : `question ${i + 1}`;
      if (!q.label.trim()) errs.push(`Label ${name}.`);
      if (hasOptions(q.type) && parseOptions(q.optionsText).length < 2) {
        errs.push(`Give ${name} at least 2 options (one per line).`);
      }
      if (q.type === 'number') {
        const lo = q.minText.trim() !== '' ? Number(q.minText) : null;
        const hi = q.maxText.trim() !== '' ? Number(q.maxText) : null;
        if (q.minText.trim() !== '' && !Number.isFinite(lo)) errs.push(`Min for ${name} must be a number.`);
        if (q.maxText.trim() !== '' && !Number.isFinite(hi)) errs.push(`Max for ${name} must be a number.`);
        if (lo !== null && hi !== null && Number.isFinite(lo) && Number.isFinite(hi) && lo > hi) {
          errs.push(`Min can't be greater than max for ${name}.`);
        }
      }
    });
    return errs;
  }

  // Build the API payload from the current draft. Constraints are only included
  // for the type they apply to; the server strips the rest defensively too.
  function toPayload() {
    return {
      title: title.trim(),
      description: description.trim(),
      questions: questions.map((q) => ({
        ...(q.id ? { id: q.id } : {}),
        label: q.label.trim(),
        type: q.type,
        required: q.required,
        options: hasOptions(q.type) ? parseOptions(q.optionsText) : undefined,
        help: q.help.trim() || undefined,
        format: q.type === 'short_text' && q.format !== 'none' ? q.format : undefined,
        min:
          q.type === 'number' && q.minText.trim() !== '' && Number.isFinite(Number(q.minText))
            ? Number(q.minText)
            : undefined,
        max:
          q.type === 'number' && q.maxText.trim() !== '' && Number.isFinite(Number(q.maxText))
            ? Number(q.maxText)
            : undefined,
        futureOnly: q.type === 'date' && q.futureOnly ? true : undefined,
      })),
    };
  }

  async function submit() {
    const errs = validate();
    setErrors(errs);
    if (errs.length > 0) return;

    setSubmitting(true);
    try {
      const url = isEdit ? `/api/forms/${formId}` : '/api/forms';
      const res = await fetch(url, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPayload()),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string })?.error ?? `Could not ${isEdit ? 'save' : 'create'} the form.`);
      }
      const target = isEdit ? `/forms/${formId}` : `/forms/${(data as FormDef).id}`;
      router.push(target);
      router.refresh();
    } catch (e) {
      setErrors([e instanceof Error ? e.message : `Could not ${isEdit ? 'save' : 'create'} the form.`]);
      setSubmitting(false);
    }
  }

  // Pour a generated draft into the editable builder state. Local react keys
  // are assigned here (ids stay server-side until create), exactly the way the
  // description-draft flow always has — so both AI entry points behave the same.
  function applyGeneratedForm(gen: GeneratedForm) {
    setTitle(gen.title);
    setDescription(gen.description);
    setQuestions(
      gen.questions.map((g) => ({
        key: crypto.randomUUID(),
        label: g.label,
        type: g.type,
        required: g.required,
        optionsText: (g.options ?? []).join('\n'),
        help: g.help ?? '',
        format: g.format ?? 'none',
        minText: typeof g.min === 'number' ? String(g.min) : '',
        maxText: typeof g.max === 'number' ? String(g.max) : '',
        futureOnly: g.futureOnly ?? false,
      })),
    );
    setErrors([]);
  }

  async function draftWithAi() {
    if (!aiPrompt.trim() || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch('/api/generate-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: aiPrompt.trim() }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error((data as { error?: string })?.error ?? 'Generation failed.');
      }
      applyGeneratedForm(data as GeneratedForm);
    } catch (e) {
      setAiError(`${e instanceof Error ? e.message : 'Generation failed.'} You can still build the form by hand below.`);
    } finally {
      setAiBusy(false);
    }
  }

  // Build the form from one or more uploaded documents — the create-flow mirror
  // of the fill page's /api/extract. On success it REPLACES the builder with the
  // generated draft; on failure it leaves the builder fully usable by hand.
  async function draftFromDocument(files: File[]) {
    if (aiBusy || files.length === 0) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const fd = new FormData();
      for (const f of files) fd.append('file', f); // repeated "file" field — one or more
      const res = await fetch('/api/generate-form/from-document', { method: 'POST', body: fd });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error((data as { error?: string })?.error ?? 'Generation failed.');
      }
      applyGeneratedForm((data as { form: GeneratedForm }).form);
    } catch (e) {
      setAiError(
        `${e instanceof Error ? e.message : 'Generation failed.'} Offline mode reads text files; PDFs and images need an API key. You can still build the form by hand below.`,
      );
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <>
      <div className="page-head anim-in">
        <div>
          <span
            className="badge badge-assistant"
            style={{ display: 'inline-flex', marginBottom: 10 }}
          >
            <IconSparkle size={12} />
            {isEdit ? 'Edit form' : 'Form builder'}
          </span>
          <h1>{isEdit ? 'Edit form' : 'New form'}</h1>
          <p className="sub">
            {isEdit
              ? 'Update the questions, options, and validation. Changes apply to new submissions right away.'
              : 'Draft it with AI or build it by hand — either way, you can edit everything before creating.'}
          </p>
        </div>
      </div>

      {/* ---- Draft with AI — the hero moment ---------------------------------- */}
      <div
        className="card card-pad anim-in"
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderColor: 'var(--line-strong)',
          background:
            'linear-gradient(135deg, rgba(225,20,105,0.055), rgba(122,61,240,0.06) 55%, rgba(246,185,59,0.05))',
        }}
      >
        {/* gradient accent bar */}
        <span
          aria-hidden
          style={{ position: 'absolute', insetInline: 0, top: 0, height: 3, background: 'var(--grad-brand)' }}
        />
        {/* soft decorative glow, top-right */}
        <span
          aria-hidden
          style={{
            position: 'absolute',
            top: -70,
            right: -60,
            width: 220,
            height: 220,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(122,61,240,0.16), transparent 68%)',
            pointerEvents: 'none',
          }}
        />

        <div className="row" style={{ gap: 13, alignItems: 'center', flexWrap: 'nowrap' }}>
          <span className="floaty" style={gradBadge(42)} aria-hidden>
            <IconSparkle size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>
              {isEdit ? 'Redraft with AI' : 'Draft with AI'}{' '}
              <span className="sparkle" style={{ display: 'inline-block', color: 'var(--gold)', marginLeft: 2 }} aria-hidden>✦</span>
            </h2>
            <p className="field-help" style={{ margin: '2px 0 0' }}>
              {isEdit
                ? 'Describe the event again to regenerate every question (this replaces the fields below).'
                : "Describe the event you're collecting details for — we'll draft the questions in seconds."}
            </p>
          </div>
        </div>

        <textarea
          className="input"
          rows={2}
          placeholder="Describe your form… e.g. “Intake form for wedding catering leads: contact info, date, headcount, dietary needs, budget”"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          disabled={aiBusy}
          style={{ marginTop: 16, background: 'var(--surface)' }}
        />

        {/* Lovely loading state while the model drafts the form. */}
        {aiBusy && (
          <div className="stack anim-in" style={{ gap: 9, marginTop: 14 }} aria-hidden>
            <div className="row" style={{ gap: 8, color: 'var(--brand-ink)', fontWeight: 600, fontSize: 13.5 }}>
              <span className="sparkle" style={{ display: 'inline-flex', color: 'var(--brand)' }}><IconSparkle size={15} /></span>
              Drafting your questions…
            </div>
            {[0, 1, 2].map((n) => (
              <div
                key={n}
                className="skeleton"
                style={{ height: 46, borderRadius: 11, opacity: 1 - n * 0.16 }}
              />
            ))}
          </div>
        )}

        {!aiBusy && (
          <div className="row" style={{ gap: 8, marginTop: 14, alignItems: 'center' }}>
            <span className="faint" style={{ fontWeight: 700, letterSpacing: '0.02em' }}>Need a starting point?</span>
            {AI_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="stat-chip"
                onClick={() => setAiPrompt(ex.prompt)}
                title="Use this example"
                style={{
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  background: 'var(--surface)',
                  transition: 'border-color 140ms ease, color 140ms ease, transform 140ms ease, box-shadow 140ms ease',
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}

        <div className="row" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-primary" onClick={draftWithAi} disabled={aiBusy || !aiPrompt.trim()}>
            {aiBusy ? (
              <>
                Drafting<span className="typing"><span>.</span><span>.</span><span>.</span></span>
              </>
            ) : (
              <>
                <IconWand />
                {isEdit ? 'Redraft with AI' : 'Draft with AI'}
              </>
            )}
          </button>
          {aiError && <span className="field-error" style={{ margin: 0 }}>{aiError}</span>}
        </div>

        {/* Build from a document — same shared dropzone the fill page uses, so the
            drag-n-drop looks and behaves identically across both flows. */}
        <div style={{ marginTop: 14 }}>
          <Dropzone
            onFiles={(files) => void draftFromDocument(files)}
            disabled={aiBusy}
            accept={DOC_ACCEPT}
            label="…or drop a form or document — PDF, image, or text — and I'll build the form from it"
          />
        </div>
      </div>

      {/* ---- Title & description --------------------------------------------- */}
      <div className="card card-pad anim-in">
        <div className="field">
          <label className="field-label" htmlFor="form-title">Title</label>
          <input
            id="form-title"
            className="input"
            placeholder="e.g. Group Event Inquiry"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="field" style={{ marginBottom: 0 }}>
          <label className="field-label" htmlFor="form-desc">Description</label>
          <textarea
            id="form-desc"
            className="input"
            rows={2}
            placeholder="Shown to respondents at the top of the form (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>

      {/* ---- Questions ------------------------------------------------------- */}
      <div className="card card-pad anim-in">
        <div className="spread" style={{ marginBottom: 14 }}>
          <div className="row" style={{ gap: 9 }}>
            <span style={{ ...gradBadge(30), borderRadius: 9 }} aria-hidden>
              <IconList />
            </span>
            <div>
              <h2 style={{ margin: 0 }}>Questions</h2>
              <span className="faint">
                {questions.length} question{questions.length === 1 ? '' : 's'} · drag order with the arrows
              </span>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setQuestions((qs) => [...qs, blankQuestion()])}>
            <IconPlus />
            Add question
          </button>
        </div>

        {questions.length === 0 && (
          <div className="empty" style={{ padding: '34px 20px' }}>
            <div className="big">🎈</div>
            <p className="muted" style={{ margin: 0 }}>No questions yet — add one to get started.</p>
          </div>
        )}

        {questions.map((q, i) => (
          <div className="qrow anim-pop" key={q.key} style={{ position: 'relative', overflow: 'hidden' }}>
            {/* Left accent rail — lights up with the signature gradient when required. */}
            <span
              aria-hidden
              style={{
                position: 'absolute',
                left: 0,
                top: 8,
                bottom: 8,
                width: 3,
                borderRadius: 3,
                background: q.required ? 'var(--grad-brand)' : 'transparent',
                transition: 'background 220ms var(--ease-out)',
              }}
            />
            <div className="qrow-head">
              <span
                title={`Question ${i + 1}`}
                style={{
                  ...gradBadge(26),
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 13,
                }}
                aria-hidden
              >
                {i + 1}
              </span>
              <input
                className="input"
                placeholder={`Question ${i + 1} label`}
                value={q.label}
                onChange={(e) => patch(q.key, { label: e.target.value })}
              />
              <select
                className="input"
                style={{ flex: '0 0 170px', width: 170 }}
                value={q.type}
                onChange={(e) => patch(q.key, { type: e.target.value as QuestionType })}
                aria-label="Question type"
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
              <div className="row" style={{ gap: 6, marginLeft: 'auto', flexWrap: 'nowrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Move up"
                  aria-label="Move question up"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  style={{ padding: 7 }}
                >
                  <IconChevronUp />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="Move down"
                  aria-label="Move question down"
                  onClick={() => move(i, 1)}
                  disabled={i === questions.length - 1}
                  style={{ padding: 7 }}
                >
                  <IconChevronDown />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  title="Remove question"
                  aria-label="Remove question"
                  onClick={() => remove(q.key)}
                  style={{ padding: 7 }}
                >
                  <IconTrash />
                </button>
              </div>
            </div>

            <div
              style={{
                marginTop: 14,
                paddingTop: 14,
                borderTop: '1px dashed var(--line)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {hasOptions(q.type) && (
                <div>
                  <label className="field-label">Options <span className="faint">(one per line, min 2)</span></label>
                  <textarea
                    className="input"
                    rows={3}
                    placeholder={'Option A\nOption B'}
                    value={q.optionsText}
                    onChange={(e) => patch(q.key, { optionsText: e.target.value })}
                  />
                </div>
              )}

              {/* Per-type constraints: contact format / numeric bounds / future date. */}
              {q.type === 'short_text' && (
                <div>
                  <label className="field-label">Format <span className="faint">(validation)</span></label>
                  <select
                    className="input"
                    style={{ width: 'auto', minWidth: 200 }}
                    value={q.format}
                    onChange={(e) => patch(q.key, { format: e.target.value as ContactFormat })}
                    aria-label="Contact format"
                  >
                    <option value="none">No special format</option>
                    <option value="email">Email address</option>
                    <option value="phone">Phone number</option>
                  </select>
                </div>
              )}

              {q.type === 'number' && (
                <div className="row" style={{ gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                  <div style={{ flex: '0 1 170px', minWidth: 130 }}>
                    <label className="field-label">Minimum <span className="faint">(optional)</span></label>
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      placeholder="No minimum"
                      value={q.minText}
                      onChange={(e) => patch(q.key, { minText: e.target.value })}
                    />
                  </div>
                  <div style={{ flex: '0 1 170px', minWidth: 130 }}>
                    <label className="field-label">Maximum <span className="faint">(optional)</span></label>
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      placeholder="No maximum"
                      value={q.maxText}
                      onChange={(e) => patch(q.key, { maxText: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {q.type === 'date' && (
                <label
                  className="choice-row"
                  style={{
                    alignSelf: 'flex-start',
                    padding: '0 14px',
                    border: `1px solid ${q.futureOnly ? 'var(--brand)' : 'var(--line-strong)'}`,
                    borderRadius: 'var(--r-control)',
                    background: q.futureOnly ? 'var(--brand-soft)' : 'var(--surface)',
                    color: q.futureOnly ? 'var(--brand-ink)' : 'var(--ink)',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    transition: 'background 140ms ease, border-color 140ms ease, color 140ms ease',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={q.futureOnly}
                    onChange={(e) => patch(q.key, { futureOnly: e.target.checked })}
                  />
                  Must be a future date
                </label>
              )}

              <div className="row" style={{ alignItems: 'stretch' }}>
                <input
                  className="input"
                  style={{ flex: '1 1 240px', width: 'auto' }}
                  placeholder="Help text (optional)"
                  value={q.help}
                  onChange={(e) => patch(q.key, { help: e.target.value })}
                />
                <label
                  className="choice-row"
                  style={{
                    padding: '0 14px',
                    border: `1px solid ${q.required ? 'var(--brand)' : 'var(--line-strong)'}`,
                    borderRadius: 'var(--r-control)',
                    background: q.required ? 'var(--brand-soft)' : 'var(--surface)',
                    color: q.required ? 'var(--brand-ink)' : 'var(--ink)',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    transition: 'background 140ms ease, border-color 140ms ease, color 140ms ease',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={q.required}
                    onChange={(e) => patch(q.key, { required: e.target.checked })}
                  />
                  Required
                </label>
              </div>
            </div>
          </div>
        ))}
      </div>

      {errors.length > 0 && (
        <div
          className="card card-pad anim-in"
          style={{ borderColor: 'var(--red)', background: 'var(--red-soft)' }}
        >
          <div className="row" style={{ gap: 8, marginBottom: 6, color: 'var(--red)', fontWeight: 700 }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
              <path d="M12 7v6M12 16.5h.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            Please fix {errors.length} thing{errors.length === 1 ? '' : 's'}
          </div>
          {errors.map((e) => (
            <p key={e} className="field-error" style={{ margin: 0 }}>{e}</p>
          ))}
        </div>
      )}

      <div className="spread" style={{ marginTop: 18, flexWrap: 'wrap', gap: 12 }}>
        <button type="button" className="btn btn-primary btn-lg" onClick={submit} disabled={submitting}>
          {submitting ? (
            <>
              {isEdit ? 'Saving' : 'Creating'}<span className="typing"><span>.</span><span>.</span><span>.</span></span>
            </>
          ) : (
            <>
              <IconSparkle size={17} />
              {isEdit ? 'Save changes' : 'Create form'}
            </>
          )}
        </button>
        <span className="faint" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
            <path d="M9 12.5l2 2 4-4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
          </svg>
          {questions.length} question{questions.length === 1 ? '' : 's'} ·{' '}
          {isEdit ? 'changes take effect immediately' : 'you can edit everything after creating'}
        </span>
      </div>
    </>
  );
}
