# AI Form Builder

A small web app for **creating forms** — by hand, from a description, or from an uploaded document — and **completing them three ways**: traditional controls, a conversational AI assistant, or by uploading a document the AI reads. Either side accepts **one or several** documents at once, merged into a single result. Built for PartyPlace as a group-event-inquiry tool, but the form engine itself is generic.

## Quick start

```bash
npm install
npm run dev        # → http://localhost:3000
```

- **With `ANTHROPIC_API_KEY` set** (env var or `.env`): the assistant and document extraction run live on Claude — the chat panel's badge shows **LIVE · Claude**.
- **Without a key**: the app still fully works. A deterministic rule-based agent drives the same UI, endpoints, and evals at $0 — badge shows **OFFLINE · rules**. This isn't just a demo fallback: it's the failure-handling story for a missing key, an exhausted quota, or an Anthropic outage.
- **Persistence**: embedded SQLite (`better-sqlite3`) in `.data/`, auto-created and seeded with two example forms + submissions on first boot. If the native module can't build on your machine, an in-memory repo with the identical interface takes over so the app still boots — the dashboard shows an "in-memory" notice when this happens.

```bash
npm test           # 50-case unit suite (node:test)
npm run eval        # golden-conversation evals against the live agent code
npm run typecheck   # tsc --strict
npm run build        # production build
```

## Core requirements

- **Dashboard** (`/`): create a form, list existing forms with question/submission counts, open a form to view its submitted answers.
- **8 question types**: short text, long text, number, date, single-select (radio), dropdown, multi-select (checkboxes), yes/no — each with a required flag, options where applicable, and optional help text.
- **Persistence across restarts**: SQLite by default; every form, submission, AI trace, and cached digest survives a server restart.
- **Respondent page** (`/f/[id]`) with **traditional form controls** — every question type as a real, labeled, keyboard-accessible input.
- **AI assistant**, side by side with the form, that conducts a conversation, recognizes several answers at once when phrased naturally, revises an answer when the respondent changes their mind, tracks which questions are answered vs. still open, asks for missing required fields, and presents a summary for confirmation before submission.
- **Document upload**: drop one or more PDFs, images, or text files onto the assistant panel and the AI extracts whatever answers they support — merging across documents when more than one is dropped — with a per-field confidence rating and a supporting quote, then reports which required information is still missing.
- **Create a form from a document**: the same drop zone appears in the form builder — drop an existing paper form, a scanned intake sheet, or a brief (one file or several) and the AI drafts a matching digital form (title, description, question types, and options) straight into the editor.

## Completing a form

### Traditional controls

Every question type renders as a real input: text/number/date fields, a `<select>` for dropdowns, radio groups for single-select and yes/no, checkboxes for multi-select. Grouped-choice questions are real `<fieldset>`/`<legend>` pairs (not divs), so assistive tech announces them correctly, and every control gets a visible keyboard focus ring.

### The AI assistant

The chat panel and the form share one answer state — whichever path fills a field, both sides update. The assistant:

- extracts every answer present in a message, including several facts at once (`"birthday dinner for 25 on Aug 14, budget $90 a head, I'm Sam, sam at x dot com"` fills six fields from one tool call);
- revises an answer in place on a correction (`"actually make it 30 people"`) without re-asking anything already settled;
- always knows the current state — a fenced *app-state block* rebuilt every turn lists exactly which required and optional questions remain unanswered, so it never re-asks a field the respondent filled by hand;
- asks for the most important missing required field next, one or two at a time, mentioning the options for select questions;
- once every required question is answered, recaps all current answers and asks the respondent to confirm; and
- only after an explicit confirmation calls a `propose_submission` tool, which does nothing but surface the review card — a human presses Submit. The assistant never writes a submission itself.

Manual edits flow back into the assistant's context on its next turn (the app-state block reflects them), so either path — chat or form — works alone or interleaved.

### Document upload

Drop one or more PDFs, images, or text files (drag-and-drop or click; the dropzone is a real keyboard-operable button, and the picker/drop both accept multiple files at once) and the AI extracts what it can:

- each proposed field carries a **confidence** (high/medium/low) and a short **evidence** quote pulled verbatim from the document it came from;
- when several documents are dropped together, the extractor reads all of them in one pass and **merges** what it finds into a single proposal — if two documents mention the same field, it keeps the more explicit/complete value;
- after merging the proposal into the current answers, the response reports which required questions are still unanswered, so the assistant can chase exactly those next;
- the respondent reviews the extraction in a checklist card and applies only the fields they want.

Offline, the same document parser that drives the offline chat reads plain-text uploads (medium confidence, no evidence quote, last-document-wins on overlapping fields); PDFs and images need vision, so offline mode says so plainly rather than guessing.

The `samples/fill/` folder has ready-to-try inquiry documents in several formats so you can exercise this end to end: a formal **PDF** planning brief (`samples/fill/event-brief.pdf`), an event-flyer **image** (`samples/fill/party-flyer.jpg`), a text-message **screenshot** (`samples/fill/text-thread.png`), and a plain-text **email** (`samples/fill/inquiry-email.txt`). Some deliberately leave out a field or two (the flyer has no budget or contact email, the email has no budget), so the "still missing" report always has something to say. For the **multi-document merge**, drop `samples/fill/sarah-email.txt` and `samples/fill/sarah-details.png` together — two fragments of the same party (contact and date in the email, guest count and budget in the notes screenshot) that merge into one complete result.

### Creating a form from a document

The form builder's "Draft with AI" panel has the same shared drop zone: drop an existing form to digitize (a paper intake form, a scanned booking form) or a brief describing what to collect, and the AI turns it into a draft form — question labels, types, options, and required flags — ready to edit before you create it. Drop several documents together and they're combined into one coherent form (a form to replicate plus a brief of extra fields, for example).

The `samples/create/` folder also has documents for this direction: a **PDF** paper intake form to replicate (`samples/create/paper-intake-form.pdf`), a photographed/scanned booking form **image** (`samples/create/booking-form-scan.jpg`), and a plain-text **brief** describing a form to build (`samples/create/form-request.md`).

## Beyond the brief

- **"Draft with AI"** in the form builder — describe the form in a sentence, **or drop one or more documents**, and Claude drafts the title, description, and 3–12 questions straight into the editor, which you can still edit by hand before creating.
- **Answer provenance** — every field records whether it was filled manually, by the assistant, or from a document (`manual` / `assistant` / `document`, or `mixed` at the submission level); visible as per-field badges while filling and on every stored submission.
- **Model tiering + observability** — routine chat turns run on Haiku 4.5; a heuristic escalates correction/ambiguity turns ("actually…", "instead…", "wait…") to Sonnet 5, exactly where the cheap model is most likely to misapply a revision. Document extraction, form generation, and the submissions digest always use Sonnet 5 (one-shot, low-volume, accuracy matters). The system prompt is cached (`cache_control: ephemeral`), so repeat input bills at roughly a tenth of the fresh rate. Every call reports real usage (input/cached/output tokens, dollar cost, latency) — never estimated.
- **`/ops` observability** — every AI call, live or offline, success or failure, is traced into SQLite and surfaced on a dashboard with total spend, average latency, cache-read tokens, and the share of calls served by the cheap model. Failures are recorded too (zeroed usage, the error message), so a broken call doesn't just vanish. Evals run through the exact same trace wrapper but opt out via an env flag, so they never pollute this table with synthetic load.
- **Deterministic offline twin agent** — a rule-based parser that recognizes dates, money, guest counts, option text (with fuzzy matching and negation handling — "not good" never binds "Good"), yes/no, names, and free text, driving the identical event contract as the live agent. It's what runs with no API key, and it's what the evals assert against.
- **Golden-conversation evals + unit tests** — `npm run eval` runs 7 scripted conversations (multi-fact capture, corrections, fuzzy option matching, yes/no inference, natural-language dates, "never invent a value," confirm-then-propose-submit) directly against the same `runAssistantTurn` the app uses, offline and free by default, gating on failure; set `EVAL_LIVE=1` with a real key to run the identical scripts against Claude with looser (answers-only) assertions. `npm test` runs 47 `node:test` cases across validation, CSV export, the repository, the digest, lead-value estimation, and the offline parser.
- **AI submissions digest** — one click asks Claude to brief the form owner: distributions, ranges/medians, free-text themes with short quotes, anything actionable. Rendered through a small markdown-lite component (headings, bold, bullets) that never uses `dangerouslySetInnerHTML`, so model output can't inject markup. The digest is cached against a SHA-256 signature of the submission set — revisiting an unchanged form serves the cached brief with no model call and no charge; a changed submission set is flagged stale. Offline, the same brief format is produced from computed stats (option counts, min/median/max, date ranges) instead of a model call.
- **CSV export** — an RFC-4180-quoted, UTF-8-BOM download of every submission, one row per response, because that's what an ops team asks for in week one.
- **Lead-value estimate + ranking** — for any form that happens to ask a guest-count and a per-person-budget question (matched heuristically by label/id, no configuration needed), the app estimates the booking's dollar value and ranks submissions by it, with a trophy badge on the top lead and a "highest lead value" sort option.
- **Full form lifecycle** — edit a form in place (existing question ids and submissions stay mapped), duplicate it, or delete it (cascading to its submissions, cached digest, and traces) — not just create.
- **Submissions sort / filter / search** — sort by newest, oldest, or lead value; filter by source; free-text search across every answer and the uploaded document's filename.
- **Contact and bounded-number validation** — opt-in `email`/`phone` format checks on short-text questions and inclusive `min`/`max` bounds on number questions, enforced by the same validator everywhere an answer can arrive.
- **Accessibility pass** — real `fieldset`/`legend` grouping for radio/checkbox questions, a keyboard-operable drag-and-drop zone, `aria-live="polite"` on the chat transcript, `aria-required` on required controls, and strong `:focus-visible` rings throughout (mouse users never see them; keyboard users always do).
- **One validation gate the model can't bypass** — a hallucinated option, a malformed date, or an out-of-range number can't reach storage no matter which path produced it.

