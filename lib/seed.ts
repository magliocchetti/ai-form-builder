// Seed content: a PartyPlace-flavored event inquiry form (the kind a venue
// would send to a group-event lead) plus a generic second form, and a couple
// of example submissions so the dashboard isn't empty on first boot.
//
// Question ids are stable strings (not random) so seed submissions can
// reference them. Form ids are likewise stable, readable strings (not the
// usual random newId()) so demo links (/f/group-event-inquiry) keep working
// across a `rm -rf .data` reseed — see the seed() helper in lib/db.ts.

import type { Answers, Question, SubmissionMeta, SubmissionSource } from './types';

export const seedForms: { id: string; title: string; description: string; questions: Question[] }[] = [
  {
    id: 'group-event-inquiry',
    title: 'Group Event Inquiry',
    description:
      'Tell us about your event so we can match you with the right space, menu, and offer. Takes ~2 minutes — or just chat with the assistant.',
    questions: [
      { id: 'name', label: 'Your name', type: 'short_text', required: true },
      { id: 'email', label: 'Email address', type: 'short_text', required: true, help: 'We reply within one business day.' },
      { id: 'event_date', label: 'Event date', type: 'date', required: true },
      { id: 'party_size', label: 'Number of guests', type: 'number', required: true },
      {
        id: 'occasion', label: 'Occasion', type: 'dropdown', required: true,
        options: ['Birthday', 'Corporate event', 'Holiday party', 'Bachelor/Bachelorette', 'Graduation', 'Other'],
      },
      { id: 'budget_pp', label: 'Budget per person (USD)', type: 'number', required: true, help: 'Rough number is fine — food & drink combined.' },
      { id: 'neighborhood', label: 'Preferred neighborhood', type: 'short_text', required: false, help: 'e.g. West Village, Midtown, Williamsburg' },
      {
        id: 'vibe', label: 'Vibe', type: 'single_select', required: false,
        options: ['Casual', 'Upscale', 'Party / dancing', 'Quiet & intimate'],
      },
      {
        id: 'food_drink', label: 'Food & drink', type: 'multi_select', required: false,
        options: ['Seated dinner', 'Passed appetizers', 'Open bar', 'Drink tickets', 'Bringing a cake'],
      },
      { id: 'private_room', label: 'Do you need a private room?', type: 'yes_no', required: false },
      { id: 'notes', label: 'Anything else we should know?', type: 'long_text', required: false },
    ],
  },
  {
    id: 'team-offsite-feedback',
    title: 'Team Offsite Feedback',
    description: 'Quick pulse-check after last week’s offsite.',
    questions: [
      { id: 'name', label: 'Name', type: 'short_text', required: false },
      {
        id: 'rating', label: 'Overall, how was it?', type: 'single_select', required: true,
        options: ['Amazing', 'Good', 'Okay', 'Not great'],
      },
      { id: 'highlight', label: 'What was the highlight?', type: 'long_text', required: true },
      { id: 'again', label: 'Would you attend again?', type: 'yes_no', required: true },
      { id: 'improve', label: 'One thing to improve', type: 'long_text', required: false },
    ],
  },
];

export const seedSubmissions: {
  seedFormTitle: string;
  answers: Answers;
  source: SubmissionSource;
  meta: SubmissionMeta;
}[] = [
  {
    seedFormTitle: 'Group Event Inquiry',
    source: 'manual',
    meta: {},
    answers: {
      name: 'Marcus Lee',
      email: 'marcus@example.com',
      event_date: '2026-08-14',
      party_size: 25,
      occasion: 'Birthday',
      budget_pp: 90,
      neighborhood: 'West Village',
      vibe: 'Party / dancing',
      food_drink: ['Passed appetizers', 'Open bar'],
      private_room: true,
      notes: 'It’s a surprise party — please don’t call after 6pm!',
    },
  },
  {
    seedFormTitle: 'Group Event Inquiry',
    source: 'mixed',
    meta: {
      assistantTurns: 5,
      costUsd: 0.0104,
      filledBy: {
        name: 'assistant', email: 'assistant', event_date: 'assistant', party_size: 'assistant',
        occasion: 'assistant', budget_pp: 'manual', vibe: 'assistant',
      },
    },
    answers: {
      name: 'Priya Natarajan',
      email: 'priya.n@example.com',
      event_date: '2026-09-03',
      party_size: 40,
      occasion: 'Corporate event',
      budget_pp: 75,
      vibe: 'Upscale',
    },
  },
];
