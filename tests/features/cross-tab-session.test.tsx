import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getTokens, setTokens, TOKENS_STORAGE_KEY } from '@/core/api/token-storage';
import {
  accountOf,
  AUTH_STORAGE_KEY,
  SIGNED_OUT_ELSEWHERE,
  SWITCHED_ELSEWHERE,
  takeTabNote,
  watchSessionAcrossTabs,
} from '@/core/auth/cross-tab-session';
import { SignInScreen } from '@/features/authentication/screens/SignInScreen';
import { useAuthStore } from '@/store/auth-store';

/** What another tab writing localStorage looks like to this one. */
function otherTab(key: string | null, newValue: string | null) {
  window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }));
}
const snapshot = (user: { id: string; role_code: string } | null) =>
  JSON.stringify({ state: { user }, version: 0 });
const vendor = { id: '12', role_code: 'VENDOR' };
const tokens = (access: string) => ({
  accessToken: access,
  refreshToken: 'r-' + access,
  accessTokenExpiresAtUtc: '2099-01-01T00:00:00Z',
});

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  sessionStorage.clear();
  localStorage.clear();
  cleanup();
  useAuthStore.setState({ user: null, sessionExpired: false });
});

describe('one account across tabs', () => {
  it('reads who a stored snapshot belongs to', () => {
    expect(accountOf(snapshot(vendor))).toBe('12|VENDOR');
    expect(accountOf(snapshot(null))).toBeNull();
    expect(accountOf(null)).toBeNull();
    expect(accountOf('{not json')).toBeNull();
  });

  it('picks up tokens another tab refreshed, without reloading', () => {
    const reload = vi.fn();
    setTokens(tokens('mine'));
    stop = watchSessionAcrossTabs(() => vendor, reload);

    // Another tab of the same account rotated the tokens.
    localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(tokens('rotated')));
    otherTab(TOKENS_STORAGE_KEY, localStorage.getItem(TOKENS_STORAGE_KEY));
    otherTab(AUTH_STORAGE_KEY, snapshot(vendor));

    expect(getTokens()?.accessToken).toBe('rotated');
    expect(reload).not.toHaveBeenCalled();
    expect(takeTabNote()).toBeNull();
  });

  it('reloads and explains when another tab signs in as someone else', () => {
    const reload = vi.fn();
    stop = watchSessionAcrossTabs(() => vendor, reload);
    otherTab(AUTH_STORAGE_KEY, snapshot({ id: '2', role_code: 'WARD_AUTHORITY' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(takeTabNote()).toBe(SWITCHED_ELSEWHERE);
    // Read once.
    expect(takeTabNote()).toBeNull();
  });

  it('reloads and explains when another tab signs out or clears storage', () => {
    const reload = vi.fn();
    stop = watchSessionAcrossTabs(() => vendor, reload);
    otherTab(AUTH_STORAGE_KEY, snapshot(null));
    expect(takeTabNote()).toBe(SIGNED_OUT_ELSEWHERE);
    otherTab(null, null);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('ignores other keys and a tab that was signed out already', () => {
    const reload = vi.fn();
    stop = watchSessionAcrossTabs(() => null, reload);
    otherTab('streetbiz-theme', 'dark');
    otherTab(AUTH_STORAGE_KEY, snapshot(null));
    expect(reload).not.toHaveBeenCalled();
    stop();
    stop = undefined;
    otherTab(AUTH_STORAGE_KEY, snapshot(vendor));
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('sign-in page while signed in', () => {
  function mount() {
    render(
      <MemoryRouter initialEntries={['/auth/sign-in']}>
        <Routes>
          <Route path="/auth/sign-in" element={<SignInScreen />} />
          <Route path="/vendor/home" element={<p>trang người bán</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }
  beforeEach(() => {
    useAuthStore.setState({
      user: {
        id: '12',
        fullName: 'Phạm Thị Lan',
        phone: '0905000101',
        password: '',
        role_code: 'VENDOR',
        account_status: 'ACTIVE',
      },
      sessionExpired: false,
    });
  });

  it('says who is signed in and goes to their area', async () => {
    mount();
    expect(
      screen.getByText(/Trình duyệt này đang đăng nhập là Phạm Thị Lan \(Hộ kinh doanh\)/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vào trang hộ kinh doanh' }));
    expect(await screen.findByText('trang người bán')).toBeInTheDocument();
  });

  it('signs out to switch account', async () => {
    const signOut = vi.fn(async (): Promise<void> => {
      useAuthStore.setState({ user: null });
    });
    useAuthStore.setState({ signOut });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất để đổi tài khoản' }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(screen.queryByText(/Trình duyệt này đang đăng nhập là/)).not.toBeInTheDocument();
  });

  it('shows nothing extra for a visitor', () => {
    useAuthStore.setState({ user: null });
    mount();
    expect(screen.queryByText(/Trình duyệt này đang đăng nhập là/)).not.toBeInTheDocument();
  });
});
