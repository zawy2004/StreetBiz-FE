import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAssistantEvent, mergeMessages } from '@/features/assistant/assistant-state';
import { safeRoute } from '@/features/assistant/assistant-context';
import type {
  AssistantAction,
  AssistantCard,
  AssistantEvent,
  AssistantMessage,
  AssistantRole,
} from '@/features/assistant/types';

vi.mock('@/core/config/env', () => ({ isLiveApi: true, env: { apiBaseUrl: 'http://localhost:5000/api' } }));
vi.mock('@/core/api/asset-url', () => ({
  apiAssetUrl: (url: string) => url,
  staticPhotoUrl: (path: string) => `/static/${path}`,
}));
const { MessageBubble } = await import('@/features/assistant/AssistantAnswer');

afterEach(cleanup);

const OWN_PHOTO = '/api/uploads/menu-images/3/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg';
const dish = (i: number, extra: Partial<AssistantCard> = {}): AssistantCard => ({
  kind: 'dish',
  title: i === 0 ? 'Mì Quảng gà' : `Bún chả cá ${i}`,
  actionId: `public.food_suggest:1:${i}`,
  fields: [
    { label: 'Món niêm yết', value: i === 0 ? 'Mì Quảng gà' : `Bún chả cá ${i}` },
    { label: 'Giá niêm yết', value: '35.000đ / tô' },
  ],
  place: {
    latitude: 16.06,
    longitude: 108.22,
    distanceMeters: 450,
    isOpenNow: i % 2 === 0,
    rating: i === 0 ? 4.6 : null,
    ratingCount: i === 0 ? 12 : 0,
    priceVnd: 35000,
  },
  subtitle: `Quán Cô Ba ${i}`,
  badges: [i % 2 === 0 ? 'Đang mở' : 'Ngoài giờ'],
  reasons: ['Món nước', 'Nóng', 'Đặc sản Đà Nẵng'],
  price: { amountVnd: 35000, unit: 'tô' },
  ref: `menu:${i + 1}`,
  ...extra,
});
const storeAction = (i: number): AssistantAction => ({
  id: `public.food_suggest:1:${i}`,
  label: 'Xem quầy',
  kind: 'NAVIGATE',
  route: `/customer/explore/stores/${i + 1}`,
});
const message = (extra: Partial<AssistantMessage> = {}): AssistantMessage => ({
  id: 'a1',
  conversationId: 'c1',
  clientRequestId: 'r1',
  sender: 'ASSISTANT',
  status: 'COMPLETED',
  content: 'Trời se lạnh, mình chọn **3 món nước** cho bạn nè:',
  isAiGenerated: true,
  sources: [
    {
      id: 'tool:public.food_suggest:1',
      title: 'Gợi ý món',
      kind: 'LIVE_DATA',
      observedAt: '2026-12-05T09:30:00Z',
      documentVersion: null,
      actionId: null,
    },
  ],
  cards: [],
  actions: [],
  createdAt: '2026-12-05T09:30:00Z',
  completedAt: '2026-12-05T09:30:01Z',
  ordinal: 2,
  version: 3,
  error: null,
  ...extra,
});
const show = (
  msg: AssistantMessage,
  { role = 'CUSTOMER' as AssistantRole, latest = true, busy = false } = {},
) => {
  const onNavigate = vi.fn();
  const onAsk = vi.fn();
  render(
    <MessageBubble
      message={msg}
      role={role}
      onNavigate={onNavigate}
      onRetry={vi.fn()}
      onFeedback={vi.fn().mockResolvedValue(true)}
      busy={busy}
      onAsk={onAsk}
      latest={latest}
    />,
  );
  return { onNavigate, onAsk };
};

