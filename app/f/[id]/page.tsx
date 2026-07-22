import { notFound } from 'next/navigation';
import { getRepo } from '@/lib/db';
import { FillPage } from '@/components/fill-page';

export const dynamic = 'force-dynamic';

export default async function FillFormRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const form = getRepo().getForm(id);
  if (!form) notFound();
  return <FillPage form={form} />;
}
