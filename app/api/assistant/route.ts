import { getRepo } from '@/lib/db';
import { runAssistantTurn } from '@/lib/ai/agent';
import type { AssistantEvent, AssistantRequest } from '@/lib/types';

// Node runtime (default) — required for better-sqlite3 and the Anthropic SDK.
// Streams AssistantEvents as SSE so the client can render text token-by-token
// and apply answer patches as the agent works.

function badRequest(error: string, status = 400) {
  return Response.json({ error }, { status });
}

export async function POST(req: Request) {
  let body: AssistantRequest;
  try {
    body = (await req.json()) as AssistantRequest;
  } catch {
    return badRequest('Request body must be JSON');
  }

  const { formId, messages, answers } = body;
  if (typeof formId !== 'string' || !formId) return badRequest('formId is required');
  if (!Array.isArray(messages) || messages.length === 0) return badRequest('messages must be a non-empty array');
  if (answers == null || typeof answers !== 'object' || Array.isArray(answers)) return badRequest('answers must be an object');

  const form = getRepo().getForm(formId);
  if (!form) return badRequest(`No form ${formId}`, 404);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AssistantEvent) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      try {
        const result = await runAssistantTurn(form, messages, answers, send);
        // The route owns the terminal 'done' event, carrying the final state.
        send({ type: 'done', answers: result.answers, usage: result.usage });
      } catch (err) {
        // Degrade a mid-stream failure to an error event, never a hung socket.
        const message = err instanceof Error ? err.message : 'Assistant failed';
        send({ type: 'error', message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
