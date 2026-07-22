import { NextResponse } from 'next/server';
import { getRepo } from '@/lib/db';
import { parseFormInput } from './_validation';

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET() {
  return NextResponse.json(getRepo().listForms());
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad('Request body must be JSON');
  }

  const parsed = parseFormInput(body);
  if (!parsed.ok) return bad(parsed.error);

  const form = getRepo().createForm(parsed.value);
  return NextResponse.json(form, { status: 201 });
}