describe('dish carousel', () => {
  const food = () =>
    message({
      layout: 'dish_carousel',
      cards: [dish(0), dish(1), dish(2, { imageUrl: OWN_PHOTO })],
      actions: [storeAction(0), storeAction(1), storeAction(2)],
      suggestions: ['Món dưới 30.000đ', 'Món khác'],
      understood: {
        chips: [
          { key: 'trait:soup', label: 'Món nước', ask: 'Gợi ý món: nóng' },
          { key: 'open', label: 'Đang mở', ask: 'Gợi ý món: món nước, nóng' },
        ],
      },
    });

  it('is a labelled list whose items read the whole dish', () => {
    show(food());
    const items = within(screen.getByRole('region', { name: 'Món gợi ý' })).getAllByRole('listitem');
    // 3 dishes + the "more" tile; reason chips are lists of their own inside each card.
    const dishItems = items.filter((li) => li.classList.contains('sb-dc'));
    expect(dishItems).toHaveLength(3);
    expect(dishItems[0]).toHaveAttribute(
      'aria-label',
      'Mì Quảng gà, 35.000 đồng một tô, quầy Quán Cô Ba 0, cách 450 mét, đang mở',
    );
    expect(dishItems[1]!.getAttribute('aria-label')).toContain('ngoài giờ mở cửa');
    expect(screen.getAllByText('35.000đ / tô')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Xem các món trước' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xem các món tiếp theo' })).toBeInTheDocument();
  });

  it('labels stock photos and never labels the vendor’s own photo', () => {
    show(food());
    const cards = screen.getAllByRole('listitem').filter((li) => li.classList.contains('sb-dc'));
    const stock = within(cards[0]!).getByRole('img');
    expect(stock).toHaveAttribute('src', '/static/food/mi-quang.jpg');
    expect(within(cards[0]!).getByText('Ảnh minh hoạ')).toBeInTheDocument();
    expect(within(cards[1]!).getByRole('img')).toHaveAttribute('src', '/static/food/bun-cha-ca.jpg');
    const own = within(cards[2]!).getByRole('img');
    expect(own).toHaveAttribute('src', OWN_PHOTO);
    expect(within(cards[2]!).queryByText('Ảnh minh hoạ')).toBeNull();
  });

  it('shows at most two reasons and opens the stall or directions', async () => {
    const { onNavigate } = show(food());
    const first = screen.getAllByRole('listitem').find((li) => li.classList.contains('sb-dc'))!;
    expect(within(first).getByText('Món nước')).toBeInTheDocument();
    expect(within(first).queryByText('Đặc sản Đà Nẵng')).toBeNull();
    await userEvent.click(within(first).getByRole('button', { name: 'Xem quầy' }));
    expect(onNavigate).toHaveBeenCalledWith('/customer/explore/stores/1');
    expect(within(first).getByRole('link', { name: /Chỉ đường đến Quán Cô Ba 0/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=16.06,108.22',
    );
    expect(within(first).getByText('4.6')).toBeInTheDocument();
  });

  it('asks for other dishes from the last tile, only on the newest answer', async () => {
    const { onAsk } = show(food());
    await userEvent.click(screen.getByRole('button', { name: /Xem thêm món/ }));
    expect(onAsk).toHaveBeenCalledWith('Món khác');
    cleanup();
    show(food(), { latest: false });
    expect(screen.queryByRole('button', { name: /Xem thêm món/ })).toBeNull();
  });

  it('drops a filter from "Mình hiểu là…" and asks again', async () => {
    const { onAsk } = show(food());
    expect(screen.getByRole('group', { name: 'Mình hiểu là' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bỏ "Món nước" rồi hỏi lại' }));
    expect(onAsk).toHaveBeenCalledWith('Gợi ý món: nóng');
    cleanup();
    show(food(), { latest: false });
    expect(screen.getByText('Món nước', { selector: '.sb-understood-chip' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rồi hỏi lại/ })).toBeNull();
  });

  it('shows dishes to guests and to staff too (no customer-only rule); actions follow safeRoute', () => {
    show(food(), { role: 'GUEST' });
    expect(screen.getAllByRole('button', { name: 'Xem quầy' })).toHaveLength(3);
    cleanup();
    show(food(), { role: 'VENDOR' });
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('sb-dc'))).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Xem quầy' })).toBeNull();
  });

  it('caps the rail at six dishes', () => {
    show(message({ layout: 'dish_carousel', cards: Array.from({ length: 9 }, (_, i) => dish(i)) }));
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('sb-dc'))).toHaveLength(6);
  });
});

