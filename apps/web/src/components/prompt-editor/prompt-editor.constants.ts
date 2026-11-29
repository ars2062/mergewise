import type { PromptKind } from '@mergewise/shared';

export const PROMPT_KIND_INFO: Record<
  PromptKind,
  { label: string; description: string }
> = {
  review: {
    label: 'Review',
    description:
      'Instructions for reviewing a merge request and writing findings.',
  },
  'thread-reply': {
    label: 'Thread reply',
    description:
      'How the bot answers when someone replies to one of its comments, and when it resolves the thread.',
  },
  'mr-title': {
    label: 'MR title',
    description: 'How titles are written when the title marker is used.',
  },
  ask: {
    label: 'Questions',
    description: 'How the bot answers `/ai-review ask …` comments.',
  },
  'mr-description': {
    label: 'MR description',
    description:
      'How descriptions are written when the description marker is used.',
  },
};
