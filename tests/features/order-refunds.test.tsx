import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useToastStore } from '@/components/feedback';
import type { OrderRefund, OrderRefundList } from '@/features/orders/api/refundApi';

const client = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiGetBlob: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
  apiUpload: vi.fn(),
}));

vi.mock('@/core/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/api/client')>()),
  ...client,
}));
vi.mock('@/core/config/env', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/config/env')>()),
  isLiveApi: true,
}));

const { VendorRefundsScreen } = await import('@/features/orders/screens/VendorRefundsScreen');
const { RefundProof } = await import('@/features/orders/components/RefundProof');
const { RefundDueBanner } = await import('@/features/orders/components/RefundDueBanner');

/**
 * An order paid by VietQR landed in the household's own account, so the household sends the money
 * back by transfer and records it; the customer then confirms it arrived, or says it did not.
 */

const refund = (over: Partial<OrderRefund> = {}): OrderRefund => ({
  refundId: 1,
  orderId: 5,
  orderCode: 'SB-20261204-AB12',
  storefrontId: 1,
  storefrontName: 'Bún chả Hải Châu',
  customerName: 'Khách A',
  amount: 65_000,
  reason: 'ORDER_REJECTED',
  provider: 'PAYOS',
  status: 'PENDING',
  requestedAt: '2026-12-03T03:00:00Z',
  dueAt: '2026-12-06T03:00:00Z',
  overdue: false,
  completedAt: null,
  reference: null,
  proofUrl: null,
  customerConfirmedAt: null,
  disputedAt: null,
  disputeNote: null,
  paymentCode: 'SB42',
  payer: { bankName: 'MB Bank', accountNumber: '0123456789', accountName: 'NGUYEN VAN KHACH' },
  canComplete: true,
  canAnswer: false,
  answerDeadline: null,
  ...over,
});

const list = (items: OrderRefund[]): OrderRefundList => ({
  pendingCount: items.filter((i) => i.canComplete).length,
  overdueCount: items.filter((i) => i.overdue).length,
  items,
});

function serve(routes: Record<string, unknown>) {
  client.apiGet.mockImplementation(async (url: string) => {
    const path = Object.keys(routes)
      .filter((prefix) => url.startsWith(prefix))
      .sort((a, b) => b.length - a.length)[0];
    if (path === undefined) throw new Error(`unexpected GET ${url}`);
    return routes[path];
  });
}

function mount(node: React.ReactNode) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route path="/x" element={node} />
          <Route path="*" element={<p>OTHER PAGE</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useToastStore.getState().hide();
});
afterEach(cleanup);

describe('VendorRefundsScreen', () => {
  it('lists what the household owes, with the account to pay back and the deadline', async () => {
    serve({ '/vendor/order-refunds': list([refund()]) });
    mount(<VendorRefundsScreen />);

    expect(await screen.findByText('Đơn SB-20261204-AB12')).toBeInTheDocument();
    expect(screen.getByText(/Khách A · Quán từ chối đơn/)).toBeInTheDocument();
    expect(screen.getByText('0123456789')).toBeInTheDocument();
    expect(screen.getByText('NGUYEN VAN KHACH · MB Bank')).toBeInTheDocument();
    expect(screen.getByText('CẦN CHUYỂN TRẢ')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('warns when a refund is past its deadline: the stall takes no online order meanwhile', async () => {
    serve({ '/vendor/order-refunds': list([refund({ overdue: true })]) });
    mount(<VendorRefundsScreen />);

    expect(await screen.findByRole('alert')).toHaveTextContent('1 khoản đã quá hạn');
    expect(screen.getByText('QUÁ HẠN')).toBeInTheDocument();
  });

  it('says where to look when payOS did not report the paying account', async () => {
    serve({ '/vendor/order-refunds': list([refund({ payer: null })]) });
    mount(<VendorRefundsScreen />);

    expect(await screen.findByText(/khoản nhận có nội dung SB42/)).toBeInTheDocument();
  });

  it('records the transfer only with its bank reference', async () => {
    serve({ '/vendor/order-refunds': list([refund()]) });
    client.apiPost.mockResolvedValue(refund({ status: 'SUCCESS', canComplete: false }));
    mount(<VendorRefundsScreen />);

    await userEvent.click(await screen.findByRole('button', { name: 'Ghi nhận đã chuyển trả' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Ghi nhận' });
    expect(confirm).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/Mã giao dịch chuyển khoản/), 'FT26338001');
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/vendor/order-refunds/1/complete', {
        reference: 'FT26338001',
        proofUrl: null,
        note: null,
      }),
    );
  });

  it('shows the proof of a refund already recorded and waiting for the customer', async () => {
    serve({
      '/vendor/order-refunds': list([
        refund({ status: 'SUCCESS', canComplete: false, reference: 'FT26338001', completedAt: '2026-12-04T03:00:00Z' }),
      ]),
    });
    mount(<VendorRefundsScreen />);

    expect(await screen.findByText('ĐÃ CHUYỂN, CHỜ KHÁCH XÁC NHẬN')).toBeInTheDocument();
    expect(screen.getByText('FT26338001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ghi nhận đã chuyển trả' })).not.toBeInTheDocument();
  });

  it('is empty when nothing is owed', async () => {
    serve({ '/vendor/order-refunds': list([]) });
    mount(<VendorRefundsScreen />);

    expect(await screen.findByText('Không có khoản nào phải hoàn')).toBeInTheDocument();
  });
});

