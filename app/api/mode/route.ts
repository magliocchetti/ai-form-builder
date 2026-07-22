import { getRepo } from '@/lib/db';
import { CHAT_MODEL, SMART_MODEL, isLive } from '@/lib/ai/model';

// Small status endpoint so the UI can show a live/offline badge and the models
// in play — one fetch, no secrets exposed.

export async function GET() {
  return Response.json({
    live: isLive(),
    chatModel: CHAT_MODEL,
    smartModel: SMART_MODEL,
    dbBackend: getRepo().backend,
  });
}
