'use client';

import type { CSSProperties } from 'react';
import type { AnswerSource, Answers, AnswerValue, FilledBy, FormDef, Question } from '@/lib/types';

export interface FormPanelProps {
  form: FormDef;
  answers: Answers;
  filledBy: FilledBy;
  flashIds: Set<string> | string[];
  onChange: (qid: string, value: AnswerValue) => void;
}

export function FormPanel({ form, answers, filledBy, flashIds, onChange }: FormPanelProps) {
  const flashing = flashIds instanceof Set ? flashIds : new Set(flashIds);
  return (
    <div className="stagger">
      {form.questions.map((q) => (
        <QuestionField
          key={q.id}
          q={q}
          value={answers[q.id]}
          source={filledBy[q.id]}
          flash={flashing.has(q.id)}
          onChange={(v) => onChange(q.id, v)}
        />
      ))}
    </div>
  );
}

function QuestionField({
  q,
  value,
  source,
  flash,
  onChange,
}: {
  q: Question;
  value: AnswerValue | undefined;
  source: AnswerSource | undefined;
  flash: boolean;
  onChange: (v: AnswerValue) => void;
}) {
  const inputId = `q-${q.id}`;
  const hasSingleControl = !['single_select', 'multi_select', 'yes_no'].includes(q.type);

  // Shared label content (question text + required marker + provenance badge),
  // used verbatim by both the single-control <label> and the grouped <legend>.
  const labelContent = (
    <>
      <span>
        {q.label}
        {q.required && (
          <span
            aria-hidden
            title="Required"
            style={{
              color: 'var(--brand)',
              marginLeft: 5,
              fontWeight: 800,
              fontSize: '0.95em',
              verticalAlign: 'top',
            }}
          >
            *
          </span>
        )}
      </span>
      {(source === 'assistant' || source === 'document') && (
        <span
          className={`badge badge-${source} anim-pop`}
          style={{ verticalAlign: 'middle' }}
          title={source === 'assistant' ? 'Filled by the AI assistant' : 'Imported from a document'}
        >
          {source === 'assistant' ? <IconSpark /> : <IconDoc />}
          {source === 'assistant' ? 'AI' : 'doc'}
        </span>
      )}
    </>
  );

  // Help text + the control (with its one-shot flash overlay). Identical in both
  // branches.
  const body = (
    <>
      {q.help && <div className="field-help">{q.help}</div>}
      <div style={{ position: 'relative' }}>
        <Control q={q} value={value} flash={flash} inputId={inputId} onChange={onChange} />
        {flash && <FlashFx />}
      </div>
    </>
  );

  // Radio / checkbox / yes-no groups have no single labelable control, so they
  // become a real <fieldset> with a <legend> — this is what announces the group
  // question to assistive tech. The legend reads like a .field-label; an inner
  // flex span keeps the badge on the same row without relying on legend flexbox.
  if (!hasSingleControl) {
    return (
      <fieldset className="field choice-group">
        <legend className="field-label">
          <span style={LABEL_ROW_STYLE}>{labelContent}</span>
        </legend>
        {body}
      </fieldset>
    );
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor={inputId} style={LABEL_ROW_STYLE}>
        {labelContent}
      </label>
      {body}
    </div>
  );
}

const LABEL_ROW_STYLE: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };

// Today's date as an ISO calendar day (UTC-based so server and client render the
// same string during hydration). Used for date `min` on future-only questions.
function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

// A brand-tinted sheen that sweeps once across a freshly AI-/document-filled
// control, plus a tiny gold sparkle — turns the machine writing a field into a
// small moment. Purely decorative: pointer-events off so typing still works,
// and it rides the shared `shimmer` / `sparkle` keyframes from globals.css.
function FlashFx() {
  return (
    <span
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: 'var(--r-control)',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 3,
      }}
    >
      <span
        style={{
          position: 'absolute',
          inset: '-2px',
          background:
            'linear-gradient(105deg, transparent 16%, rgba(225,20,105,0.22) 42%, rgba(246,185,59,0.20) 52%, rgba(122,61,240,0.18) 62%, transparent 84%)',
          backgroundSize: '220% 100%',
          animation: 'shimmer 1.25s var(--ease-out)',
        }}
      />
      <svg
        className="sparkle"
        viewBox="0 0 24 24"
        width="15"
        height="15"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'absolute', top: 7, right: 10, color: 'var(--gold)' }}
      >
        <path
          d="M12 3l1.5 3.9L17.5 8l-3.9 1.5L12 13l-1.5-3.9L6.5 8l3.9-1.5L12 3z"
          fill="currentColor"
        />
      </svg>
      <svg
        className="sparkle"
        viewBox="0 0 24 24"
        width="9"
        height="9"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'absolute', top: '58%', right: 30, color: 'var(--brand)', animationDelay: '0.18s' }}
      >
        <path
          d="M12 3l1.5 3.9L17.5 8l-3.9 1.5L12 13l-1.5-3.9L6.5 8l3.9-1.5L12 3z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

