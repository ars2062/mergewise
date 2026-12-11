import type {
  FindingDto,
  InboxReviewDto,
  PostFindingsBody,
  PostFindingsResultDto,
  UpdateFindingBody,
} from '@mergewise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from './client.util';

const INBOX_KEY = ['inbox'];

export const useInboxQuery = (includeRejected = false) =>
  useQuery({
    queryKey: [...INBOX_KEY, includeRejected],
    queryFn: () =>
      api<InboxReviewDto[]>(`/inbox?includeRejected=${includeRejected}`),
  });

const useInvalidateInbox = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: INBOX_KEY });
};

export const useUpdateFindingMutation = () =>
  useMutation({
    mutationFn: ({ id, ...body }: UpdateFindingBody & { id: string }) =>
      api<FindingDto>(`/findings/${id}`, { method: 'PATCH', body }),
    onSuccess: useInvalidateInbox(),
  });

export const usePostFindingsMutation = () =>
  useMutation({
    mutationFn: ({
      reviewId,
      ...body
    }: PostFindingsBody & { reviewId: string }) =>
      api<PostFindingsResultDto>(`/reviews/${reviewId}/post`, {
        method: 'POST',
        body,
      }),
    onSuccess: useInvalidateInbox(),
  });