## Architecture

```text
lib/types.ts         Shared contracts: forms, questions, answers, provenance,
                      SSE protocol, extraction results, AI traces
lib/validate.ts       Single source of truth for answer validation — used by
                      the submission API, the AI agent's tools, the document
                      extractor, and the offline agent
lib/lead.ts           Lead-value heuristic (guests × budget per person) behind
                      the review-card chip, submission cards, and lead sort
lib/csv.ts            RFC-4180 CSV serialization for submission exports
lib/markdown.tsx      Safe markdown-lite renderer for the AI digest — never
                      dangerouslySetInnerHTML, so stray markup just prints
lib/db.ts             Repository interface; SQLite impl + in-memory fallback;
                      seeding; submissionsSignature (the digest cache key)
lib/seed.ts           Seed forms (stable ids "group-event-inquiry" and
                      "team-offsite-feedback") and example submissions
lib/ai/model.ts       Anthropic client, model tiering, pricing table, usage
                      accounting
lib/ai/agent.ts       The conversational agent — live tool-use loop + the
                      offline rule-based twin (also the evals' target)
lib/ai/extract.ts     One or more documents → proposed answers, merged (+
                      confidence, evidence, missing-required)
lib/ai/generate.ts    Form description, or one or more documents, → draft
                      schema ("Draft with AI")
lib/ai/digest.ts      All submissions → owner-facing brief (live) / computed
                      stats (offline)
lib/ai/trace.ts       Cost/latency/error trace wrapped around every AI call

app/api/forms/*        Forms CRUD (create, edit, cascading delete), per-form
                        submissions, cached digest, CSV export
app/api/{assistant,extract,generate-form,generate-form/from-document,mode}
                        Assistant chat (SSE), document extraction (multi-file),
                        form generation from a description, form generation
                        from one or more documents, and a live/offline status
                        endpoint
app/{page,ops,forms/*,f/[id]}
                        Dashboard, /ops observability, builder (create/edit),
                        form detail + submissions, respondent fill page

components/dropzone.tsx  Shared drag-and-drop / click-to-pick zone (multi-file),
                          used identically by the fill page and the builder
components/*             Fill page, traditional form panel, assistant chat
                          panel, digest card, copy-link, form builder,
                          edit/duplicate/delete actions, submissions view

scripts/eval.ts        Golden-conversation eval harness
test/*.test.ts         47-case unit suite (validate, csv, db, digest, lead,
                        the offline agent's message parser)
```

### How the assistant works

Each turn, the server rebuilds the model's context from scratch: a cached system prompt (form title, description, today's date, every question with its type/options/help, and behavior rules), the full transcript, and a fenced *app-state block* appended as a trusted, system-maintained message — current answers plus the exact list of unanswered required and optional question ids. That block is what lets the model see manual edits the respondent just made without re-asking for them.

