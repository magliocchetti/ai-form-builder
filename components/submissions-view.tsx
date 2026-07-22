'use client';

import { useMemo, useState } from 'react';
import { formatValue } from '@/lib/validate';
import { estimatedLeadValue, formatUsd } from '@/lib/lead';
import type { FormDef, Submission, SubmissionSource } from '@/lib/types';

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });

// --- Inline icons (presentational, no dependencies) --------------------------
function IconChat() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M4 12a8 8 0 1112.9 6.3L18 21l-3.4-1.1A8 8 0 014 12z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function IconCoin() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v8M9.5 10a2.2 2.2 0 012.2-1.6h.6a2 2 0 010 4h-.6a2 2 0 000 4h.7a2.2 2.2 0 002.1-1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
function IconFile() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M7 3.5h7l4 4V19a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 016 19V5A1.5 1.5 0 017 3.5z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M14 3.5V8h4.2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
function IconTrophy() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M7 4h10v3a5 5 0 01-10 0V4z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M7 5H4.5v1.5A3 3 0 007 9.4M17 5h2.5v1.5A3 3 0 0117 9.4M10 13v3M14 13v3M8.5 20h7M9.5 20l.5-4M14.5 20l-.5-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type SortKey = 'newest' | 'oldest' | 'lead';
type SourceFilter = 'all' | SubmissionSource;

const SOURCE_FILTERS: { value: SourceFilter; label: string }[] = [
  { value: 'all', label: 'All sources' },
  { value: 'manual', label: 'Manual' },
  { value: 'assistant', label: 'Assistant' },
  { value: 'document', label: 'Document' },
  { value: 'mixed', label: 'Mixed' },
];

// A ranking entry for a submission that has an estimated lead value.
interface RankInfo { rank: number; value: number }

export interface SubmissionsViewProps {
  form: FormDef;
  submissions: Submission[];
}

