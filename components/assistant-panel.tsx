'use client';

import { useEffect, useRef, useState } from 'react';
import type {
  AnswerSource,
  Answers,
  AssistantEvent,
  ChatMessage,
  Confidence,
  ExtractedField,
  ExtractResult,
  FilledBy,
  FormDef,
  Question,
  TurnUsage,
} from '@/lib/types';
import { formatValue, missingRequired } from '@/lib/validate';
import { Dropzone } from '@/components/dropzone';

// ============================================================================
// The assistant panel: a chat column that fills the SAME answer state the
// traditional form writes, plus a document-import flow. It streams the agent's
// SSE events and turns them into (a) live text bubbles, (b) answer patches sent
// up to the parent (which owns the answers + provenance), and (c) a submit
// prompt. It never submits — that stays a human action on the review card.
// ============================================================================

export interface AssistantPanelProps {
  form: FormDef;
  answers: Answers;
  filledBy: FilledBy;
  onPatch: (patch: Answers, source: AnswerSource) => void; // parent applies + records provenance
  onProposeSubmit: () => void; // assistant confirmed completion → highlight the review card
  submitted: boolean; // true once submitted → lock the panel
  onMeta: (delta: { assistantTurns?: number; costUsd?: number; docName?: string }) => void; // DELTAS
}

interface ModeInfo {
  live: boolean;
  chatModel: string;
  smartModel: string;
}

// One display row. `role` covers chat turns plus local-only notices (system
// import messages, error notices). Only user/assistant rows form the transcript
// sent to the server.
type Role = 'user' | 'assistant' | 'system' | 'error';
interface ChatItem {
  id: number;
  role: Role;
  content: string;
}

// Confidence → an existing badge class (green / amber / red). No dedicated
// confidence classes exist; reuse the semantic ones rather than add CSS.
const CONF_BADGE: Record<Confidence, string> = { high: 'live', medium: 'mixed', low: 'required' };

