'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormDef } from '@/lib/types';

// --- Inline icons (presentational, no dependencies) --------------------------
function IconPencil() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <path d="M4 20h4l10-10a2 2 0 00-4-4L4 16v4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13.5 6.5l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function IconCopy() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
      <rect x="9" y="9" width="11" height="11" rx="2.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M15 9V6.2A2.2 2.2 0 0012.8 4H6.2A2.2 2.2 0 004 6.2v6.6A2.2 2.2 0 006.2 15H9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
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

// The fields needed to edit/duplicate/delete a form. FormSummary (dashboard) and
// FormDef (detail) both satisfy this.
export type FormActionsForm = Pick<FormDef, 'id' | 'title' | 'description' | 'questions'>;

export interface FormActionsProps {
  form: FormActionsForm;
  // Where to go once the form is deleted: 'refresh' re-renders the current route
  // (dashboard), 'home' navigates away (detail page, whose form no longer exists).
  afterDelete?: 'refresh' | 'home';
}

// Edit / Duplicate / Delete controls for a form, using the shared .icon-btn look.
// Rendered from server components (dashboard card, detail header); all mutations
// happen client-side against the forms API.
export default function FormActions({ form, afterDelete = 'refresh' }: FormActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<null | 'duplicate' | 'delete'>(null);

  async function duplicate() {
    if (busy) return;
    setBusy('duplicate');
    try {
      // Copy the full definition (questions carry their ids + any constraints, so
      // the copy is faithful — the new form gets its own id namespace).
      const res = await fetch('/api/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${form.title} (copy)`,
          description: form.description,
          questions: form.questions,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data) {
        throw new Error((data as { error?: string })?.error ?? 'Could not duplicate the form.');
      }
      router.push(`/forms/${(data as { id: string }).id}`);
      router.refresh();
    } catch (e) {
      setBusy(null);
      window.alert(e instanceof Error ? e.message : 'Could not duplicate the form.');
    }
  }

  async function remove() {
    if (busy) return;
    const ok = window.confirm(
      `Delete “${form.title}”? This also deletes its submissions and can't be undone.`,
    );
    if (!ok) return;
    setBusy('delete');
    try {
      const res = await fetch(`/api/forms/${form.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);
        throw new Error((data as { error?: string })?.error ?? 'Could not delete the form.');
      }
      if (afterDelete === 'home') router.push('/');
      else router.refresh();
    } catch (e) {
      setBusy(null);
      window.alert(e instanceof Error ? e.message : 'Could not delete the form.');
    }
  }

  return (
    <div className="row" style={{ gap: 6 }}>
      <Link
        href={`/forms/${form.id}/edit`}
        className="icon-btn"
        title="Edit form"
        aria-label={`Edit ${form.title}`}
      >
        <IconPencil />
      </Link>
      <button
        type="button"
        className="icon-btn"
        title="Duplicate form"
        aria-label={`Duplicate ${form.title}`}
        onClick={duplicate}
        disabled={busy !== null}
      >
        <IconCopy />
      </button>
      <button
        type="button"
        className="icon-btn icon-btn-danger"
        title="Delete form"
        aria-label={`Delete ${form.title}`}
        onClick={remove}
        disabled={busy !== null}
      >
        <IconTrash />
      </button>
    </div>
  );
}
