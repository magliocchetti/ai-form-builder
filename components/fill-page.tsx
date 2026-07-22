'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type {
  AnswerSource,
  Answers,
  AnswerValue,
  FilledBy,
  FormDef,
  Submission,
  SubmissionMeta,
} from '@/lib/types';
import { answeredCount, formatValue, isAnswered, missingRequired } from '@/lib/validate';
import { estimatedLeadValue, formatUsd } from '@/lib/lead';
import { FormPanel } from '@/components/form-panel';
import { AssistantPanel } from '@/components/assistant-panel';

const FLASH_MS = 1600;

// Today's date as an ISO calendar day (UTC-based so it matches the date input's
// stored value format and stays hydration-stable). Used for the soft past-date
// warning on future-only event dates.
function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

interface MetaTotals {
  assistantTurns: number;
  costUsd: number;
  docName?: string;
}

const EMPTY_META: MetaTotals = { assistantTurns: 0, costUsd: 0 };

export function FillPage({ form }: { form: FormDef }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [filledBy, setFilledBy] = useState<FilledBy>({});
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const [meta, setMeta] = useState<MetaTotals>(EMPTY_META);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<Submission | null>(null);
  const [reviewHighlight, setReviewHighlight] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);

  const submitted = result !== null;

  // Single entry point for all answer changes — manual, assistant, or document.
  // A null value clears both the answer and its provenance.
  const applyPatch = useCallback((patch: Answers, source: AnswerSource) => {
    setAnswers((prev) => {
      const next = { ...prev };
      for (const [qid, v] of Object.entries(patch)) {
        if (v === null) delete next[qid];
        else next[qid] = v;
      }
      return next;
    });
    setFilledBy((prev) => {
      const next = { ...prev };
      for (const [qid, v] of Object.entries(patch)) {
        if (v === null) delete next[qid];
        else next[qid] = source;
      }
      return next;
    });
    if (source !== 'manual') {
      const ids = Object.keys(patch);
      setFlashIds((prev) => new Set([...prev, ...ids]));
      setTimeout(() => {
        setFlashIds((prev) => {
          const next = new Set(prev);
          for (const id of ids) next.delete(id);
          return next;
        });
      }, FLASH_MS);
    }
  }, []);

  const handleManualChange = useCallback(
    (qid: string, value: AnswerValue) => applyPatch({ [qid]: value }, 'manual'),
    [applyPatch],
  );

  const handleProposeSubmit = useCallback(() => {
    setReviewHighlight(true);
    reviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setReviewHighlight(false), 2200);
  }, []);

  const handleMeta = useCallback((delta: { assistantTurns?: number; costUsd?: number; docName?: string }) => {
    setMeta((prev) => ({
      assistantTurns: prev.assistantTurns + (delta.assistantTurns ?? 0),
      costUsd: prev.costUsd + (delta.costUsd ?? 0),
      docName: delta.docName ?? prev.docName,
    }));
  }, []);

  async function handleSubmit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const submissionMeta: SubmissionMeta = { filledBy };
      if (meta.assistantTurns > 0) submissionMeta.assistantTurns = meta.assistantTurns;
      if (meta.docName) submissionMeta.docName = meta.docName;
      if (meta.assistantTurns > 0 || meta.costUsd > 0 || meta.docName) {
        submissionMeta.costUsd = Number(meta.costUsd.toFixed(4));
      }
      const res = await fetch(`/api/forms/${form.id}/submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers, meta: submissionMeta }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Submission failed (HTTP ${res.status})`);
      }
      setResult((await res.json()) as Submission);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  function resetAll() {
    setAnswers({});
    setFilledBy({});
    setFlashIds(new Set());
    setMeta(EMPTY_META);
    setResult(null);
    setSubmitError(null);
    setReviewHighlight(false);
  }

  const missing = missingRequired(form, answers);
  const answered = answeredCount(form, answers);
  const total = form.questions.length;
  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;

  return (
    <div className="fill-layout">
      <div className="stack">
        <div className="card card-pad anim-in" style={{ position: 'relative', overflow: 'hidden' }}>
          <span
            aria-hidden
            style={{
              position: 'absolute',
              top: -90,
              right: -70,
              width: 240,
              height: 240,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 50% 50%, rgba(225,20,105,0.10), rgba(122,61,240,0.07) 45%, transparent 70%)',
              pointerEvents: 'none',
            }}
          />
          <div style={{ position: 'relative', zIndex: 1 }}>
            <span className="badge badge-assistant" style={{ marginBottom: 12 }}>
              <IconSpark /> Fill out
            </span>
            <h1>{form.title}</h1>
            {form.description && <p className="muted" style={{ maxWidth: '60ch' }}>{form.description}</p>}

            <div className="row" aria-hidden style={{ gap: 10, marginTop: 14, color: 'var(--ink-soft)', fontSize: 12.5, fontWeight: 600 }}>
              <span className="row" style={{ gap: 6 }}><IconType /> By hand</span>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--line-strong)' }} />
              <span className="row" style={{ gap: 6 }}><IconChat /> By chat</span>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--line-strong)' }} />
              <span className="row" style={{ gap: 6 }}><IconDocLg /> By document</span>
            </div>

            <div style={{ marginTop: 18 }}>
            <div className="spread" style={{ alignItems: 'flex-end', marginBottom: 9 }}>
              <div className="row" style={{ gap: 10, alignItems: 'baseline' }}>
                <span
                  className="grad-text"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: 30,
                    letterSpacing: '-0.02em',
                    lineHeight: 1,
                  }}
                >
                  {pct}%
                </span>
                <span className="faint">{answered} of {total} answered</span>
              </div>
              {missing.length > 0 ? (
                <span className="badge badge-required">
                  <span
                    className="sparkle"
                    aria-hidden
                    style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }}
                  />
                  {missing.length} required left
                </span>
              ) : (
                <span className="badge badge-live">
                  <IconCheck />
                  all required in
                </span>
              )}
            </div>
              <div className="progress-wrap" style={{ height: 10 }}>
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
        </div>

        <div className="card card-pad anim-in" style={{ animationDelay: '80ms' }}>
          {/* Native fieldset disabling locks every control after submission. */}
          <fieldset disabled={submitted} style={{ border: 0, margin: 0, padding: 0, minInlineSize: 0 }}>
            <FormPanel
              form={form}
              answers={answers}
              filledBy={filledBy}
              flashIds={flashIds}
              onChange={handleManualChange}
            />
          </fieldset>
        </div>

        <div ref={reviewRef}>
          {submitted && result ? (
            <SuccessCard formId={form.id} form={form} submission={result} onReset={resetAll} />
          ) : (
            <ReviewCard
              form={form}
              answers={answers}
              filledBy={filledBy}
              highlight={reviewHighlight}
              submitting={submitting}
              error={submitError}
              onSubmit={handleSubmit}
            />
          )}
        </div>
      </div>

      <div className="fill-aside">
        <AssistantPanel
          form={form}
          answers={answers}
          filledBy={filledBy}
          onPatch={applyPatch}
          onProposeSubmit={handleProposeSubmit}
          submitted={submitted}
          onMeta={handleMeta}
        />
      </div>
    </div>
  );
}

