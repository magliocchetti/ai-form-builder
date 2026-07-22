import { getRepo, submissionsSignature } from '@/lib/db';
import { digestSubmissions } from '@/lib/ai/digest';

// AI (or offline-deterministic) brief of every submission this form has received.
// The digest is cached by a signature of the submission set, so an unchanged
// form is never re-summarized (and never re-charged) unless the caller forces it.
//
// GET  → the cached digest if one exists ({ summary:null } otherwise), flagged
//        `stale` when submissions have changed since it was generated.
// POST → returns the cache untouched when it's fresh (no model call, no trace);
//        otherwise generates, persists, and returns a new one. { force:true }
//        always regenerates.

type Params = { params: Promise<{ id: string }> };

function usageOf(model: string, costUsd: number) {
  return { model, live: false, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costUsd };
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  const form = repo.getForm(id);
  if (!form) return Response.json({ error: 'Form not found' }, { status: 404 });

  const stored = repo.getDigest(id);
  if (!stored) return Response.json({ summary: null });

  const signature = submissionsSignature(repo.listSubmissions(id));
  return Response.json({
    summary: stored.summary,
    usage: usageOf(stored.model, stored.costUsd),
    cached: true,
    stale: stored.signature !== signature,
    generatedAt: stored.createdAt,
  });
}

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const repo = getRepo();
  const form = repo.getForm(id);
  if (!form) return Response.json({ error: 'Form not found' }, { status: 404 });

  const submissions = repo.listSubmissions(id);
  if (submissions.length === 0) return Response.json({ error: 'No submissions yet' }, { status: 400 });

  const body = (await req.json().catch(() => ({}))) as { force?: boolean } | null;
  const force = body?.force === true;
  const signature = submissionsSignature(submissions);

  // Fresh cache and not forced → serve it without touching the model (no trace, no cost).
  const stored = repo.getDigest(id);
  if (stored && stored.signature === signature && !force) {
    return Response.json({
      summary: stored.summary,
      usage: usageOf(stored.model, 0),
      cached: true,
      stale: false,
      generatedAt: stored.createdAt,
    });
  }

  try {
    const { summary, usage } = await digestSubmissions(form, submissions);
    repo.saveDigest(id, { signature, summary, model: usage.model, costUsd: usage.costUsd });
    return Response.json({
      summary,
      usage,
      cached: false,
      stale: false,
      generatedAt: repo.getDigest(id)?.createdAt ?? new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Digest failed';
    return Response.json({ error: message }, { status: 500 });
  }
}
