import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button } from '@/components/common';
import { showToast } from '@/components/feedback';
import { consentApi, errorMessage, type ConsentPurpose } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { useAuthStore } from '@/store/auth-store';

const KEY = ['me', 'consents'];

/** Bước 10: the signed-in person's consents, each one granted or withdrawn on its own. */
export function ConsentsPanel() {
  const signedIn = useAuthStore((s) => s.user !== null);
  const client = useQueryClient();
  const consents = useQuery({
    queryKey: KEY,
    queryFn: consentApi.list,
    enabled: signedIn && isLiveApi,
  });
  const change = useMutation({
    mutationFn: ({ purpose, grant }: { purpose: ConsentPurpose; grant: boolean }) =>
      grant ? consentApi.grant(purpose) : consentApi.withdraw(purpose),
    onSuccess: (data, { grant }) => {
      client.setQueryData(KEY, data);
      showToast(grant ? 'Đã ghi nhận đồng ý.' : 'Đã rút lại đồng ý.');
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  if (!signedIn || !isLiveApi || !consents.data) return null;

  return (
    <section
      aria-labelledby="my-consents"
      className="flex flex-col gap-sm rounded-[16px] bg-card p-md ring-1 ring-border print:hidden"
    >
      <h2 id="my-consents" className="text-headline-sm text-text">
        Đồng ý của bạn
      </h2>
      <ul className="flex flex-col gap-xs">
        {consents.data.map((c) => (
          <li
            key={c.purpose}
            className="flex flex-wrap items-center justify-between gap-sm border-t border-border pt-xs first:border-0 first:pt-0"
          >
            <span className="min-w-0">
              <span className="block text-body-md font-semibold text-text">{c.label}</span>
              <span className="block text-body-sm text-muted">
                {c.granted
                  ? `Đã đồng ý ngày ${new Date(c.grantedAt!).toLocaleDateString('vi-VN')} (phiên bản ${c.version})`
                  : c.withdrawnAt
                    ? `Đã rút lại ngày ${new Date(c.withdrawnAt).toLocaleDateString('vi-VN')}`
                    : 'Chưa đồng ý'}
              </span>
            </span>
            <Button
              label={c.granted ? 'Rút lại' : 'Đồng ý'}
              size="sm"
              variant={c.granted ? 'outline' : 'primary'}
              fullWidth={false}
              loading={change.isPending && change.variables?.purpose === c.purpose}
              onPress={() => change.mutate({ purpose: c.purpose, grant: !c.granted })}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
