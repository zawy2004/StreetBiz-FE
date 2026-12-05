import { apiGet, apiPost } from '@/core/api/client';

/**
 * Refunds of orders paid straight into a household's own payOS account. StreetBiz holds no money,
 * so the household sends it back by bank transfer and records it here; the customer then confirms
 * it arrived, or says it did not (the refund reopens). Mirrors StreetBiz-BE Features/OrderRefunds.
 */

export type OrderRefundStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

/** The account the customer paid from, as payOS reported it (absent when it did not). */
export type RefundPayerAccount = {
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
};

export type OrderRefund = {
  refundId: number;
  orderId: number;
  orderCode: string;
  storefrontId: number;
  storefrontName: string;
  customerName: string;
  amount: number;
  /** ORDER_REJECTED | ORDER_CANCELLED | COMPLAINT_RESOLVED. */
  reason: string;
  provider: string;
  status: OrderRefundStatus;
  requestedAt: string;
  /** The household has until then (3 days, restarting when the customer says "not received"). */
  dueAt: string;
  overdue: boolean;
  completedAt: string | null;
  reference: string | null;
  proofUrl: string | null;
  customerConfirmedAt: string | null;
  disputedAt: string | null;
  disputeNote: string | null;
  /** The transfer description the customer used ("SB{transactionId}"). */
  paymentCode: string;
  payer: RefundPayerAccount | null;
  canComplete: boolean;
  canAnswer: boolean;
  answerDeadline: string | null;
};

export type OrderRefundList = { pendingCount: number; overdueCount: number; items: OrderRefund[] };

export type CompleteRefundBody = {
  reference: string;
  proofUrl: string | null;
  note: string | null;
};

export const REFUND_REASON_LABEL: Record<string, string> = {
  ORDER_REJECTED: 'Quán từ chối đơn',
  ORDER_CANCELLED: 'Khách huỷ đơn đã trả',
  COMPLAINT_RESOLVED: 'Khiếu nại được chấp nhận',
};

export const refundApi = {
  /** The household's refunds, waiting ones first. */
  listForVendor: (status?: OrderRefundStatus) =>
    apiGet<OrderRefundList>(`/vendor/order-refunds${status ? `?status=${status}` : ''}`),
  complete: (refundId: number, body: CompleteRefundBody) =>
    apiPost<OrderRefund>(`/vendor/order-refunds/${refundId}/complete`, body),
  /** The latest refund of one of the customer's own orders. */
  forOrder: (orderId: number | string) => apiGet<OrderRefund>(`/orders/${orderId}/refund`),
  answer: (orderId: number | string, received: boolean, note: string | null) =>
    apiPost<OrderRefund>(`/orders/${orderId}/refund/answer`, { received, note }),
};
