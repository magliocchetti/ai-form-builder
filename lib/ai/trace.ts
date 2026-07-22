import type { AiTrace, TurnUsage } from '../types';
import { getRepo } from '../db';

// ============================================================================
// AI observability. Wraps a single AI call (live or offline) and records one
// AiTrace regardless of outcome — recording failures (ok:false, zeroed
// tokens) is the point: it's the only way /ops shows an AI call that broke.
// ============================================================================

export interface TraceMeta {
  model: string;
  live: boolean;
  formId?: string;
}

// fn must resolve to a value carrying `usage` (TurnUsage-shaped) so token/cost
// accounting comes from the same real numbers already threaded through the
// call, never re-derived.
export async function traced<T extends { usage: TurnUsage }>(
  kind: AiTrace['kind'],
  meta: TraceMeta,
  fn: () => Promise<T>,
): Promise<T> {
  // Evals (scripts/eval.ts) drive this same code path to exercise the agent,
  // but they aren't real usage — persisting them would flood /ops (the SAME
  // traces table) with offline "eval-form" noise that buries live traces.
  // Read at call-time (not module-load-time) so it works regardless of import order.
  if (process.env.AFB_NO_TRACE === '1') return fn();
  const startedAt = Date.now();
  try {
    const result = await fn();
    getRepo().recordTrace({
      kind,
      model: result.usage.model,
      live: result.usage.live,
      formId: meta.formId,
      inputTokens: result.usage.inputTokens,
      cachedTokens: result.usage.cachedTokens,
      outputTokens: result.usage.outputTokens,
      costUsd: result.usage.costUsd,
      durationMs: Date.now() - startedAt,
      ok: true,
    });
    return result;
  } catch (err) {
    getRepo().recordTrace({
      kind,
      model: meta.model,
      live: meta.live,
      formId: meta.formId,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      durationMs: Date.now() - startedAt,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}