export function AssistantPanel(props: AssistantPanelProps) {
  const { form, answers, submitted, onPatch, onProposeSubmit, onMeta } = props;

  const [messages, setMessages] = useState<ChatItem[]>(() => [
    {
      id: 0,
      role: 'assistant',
      content: `Hi! I can help you fill out “${form.title}” — just tell me about your event and I'll fill in the answers as we go. You can also fill the form directly, or drop in a document and I'll read what I can.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [mode, setMode] = useState<ModeInfo | null>(null);
  const [review, setReview] = useState<{ docName: string; result: ExtractResult } | null>(null);
  const [lastUsage, setLastUsage] = useState<TurnUsage | null>(null);
  const [sessionCost, setSessionCost] = useState(0);

  const idRef = useRef(1);
  const nextId = () => idRef.current++;
  const scrollRef = useRef<HTMLDivElement>(null);
  const closedRef = useRef(false); // one-shot guard for the "submitted" closing note

  const append = (role: Role, content: string) => setMessages((prev) => [...prev, { id: nextId(), role, content }]);

  // Mode badge — one fetch, no secrets exposed.
  useEffect(() => {
    let alive = true;
    fetch('/api/mode')
      .then((r) => r.json())
      .then((m: ModeInfo) => alive && setMode(m))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Keep the transcript pinned to the newest content.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, review, streaming]);

  // When the parent flips to submitted, lock the panel and drop a closing note.
  useEffect(() => {
    if (submitted && !closedRef.current) {
      closedRef.current = true;
      append('assistant', 'Submitted — thanks! Your response is in.');
    }
  }, [submitted]); // eslint-disable-line react-hooks/exhaustive-deps

  const busy = streaming || extracting;

  async function send() {
    const text = input.trim();
    if (!text || busy || submitted) return; // guard double-send / locked panel

    // Snapshot the transcript BEFORE adding the streaming placeholder so the
    // empty assistant bubble isn't sent to the server.
    const transcript: ChatMessage[] = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    transcript.push({ role: 'user', content: text });

    const assistantId = nextId();
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'user', content: text },
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    setInput('');
    setStreaming(true);

    let gotText = false;
    const bump = (delta: string) => {
      gotText = true;
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)));
    };

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formId: form.id, messages: transcript, answers, filledBy: props.filledBy }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Assistant failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 2);
          if (!frame.startsWith('data:')) continue;
          const json = frame.slice(5).trim();
          if (!json) continue;
          const evt = JSON.parse(json) as AssistantEvent;

          if (evt.type === 'text') {
            bump(evt.delta);
          } else if (evt.type === 'answers') {
            onPatch(evt.patch, 'assistant');
          } else if (evt.type === 'propose_submit') {
            onProposeSubmit();
          } else if (evt.type === 'done') {
            setLastUsage(evt.usage);
            setSessionCost((c) => c + evt.usage.costUsd);
            onMeta({ assistantTurns: 1, costUsd: evt.usage.costUsd });
          } else if (evt.type === 'error') {
            append('error', evt.message);
          }
        }
      }
    } catch (err) {
      append('error', err instanceof Error ? err.message : 'Assistant failed — please try again.');
    } finally {
      // Drop the placeholder if the turn produced no text (e.g. immediate error).
      if (!gotText) setMessages((prev) => prev.filter((m) => !(m.id === assistantId && m.content === '')));
      setStreaming(false);
    }
  }

  async function handleFiles(files: File[]) {
    if (busy || submitted || files.length === 0) return;
    setReview(null);
    // Human-readable name for the whole batch — joined filenames drive the
    // review card header, the import summary, and the submission's docName.
    const docName = files.map((f) => f.name).join(', ');
    append('system', `Reading ${files.length} document${files.length === 1 ? '' : 's'}…`);
    setExtracting(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append('file', f); // repeated "file" field
      fd.append('formId', form.id);
      fd.append('answers', JSON.stringify(answers));
      const res = await fetch('/api/extract', { method: 'POST', body: fd });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Extraction failed (HTTP ${res.status})`);
      }
      const result = (await res.json()) as ExtractResult;
      if (result.usage?.costUsd) {
        onMeta({ costUsd: result.usage.costUsd });
        setSessionCost((c) => c + result.usage.costUsd);
      }
      const count = Object.keys(result.proposed).length;
      if (count === 0) {
        append('system', result.note || `Nothing to import from ${docName}.`);
      } else {
        setReview({ docName, result });
      }
    } catch (err) {
      append('system', err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtracting(false);
    }
  }

  function applyExtraction(patch: Answers, appliedIds: string[]) {
    if (!review) return;
    onPatch(patch, 'document');
    onMeta({ docName: review.docName });
    const merged = { ...answers, ...patch };
    const missing = missingRequired(form, merged);
    const n = appliedIds.length;
    append(
      'system',
      `Imported ${n} answer${n === 1 ? '' : 's'} from ${review.docName}.` +
        (missing.length ? ` Still missing: ${missing.map((q) => q.label).join(', ')}.` : ''),
    );
    if (missing.length) {
      append('assistant', `Almost there — could you tell me your ${missing.map((q) => q.label.toLowerCase()).join(', ')}?`);
    }
    setReview(null);
  }

  const dropDisabled = busy || submitted;

  return (
    <div className="card chat">
      <div className="chat-head">
        <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
          <span
            aria-hidden
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 32,
              height: 32,
              borderRadius: 10,
              flex: '0 0 auto',
              color: '#fff',
              background: 'var(--grad-brand)',
              backgroundSize: '220% 220%',
              boxShadow: 'var(--shadow-brand)',
              animation: 'gradientShift 7s var(--ease-out) infinite',
            }}
          >
            <IconSpark size={17} />
          </span>
          <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2, minWidth: 0 }}>
            <strong>AI assistant</strong>
            <span className="faint" style={{ fontSize: 11.5, marginTop: 1 }}>Chat or drop a document</span>
          </span>
        </div>
        {mode && (
          <span
            className={`badge ${mode.live ? 'badge-live' : 'badge-offline'}`}
            style={{ gap: 6, flex: '0 0 auto' }}
            title={mode.live ? `chat: ${mode.chatModel} · smart: ${mode.smartModel}` : 'deterministic rules — no API key set'}
          >
            <span
              aria-hidden
              className={mode.live ? 'sparkle' : undefined}
              style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }}
            />
            {mode.live ? 'LIVE · Claude' : 'OFFLINE · rules'}
          </span>
        )}
      </div>

      <div className="chat-scroll" ref={scrollRef} aria-live="polite">
        {messages.map((m) =>
          m.role === 'assistant' && m.content === '' ? (
            <div key={m.id} className="msg-in" style={LEFT_ROW}>
              <AssistantAvatar />
              <div className="bubble bubble-assistant" style={{ alignSelf: 'flex-start' }}>
                <span className="typing">
                  <span>●</span>
                  <span>●</span>
                  <span>●</span>
                </span>
              </div>
            </div>
          ) : m.role === 'error' ? (
            <div key={m.id} className="msg-in" style={LEFT_ROW}>
              <ErrorAvatar />
              <div
                className="bubble bubble-assistant"
                style={{
                  alignSelf: 'flex-start',
                  background: 'var(--red-soft)',
                  borderColor: 'var(--red)',
                  color: 'var(--red)',
                }}
              >
                {m.content}
              </div>
            </div>
          ) : m.role === 'assistant' ? (
            <div key={m.id} className="msg-in" style={LEFT_ROW}>
              <AssistantAvatar />
              <div className="bubble bubble-assistant" style={{ alignSelf: 'flex-start' }}>
                {m.content}
              </div>
            </div>
          ) : (
            <div key={m.id} className={`bubble bubble-${m.role}`}>
              {m.content}
            </div>
          ),
        )}

        {review && (
          <ExtractionReview
            form={form}
            docName={review.docName}
            proposed={review.result.proposed}
            onApply={applyExtraction}
            onDismiss={() => setReview(null)}
          />
        )}
      </div>

      <div style={{ padding: '0 12px 8px' }}>
        <Dropzone
          onFiles={(files) => void handleFiles(files)}
          disabled={dropDisabled}
          label={extracting ? 'Reading document…' : 'Drop documents or click — PDF, image, or text.'}
        />
      </div>

      <div className="chat-foot">
        <div className="chat-input-row">
          <input
            className="input"
            placeholder={submitted ? 'Submitted' : 'Tell me about your event…'}
            value={input}
            disabled={submitted}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button className="btn btn-primary" disabled={submitted || busy || !input.trim()} onClick={() => void send()}>
            Send
            <IconSend />
          </button>
        </div>
        <div className="chat-usage">
          {lastUsage && (
            <span className="row" style={{ gap: 6 }}>
              <span aria-hidden style={{ color: 'var(--brand)', display: 'inline-flex' }}><IconBolt /></span>
              {lastUsage.model} · {lastUsage.inputTokens} in / {lastUsage.outputTokens} out · $
              {lastUsage.costUsd.toFixed(4)}
              {lastUsage.cachedTokens > 0 ? ' · cached' : ''}
            </span>
          )}
          <span style={{ marginLeft: 'auto' }}>session ${sessionCost.toFixed(4)}</span>
        </div>
      </div>
    </div>
  );
}