The model acts through two per-form tools:

- `update_answers` — its schema is generated per form: every question id becomes an explicit, nullable, correctly-typed property, with `additionalProperties: false` at both levels, steering the model away from off-form keys or wrong-shaped values structurally. Every proposed value still passes through the same `validateAnswer` used everywhere else in the app; rejections are handed back to the model as the tool result so it can self-correct on the spot.
- `propose_submission` — takes no input and does nothing but flip the UI to the review card.

Events stream to the client over SSE: text deltas, answer patches (which drive the flash animation on the real form fields), the propose-submit signal, and a terminal event carrying the turn's model/token/cost usage.

### Engineering decisions & tradeoffs

- **SQLite over Postgres** — zero-setup for anyone cloning the repo, with real SQL persistence. The repository interface stays thin (eleven methods spanning forms, submissions, traces, and the digest cache) so production would swap in Postgres without touching anything above it. Questions live as a JSON column: a form is always read as a unit, never queried per-question, so normalizing them would add joins for no query the app runs.
- **Model tiering** — routine chat turns run on Haiku, a small fraction of a cent each; a regex heuristic escalates correction/ambiguity turns to Sonnet, exactly where the cheap model is most likely to misapply a revision. Extraction, generation, and the digest always use Sonnet (one-shot tasks where accuracy dominates and volume is low). Prompt caching on the system prompt cuts repeat-turn input cost.
- **Client-held conversation state** — the transcript and draft answers live in the browser; the server is stateless per turn. The right tradeoff at this scale (no session store, no cleanup); drafts would move server-side the moment resumable fills or partial-completion analytics matter.
- **Validation in exactly one place** — the model is never trusted to produce a valid value on its own. Every answer that reaches storage — a submitted form, an AI tool call, a document-extracted field — is normalized and checked by `lib/validate.ts` before it's kept, so a hallucinated option or malformed date can't land in the database.
- **Offline twin agent** — the deterministic fallback isn't demo sugar; it's the failure-handling story (no key, quota exhausted, API down), and because the evals run against this exact code path, it's also what keeps CI free and deterministic.
- **Schema enforcement in code, not in the API** — the first version set `strict: true` on the tool schemas; end-to-end testing surfaced grammar-compilation timeouts on a dynamic per-form schema this size (reproduced in isolation on two models). Since every tool value already funnels through `validateAnswer`, strict mode was never load-bearing — removing it took live turns from timeouts to 1–4 seconds. Validate at your own boundary; don't outsource an invariant you can't afford to lose.
- **Digest caching by content signature, not a timer** — a SHA-256 hash of the sorted submission ids is the cache key, so a form with no new responses re-serves the last brief for free indefinitely, while a single new submission invalidates it precisely, no TTL guesswork either way.

## Testing

- `npm test` — 50 `node:test` cases covering answer validation (formats, bounds, option matching, negation handling), CSV serialization, the repository layer, the digest (live and offline), lead-value estimation, the offline agent's message parser, and offline document-driven form generation + multi-document extraction merging. Fast, hermetic, no network.
- `npm run eval` — 7 golden conversations run directly against `runAssistantTurn`, the same function the `/api/assistant` route calls, so a regression in the agent shows up here before it ships. Offline by default (deterministic, gates the process on failure); `EVAL_LIVE=1` runs the identical scripts against Claude with lenient assertions, since live phrasing varies.

## What I'd build next

1. Postgres + migrations; server-side drafts (resumable fills, partial-completion analytics).
2. Auth + form ownership; respondent links with expiry.
3. Structured eval-set expansion + LLM-judged conversation quality alongside the exact-match answer checks.
4. Webhooks — Slack or email notification per submission (CSV export already ships; this is the next integration surface).
5. Per-document evidence in multi-file extraction (today's evidence quote doesn't say which of several uploaded documents it came from).

## Notes

Built with Next.js 15, React 19, and TypeScript (strict) on the Anthropic SDK. AI coding tools were used heavily and deliberately — architecture, contracts, prompts, and review are mine; I treat agents like a fast team I have to spec precisely and verify ruthlessly, which is roughly the job description for building AI products.
