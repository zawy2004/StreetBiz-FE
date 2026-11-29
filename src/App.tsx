import { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { showToast } from '@/components/feedback';
import { takeTabNote, watchSessionAcrossTabs } from '@/core/auth/cross-tab-session';
import { useAuthStore } from '@/store/auth-store';

import { AppProviders } from '@/providers/AppProviders';
import { AppRouter } from '@/router';
import { AssistantHost } from '@/features/assistant/AssistantHost';

export function App() {
  // Every tab follows the account the browser is signed in to (see cross-tab-session).
  useEffect(() => {
    const note = takeTabNote();
    if (note) showToast(note);
    return watchSessionAcrossTabs(() => useAuthStore.getState().user);
  }, []);

  return (
    <BrowserRouter>
      <AppProviders>
        <AppRouter />
        <AssistantHost />
      </AppProviders>
    </BrowserRouter>
  );
}
