import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/common';
import { ErrorState, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage, wardQualityApi, type ApiPostAudit, type PostAuditStatus } from '@/core/api';

const KEY = ['ward-quality'];
const card =
  'flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border md:p-lg';
const pct = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('vi-VN')}%`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '');

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[16px] bg-surface p-sm ring-1 ring-border">
      <span className="text-body-sm text-muted">{label}</span>
      <strong className="font-sign text-[26px] font-bold leading-none text-text font-tabular">
        {value}
      </strong>
      {hint ? <span className="text-body-sm text-muted">{hint}</span> : null}
    </div>
  );
}

function AuditRow({ audit }: { audit: ApiPostAudit }) {
  const client = useQueryClient();
  const [note, setNote] = useState('');
  const record = useMutation({
    mutationFn: (result: Exclude<PostAuditStatus, 'PENDING'>) =>
      wardQualityApi.recordPostAudit(audit.registrationId, result, note.trim()),
    onSuccess: (data) => {
      showToast(`Hậu kiểm: ${data.statusLabel}.`);
      setNote('');
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  return (
    <li className="flex flex-col gap-xs border-t border-border pt-sm first:border-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <strong className="text-body-md text-text">
          {audit.name}
          {audit.householdBusinessCode ? (
            <span className="font-normal text-muted"> · {audit.householdBusinessCode}</span>
          ) : null}
        </strong>
        <span className="text-body-sm font-semibold text-primary">{audit.statusLabel}</span>
      </div>
      <span className="text-body-sm text-muted">
        Cấp Giấy chứng nhận {day(audit.approvedAt)} · chọn hậu kiểm {day(audit.selectedAt)}
        {audit.recordedAt ? ` · ghi kết quả ${day(audit.recordedAt)}` : ''}
      </span>
      {audit.note ? <span className="text-body-sm text-text">Nhận xét: {audit.note}</span> : null}
      <TextField
        label="Nhận xét (bắt buộc nếu cần điều chỉnh / sai phạm)"
        value={note}
        onChangeText={setNote}
        maxLength={500}
      />
      <div className="flex flex-wrap gap-xs">
        <Button
          label="Đạt"
          size="sm"
          variant="approve"
          fullWidth={false}
          loading={record.isPending}
          onPress={() => record.mutate('PASSED')}
        />
        <Button
          label="Cần điều chỉnh"
          size="sm"
          variant="outline"
          fullWidth={false}
          disabled={!note.trim()}
          onPress={() => record.mutate('NEEDS_ADJUSTMENT')}
        />
        <Button
          label="Sai phạm"
          size="sm"
          variant="danger"
          fullWidth={false}
          disabled={!note.trim()}
          onPress={() => record.mutate('VIOLATION')}
        />
      </div>
    </li>
  );
}

/** Bước 10: the ward's KPIs (real figures from the database) and the weekly random post-audit. */
export function QualityScreen() {
  const client = useQueryClient();
  const kpi = useQuery({ queryKey: [...KEY, 'kpi'], queryFn: () => wardQualityApi.kpi() });
  const open = useQuery({
    queryKey: [...KEY, 'open'],
    queryFn: () => wardQualityApi.postAudits(true),
  });
  const done = useQuery({
    queryKey: [...KEY, 'done'],
    queryFn: () => wardQualityApi.postAudits(false),
  });
  const failed = kpi.error ?? open.error ?? done.error;
  const k = kpi.data;

  return (
    <Screen width="wide">
      <AppHeader
        title="Chất lượng hồ sơ"
        back
        subtitle="Chỉ số xử lý hồ sơ hộ kinh doanh và hậu kiểm ngẫu nhiên"
      />
      {failed ? (
        <ErrorState
          message={errorMessage(failed)}
          onRetry={() => void client.invalidateQueries({ queryKey: KEY })}
        />
      ) : null}

      {k ? (
        <section className={card} aria-label="Chỉ số">
          <h2 className="font-sign text-[19px] font-bold text-text">
            Chỉ số từ {day(k.from)} đến {day(k.to)}
          </h2>
          <div className="grid grid-cols-2 gap-sm md:grid-cols-4">
            <Stat
              label="Đúng hạn 03 ngày"
              value={pct(k.onTimeRate)}
              hint={`${k.decidedOnTime}/${k.decided} hồ sơ đã giải quyết`}
            />
            <Stat
              label="Thời gian xử lý trung bình"
              value={
                k.averageProcessingDays == null
                  ? '—'
                  : `${k.averageProcessingDays.toLocaleString('vi-VN')} ngày`
              }
            />
            <Stat
              label="Phải bổ sung"
              value={pct(k.supplementRate)}
              hint={`trên ${k.received} hồ sơ tiếp nhận`}
            />
            <Stat
              label="Đạt hậu kiểm"
              value={pct(k.postAuditPassRate)}
              hint={`${k.postAuditPassed}/${k.postAudited} hồ sơ`}
            />
          </div>
          <div className="grid gap-sm md:grid-cols-2">
            <div className="flex flex-col gap-1">
              <h3 className="text-body-md font-semibold text-text">Hồ sơ theo trạng thái</h3>
              {k.byStatus.map((s) => (
                <span key={s.key} className="flex justify-between text-body-sm text-text">
                  <span>{s.label}</span>
                  <span className="font-tabular">{s.count}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <h3 className="text-body-md font-semibold text-text">Nội dung phải bổ sung</h3>
              {k.supplementsByCode.length ? (
                k.supplementsByCode.map((s) => (
                  <span key={s.key} className="flex justify-between gap-sm text-body-sm text-text">
                    <span>
                      {s.key} · {s.label}
                    </span>
                    <span className="font-tabular">{s.count}</span>
                  </span>
                ))
              ) : (
                <span className="text-body-sm text-muted">Không có yêu cầu bổ sung trong kỳ.</span>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <section className={card} aria-label="Hậu kiểm đang chờ">
        <h2 className="font-sign text-[19px] font-bold text-text">
          Hậu kiểm (5% hồ sơ được duyệt mỗi tuần)
        </h2>
        {open.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {open.data.map((a) => (
              <AuditRow key={a.registrationId} audit={a} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Không có hồ sơ nào chờ hậu kiểm.</p>
        )}
      </section>
      {done.data?.length ? (
        <section className={card} aria-label="Đã hậu kiểm">
          <h2 className="font-sign text-[19px] font-bold text-text">Đã đạt</h2>
          <ul className="flex flex-col gap-xs">
            {done.data.map((a) => (
              <li key={a.registrationId} className="text-body-sm text-text">
                {a.name} · {day(a.recordedAt)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Screen>
  );
}
