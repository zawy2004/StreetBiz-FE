import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';

import { Icon } from '@/components/common';
import { Skeleton } from '@/components/feedback';
import { VERDICT_TONES } from '@/components/illustrations';
import { ApiError, publicHouseholdApi } from '@/core/api';
import { PublicShell } from '../components/PublicShell';

/**
 * Bước 6 `/tra-cuu-ho-kinh-doanh/:code`: what the QR on a household business certificate
 * opens. Only the public register fields — never the owner's name, ID number or address.
 */
export function PublicHouseholdScreen() {
  const { code = '' } = useParams<{ code: string }>();
  const lookup = useQuery({
    queryKey: ['public-household', code],
    queryFn: () => publicHouseholdApi.lookup(code),
    enabled: code.length > 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const household = lookup.data;
  const active = household?.status === 'APPROVED';
  const tone = active ? VERDICT_TONES.ok : VERDICT_TONES.danger;

  return (
    <PublicShell>
      <div className="flex flex-col gap-1">
        <h1 className="font-editorial text-[32px] font-semibold leading-[1.08] tracking-[-0.02em] text-text lg:text-[38px]">
          Tra cứu hộ kinh doanh
        </h1>
        <p className="text-body-md text-muted">
          Mã số hộ kinh doanh <span className="font-semibold text-text">{code}</span>
        </p>
      </div>

      {lookup.isPending && code ? (
        <div role="status" aria-label="Đang tra cứu…" className="flex flex-col gap-sm">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : household ? (
        <section className={`flex flex-col gap-sm rounded-[24px] p-md md:p-lg ${tone.wash}`}>
          <p className={`flex items-center gap-xs text-body-lg font-semibold ${tone.ink}`}>
            <Icon
              name={active ? 'check-circle' : 'alert-circle-outline'}
              size={22}
              color="currentColor"
            />
            {household.statusLabel}
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-body-md">
            <dt className="text-muted">Tên hộ kinh doanh</dt>
            <dd className="font-semibold text-text">{household.name}</dd>
            <dt className="text-muted">Ngành, nghề</dt>
            <dd className="text-text">{household.businessLine}</dd>
            <dt className="text-muted">Địa bàn</dt>
            <dd className="text-text">{household.ward}</dd>
          </dl>
          {household.simulated ? (
            <p className="text-body-sm text-muted">
              Mã số do cổng thuế mô phỏng của StreetBiz cấp để minh hoạ quy trình, không phải mã số
              thuế thật.
            </p>
          ) : null}
        </section>
      ) : (
        <div
          role="alert"
          className={`rounded-[24px] p-md md:p-lg text-body-lg font-semibold ${VERDICT_TONES.danger.wash} ${VERDICT_TONES.danger.ink}`}
        >
          {lookup.error instanceof ApiError && lookup.error.status !== 404
            ? 'Không tra cứu được lúc này. Vui lòng thử lại sau.'
            : 'Không tìm thấy hộ kinh doanh với mã số này.'}
        </div>
      )}
    </PublicShell>
  );
}
