import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';

import { Button } from '@/components/common';
import { showToast } from '@/components/feedback';
import { errorMessage, vendorRegistrationApi } from '@/core/api';

const KEY = ['vendor-registrations', 'filing-consents'];

/**
 * Bước 7 (HKD-11): files someone else made in the caller's name. The household head confirms
 * here, in their own account; nothing is sent by SMS.
 */
export function FilingConsentsCard() {
  const headingId = useId();
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: vendorRegistrationApi.listFilingConsents });
  const confirm = useMutation({
    mutationFn: vendorRegistrationApi.confirmFiling,
    onSuccess: () => {
      showToast('Đã xác nhận. Người nộp thay có thể nộp hồ sơ.');
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const pending = (query.data ?? []).filter((c) => !c.confirmedAt);
  if (pending.length === 0) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-[24px] bg-tint-accent p-md ring-1 ring-border md:p-lg"
    >
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Hồ sơ người khác nộp thay bạn
      </h2>
      <ul className="flex flex-col gap-sm">
        {pending.map((c) => (
          <li key={c.registrationId} className="flex flex-wrap items-center justify-between gap-sm">
            <span className="min-w-0 text-body-md text-text">
              <strong>{c.displayName}</strong> — {c.filerName}
              {c.relationship ? ` (${c.relationship})` : ''} nộp thay, bạn là chủ hộ.
            </span>
            <Button
              label="Xác nhận tôi là chủ hộ"
              size="sm"
              loading={confirm.isPending && confirm.variables === c.registrationId}
              onPress={() => confirm.mutate(c.registrationId)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
