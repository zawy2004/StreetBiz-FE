import { forgetCachedTokens, TOKENS_STORAGE_KEY } from '@/core/api/token-storage';

/**
 * Keeps every open tab on the account the browser is signed in to.
 *
 * Tokens and the signed-in user live in localStorage, shared by all tabs, but each tab also keeps
 * its own copy in memory. Without this, signing in as someone else in one tab left the other tabs
 * showing the first account while their requests went out with whichever token they held -- a
 * vendor screen answered by 403s, or the old account still acting. And the same account in two
 * tabs broke as soon as one tab refreshed: the refresh token rotates, so the other tab's copy was
 * revoked and it was told its session had expired.
 *
 * - The same account's tokens changed in another tab (a refresh): drop the in-memory copy so this
 *   tab reads the new ones.
 * - Another tab signed out, or signed in as a different account: reload this tab, so its data,
 *   caches and live connections start again as that account, and say why once it has reloaded.
 */
export const AUTH_STORAGE_KEY = 'streetbiz-auth';
export const TAB_NOTE_KEY = 'streetbiz-tab-note';

export const SIGNED_OUT_ELSEWHERE = 'Bạn đã đăng xuất ở một tab khác.';
export const SWITCHED_ELSEWHERE =
  'Tài khoản đã được đổi ở một tab khác. Trang đã tải lại theo tài khoản đang đăng nhập.';

type Who = { id: string; role_code: string } | null;

/** "id|role" of the user a persisted auth snapshot holds, or null when nobody is signed in. */
export function accountOf(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const user = (JSON.parse(raw) as { state?: { user?: Who } }).state?.user;
    return user ? `${user.id}|${user.role_code}` : null;
  } catch {
    return null;
  }
}

export function watchSessionAcrossTabs(
  currentUser: () => Who,
  reload: () => void = () => window.location.reload(),
): () => void {
  const onStorage = (event: StorageEvent) => {
    // key null: another tab cleared all of localStorage.
    if (event.key !== null && event.key !== TOKENS_STORAGE_KEY && event.key !== AUTH_STORAGE_KEY)
      return;
    forgetCachedTokens();
    if (event.key === TOKENS_STORAGE_KEY) return;

    const mine = currentUser();
    const here = mine ? `${mine.id}|${mine.role_code}` : null;
    const there = accountOf(event.key === null ? null : event.newValue);
    if (here === there) return;
    try {
      sessionStorage.setItem(TAB_NOTE_KEY, there ? SWITCHED_ELSEWHERE : SIGNED_OUT_ELSEWHERE);
    } catch {
      // Without sessionStorage the reload still happens, just without the note.
    }
    reload();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/** The note left before a reload caused by another tab, read once. */
export function takeTabNote(): string | null {
  try {
    const note = sessionStorage.getItem(TAB_NOTE_KEY);
    if (note) sessionStorage.removeItem(TAB_NOTE_KEY);
    return note;
  } catch {
    return null;
  }
}
