import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/db';
import CopyLink from '@/components/copy-link';
import DigestCard from '@/components/digest-card';
import FormActions from '@/components/form-actions';
import SubmissionsView from '@/components/submissions-view';

export const dynamic = 'force-dynamic';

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
function IconShare() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <circle cx="18" cy="5" r="2.6" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="6" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="18" cy="19" r="2.6" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.3 10.7l7.4-4.2M8.3 13.3l7.4 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function IconDownload() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M12 4v11m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 17.5V19a2 2 0 002 2h10a2 2 0 002-2v-1.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export default async function FormDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = getRepo();
  const form = repo.getForm(id);
  if (!form) notFound();
  const submissions = repo.listSubmissions(form.id);

  return (
    <>
      <div className="page-head anim-in">
        <div>
          <h1>{form.title}</h1>
          {form.description && <p className="sub">{form.description}</p>}
          <div className="chip-row" style={{ marginTop: 10 }}>
            <span className="stat-chip">
              <IconQuestion />
              <b>{form.questions.length}</b> question{form.questions.length === 1 ? '' : 's'}
            </span>
            <span className="stat-chip">
              <IconInbox />
              <b>{submissions.length}</b> submission{submissions.length === 1 ? '' : 's'}
            </span>
            <span className="stat-chip">
              <IconCalendar />
              created {formatDate(form.createdAt)}
            </span>
          </div>
        </div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <FormActions form={form} afterDelete="home" />
          <Link href={`/f/${form.id}`} className="btn btn-lg btn-primary">
            Fill out
            <IconArrow />
          </Link>
        </div>
      </div>

      <div className="card card-pad anim-in" style={{ animationDelay: '0.05s' }}>
        <div className="spread" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div className="row" style={{ gap: 12 }}>
            <span
              aria-hidden
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--brand-soft)',
                color: 'var(--brand-ink)',
                flex: '0 0 auto',
              }}
            >
              <IconShare />
            </span>
            <div>
              <h3 style={{ margin: 0 }}>Share this form</h3>
              <p className="field-help" style={{ margin: 0 }}>Anyone with the link can fill it out.</p>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <CopyLink id={form.id} />
            <a className="btn btn-sm" href={`/api/forms/${form.id}/export`}>
              <IconDownload />
              Export CSV
            </a>
          </div>
        </div>
      </div>

      <div className="anim-in" style={{ marginTop: 22, animationDelay: '0.1s' }}>
        <DigestCard formId={form.id} submissionCount={submissions.length} />
      </div>

      <h2 className="anim-in" style={{ margin: '0 0 14px', animationDelay: '0.14s' }}>
        Submissions {submissions.length > 0 && <span className="muted">({submissions.length})</span>}
      </h2>

      <SubmissionsView form={form} submissions={submissions} />
    </>
  );
}
