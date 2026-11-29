import type { DataSource } from 'typeorm';

import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { commentBody } from '../reviews/delivery.service.js';
import type { Discussion } from '../scm/index.js';
import { isBotThread, threadTag } from './thread.util.js';

/**
 * Maps each bot-started discussion to its {@link ReviewComment}. Draft notes the human has since
 * submitted are linked by their text; bot threads without a record (older or manual) get one.
 * @returns Comment per discussion id.
 */
export const linkBotThreads = async (
  dataSource: DataSource,
  target: { projectId: string; mrIid: number; botUsername: string },
  discussions: Discussion[],
) => {
  const repo = dataSource.getRepository(ReviewComment);
  const comments = await repo.find({
    where: {
      projectId: target.projectId,
      mrIid: target.mrIid,
      kind: 'finding',
    },
    relations: { finding: true },
  });
  const linked = new Map<string, ReviewComment>();

  for (const discussion of discussions) {
    if (!isBotThread(discussion, target.botUsername)) continue;
    const firstNote = discussion.notes[0];
    let comment =
      comments.find((c) => c.discussionId === discussion.id) ??
      comments.find(
        (c) =>
          !c.discussionId &&
          c.draftNoteId &&
          c.finding &&
          commentBody(c.finding) === firstNote.body.trim(),
      );
    if (comment && !comment.discussionId) {
      comment.discussionId = discussion.id;
      comment.noteId = firstNote.id;
      comment = await repo.save(comment);
    }
    if (!comment) {
      comment = await repo.save(
        repo.create({
          projectId: target.projectId,
          mrIid: target.mrIid,
          kind: 'finding',
          tag: threadTag(discussion),
          discussionId: discussion.id,
          noteId: firstNote.id,
        }),
      );
      comments.push(comment);
    }
    linked.set(discussion.id, comment);
  }
  return linked;
};