// Shared style for a left-aligned avatar+bubble message row. The bubble keeps
// its own class styling; alignment is handled by the wrapper so the proven
// chat-scroll layout (align-self per bubble) is preserved for user/system rows.
const LEFT_ROW = {
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  alignSelf: 'flex-start',
  maxWidth: '94%',
} as const;

function AssistantAvatar() {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 26,
        height: 26,
        borderRadius: 8,
        flex: '0 0 auto',
        marginTop: 2,
        color: '#fff',
        background: 'var(--grad-brand)',
        boxShadow: '0 2px 8px rgba(225,20,105,0.28)',
      }}
    >
      <IconSpark size={14} />
    </span>
  );
}

function ErrorAvatar() {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 26,
        height: 26,
        borderRadius: 8,
        flex: '0 0 auto',
        marginTop: 2,
        color: 'var(--red)',
        background: 'var(--red-soft)',
        boxShadow: 'inset 0 0 0 1px var(--red)',
      }}
    >
      <IconAlert />
    </span>
  );
}

// Extraction review card, rendered inside the chat column. Owns its own
// checkbox selection; on Apply it hands the parent a patch of the picked fields.
function ExtractionReview({
  form,
  docName,
  proposed,
  onApply,
  onDismiss,
}: {
  form: FormDef;
  docName: string;
  proposed: Record<string, ExtractedField>;
  onApply: (patch: Answers, appliedIds: string[]) => void;
  onDismiss: () => void;
}) {
  // Preserve the form's question order; only show questions the doc proposed.
  const entries = form.questions
    .map((q) => [q, proposed[q.id]] as const)
    .filter((e): e is [Question, ExtractedField] => !!e[1]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(entries.map(([q]) => q.id)));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const apply = () => {
    const patch: Answers = {};
    const ids: string[] = [];
    for (const [q, field] of entries) {
      if (selected.has(q.id)) {
        patch[q.id] = field.value;
        ids.push(q.id);
      }
    }
    onApply(patch, ids);
  };

  return (
    <div className="card card-pad pp-extract anim-pop" style={{ alignSelf: 'stretch', borderColor: 'var(--brand-2-soft)' }}>
      <div className="spread" style={{ marginBottom: 8 }}>
        <h3 className="row" style={{ margin: 0, gap: 8 }}>
          <span
            aria-hidden
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 26,
              height: 26,
              borderRadius: 8,
              background: 'var(--brand-2-soft)',
              color: 'var(--violet-ink)',
            }}
          >
            <IconDoc />
          </span>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{docName}</span>
        </h3>
        <span className="stat-chip" style={{ flex: '0 0 auto' }}>
          <IconSpark size={13} />
          <b>{entries.length}</b> found
        </span>
      </div>
      {entries.map(([q, field]) => (
        <label key={q.id} style={{ display: 'block', cursor: 'pointer', padding: '9px 0', borderBottom: '1px dashed var(--line)' }}>
          <span className="review-row" style={{ padding: 0, borderBottom: 'none' }}>
            <span className="row" style={{ gap: 8 }}>
              <input type="checkbox" style={{ accentColor: 'var(--brand)' }} checked={selected.has(q.id)} onChange={() => toggle(q.id)} />
              {q.label}
            </span>
            <span style={{ textAlign: 'right' }}>
              <span
                className={`badge badge-${CONF_BADGE[field.confidence]}`}
                style={{ marginRight: 8, gap: 4 }}
              >
                <span aria-hidden style={{ width: 5, height: 5, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
                {field.confidence}
              </span>
              {formatValue(q, field.value)}
            </span>
          </span>
          {field.evidence && <span className="ev-inline">“{field.evidence}”</span>}
        </label>
      ))}
      <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <button className="btn btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
        <button className="btn btn-primary btn-sm" disabled={selected.size === 0} onClick={apply}>
          Apply {selected.size} answer{selected.size === 1 ? '' : 's'}
        </button>
      </div>
    </div>
  );
}

// --- Inline icons (no dependencies) ----------------------------------------
function IconSpark({ size = 11 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-3.8-4-1.6 4-1.6L12 3z" fill="currentColor" />
    </svg>
  );
}
function IconDoc() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M6 3.5h7L18 8v12.5H6z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M13 3.5V8h5" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
    </svg>
  );
}
function IconAlert() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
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
function IconBolt() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M13 3L5 13h5l-1 8 8-10h-5l1-8z" fill="currentColor" />
    </svg>
  );
}
