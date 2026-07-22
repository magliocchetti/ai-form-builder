import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/db';
import { parseFormInput } from '../_validation';

type Params = { params: Promise<{ id: string }> };

// PATCH → replace a form's title / description / questions in place. Reuses the
// exact same validation (incl. the optional format/min/max/futureOnly fields) as
// POST /api/forms, so the create and edit paths can never drift apart.
export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  if (!repo.getForm(id)) return NextResponse.json({ error: 'Form not found' }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON' }, { status: 400 });
  }

  const parsed = parseFormInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const updated = repo.updateForm(id, parsed.value);
  // updateForm returns null only if the form vanished between the check above and
  // now — treat it as a 404 rather than a 500.
  if (!updated) return NextResponse.json({ error: 'Form not found' }, { status: 404 });
  return NextResponse.json(updated, { status: 200 });
}

// DELETE → remove the form and cascade (submissions, cached digest, traces).
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const deleted = getRepo().deleteForm(id);
  if (!deleted) return NextResponse.json({ error: 'Form not found' }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
