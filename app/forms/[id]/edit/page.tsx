import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/db';
import FormBuilder from '@/components/form-builder';

// Always reflect the current form when editing (no stale prefill after a save).
export const dynamic = 'force-dynamic';

export default async function EditFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const form = getRepo().getForm(id);
  if (!form) notFound();

  return <FormBuilder mode="edit" formId={form.id} initialForm={form} />;
}
