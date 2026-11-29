import { parseTaggedText } from '../agent/guardrail.util.js';
import type { Discussion } from '../scm/index.js';

const MAX_DISMISSAL_LENGTH = 100;
const NEGATION = /\b(?:don'?t|do not|not|never|no need to)\s+$/i;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether a reply plainly dismisses a bot comment: short, not a question, and containing a
 * dismissal keyword as a word that isn't negated ("don't ignore" doesn't count).
 */
export const isExplicitDismissal = (text: string, keywords: string[]) => {
  const reply = text.trim();
  if (!reply || reply.length > MAX_DISMISSAL_LENGTH || reply.includes('?')) {
    return false;
  }
  return keywords.some((keyword) => {
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}_-])${escape(keyword)}(?=$|[^\\p{L}\\p{N}_-])`,
      'giu',
    );
    for (const match of reply.matchAll(pattern)) {
      const before = reply.slice(0, match.index + match[1].length);
      if (!NEGATION.test(before)) return true;
    }
    return false;
  });
};

/** Whether the bot started the discussion. */
export const isBotThread = (discussion: Discussion, botUsername: string) =>
  discussion.notes[0]?.authorUsername === botUsername;

/** The tag of a bot comment, read from its text. */
export const threadTag = (discussion: Discussion) =>
  parseTaggedText(discussion.notes[0]?.body ?? '')?.tag ?? null;

/**
 * The bot's discussions that are still open and can be resolved.
 */
export const openBotThreads = (
  discussions: Discussion[],
  botUsername: string,
) =>
  discussions.filter(
    (discussion) =>
      isBotThread(discussion, botUsername) &&
      discussion.isResolvable &&
      !discussion.isResolved,
  );