// Highlight style applied inline to a chosen radio/checkbox row so the current
// selection reads as branded and deliberate (choice-row keeps its hover/tap).
const SELECTED_ROW: CSSProperties = {
  background: 'linear-gradient(90deg, var(--brand-soft), rgba(252,228,239,0.35))',
  boxShadow: 'inset 0 0 0 1.5px var(--brand)',
  color: 'var(--brand-ink)',
  fontWeight: 600,
};

function Control({
  q,
  value,
  flash,
  inputId,
  onChange,
}: {
  q: Question;
  value: AnswerValue | undefined;
  flash: boolean;
  inputId: string;
  onChange: (v: AnswerValue) => void;
}) {
  const cls = `input${flash ? ' flash' : ''}`;
  const groupCls = flash ? 'flash' : undefined;
  const groupStyle = { borderRadius: 8 };
  const options = q.options ?? [];

  switch (q.type) {
    case 'short_text':
      return (
        <input
          id={inputId}
          className={cls}
          type={q.format === 'email' ? 'email' : q.format === 'phone' ? 'tel' : 'text'}
          inputMode={q.format === 'email' ? 'email' : q.format === 'phone' ? 'tel' : undefined}
          required={q.required}
          aria-required={q.required || undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
    case 'long_text':
      return (
        <textarea
          id={inputId}
          className={cls}
          rows={3}
          required={q.required}
          aria-required={q.required || undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
    case 'number':
      return (
        <input
          id={inputId}
          className={cls}
          type="number"
          required={q.required}
          aria-required={q.required || undefined}
          min={typeof q.min === 'number' ? q.min : undefined}
          max={typeof q.max === 'number' ? q.max : undefined}
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );
    case 'date':
      return (
        <input
          id={inputId}
          className={cls}
          type="date"
          required={q.required}
          aria-required={q.required || undefined}
          min={q.futureOnly ? todayISO() : undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
    case 'dropdown':
      return (
        <div style={{ position: 'relative' }}>
          <select
            id={inputId}
            className={cls}
            required={q.required}
            aria-required={q.required || undefined}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value || null)}
            style={{ appearance: 'none', WebkitAppearance: 'none', paddingRight: 38 }}
          >
            <option value="">Select…</option>
            {options.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
          <span
            aria-hidden
            style={{
              position: 'absolute',
              right: 13,
              top: '50%',
              transform: 'translateY(-50%)',
              display: 'flex',
              pointerEvents: 'none',
              color: 'var(--ink-soft)',
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      );
    case 'single_select':
      return (
        <div className={groupCls} style={groupStyle}>
          {options.map((o) => (
            <label className="choice-row" key={o} style={value === o ? SELECTED_ROW : undefined}>
              <input type="radio" name={inputId} checked={value === o} onChange={() => onChange(o)} />
              {o}
            </label>
          ))}
        </div>
      );
    case 'multi_select': {
      const selected = Array.isArray(value) ? value : [];
      const toggle = (option: string, checked: boolean) => {
        const raw = checked ? [...selected, option] : selected.filter((x) => x !== option);
        const ordered = options.filter((o) => raw.includes(o)); // canonical option order
        onChange(ordered.length ? ordered : null);
      };
      return (
        <div className={groupCls} style={groupStyle}>
          {options.map((o) => (
            <label className="choice-row" key={o} style={selected.includes(o) ? SELECTED_ROW : undefined}>
              <input type="checkbox" checked={selected.includes(o)} onChange={(e) => toggle(o, e.target.checked)} />
              {o}
            </label>
          ))}
        </div>
      );
    }
    case 'yes_no':
      return (
        <div className={groupCls} style={groupStyle}>
          {[true, false].map((b) => (
            <label className="choice-row" key={String(b)} style={value === b ? SELECTED_ROW : undefined}>
              <input type="radio" name={inputId} checked={value === b} onChange={() => onChange(b)} />
              {b ? 'Yes' : 'No'}
            </label>
          ))}
        </div>
      );
  }
}

// --- Inline icons (no dependencies) ----------------------------------------
function IconSpark() {
  return (
    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-3.8-4-1.6 4-1.6L12 3z" fill="currentColor" />
    </svg>
  );
}
function IconDoc() {
  return (
    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M6 3.5h7L18 8v12.5H6z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M13 3.5V8h5" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
    </svg>
  );
}
