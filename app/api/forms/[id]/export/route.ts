import { getRepo } from '@/lib/db';
import { buildCsv } from '@/lib/csv';

// GET → a text/csv attachment of every submission for this form. One row per
// submission; header row is "Submitted at, Source" plus each question label.

type Params = { params: Promise<{ id: string }> };

function slugifyTitle(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'form';
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  const form = repo.getForm(id);
  if (!form) return Response.json({ error: 'Form not found' }, { status: 404 });

  const csv = buildCsv(form, repo.listSubmissions(id));
  const filename = `${slugifyTitle(form.title)}-submissions.csv`;
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
