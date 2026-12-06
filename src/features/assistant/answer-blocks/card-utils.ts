import { apiAssetUrl, staticPhotoUrl } from '@/core/api/asset-url';
import { dishPhotoKey } from '@/features/buyer-discovery/food-photos';
import type { AssistantAction, AssistantCard, AssistantLayout, AssistantPlace } from '../types';

/** Card kinds drawn by the typed answer blocks; anything else keeps the plain card list. */
export const TYPED_KINDS = new Set(['dish', 'stall', 'stat', 'queue_item', 'notice']);
export type BlockKind = 'notice' | 'dish' | 'stall' | 'stat' | 'queue_item';

/** Only photos a vendor uploaded to StreetBiz are shown as theirs. */
export const PUBLIC_UPLOAD = /^\/api\/uploads\/menu-images\/[1-9][0-9]*\/[a-f0-9]{32}\.(jpg|png|webp)$/;

export const fieldValue = (card: AssistantCard, label: string) =>
  card.fields.find((f) => f.label === label && f.value !== 'Chưa ghi nhận')?.value;

export const actionFor = (card: AssistantCard, actions: AssistantAction[]) =>
  card.actionId ? actions.find((a) => a.id === card.actionId) : undefined;

const money = (amount: number) => amount.toLocaleString('vi-VN', { maximumFractionDigits: 0 });

/** "35.000đ / tô" from the posted price; the server's text when the typed price is missing. */
export function priceText(card: AssistantCard) {
  if (card.price) return `${money(card.price.amountVnd)}đ / ${card.price.unit}`;
  return fieldValue(card, 'Giá niêm yết')?.replace(/\s?VND\b/, 'đ');
}

/** What a screen reader says for a price: "35.000 đồng một tô". */
export function spokenPrice(card: AssistantCard) {
  return card.price ? `${money(card.price.amountVnd)} đồng một ${card.price.unit}` : undefined;
}

export function spokenDistance(meters: number | null | undefined) {
  if (meters == null) return undefined;
  if (meters < 1000) return `cách ${Math.max(50, Math.round(meters / 50) * 50)} mét`;
  return `cách ${(meters / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ki-lô-mét`;
}

export const directionsUrl = (place?: AssistantPlace | null) =>
  place
    ? `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`
    : undefined;

/** Open now, closed, or unknown — from live place data, else the server's badge. */
export function openState(card: AssistantCard): boolean | undefined {
  if (card.place) return card.place.isOpenNow;
  if (card.badges?.includes('Đang mở')) return true;
  if (card.badges?.includes('Ngoài giờ')) return false;
  return undefined;
}

export type CardPhoto = { src: string; illustrative: boolean };

/** The vendor's own photo first, then a labelled stock photo of the same dish (display only). */
export function dishPhotos(card: AssistantCard): CardPhoto[] {
  const photos: CardPhoto[] = [];
  if (card.imageUrl && PUBLIC_UPLOAD.test(card.imageUrl))
    photos.push({ src: apiAssetUrl(card.imageUrl), illustrative: false });
  const key = dishPhotoKey(card.title, fieldValue(card, 'Món niêm yết'), fieldValue(card, 'Danh mục'));
  if (key) photos.push({ src: staticPhotoUrl(`food/${key}.jpg`), illustrative: true });
  return photos;
}

const PRIMARY: Partial<Record<AssistantLayout, BlockKind>> = {
  dish_carousel: 'dish',
  stall_list: 'stall',
  stat_grid: 'stat',
  queue_list: 'queue_item',
  priority_list: 'queue_item',
};

/**
 * Notices first (they qualify what follows), then the layout's main block, then the rest. Figures
 * always come before a work list: a summary tile ("Nợ phí quá hạn: 900.000 VND") heads its rows.
 */
export function blockOrder(layout?: AssistantLayout | null): BlockKind[] {
  const primary = layout ? PRIMARY[layout] : undefined;
  const head: BlockKind[] = primary === 'queue_item' ? ['stat', 'queue_item'] : primary ? [primary] : [];
  const rest: BlockKind[] = ['dish', 'stall', 'stat', 'queue_item'];
  return ['notice', ...head, ...rest.filter((k) => !head.includes(k))];
}

const plain = (text: string) => text.toLowerCase().replace(/[·:\s]+/g, ' ').trim();
/** A caption that only repeats the label ("Người mua · Tạm khóa" / "Người mua tạm khóa") adds nothing. */
export const repeats = (caption: string, label: string) => plain(caption) === plain(label);
