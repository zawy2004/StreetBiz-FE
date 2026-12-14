import { useQuery } from '@tanstack/react-query';

import { isLiveApi } from '@/core/config/env';
import { wardApi } from '@/features/ward-administration/ward-api';
import { useAuthStore } from '@/store/auth-store';

/**
 * Whether the signed-in officer holds the sanction authority (Chủ tịch, Phó Chủ tịch UBND phường or
 * a written delegate): only they accept and resolve complaints, issue a refund order and notice or
 * decide a revocation. The server checks it again on every action; this only hides the forms.
 * `undefined` while the profile loads.
 */
export function useWardAuthority(): { canDecide: boolean | undefined; title: string | null } {
  const userId = useAuthStore((s) => s.user?.id);
  const profile = useQuery({
    queryKey: ['ward', userId, 'me'],
    queryFn: () => wardApi.me(),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: isLiveApi,
  });
  if (profile.isPending) return { canDecide: undefined, title: null };
  const title = profile.data?.sanctionAuthorityTitle ?? null;
  return { canDecide: Boolean(title), title };
}
