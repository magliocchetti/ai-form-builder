import Link from 'next/link';
import { getRepo } from '@/lib/db';
import FormActions from '@/components/form-actions';

// Counts come straight from the repo on every request.
export const dynamic = 'force-dynamic';

const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// --- Inline icons (server-safe, no dependencies) -----------------------------
function IconQuestion() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M4 5h16M4 12h16M4 19h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
function IconInbox() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path
        d="M4 13l2.2-7.3A2 2 0 018.1 4.3h7.8a2 2 0 011.9 1.4L20 13v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path d="M4 13h4l1.5 2.5h5L16 13h4" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
    </svg>
  );
}
function IconCalendar() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect x="4" y="5" width="16" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
      <path d="M4 9h16M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}
function IconArrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Confetti pieces scattered across the hero (decorative, CSS-only idle motion).
const CONFETTI = [
  { top: '16%', left: '6%', bg: '#F6B93B', delay: '0s', rot: '18deg' },
  { top: '68%', left: '10%', bg: '#FF6A3D', delay: '0.6s', rot: '-12deg' },
  { top: '28%', left: '84%', bg: '#F6B93B', delay: '1.1s', rot: '32deg' },
  { top: '74%', left: '90%', bg: '#ffffff', delay: '0.3s', rot: '-24deg' },
  { top: '46%', left: '78%', bg: '#FF6A3D', delay: '1.5s', rot: '8deg' },
  { top: '84%', left: '46%', bg: '#F6B93B', delay: '0.9s', rot: '-6deg' },
  { top: '12%', left: '58%', bg: '#ffffff', delay: '1.9s', rot: '20deg' },
];

export default function DashboardPage() {
  const repo = getRepo();
  const forms = repo.listForms();

  return (
    <>
      <section className="hero anim-in">
        <div className="hero-confetti" aria-hidden>
          {CONFETTI.map((c, i) => (
            <span
              key={i}
              className="confetti-bit"
              style={{
                top: c.top,
                left: c.left,
                background: c.bg,
                animationDelay: c.delay,
                transform: `rotate(${c.rot})`,
              }}
            />
          ))}
        </div>
        <div className="hero-inner">
          <span className="hero-eyebrow">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
              <path
                d="M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-3.8-4-1.6 4-1.6L12 3z"
                fill="currentColor"
              />
            </svg>
            NYC group events
          </span>
          <h1 className="hero-title">
            Create a form. Let guests fill it{' '}
            <span className="hero-em">by hand, by chat, or by document.</span>
          </h1>
          <p className="hero-sub">
            Easy reservations for groups, parties &amp; events — collect every detail your venue needs, three ways,
            and watch responses roll in.
          </p>
          <div className="hero-actions">
            <Link href="/forms/new" className="btn btn-lg btn-on-brand">
              New form
              <IconArrow />
            </Link>
            <span className="hero-meta">
              <b>{forms.length}</b> form{forms.length === 1 ? '' : 's'} live
            </span>
          </div>
        </div>
      </section>

      {repo.backend === 'memory' && (
        <div className="card card-pad notice anim-in" style={{ marginBottom: 22 }}>
          <p className="row" style={{ margin: 0, gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden
              style={{ marginTop: 1 }}
            >
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
              <path d="M12 8h.01M12 11v5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span className="faint">
              <span className="badge badge-offline">in-memory</span>{' '}
              In-memory storage — the native SQLite driver isn&apos;t available, so data won&apos;t persist across restarts.
            </span>
          </p>
        </div>
      )}

      <div className="page-head">
        <div>
          <h2 style={{ margin: 0 }}>Your forms</h2>
          <p className="sub">Create a form, share the fill link, watch submissions come in.</p>
        </div>
        <Link href="/forms/new" className="btn btn-primary">
          <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          New form
        </Link>
      </div>

      {forms.length === 0 ? (
        <div className="card anim-in">
          <div className="empty">
            <div className="big">🎉</div>
            <p>No forms yet — let&apos;s get the party started.</p>
            <Link href="/forms/new" className="btn btn-primary">Create your first form</Link>
          </div>
        </div>
      ) : (
        <div className="grid-2 stagger">
          {forms.map((f) => (
            <div key={f.id} className="card card-pad lift form-card">
              <div>
                <h3 className="form-card-title">
                  <Link href={`/forms/${f.id}`}>{f.title}</Link>
                </h3>
                {f.description && <p className="muted form-card-desc">{truncate(f.description, 120)}</p>}
              </div>
              <div className="form-card-foot">
                <div className="chip-row">
                  <span className="stat-chip">
                    <IconQuestion />
                    <b>{f.questions.length}</b> question{f.questions.length === 1 ? '' : 's'}
                  </span>
                  <span className="stat-chip">
                    <IconInbox />
                    <b>{f.submissionCount}</b> submission{f.submissionCount === 1 ? '' : 's'}
                  </span>
                  <span className="created">
                    <IconCalendar />
                    {formatDate(f.createdAt)}
                  </span>
                </div>
                <div className="form-card-actions">
                  <Link href={`/f/${f.id}`} className="btn btn-sm btn-primary">Fill out</Link>
                  <Link href={`/forms/${f.id}`} className="btn btn-sm">Submissions</Link>
                  <div style={{ marginLeft: 'auto' }}>
                    <FormActions form={f} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
