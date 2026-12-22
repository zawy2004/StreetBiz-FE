import type { SidewalkSlot, SlotViewerRelation } from '@/core/api/side-api';

/**
 * How the signed-in vendor stands to a slot. The server says so (viewerRelation); a hold just taken
 * in this tab counts too, before the slot list reloads.
 */
export function ownRelation(
  slot: Pick<SidewalkSlot, 'slotId' | 'viewerRelation'>,
  myHeldSlotIds: ReadonlySet<number>,
): SlotViewerRelation | null {
  return slot.viewerRelation ?? (myHeldSlotIds.has(slot.slotId) ? 'HOLDING' : null);
}

/** The words on the bay and in the panel for each way a slot is the vendor's own. */
export const OWN_LABELS: Record<
  SlotViewerRelation,
  { tag: string; footer: string; note: string; short: string }
> = {
  RENTING: {
    tag: 'Ô CỦA BẠN',
    footer: 'BẠN ĐANG THUÊ',
    note: 'Bạn đang thuê ô này.',
    short: 'đang thuê',
  },
  APPLIED: {
    tag: 'ĐƠN CỦA BẠN',
    footer: 'ĐƠN CỦA BẠN',
    note: 'Bạn đã nộp đơn thuê ô này, đang chờ phường duyệt.',
    short: 'đã nộp đơn',
  },
  HOLDING: {
    tag: 'BẠN GIỮ CHỖ',
    footer: 'BẠN GIỮ CHỖ',
    note: 'Bạn đang giữ chỗ ô này.',
    short: 'đang giữ chỗ',
  },
};