// Client-side sort / filter / search over a form's submissions, plus a lead-value
// chip and rank badge per card (from lib/lead). The card layout — source badge,
// meta chips, per-field table, provenance badges — matches the original server
// render; only the surrounding controls are new.
export default function SubmissionsView({ form, submissions }: SubmissionsViewProps) {
  const [sort, setSort] = useState<SortKey>('newest');
  const [source, setSource] = useState<SourceFilter>('all');
  const [query, setQuery] = useState('');

  // Estimated lead value per submission (null on forms without guests × budget).
  const leadById = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of submissions) {
      const lead = estimatedLeadValue(form, s.answers);
      if (lead) m.set(s.id, lead.value);
    }
    return m;
  }, [form, submissions]);

  // Stable rank across ALL submissions (not the filtered view), highest value = #1.
  const rankById = useMemo(() => {
    const ranked = [...leadById.entries()].sort((a, b) => b[1] - a[1]);
    const m = new Map<string, RankInfo>();
    ranked.forEach(([id, value], i) => m.set(id, { rank: i + 1, value }));
    return m;
  }, [leadById]);

  // Pre-compute a lowercased haystack of every answer value for the text search.
  const searchText = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of submissions) {
      const parts = form.questions.map((q) => formatValue(q, s.answers[q.id]));
      if (s.meta.docName) parts.push(s.meta.docName);
      m.set(s.id, parts.join('  ').toLowerCase());
    }
    return m;
  }, [form, submissions]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = submissions.filter((s) => {
      if (source !== 'all' && s.source !== source) return false;
      if (q && !(searchText.get(s.id) ?? '').includes(q)) return false;
      return true;
    });
    const sorted = [...filtered];
    if (sort === 'newest') {
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (sort === 'oldest') {
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } else {
      // Highest lead value first; submissions without a value sink to the bottom
      // (ties there fall back to newest-first).
      sorted.sort((a, b) => {
        const av = leadById.get(a.id);
        const bv = leadById.get(b.id);
        if (av === undefined && bv === undefined) return b.createdAt.localeCompare(a.createdAt);
        if (av === undefined) return 1;
        if (bv === undefined) return -1;
        return bv - av;
      });
    }
    return sorted;
  }, [submissions, source, query, sort, searchText, leadById]);

  // No submissions at all → the original empty state (no toolbar).
  if (submissions.length === 0) {
    return (
      <div className="card anim-in" style={{ animationDelay: '0.18s' }}>
        <div className="empty">
          <div className="big">📭</div>
          <p>No submissions yet — share the link above to get responses.</p>
        </div>
      </div>
    );
  }

  const anyLeads = leadById.size > 0;

  return (
    <div className="anim-in" style={{ animationDelay: '0.18s' }}>
      <div className="subs-toolbar">
        <span className="subs-toolbar-label">Sort</span>
        <select
          className="input"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="Sort submissions"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          {anyLeads && <option value="lead">Highest lead value</option>}
        </select>

        <span className="subs-toolbar-label">Source</span>
        <select
          className="input"
          value={source}
          onChange={(e) => setSource(e.target.value as SourceFilter)}
          aria-label="Filter by source"
        >
          {SOURCE_FILTERS.map((f) => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>

        <input
          className="input subs-search"
          type="search"
          placeholder="Search answers…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search answers"
        />

        <span className="subs-spacer" />
        <span className="faint">
          {visible.length === submissions.length
            ? `${submissions.length} submission${submissions.length === 1 ? '' : 's'}`
            : `${visible.length} of ${submissions.length}`}
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="card">
          <div className="empty" style={{ padding: '30px 20px' }}>
            <div className="big">🔍</div>
            <p className="muted" style={{ margin: 0 }}>No submissions match these filters.</p>
          </div>
        </div>
      ) : (
        <div className="stack stagger">
          {visible.map((s) => (
            <SubmissionCard
              key={s.id}
              form={form}
              sub={s}
              lead={leadById.get(s.id) ?? null}
              rank={rankById.get(s.id) ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SubmissionCard({
  form,
  sub,
  lead,
  rank,
}: {
  form: FormDef;
  sub: Submission;
  lead: number | null;
  rank: RankInfo | null;
}) {
  const { filledBy, assistantTurns, costUsd, docName } = sub.meta;
  const hasMeta = Boolean(assistantTurns || typeof costUsd === 'number' || docName);

  return (
    <div className="card card-pad lift">
      <div className="spread" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className={`badge badge-${sub.source}`}>{sub.source}</span>
          {rank && (
            <span
              className={`lead-rank${rank.rank === 1 ? ' lead-rank-top' : ''}`}
              title={`Lead #${rank.rank} by estimated value`}
            >
              {rank.rank === 1 ? <IconTrophy /> : null}#{rank.rank}
            </span>
          )}
          <span className="muted" style={{ fontSize: 13.5 }}>{formatDateTime(sub.createdAt)}</span>
        </div>
        <div className="chip-row">
          {lead !== null && (
            <span className="lead-chip" title="Estimated event value (guests × per-person budget)">
              <IconCoin />
              Est. value <b>{formatUsd(lead)}</b>
            </span>
          )}
          {hasMeta && (
            <>
              {typeof assistantTurns === 'number' && assistantTurns > 0 && (
                <span className="stat-chip">
                  <IconChat />
                  <b>{assistantTurns}</b> turn{assistantTurns === 1 ? '' : 's'}
                </span>
              )}
              {typeof costUsd === 'number' && (
                <span className="stat-chip mono">
                  <IconCoin />
                  {`$${costUsd.toFixed(4)}`}
                </span>
              )}
              {docName && (
                <span className="stat-chip">
                  <IconFile />
                  {docName}
                </span>
              )}
            </>
          )}
        </div>
      </div>
      <table className="table" style={{ marginTop: 14 }}>
        <tbody>
          {form.questions.map((q) => {
            const src = filledBy?.[q.id];
            return (
              <tr key={q.id}>
                <td style={{ width: '38%', fontWeight: 600, color: 'var(--ink-soft)' }}>{q.label}</td>
                <td>
                  {formatValue(q, sub.answers[q.id])}
                  {src && (
                    <span className={`badge badge-${src}`} style={{ marginLeft: 8 }}>{src}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
