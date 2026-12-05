import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { refundApi, type CompleteRefundBody } from '../api/refundApi';

export const refundKeys = {
  vendor: ['orders', 'vendor', 'refunds'] as const,
  order: (orderId: number | string) => ['orders', 'customer', 'refund', String(orderId)] as const,
};

/** The household's refunds; refreshed often enough that a new one shows up without a reload. */
export function useVendorRefunds(enabled = true) {
  return useQuery({
    queryKey: refundKeys.vendor,
    queryFn: () => refundApi.listForVendor(),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useCompleteRefund() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ refundId, body }: { refundId: number; body: CompleteRefundBody }) =>
      refundApi.complete(refundId, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: refundKeys.vendor });
      void client.invalidateQueries({ queryKey: ['orders', 'vendor'] });
    },
  });
}

/** The latest refund of the customer's order; only asked for when the order has one. */
export function useOrderRefund(orderId: number | string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: refundKeys.order(orderId ?? 0),
    queryFn: () => refundApi.forOrder(orderId!),
    enabled: enabled && orderId !== undefined,
    retry: false,
  });
}

export function useAnswerRefund(orderId: number | string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ received, note }: { received: boolean; note: string | null }) =>
      refundApi.answer(orderId, received, note),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: refundKeys.order(orderId) });
      void client.invalidateQueries({ queryKey: ['orders', 'customer'] });
    },
  });
}
