import type {
  DashboardDto,
  ReviewDetailDto,
  ReviewListDto,
  ReviewListQuery,
} from '@mergewise/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { api } from './client.util';

const toSearch = (query: object) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `?${search}` : '';
};

export const useReviewsQuery = (query: ReviewListQuery) =>
  useQuery({
    queryKey: ['reviews', query],
    queryFn: () => api<ReviewListDto>(`/reviews${toSearch(query)}`),
    placeholderData: keepPreviousData,
  });

export const useReviewQuery = (id: string) =>
  useQuery({
    queryKey: ['reviews', id],
    queryFn: () => api<ReviewDetailDto>(`/reviews/${id}`),
    refetchInterval: (query) =>
      query.state.data?.status === 'running' ? 5_000 : false,
  });

export const useDashboardQuery = (days: number, projectId: string | null) =>
  useQuery({
    queryKey: ['dashboard', days, projectId],
    queryFn: () =>
      api<DashboardDto>(
        `/dashboard${toSearch({ days, projectId: projectId ?? undefined })}`,
      ),
    placeholderData: keepPreviousData,
  });
