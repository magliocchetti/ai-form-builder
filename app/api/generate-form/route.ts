import { generateForm } from '@/lib/ai/generate';

// POST { description } → GeneratedForm draft for the builder page.

export async function POST(req: Request) {
  let body: { description?: unknown };
  try {
    body = (await req.json()) as { description?: unknown };
  } catch {
    return Response.json({ error: 'Request body must be JSON' }, { status: 400 });
  }

  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length < 3 || description.length > 2000) {
    return Response.json({ error: 'description must be 3–2000 characters' }, { status: 400 });
  }

  try {
    const form = await generateForm(description);
    return Response.json(form);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Generation failed';
    return Response.json({ error: message }, { status: 500 });
  }
}