describe('RefundDueBanner on the household home', () => {
  it('stays out of the way when nothing is owed', async () => {
    serve({ '/vendor/order-refunds': list([]) });
    const { container } = mount(<RefundDueBanner />);

    await waitFor(() => expect(client.apiGet).toHaveBeenCalled());
    expect(container.querySelector('a')).toBeNull();
  });

  it('points at the refunds, red once one is overdue', async () => {
    serve({ '/vendor/order-refunds': list([refund({ overdue: true }), refund({ refundId: 2 })]) });
    mount(<RefundDueBanner />);

    const banner = await screen.findByRole('status');
    expect(banner).toHaveAttribute('href', '/vendor/orders/refunds');
    expect(banner).toHaveTextContent('1 khoản hoàn tiền quá hạn');
  });
});

describe('RefundProof on the customer order', () => {
  it('tells the customer the stall refunds by transfer, by when', async () => {
    serve({ '/orders/5/refund': refund({ canComplete: true }) });
    mount(<RefundProof orderId={5} hasRefund />);

    expect(await screen.findByText('CHỜ QUÁN CHUYỂN TRẢ')).toBeInTheDocument();
    expect(screen.getByText(/quán sẽ tự chuyển trả cho bạn/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đã nhận lại tiền' })).not.toBeInTheDocument();
  });

  it('lets the customer confirm the money arrived', async () => {
    serve({
      '/orders/5/refund': refund({
        status: 'SUCCESS',
        canComplete: false,
        canAnswer: true,
        reference: 'FT26338001',
        completedAt: '2026-12-04T03:00:00Z',
        answerDeadline: '2026-12-11T03:00:00Z',
      }),
    });
    client.apiPost.mockResolvedValue(refund({ status: 'SUCCESS', customerConfirmedAt: '2026-12-04T05:00:00Z' }));
    mount(<RefundProof orderId={5} hasRefund />);

    await userEvent.click(await screen.findByRole('button', { name: 'Đã nhận lại tiền' }));

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/orders/5/refund/answer', { received: true, note: null }),
    );
  });

  it('reopens the refund when the customer says it did not arrive, and needs a note', async () => {
    serve({
      '/orders/5/refund': refund({
        status: 'SUCCESS',
        canComplete: false,
        canAnswer: true,
        reference: 'FT26338001',
        completedAt: '2026-12-04T03:00:00Z',
        answerDeadline: '2026-12-11T03:00:00Z',
      }),
    });
    client.apiPost.mockResolvedValue(refund({ disputedAt: '2026-12-04T05:00:00Z', disputeNote: 'Chưa thấy' }));
    mount(<RefundProof orderId={5} hasRefund />);

    await userEvent.click(await screen.findByRole('button', { name: 'Chưa nhận được' }));
    const dialog = await screen.findByRole('dialog');
    const send = within(dialog).getByRole('button', { name: 'Gửi' });
    expect(send).toBeDisabled();

    await userEvent.type(within(dialog).getByLabelText(/Bạn đã kiểm tra tài khoản nào/), 'MB …1234, chưa thấy');
    await userEvent.click(send);

    await waitFor(() =>
      expect(client.apiPost).toHaveBeenCalledWith('/orders/5/refund/answer', {
        received: false,
        note: 'MB …1234, chưa thấy',
      }),
    );
  });

  it('does not show for a wallet refund, which is not the stall to make', async () => {
    serve({ '/orders/5/refund': refund({ provider: 'MOMO' }) });
    const { container } = mount(<RefundProof orderId={5} hasRefund />);

    await waitFor(() => expect(client.apiGet).toHaveBeenCalled());
    expect(container.querySelector('section')).toBeNull();
  });
});