function ReviewCard({
  form,
  answers,
  filledBy,
  highlight,
  submitting,
  error,
  onSubmit,
}: {
  form: FormDef;
  answers: Answers;
  filledBy: FilledBy;
  highlight: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
}) {
  const missing = missingRequired(form, answers);
  const ready = missing.length === 0;
  const lead = estimatedLeadValue(form, answers);
  const today = todayISO();
  return (
    <div
      className="card card-pad anim-in"
      style={{
        animationDelay: '140ms',
        transition: 'box-shadow 0.3s, border-color 0.3s, transform 0.3s',
        ...(highlight
          ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft), var(--shadow-lg)', transform: 'translateY(-2px)' }
          : {}),
      }}
    >
      <div className="spread" style={{ gap: 12, flexWrap: 'wrap' }}>
        <h2 className="row" style={{ gap: 9, margin: 0 }}>
          <span
            aria-hidden
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 28,
              height: 28,
              borderRadius: 9,
              background: 'var(--brand-soft)',
              color: 'var(--brand-ink)',
            }}
          >
            <IconClipboard />
          </span>
          Review &amp; submit
        </h2>
        {lead && (
          <span className="lead-chip" title={`${lead.guests} guests × ${formatUsd(lead.perPerson)} per person`}>
            <IconSpark />
            Est. event value <b>{formatUsd(lead.value)}</b>
          </span>
        )}
      </div>
      {form.questions.map((q) => {
        const value = answers[q.id];
        const src = filledBy[q.id];
        const hasValue = isAnswered(value);
        const pastDate =
          q.type === 'date' && q.futureOnly && typeof value === 'string' && value !== '' && value < today;
        return (
          <div className="review-row" key={q.id}>
            <span>
              {q.label}
              {q.required && !hasValue && (
                <span className="badge badge-required" style={{ marginLeft: 8 }}>required</span>
              )}
            </span>
            <span className={hasValue ? undefined : 'faint'} style={{ textAlign: 'right' }}>
              {hasValue && src && (
                <span className={`badge badge-${src}`} style={{ marginRight: 8 }}>{src}</span>
              )}
              {formatValue(q, value)}
              {pastDate && (
                <span
                  style={{ color: 'var(--amber)', fontWeight: 500, marginLeft: 6, whiteSpace: 'nowrap' }}
                >
                  · that date has already passed
                </span>
              )}
            </span>
          </div>
        );
      })}
      {error && (
        <p className="field-error row" style={{ marginTop: 10, gap: 6 }}>
          <IconAlert />
          {error}
        </p>
      )}
      <div className="spread" style={{ marginTop: 16 }}>
        <span className="faint" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {ready ? (
            <>
              <span style={{ color: 'var(--green)', display: 'inline-flex' }}><IconCheck /></span>
              All required questions answered.
            </>
          ) : (
            `Missing required: ${missing.map((q) => q.label).join(', ')}`
          )}
        </span>
        <button
          className="btn btn-primary btn-lg"
          disabled={missing.length > 0 || submitting}
          onClick={onSubmit}
        >
          {submitting ? (
            'Submitting…'
          ) : (
            <>
              Submit
              <IconSend />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function SuccessCard({
  formId,
  form,
  submission,
  onReset,
}: {
  formId: string;
  form: FormDef;
  submission: Submission;
  onReset: () => void;
}) {
  const lead = estimatedLeadValue(form, submission.answers);
  return (
    <div className="card card-pad anim-pop" style={{ position: 'relative', overflow: 'hidden' }}>
      <Confetti />
      <span
        aria-hidden
        style={{
          position: 'absolute',
          top: -70,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 320,
          height: 200,
          borderRadius: '50%',
          background: 'radial-gradient(circle at 50% 40%, rgba(225,20,105,0.12), rgba(122,61,240,0.08) 45%, transparent 72%)',
          pointerEvents: 'none',
        }}
      />
      <div style={{ position: 'relative', zIndex: 2, textAlign: 'center', padding: '6px 0 2px' }}>
        <span
          className="floaty"
          aria-hidden
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 56,
            height: 56,
            borderRadius: '50%',
            color: '#fff',
            background: 'var(--grad-brand)',
            backgroundSize: '200% 200%',
            boxShadow: 'var(--shadow-brand)',
            marginBottom: 6,
          }}
        >
          <span style={{ transform: 'scale(1.5)', display: 'inline-flex' }}>
            <IconCheck />
          </span>
        </span>
        <h2 className="grad-text" style={{ fontSize: 26, marginTop: 4 }}>You&apos;re on the list! 🎉</h2>
        <p className="muted" style={{ margin: '0 auto', maxWidth: '46ch' }}>
          Response{' '}
          <span className="mono" style={{ fontSize: 12 }}>{submission.id}</span>{' '}
          recorded with source{' '}
          <span className={`badge badge-${submission.source}`}>{submission.source}</span>.
          The venue has everything it needs.
        </p>
        {lead && (
          <div className="row" style={{ marginTop: 16, justifyContent: 'center' }}>
            <span className="lead-chip lead-chip-lg" title={`${lead.guests} guests × ${formatUsd(lead.perPerson)} per person`}>
              <IconSpark />
              Est. event value <b>{formatUsd(lead.value)}</b>
            </span>
          </div>
        )}
        <div className="row" style={{ marginTop: 18, justifyContent: 'center' }}>
          <Link href={`/forms/${formId}`} className="btn btn-primary">
            View submissions
            <IconArrowRight />
          </Link>
          <button className="btn" onClick={onReset}>
            <IconRefresh />
            Fill again
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confetti — a small, self-contained celebratory burst that plays once when a
// submission succeeds. Pure CSS particles driven by an inline keyframe; the
// whole thing is skipped when the visitor prefers reduced motion, and it
// auto-cleans after the fall so it never lingers as a fixed overlay.
// ---------------------------------------------------------------------------
const CONFETTI_COLORS = ['var(--brand)', 'var(--brand-2)', 'var(--brand-3)', 'var(--gold)', '#ffffff'];

function Confetti() {
  const [on, setOn] = useState(false);

  const pieces = useMemo(
    () =>
      Array.from({ length: 84 }, (_, i) => {
        const r = (n: number) => Math.random() * n;
        return {
          key: i,
          left: r(100),
          w: 6 + r(7),
          h: 9 + r(9),
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          delay: r(0.5),
          dur: 2.6 + r(1.9),
          dx: -70 + r(140),
          rot: 200 + r(700),
          round: i % 4 === 0,
        };
      }),
    [],
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return; // honour reduced motion — no burst
    }
    setOn(true);
    const t = setTimeout(() => setOn(false), 5200);
    return () => clearTimeout(t);
  }, []);

  if (!on || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-hidden
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      <style>{`@keyframes ppConfetti {
        0%   { transform: translate3d(0, -8vh, 0) rotate(0deg); opacity: 0; }
        8%   { opacity: 1; }
        100% { transform: translate3d(var(--pp-dx, 0), 108vh, 0) rotate(var(--pp-rz, 540deg)); opacity: 0; }
      }`}</style>
      {pieces.map((p) => (
        <span
          key={p.key}
          style={
            {
              position: 'absolute',
              top: 0,
              left: `${p.left}%`,
              width: p.w,
              height: p.h,
              background: p.color,
              borderRadius: p.round ? '50%' : '2px',
              boxShadow: '0 1px 3px rgba(27,20,32,0.18)',
              opacity: 0,
              willChange: 'transform, opacity',
              animation: `ppConfetti ${p.dur}s var(--ease-out) ${p.delay}s forwards`,
              ['--pp-dx']: `${p.dx}px`,
              ['--pp-rz']: `${p.rot}deg`,
            } as CSSProperties
          }
        />
      ))}
    </div>,
    document.body,
  );
}

// --- Inline icons (no dependencies) ----------------------------------------
function IconSpark() {
  return (
    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-3.8-4-1.6 4-1.6L12 3z" fill="currentColor" />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 12.5l4.2 4.3L19 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconClipboard() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect x="5" y="5" width="14" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M9 5V4a2 2 0 012-2h2a2 2 0 012 2v1" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M9 11h6M9 15h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
function IconAlert() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
      <path d="M12 7.5v5M12 16h.01" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
function IconSend() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M4.5 12l15-7-5.2 15-3.1-6.2L4.5 12z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
function IconArrowRight() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconRefresh() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M20 11a8 8 0 10-.6 4M20 5v6h-6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconType() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M6 8h12M9 8v10M6 4h12" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
function IconChat() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 6h14a1 1 0 011 1v8a1 1 0 01-1 1H9l-4 3v-3H5a1 1 0 01-1-1V7a1 1 0 011-1z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
function IconDocLg() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M6 3.5h7L18 8v12.5H6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13 3.5V8h5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}
