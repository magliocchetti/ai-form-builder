import type { ReactNode } from 'react';
import { getRepo } from '@/lib/db';
import type { AiTrace } from '@/lib/types';

// Reads traces fresh on every request — this is an operational view, not a
// cached page.
export const dynamic = 'force-dynamic';

const TRACE_LIMIT = 200;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

const isCheap = (t: AiTrace) => !t.live || /haiku/i.test(t.model);

// Per-kind chip color, keyed off tokens already defined in globals.css —
// no new classes, just the existing `.badge` pill with an inline tint.
const KIND_STYLE: Record<AiTrace['kind'], { bg: string; fg: string }> = {
  chat: { bg: 'var(--brand-soft)', fg: 'var(--brand-ink)' },
  extract: { bg: 'var(--brand-2-soft)', fg: 'var(--violet-ink)' },
  generate: { bg: 'var(--gold-soft)', fg: 'var(--amber)' },
  digest: { bg: 'var(--green-soft)', fg: 'var(--green)' },
};

// --- Inline icons (server-safe, no dependencies) -----------------------------
function IconBolt() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M13 3L5 13.5h5.5L10.5 21 19 10h-5.5L13 3z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
function IconCoin() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8v8M9.5 10a2.2 2.2 0 012.2-1.6h.6a2 2 0 010 4h-.6a2 2 0 000 4h.7a2.2 2.2 0 002.1-1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
function IconClock() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function IconTag() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M11.4 3.5H5A1.5 1.5 0 003.5 5v6.4c0 .4.16.78.44 1.06l8.6 8.6a1.5 1.5 0 002.12 0l6.4-6.4a1.5 1.5 0 000-2.12l-8.6-8.6a1.5 1.5 0 00-1.06-.44z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="8.3" cy="8.3" r="1.2" fill="currentColor" />
    </svg>
  );
}
function IconDb() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <ellipse cx="12" cy="6" rx="7.5" ry="2.7" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.5 6v6c0 1.5 3.4 2.7 7.5 2.7s7.5-1.2 7.5-2.7V6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.5 12v6c0 1.5 3.4 2.7 7.5 2.7s7.5-1.2 7.5-2.7v-6" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function Stat({ label, value, sub, icon, accent }: { label: string; value: string; sub?: string; icon: ReactNode; accent: string }) {
  return (
    <div className="card lift" style={{ flex: '1 1 190px', margin: 0, position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden style={{ position: 'absolute', inset: '0 0 auto 0', height: 3, background: accent }} />
      <div className="card-pad" style={{ paddingTop: 20 }}>
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <span className="faint" style={{ textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700, fontSize: 11.5 }}>
            {label}
          </span>
          <span aria-hidden style={{ color: 'var(--brand)', opacity: 0.7 }}>{icon}</span>
        </div>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            fontSize: 32,
            letterSpacing: '-0.02em',
            marginTop: 6,
            color: 'var(--ink)',
          }}
        >
          {value}
        </div>
        {sub && <div className="faint" style={{ marginTop: 4 }}>{sub}</div>}
      </div>
    </div>
  );
}

export default function OpsPage() {
  const traces = getRepo().listTraces(TRACE_LIMIT);

  const totalCalls = traces.length;
  const totalCost = traces.reduce((sum, t) => sum + t.costUsd, 0);
  const avgLatency = totalCalls ? Math.round(traces.reduce((sum, t) => sum + t.durationMs, 0) / totalCalls) : 0;
  const cheapPct = totalCalls ? Math.round((traces.filter(isCheap).length / totalCalls) * 100) : 0;
  const totalCached = traces.reduce((sum, t) => sum + t.cachedTokens, 0);

  return (
    <>
      <div className="page-head anim-in">
        <div>
          <h1>Ops</h1>
          <p className="sub">Every AI call this app has made — chat turns, document extraction, and form generation.</p>
        </div>
      </div>

      {totalCalls === 0 ? (
        <div className="card anim-in">
          <div className="empty">
            <div className="big">📡</div>
            <p>No AI calls recorded yet.</p>
            <p className="faint">
              Traces appear here as respondents use the assistant, upload documents, or generate a form with AI.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="row stagger" style={{ marginBottom: 16, alignItems: 'stretch' }}>
            <Stat label="Total AI calls" value={String(totalCalls)} icon={<IconBolt />} accent="var(--grad-brand)" />
            <Stat
              label="Total spend"
              value={`$${totalCost.toFixed(4)}`}
              icon={<IconCoin />}
              accent="linear-gradient(90deg, var(--brand-3), var(--gold))"
            />
            <Stat label="Avg latency" value={`${avgLatency} ms`} icon={<IconClock />} accent="linear-gradient(90deg, var(--brand-2), var(--brand))" />
            <Stat
              label="Served by cheap model"
              value={`${cheapPct}%`}
              sub="haiku or offline"
              icon={<IconTag />}
              accent="linear-gradient(90deg, var(--green), var(--brand-2))"
            />
            <Stat
              label="Cache-read tokens"
              value={totalCached.toLocaleString('en-US')}
              icon={<IconDb />}
              accent="linear-gradient(90deg, var(--gold), var(--brand-3))"
            />
          </div>

          <div className="card anim-in" style={{ animationDelay: '0.08s' }}>
            <div className="spread card-pad" style={{ paddingBottom: 0 }}>
              <h3 style={{ margin: 0 }}>Recent activity</h3>
              <span className="faint">{totalCalls} call{totalCalls === 1 ? '' : 's'} · last {TRACE_LIMIT}</span>
            </div>
            <div className="card-pad" style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Kind</th>
                    <th>Model</th>
                    <th>Form</th>
                    <th>In</th>
                    <th>Cached</th>
                    <th>Out</th>
                    <th>Cost</th>
                    <th>Duration</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {traces.map((t) => (
                    <tr key={t.id}>
                      <td className="mono">{formatTime(t.at)}</td>
                      <td>
                        <span className="badge" style={{ background: KIND_STYLE[t.kind].bg, color: KIND_STYLE[t.kind].fg }}>
                          {t.kind}
                        </span>
                      </td>
                      <td>
                        <span className="row" style={{ gap: 6 }}>
                          <span className={`badge ${t.live ? 'badge-live' : 'badge-offline'}`}>{t.live ? 'live' : 'offline'}</span>
                          <span className="mono">{t.model}</span>
                        </span>
                      </td>
                      <td className="mono">{t.formId ?? '—'}</td>
                      <td className="mono">{t.inputTokens.toLocaleString('en-US')}</td>
                      <td className="mono">{t.cachedTokens.toLocaleString('en-US')}</td>
                      <td className="mono">{t.outputTokens.toLocaleString('en-US')}</td>
                      <td className="mono">${t.costUsd.toFixed(4)}</td>
                      <td className="mono">{t.durationMs} ms</td>
                      <td>
                        {t.ok ? (
                          <span className="badge badge-manual">ok</span>
                        ) : (
                          <span className="badge badge-required" title={t.error}>error</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
