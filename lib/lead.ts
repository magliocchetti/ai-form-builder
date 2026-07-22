// ============================================================================
// Lead value — the marketplace's key signal.
//
// For a group-event inquiry, the single most important number a venue cares
// about is "how much is this booking worth": guests × per-person budget. This
// module finds those two questions heuristically (so it works on any form that
// happens to ask them) and, when both are answered with positive numbers,
// returns the estimated event value. On any other form it returns null, so the
// UI simply shows nothing — no configuration required.
//
// Pure + dependency-free (types only). The heuristics mirror the spirit of the
// guestQ/budgetQ matchers in lib/ai/agent.ts, but are defined locally on
// purpose: this file must not depend on the agent.
// ============================================================================

import type { Answers, AnswerValue, FormDef, Question } from './types';

// Guest-count question: "Number of guests", "party size", "how many people"…
const GUEST_RE = /guests?|people|ppl|party.?size|attend/i;
// Per-person budget question: "Budget per person", "$/pp", "price a head"…
const BUDGET_RE = /budget|per.?person|\bpp\b|a.?head|price/i;

// A question matches when it's a number question and either its label OR its id
// hits the pattern (ids are often terse like `budget_pp` where the label isn't).
function matches(q: Question, re: RegExp): boolean {
  return q.type === 'number' && (re.test(q.label) || re.test(q.id));
}

// Coerce a stored answer to a strictly-positive number, or null. Number
// questions store real numbers post-validation, but we stay defensive and also
// accept a numeric string (stripping $ , and whitespace) just in case.
function positiveNumber(v: AnswerValue | undefined): number | null {
  const n =
    typeof v === 'number'
      ? v
      : typeof v === 'string'
        ? Number(v.replace(/[$,\s]/g, ''))
        : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export interface LeadValue {
  value: number;     // guests * perPerson
  guests: number;
  perPerson: number;
}

// Estimate the dollar value of a lead from its answers. Returns null unless the
// form has both a guest-count and a per-person-budget number question AND both
// are answered with positive numbers — so generic forms surface nothing.
export function estimatedLeadValue(form: FormDef, answers: Answers): LeadValue | null {
  const guestQ = form.questions.find((q) => matches(q, GUEST_RE));
  if (!guestQ) return null;
  // Exclude the guest question so a form asking only one of the two can't have
  // the same field satisfy both roles.
  const budgetQ = form.questions.find((q) => q.id !== guestQ.id && matches(q, BUDGET_RE));
  if (!budgetQ) return null;

  const guests = positiveNumber(answers[guestQ.id]);
  const perPerson = positiveNumber(answers[budgetQ.id]);
  if (guests === null || perPerson === null) return null;

  return { value: guests * perPerson, guests, perPerson };
}

// Whole-dollar USD, thousands-separated: 2700 -> "$2,700". No cents (event
// values are estimates; cents would be false precision).
export function formatUsd(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}
