// ============================================================================
// Golden-conversation evals for the form-filling agent. Runs the agent DIRECTLY
// (no HTTP, no Next) against the seeded "Group Event Inquiry" form.
//
// Default: OFFLINE (deterministic rules) — we delete ANTHROPIC_API_KEY so the
// run is reproducible and free, and these seven cases MUST all pass (a failure
// exits non-zero, so it can gate CI). With EVAL_LIVE=1 and a real key present,
// the same scripts run against Claude; live assertions are lenient (answers
// only, extras allowed, no submit/absent checks) since phrasing varies.
// ============================================================================

import { runAssistantTurn } from '../lib/ai/agent';
import type { AgentTurnResult } from '../lib/ai/agent';
import { isLive } from '../lib/ai/model';
import { seedForms } from '../lib/seed';
import { isAnswered } from '../lib/validate';
import type { AnswerValue, Answers, ChatMessage, FormDef } from '../lib/types';

const LIVE = process.env.EVAL_LIVE === '1';
if (!LIVE) delete process.env.ANTHROPIC_API_KEY; // force the deterministic path
process.env.AFB_NO_TRACE = '1'; // evals must not pollute the /ops traces table
const live = isLive();

// The eval form is seedForms[0] with a synthetic id (createForm assigns real
// ids at runtime; the agent only needs the shape + stable question ids).
const src = seedForms[0];
const form: FormDef = {
  id: 'eval-form',
  title: src.title,
  description: src.description,
  questions: src.questions,
  createdAt: new Date().toISOString(),
};

interface EvalCase {
  name: string;
  turns: string[];
  expect: Answers; // required subset of the final answer state
  absent?: string[]; // ids that MUST remain unanswered (no invented values)
  proposedSubmit?: boolean; // default false
}

const cases: EvalCase[] = [
  {
    name: 'multi-fact single message',
    turns: ["Birthday for 25 people on 2026-08-14, I'm Sam, sam@x.com, $90 a head"],
    expect: {
      name: 'Sam',
      email: 'sam@x.com',
      event_date: '2026-08-14',
      party_size: 25,
      occasion: 'Birthday',
      budget_pp: 90,
    },
  },
  {
    name: 'correction overwrites a prior answer',
    turns: ['25 people for the party', 'actually make it 30 people'],
    expect: { party_size: 30 },
  },
  {
    name: 'multi_select option matching (fuzzy)',
    turns: ['we want an open bar and passed apps'],
    expect: { food_drink: ['Open bar', 'Passed appetizers'] },
  },
  {
    name: 'yes/no by keyword + affirmative',
    turns: ['yes we need a private room'],
    expect: { private_room: true },
  },
  {
    name: 'month-name date → ISO',
    turns: ['December 11'],
    expect: { event_date: '2026-12-11' },
  },
  {
    name: 'no invented values for untouched required fields',
    turns: ["It's a birthday party"],
    expect: { occasion: 'Birthday' },
    absent: ['name', 'email', 'event_date', 'party_size', 'budget_pp'],
  },
  {
    name: 'confirm after recap proposes submission',
    turns: [
      "I'm Jordan, jordan@example.com, birthday for 20 on 2026-09-05, budget is $80 per person",
      'looks good',
    ],
    expect: {
      name: 'Jordan',
      email: 'jordan@example.com',
      event_date: '2026-09-05',
      party_size: 20,
      occasion: 'Birthday',
      budget_pp: 80,
    },
    proposedSubmit: true,
  },
];

// multi_select is order-insensitive; everything else is strict equality.
function valueEq(actual: AnswerValue | undefined, expected: AnswerValue): boolean {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    const a = [...actual].map(String).sort();
    const b = [...expected].map(String).sort();
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  return actual === expected;
}

async function runCase(c: EvalCase): Promise<{ ok: boolean; details: string[] }> {
  const messages: ChatMessage[] = [];
  let answers: Answers = {};
  let last: AgentTurnResult | null = null;

  // Drive a real multi-turn conversation: feed each user turn, then append the
  // agent's reply to the transcript (its recap is what unlocks "looks good").
  for (const turn of c.turns) {
    messages.push({ role: 'user', content: turn });
    last = await runAssistantTurn(form, messages, answers, () => {});
    answers = last.answers;
    messages.push({ role: 'assistant', content: last.text });
  }

  const details: string[] = [];
  let ok = true;

  for (const [qid, exp] of Object.entries(c.expect)) {
    if (!valueEq(answers[qid], exp)) {
      ok = false;
      details.push(`${qid}: expected ${JSON.stringify(exp)}, got ${JSON.stringify(answers[qid])}`);
    }
  }

  // Strict guardrails only offline; live phrasing is too variable to assert.
  if (!live) {
    for (const qid of c.absent ?? []) {
      if (isAnswered(answers[qid])) {
        ok = false;
        details.push(`${qid}: expected UNANSWERED, got ${JSON.stringify(answers[qid])}`);
      }
    }
    const want = !!c.proposedSubmit;
    if ((last?.proposedSubmit ?? false) !== want) {
      ok = false;
      details.push(`proposedSubmit: expected ${want}, got ${last?.proposedSubmit ?? false}`);
    }
  }

  return { ok, details };
}

async function main() {
  console.log(`\nForm-filling agent evals — ${live ? 'LIVE (Claude)' : 'OFFLINE (rules)'} mode\n`);
  let passed = 0;
  for (const c of cases) {
    const { ok, details } = await runCase(c);
    if (ok) passed++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${c.name}`);
    for (const d of details) console.log(`          ${d}`);
  }
  console.log(`\n${passed}/${cases.length} passed\n`);

  // Offline is the contract we guarantee — fail the process so CI/demo catches
  // any regression in the deterministic parser. Live is informational.
  if (!live && passed < cases.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