describe('figures, work queues and notices', () => {
  const stat = (i: number, tone: AssistantCard['tone'] = 'good'): AssistantCard => ({
    kind: 'stat',
    title: `Người mua · nhóm ${i}`,
    actionId: `admin.accounts:1:${i}`,
    fields: [{ label: 'Số tài khoản', value: String(10 + i) }],
    tone,
    metric: { value: String(10 + i), unit: 'tài khoản', caption: `nhóm ${i}` },
  });
  const queue = (i: number, extra: Partial<AssistantCard> = {}): AssistantCard => ({
    kind: 'queue_item',
    title: `Phản ánh #${i}`,
    actionId: `ward.reports:1:${i}`,
    fields: [
      { label: 'Quầy', value: 'Bún chả Hải Châu' },
      { label: 'Nội dung phản ánh', value: 'Lấn chiếm lối đi' },
      { label: 'Gửi lúc', value: '05/12/2026 08:10' },
      { label: 'Hạn xử lý', value: '07/12/2026 08:10' },
      { label: 'Trạng thái', value: 'Chờ xử lý' },
    ],
    subtitle: 'Bún chả Hải Châu · ô HC-01',
    tone: i === 0 ? 'danger' : 'warn',
    badges: [i === 0 ? 'Quá hạn xử lý' : 'Chờ xử lý'],
    ...extra,
  });

  it('draws a two-column stat grid, four tiles first, each opening its screen', async () => {
    const cards = Array.from({ length: 6 }, (_, i) => stat(i, i === 1 ? 'warn' : 'good'));
    const actions = cards.map((c) => ({
      id: c.actionId!,
      label: 'Mở Tài khoản',
      kind: 'NAVIGATE' as const,
      route: '/platform/accounts',
    }));
    const { onNavigate } = show(message({ layout: 'stat_grid', cards, actions }), { role: 'PLATFORM_ADMIN' });
    const grid = screen.getByRole('region', { name: 'Số liệu' });
    const tiles = within(grid).getAllByRole('button', { name: /Người mua/ });
    expect(tiles).toHaveLength(4);
    expect(tiles[1]).toHaveClass('tone-warn');
    expect(within(tiles[0]!).getByText('10')).toBeInTheDocument();
    await userEvent.click(tiles[0]!);
    expect(onNavigate).toHaveBeenCalledWith('/platform/accounts');
    await userEvent.click(screen.getByRole('button', { name: 'Xem thêm 2 số liệu' }));
    expect(within(grid).getAllByRole('button', { name: /Người mua/ })).toHaveLength(6);
  });

  it('lists five rows of work with status, deadline and details, then "Xem tất cả (n)"', async () => {
    const cards = Array.from({ length: 7 }, (_, i) => queue(i));
    const actions = cards.map((c, i) => ({
      id: c.actionId!,
      label: 'Mở phản ánh',
      kind: 'NAVIGATE' as const,
      route: `/ward/inbox/vendor-reports/${i}`,
    }));
    const { onNavigate } = show(message({ layout: 'queue_list', cards, actions }), { role: 'WARD_AUTHORITY' });
    const region = screen.getByRole('region', { name: 'Danh sách việc' });
    const rows = within(region).getAllByRole('button', { name: /Phản ánh #/ });
    expect(rows).toHaveLength(5);
    expect(within(rows[0]!).getByText('Quá hạn xử lý')).toHaveClass('tone-danger');
    // The deadline wins over the sent time on the right.
    expect(within(rows[0]!).getByText('07/12/2026 08:10')).toBeInTheDocument();
    expect(within(region).getAllByText('Chi tiết')[0]).toBeInTheDocument();
    await userEvent.click(rows[2]!);
    expect(onNavigate).toHaveBeenCalledWith('/ward/inbox/vendor-reports/2');
    await userEvent.click(screen.getByRole('button', { name: 'Xem tất cả (7)' }));
    expect(within(region).getAllByRole('button', { name: /Phản ánh #/ })).toHaveLength(7);
  });

  it('heads a work list with its summary figure and drops captions that repeat the label', () => {
    const summary: AssistantCard = {
      kind: 'stat',
      title: 'Nợ phí quá hạn trong phường',
      actionId: null,
      fields: [{ label: 'Số hợp đồng nợ quá hạn', value: '1' }],
      tone: 'warn',
      metric: { value: '900.000', unit: 'VND', caption: '1 hợp đồng' },
    };
    const repeated: AssistantCard = {
      ...summary,
      title: 'Người mua · Tạm khóa',
      metric: { value: '0', unit: 'tài khoản', caption: 'Người mua tạm khóa' },
    };
    show(message({ layout: 'queue_list', cards: [queue(0), summary, repeated] }), { role: 'WARD_AUTHORITY' });
    const figures = screen.getByRole('region', { name: 'Số liệu' });
    const rows = screen.getByRole('region', { name: 'Danh sách việc' });
    expect(figures.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(figures).getByText('1 hợp đồng')).toBeInTheDocument();
    expect(within(figures).queryByText('Người mua tạm khóa')).toBeNull();
  });

  it('keeps [AI] review rows read-only and puts the notice first', () => {
    const notice: AssistantCard = {
      kind: 'notice',
      title: '[AI] Chỉ để tham khảo',
      actionId: null,
      fields: [{ label: 'Lưu ý', value: 'Điểm do quy tắc tự động tính, không phải kết luận vi phạm.' }],
      tone: 'info',
    };
    const risky = queue(1, {
      title: '[AI] Hộ kinh doanh A',
      actionId: null,
      metric: { value: '40', unit: 'điểm', caption: '[AI] tham khảo' },
      reasons: ['Thiếu ảnh mặt tiền', 'Ô gần trường học'],
    });
    show(message({ layout: 'queue_list', cards: [risky, notice] }), { role: 'WARD_AUTHORITY' });
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('[AI] Chỉ để tham khảo');
    expect(note.compareDocumentPosition(screen.getByText('[AI] Hộ kinh doanh A')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Hộ kinh doanh A/ })).toBeNull();
    expect(screen.getByText('40 điểm')).toBeInTheDocument();
    expect(screen.getByText('Ô gần trường học')).toBeInTheDocument();
  });

  it('numbers a priority list and sets apart what to pay first', async () => {
    const pay = (i: number, title: string, tone: AssistantCard['tone'], state: string): AssistantCard => ({
      kind: 'queue_item',
      title,
      actionId: `vendor.finance:1:${i}`,
      fields: [
        { label: 'Số tiền', value: '900.000 VND' },
        { label: 'Tình trạng', value: state },
      ],
      tone,
      metric: { value: '900.000', unit: 'VND', caption: state.toLowerCase() },
      badges: [state],
    });
    const summary: AssistantCard = {
      kind: 'stat',
      title: 'Tài chính của bạn',
      actionId: null,
      fields: [{ label: 'Tổng phải trả', value: '22.625.000 VND' }],
      tone: 'danger',
      metric: { value: '900.000', unit: 'VND', caption: 'đã quá hạn, nên trả ngay' },
    };
    const cards = [
      summary,
      pay(0, 'Phí ô BD-01 · Kỳ 2/3', 'danger', 'Quá hạn 2 ngày'),
      pay(1, 'Tiền phạt ô BD-08', 'warn', 'Còn 5 ngày'),
      pay(2, 'Phí ô BD-05 · Kỳ 1/2', 'warn', 'Còn 6 ngày'),
    ];
    const actions = cards.slice(1).map((c, i) => ({
      id: c.actionId!,
      label: 'Mở khoản phí',
      kind: 'NAVIGATE' as const,
      route: `/vendor/finance/fees/${i + 2}/payment`,
    }));
    const { onNavigate } = show(message({ layout: 'priority_list', cards, actions }), { role: 'VENDOR' });
    const region = screen.getByRole('region', { name: 'Thứ tự nên xử lý' });
    const list = within(region).getByRole('list');
    expect(list.tagName).toBe('OL');
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveClass('is-first', 'tone-danger');
    expect(items[1]).not.toHaveClass('is-first');
    expect(items.map((li) => li.querySelector('.sb-q-rank')?.textContent)).toEqual(['1', '2', '3']);
    // The summary figure still heads the ranked rows.
    const figures = screen.getByRole('region', { name: 'Số liệu' });
    expect(figures.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(within(items[0]!).getByRole('button', { name: /Phí ô BD-01/ }));
    expect(onNavigate).toHaveBeenCalledWith('/vendor/finance/fees/2/payment');
  });

  it('draws a threshold meter that shows going over the limit without relying on colour', () => {
    const revenue = (ratio: number, tone: 'good' | 'danger'): AssistantCard => ({
      kind: 'stat',
      title: 'Doanh thu năm 2026',
      actionId: null,
      fields: [{ label: 'Doanh thu đến nay', value: '1.066.660.000 VND' }],
      tone,
      metric: { value: '1.066.660.000', unit: 'VND', caption: '106,67% ngưỡng 1 tỷ đồng' },
      meter: { ratio, label: 'Ngưỡng 1 tỷ đồng', tone },
    });
    show(message({ layout: 'stat_grid', cards: [revenue(1.0667, 'danger')] }), { role: 'VENDOR' });
    const over = screen.getByRole('img', { name: '106,67% ngưỡng 1 tỷ đồng, đã vượt' });
    expect(over).toHaveClass('is-over', 'tone-danger');
    // The limit sits at 1 / 1.0667 of the bar; the hatched part runs from there to the end.
    const tick = over.querySelector<HTMLElement>('.sb-meter-tick')!;
    expect(parseFloat(tick.style.left)).toBeCloseTo(93.75, 1);
    expect(over.querySelector('.sb-meter-over')).not.toBeNull();
    cleanup();
    show(message({ layout: 'stat_grid', cards: [revenue(0.4, 'good')] }), { role: 'VENDOR' });
    const under = screen.getByRole('img', { name: '40% ngưỡng 1 tỷ đồng' });
    expect(under.querySelector<HTMLElement>('.sb-meter-fill')!.style.width).toBe('40%');
    expect(under.querySelector('.sb-meter-over')).toBeNull();
    expect(under.querySelector('.sb-meter-tick')).toBeNull();
  });

  it('still draws an older answer with plain status cards and no layout', () => {
    const old: AssistantCard = {
      kind: 'status',
      title: 'Hợp đồng #2',
      actionId: null,
      fields: [{ label: 'Trạng thái', value: 'Đang hiệu lực' }],
    };
    show(message({ cards: [old] }), { role: 'VENDOR' });
    expect(screen.getByRole('heading', { name: 'Hợp đồng #2' })).toBeInTheDocument();
    expect(screen.getByText('Đang hiệu lực')).toBeInTheDocument();
    expect(screen.getByText(/Dữ liệu trực tiếp/, { selector: '.sb-live' })).toBeInTheDocument();
  });
});

describe('cards stream event', () => {
  const event = (type: string, payload: unknown, sequence: number): AssistantEvent =>
    ({
      eventId: `e${sequence}`,
      conversationId: 'c1',
      messageId: 'a1',
      clientRequestId: 'r1',
      attempt: 1,
      sequence,
      version: sequence,
      occurredAt: '2026-12-05T09:30:00Z',
      type,
      payload,
    }) as AssistantEvent;

  it('shows results before the lead and keeps them through a mid-stream snapshot', () => {
    const generating = message({ status: 'GENERATING', content: '', version: 1, completedAt: null });
    let messages = [generating];
    messages = applyAssistantEvent(
      messages,
      event('cards', { cards: [dish(0)], actions: [storeAction(0)], layout: 'dish_carousel' }, 2),
    );
    expect(messages[0]!.cards).toHaveLength(1);
    expect(messages[0]!.layout).toBe('dish_carousel');
    // A snapshot written before the results were saved must not blank them.
    messages = mergeMessages(messages, [{ ...generating, version: 2 }]);
    expect(messages[0]!.cards).toHaveLength(1);
    messages = applyAssistantEvent(messages, event('delta', { delta: 'Trời lạnh' }, 3));
    expect(messages[0]!.content).toBe('Trời lạnh');
    const done = message({ cards: [dish(0), dish(1)], layout: 'dish_carousel', version: 9 });
    messages = applyAssistantEvent(messages, event('completed', done, 4));
    expect(messages[0]!.cards).toHaveLength(2);
    expect(messages[0]!.status).toBe('COMPLETED');
  });

  it('ignores cards for an answer that already finished', () => {
    const done = message({ cards: [] });
    const next = applyAssistantEvent([done], event('cards', { cards: [dish(0)], actions: [], layout: null }, 5));
    expect(next[0]!.cards).toHaveLength(0);
  });

  it('holds the lead’s place while the cards are already shown', () => {
    show(
      message({ status: 'GENERATING', content: '', completedAt: null, cards: [dish(0)], layout: 'dish_carousel' }),
    );
    expect(screen.getByRole('status', { name: 'Đang soạn câu dẫn' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').some((li) => li.classList.contains('sb-dc'))).toBe(true);
  });
});

describe('guest routes', () => {
  it('lets a guest open a public stall page and nothing private', () => {
    expect(safeRoute('/customer/explore/stores/12', 'GUEST')).toBe(true);
    expect(safeRoute('/customer/explore/stores/0', 'GUEST')).toBe(false);
    expect(safeRoute('/customer/orders', 'GUEST')).toBe(false);
    expect(safeRoute('/customer/explore/stores/12/edit', 'GUEST')).toBe(false);
  });
});
