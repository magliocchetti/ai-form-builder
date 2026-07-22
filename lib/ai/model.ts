import Anthropic from '@anthropic-ai/sdk';
import type { TurnUsage } from '../types';

// ============================================================================
// Model layer — provider-agnostic in spirit; this app uses Claude.
//
//   • Tiering: chat turns run on a cheap model (Haiku). A turn escalates to the
//     smarter model (Sonnet) only when the last user message reads like a
//     correction / change-of-mind — exactly where the cheap model tends to err
//     when re-applying an answer. Document extraction & form generation always
//     use the smart model (one-shot, accuracy matters, low volume).
//   • Prompt caching: the stable system prefix is cached; cache reads bill at
//     ~10% of input. Cost is measured from real usage, never estimated.
//   • Offline: with no API key the whole AI layer runs deterministic rules at $0
//     against the same contracts, so the app + evals work with zero setup.
// ============================================================================

export const CHAT_MODEL = process.env.CHAT_MODEL ?? 'claude-haiku-4-5';
export const SMART_MODEL = process.env.SMART_MODEL ?? 'claude-sonnet-5';

export const isLive = (): boolean => !!process.env.ANTHROPIC_API_KEY;

let _client: Anthropic | null = null;
export function getClient(): Anthropic {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  return _client;
}

// $/1M tokens. `cache` is the cache-READ price (~10% of input). Cache WRITES
// bill at 1.25× the base input rate (handled in costUsd).
export const PRICES: Record<string, { in: number; cache: number; out: number }> = {
  'claude-haiku-4-5': { in: 1, cache: 0.1, out: 5 },
  'claude-sonnet-5': { in: 3, cache: 0.3, out: 15 },
};
const priceFor = (model: string) => PRICES[model] ?? PRICES[SMART_MODEL] ?? { in: 3, cache: 0.3, out: 15 };

export function costUsd(model: string, freshIn: number, cachedIn: number, out: number, cacheWrite = 0): number {
  const p = priceFor(model);
  return (freshIn * p.in + cacheWrite * p.in * 1.25 + cachedIn * p.cache + out * p.out) / 1_000_000;
}

// Escalate corrections/ambiguity to the smart model. Haiku is great at the
// happy path ("30 people, next Friday") but misfires when a turn asks it to
// *revise* prior state ("actually, make it 30" / "no, brunch instead").
const AMBIGUITY = /\b(actually|instead|change|wait|no,|not sure|either|nevermind|never mind|hmm|scratch that|on second thought)\b/i;

export function routeTurn(lastUserText: string): { model: string; reason: string } {
  if (AMBIGUITY.test(lastUserText ?? '')) return { model: SMART_MODEL, reason: 'correction / ambiguity — escalated' };
  return { model: CHAT_MODEL, reason: 'routine turn' };
}

// --- TurnUsage accounting ---------------------------------------------------
export function zeroUsage(model: string, live: boolean): TurnUsage {
  return { model, live, inputTokens: 0, cachedTokens: 0, outputTokens: 0, costUsd: 0 };
}

// Fold one Anthropic usage block into a running TurnUsage (accumulates across
// loop iterations). `inputTokens` tracks full-price input + cache writes;
// `cachedTokens` tracks cache reads; cost is the real, per-model figure.
export function addUsage(
  acc: TurnUsage,
  model: string,
  u: {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
  } | null | undefined,
): void {
  if (!u) return;
  const freshIn = u.input_tokens ?? 0;
  const cacheWrite = u.cache_creation_input_tokens ?? 0;
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const out = u.output_tokens ?? 0;
  acc.inputTokens += freshIn + cacheWrite;
  acc.cachedTokens += cacheRead;
  acc.outputTokens += out;
  acc.costUsd += costUsd(model, freshIn, cacheRead, out, cacheWrite);
}
