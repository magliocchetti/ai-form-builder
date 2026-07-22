// ============================================================================
// Shared contracts. Everything that crosses a boundary — API route ↔ page,
// agent ↔ UI, db ↔ code — is typed here, so the traditional form, the AI
// assistant, and the document extractor all speak the same language.
// ============================================================================

export type QuestionType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'date'
  | 'single_select' // radio buttons
  | 'dropdown'      // <select>
  | 'multi_select'  // checkboxes
  | 'yes_no';

export interface Question {
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  options?: string[]; // single_select | dropdown | multi_select
  help?: string;      // shown under the label; also given to the AI as context

  // --- Optional constraints (backward compatible: absent = old behavior) -----
  // These refine validation/UI for specific field kinds. Existing forms that
  // omit them are completely unaffected — every consumer treats them as opt-in.
  format?: 'email' | 'phone'; // short_text: validate as a contact field
  min?: number;               // number: inclusive lower bound
  max?: number;               // number: inclusive upper bound
  futureOnly?: boolean;       // date: an event date shouldn't be in the past
                              // (soft UI warning only — never a hard validation block)
}

export interface FormDef {
  id: string;
  title: string;
  description: string;
  questions: Question[];
  createdAt: string; // ISO 8601
}

export interface FormSummary extends FormDef {
  submissionCount: number;
}

// A single answer value. `null`/absent = unanswered. multi_select = string[].
// yes_no = boolean. number = number. Everything else = string.
export type AnswerValue = string | number | boolean | string[] | null;
export type Answers = Record<string, AnswerValue>;

// Provenance: who filled each field. Powers the per-field badges and the
// submission's overall source label.
export type AnswerSource = 'manual' | 'assistant' | 'document';
export type FilledBy = Record<string, AnswerSource>;
export type SubmissionSource = AnswerSource | 'mixed';

export interface SubmissionMeta {
  filledBy?: FilledBy;
  docName?: string;         // when a document contributed answers
  assistantTurns?: number;  // chat turns used, if any
  costUsd?: number;         // total AI spend for this submission (0 offline)
}

export interface Submission {
  id: string;
  formId: string;
  answers: Answers;
  source: SubmissionSource;
  createdAt: string;
  meta: SubmissionMeta;
}

// ---------------------------------------------------------------------------
// Assistant chat — request body + SSE event protocol for POST /api/assistant.
// The client owns the transcript and current answers; the server runs one
// agent turn (with tools) and streams events back.
// ---------------------------------------------------------------------------

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantRequest {
  formId: string;
  messages: ChatMessage[]; // full transcript, last entry is the new user turn
  answers: Answers;        // current form state (may include manual edits)
  filledBy: FilledBy;
}

export interface TurnUsage {
  model: string;
  live: boolean; // false = offline rule-based agent
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  costUsd: number;
}

export type AssistantEvent =
  | { type: 'text'; delta: string }
  // Emitted whenever the agent's update_answers tool call is applied.
  // `patch` is what changed this call (null value = cleared); `answers` is the
  // full post-patch state.
  | { type: 'answers'; patch: Answers; answers: Answers }
  // The agent has recapped all answers and asked the respondent to confirm;
  // UI should surface the review-and-submit card.
  | { type: 'propose_submit' }
  | { type: 'done'; answers: Answers; usage: TurnUsage }
  | { type: 'error'; message: string };

// ---------------------------------------------------------------------------
// Document extraction — POST /api/extract (multipart: file + formId + answers)
// ---------------------------------------------------------------------------

export type Confidence = 'high' | 'medium' | 'low';

export interface ExtractedField {
  value: AnswerValue;
  confidence: Confidence;
  evidence?: string; // short quote from the document supporting the value
}

export interface ExtractResult {
  proposed: Record<string, ExtractedField>; // keyed by question id
  missingRequired: string[];                // question ids still unanswered after applying proposals
  note: string;                             // one-line human summary
  usage: TurnUsage;
}

// ---------------------------------------------------------------------------
// AI form generation — POST /api/generate-form ({ description }) → GeneratedForm
// The builder page pours this into its editable state; ids assigned client-side.
// ---------------------------------------------------------------------------

export interface GeneratedQuestion {
  label: string;
  type: QuestionType;
  required: boolean;
  options?: string[];
  help?: string;
  // Same opt-in constraints as Question (see above). Optional so the generator
  // may emit them (e.g. format:'email' for a contact field) without any
  // existing consumer being forced to handle them.
  format?: 'email' | 'phone';
  min?: number;
  max?: number;
  futureOnly?: boolean;
}

export interface GeneratedForm {
  title: string;
  description: string;
  questions: GeneratedQuestion[];
}

// ---------------------------------------------------------------------------
// AI observability — one record per AI call (live or offline), surfaced at
// /ops. Recorded even on failure so cost/error visibility never depends on
// the happy path.
// ---------------------------------------------------------------------------

export interface AiTrace {
  id: string;
  at: string; // ISO 8601
  kind: 'chat' | 'extract' | 'generate' | 'digest';
  model: string;
  live: boolean;
  formId?: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  ok: boolean;
  error?: string;
}
