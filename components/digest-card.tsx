'use client';

import { useEffect, useState } from 'react';
import type { TurnUsage } from '@/lib/types';
import { Markdown } from '@/lib/markdown';

function IconSparkles() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-3.8-4-1.6 4-1.6L12 3z" fill="currentColor" />
      <path d="M19 13.5l.75 1.9 1.9.75-1.9.75-.75 1.9-.75-1.9-1.9-.75 1.9-.75.75-1.9z" fill="currentColor" opacity="0.75" />
    </svg>
  );
}

// Compact "3m", "5h", "2d" relative time for the cached-digest footer.
function relTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const s = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (s < 45) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 45) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export interface DigestCardProps {
  formId: string;
  submissionCount: number;
}

// AI summary of a form's submissions. On mount it loads any cached digest; the
// button generates a new one (reusing a fresh cache for free) and, once a
// summary is shown, becomes "Re-run" which forces a fresh generation.
export default function DigestCard({ formId, submissionCount }: DigestCardProps) {
  const [summary, setSummary] = useState<string | null>(null);
  const [usage, setUsage] = useState<TurnUsage | null>(null);
  const [cached, setCached] = useState(false);
  const [stale, setStale] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the cached digest (if any) once, so a returning owner sees the last
  // summary immediately without spending anything.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/forms/${formId}/digest`);
        if (!res.ok) return; // no cache / unknown form — leave the button in its initial state
        const data = await res.json();
        if (cancelled || !data?.summary) return;
        setSummary(data.summary);
        setUsage(data.usage ?? null);
        setCached(Boolean(data.cached));
        setStale(Boolean(data.stale));
        setGeneratedAt(data.generatedAt ?? null);
      } catch {
        // Ignore load errors — the Summarize button remains available.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formId]);

  async function run(force: boolean) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/forms/${formId}/digest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(force ? { force: true } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? `Digest failed (HTTP ${res.status})`);
      setSummary(data.summary);
      setUsage(data.usage);
      setCached(Boolean(data.cached));
      setStale(Boolean(data.stale));
      setGeneratedAt(data.generatedAt ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Digest failed — please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card card-pad" style={{ marginBottom: 22, position: 'relative', overflow: 'hidden' }}>
      {/* Signature gradient hairline — present once a summary exists or is loading. */}
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: '0 0 auto 0',
          height: 3,
          background: 'var(--grad-brand)',
          opacity: summary || loading ? 1 : 0,
          transition: 'opacity 220ms var(--ease-out)',
        }}
      />
      <div className="spread" style={{ flexWrap: 'wrap', gap: 14 }}>
        <div className="row" style={{ gap: 12 }}>
          <span
            aria-hidden
            className={loading ? 'floaty' : undefined}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 34,
              height: 34,
              borderRadius: 10,
              color: '#fff',
              background: 'var(--grad-brand)',
              boxShadow: 'var(--shadow-brand)',
              flex: '0 0 auto',
            }}
          >
            <IconSparkles />
          </span>
          <div>
            <h3 style={{ margin: 0 }}>AI summary</h3>
            <p className="field-help" style={{ margin: 0 }}>What respondents have said, distilled.</p>
          </div>
        </div>
        <button
          className="btn btn-primary"
          disabled={submissionCount === 0 || loading}
          onClick={() => void run(summary ? true : false)}
        >
          {loading
            ? 'Summarizing…'
            : summary
              ? 'Re-run'
              : `Summarize ${submissionCount} submission${submissionCount === 1 ? '' : 's'}`}
        </button>
      </div>

      {loading && (
        <div className="stack" style={{ marginTop: 16, gap: 9 }}>
          <div className="skeleton" style={{ height: 14, width: '94%' }} />
          <div className="skeleton" style={{ height: 14, width: '81%' }} />
          <div className="skeleton" style={{ height: 14, width: '88%' }} />
        </div>
      )}

      {error && !loading && (
        <p style={{ color: 'var(--red)', marginTop: 14, marginBottom: 0 }}>{error}</p>
      )}

      {!loading && summary && (
        <div className="anim-in" style={{ marginTop: 14 }}>
          <Markdown text={summary} />
          {usage && (
            <p
              className="faint"
              style={{ marginTop: 12, marginBottom: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
            >
              {cached ? (
                <>
                  <span className="badge badge-offline">cached</span>
                  <span className="mono">{usage.model} · ${usage.costUsd.toFixed(4)}</span>
                  {generatedAt && <span>· {relTime(generatedAt)} ago</span>}
                </>
              ) : (
                <>
                  <span className={`badge ${usage.live ? 'badge-live' : 'badge-offline'}`}>{usage.live ? 'live' : 'offline'}</span>
                  <span className="mono">{usage.live ? `${usage.model} · $${usage.costUsd.toFixed(4)}` : '$0.0000'}</span>
                </>
              )}
              {stale && (
                <span style={{ color: 'var(--brand-ink)', fontWeight: 500 }}>· submissions changed — Re-run to refresh</span>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
