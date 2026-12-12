import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/common';
import { ErrorState, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import {
  errorMessage,
  wardChangeRequestApi,
  type ApiChangeRequest,
  type ApiRegistrationVersion,
} from '@/core/api';
import { saveFile } from '@/core/utils/save-file';

const KEY = ['ward-change-requests'];
const card =
  'flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border md:p-lg';
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '');

/** The labels a version snapshot may carry (RegistrationChangeService.Snapshot). */
const SNAPSHOT_LABELS: Record<string, string> = {
  household_business_name: 'Tên hộ kinh doanh',
  declared_address: 'Địa chỉ',
  business_line: 'Ngành, nghề',
  capital_amount: 'Vốn kinh doanh',
  owner_name: 'Chủ hộ',
  certificate_number: 'Số Giấy chứng nhận',
};

function VersionRow({ version }: { version: ApiRegistrationVersion }) {
  let fields: [string, string][] = [];
  try {
    const parsed = JSON.parse(version.snapshot) as Record<string, unknown>;
    fields = Object.entries(SNAPSHOT_LABELS)
      .filter(([k]) => parsed[k] != null && parsed[k] !== '')
      .map(([k, label]) => [label, String(parsed[k])]);
  } catch {
    fields = [];
  }
  return (
    <li className="flex flex-col gap-1 rounded-[14px] bg-surface p-sm ring-1 ring-border">
      <strong className="text-body-md text-text">
        Phiên bản {version.version} · trước thay đổi ngày {day(version.createdAt)}
      </strong>
      {fields.map(([label, value]) => (
        <span key={label} className="text-body-sm text-text">
          {label}: {value}
        </span>
      ))}
    </li>
  );
}

/** One request: the changes asked for, the steps so far, and the step the officer may take. */
function RequestCard({ request }: { request: ApiChangeRequest }) {
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const history = useQuery({
    queryKey: [...KEY, 'history', request.registrationId],
    queryFn: () => wardChangeRequestApi.history(request.registrationId),
    enabled: showHistory,
  });
  const act = useMutation({
    mutationFn: (action: 'receive' | 'incomplete' | 'approve' | 'reject') => {
      const why = reason.trim();
      if (action === 'receive')
        return wardChangeRequestApi.receive(request.id, true, why || undefined);
      if (action === 'incomplete') return wardChangeRequestApi.receive(request.id, false, why);
      const verdict = action === 'approve' ? 'APPROVE' : 'REJECT';
      return request.allowedActions.includes('decide')
        ? wardChangeRequestApi.decide(request.id, verdict, why)
        : wardChangeRequestApi.opinion(request.id, verdict, why);
    },
    onSuccess: (data) => {
      showToast(`${data.kindLabel}: ${data.statusLabel}.`);
      setReason('');
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const download = async () => {
    try {
      saveFile(await wardChangeRequestApi.downloadForm(request.id), `yeu-cau-${request.id}.pdf`);
    } catch (err) {
      showToast(errorMessage(err));
    }
  };
  const can = (a: string) => request.allowedActions.includes(a);
  const judging = can('opinion') || can('decide');

  return (
    <li className="flex flex-col gap-xs border-t border-border pt-sm first:border-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-xs">
        <strong className="text-body-md text-text">
          {request.registrationName} — {request.kindLabel}{' '}
          <span className="font-normal text-muted">({request.form})</span>
        </strong>
        <span className="text-body-sm font-semibold text-primary">{request.statusLabel}</span>
      </div>
      <span className="text-body-sm text-muted">
        Nộp ngày {day(request.createdAt)}
        {request.receiptNumber ? ` · Số tiếp nhận ${request.receiptNumber}` : ''}
        {request.dueDate ? ` · Hạn xử lý ${day(request.dueDate)}` : ''}
      </span>
      {request.changes.map((c) => (
        <span key={c.field} className="text-body-sm text-text">
          {c.label}: {c.oldValue || '(trống)'} → <strong>{c.newValue}</strong>
        </span>
      ))}
      {request.fromDate ? (
        <span className="text-body-sm text-text">
          Từ ngày {day(request.fromDate)}
          {request.toDate ? ` đến hết ngày ${day(request.toDate)}` : ''}
        </span>
      ) : null}
      {request.reason ? (
        <span className="text-body-sm text-text">Lý do: {request.reason}</span>
      ) : null}
      {request.timeline.map((s) => (
        <span key={`${s.step}-${s.createdAt}`} className="text-body-sm text-muted">
          {day(s.createdAt)} · {s.officerName}: {s.step} {s.outcome}
          {s.opinion ? ` — ${s.opinion}` : ''}
        </span>
      ))}

      {can('receive') || judging ? (
        <TextField
          label={judging ? 'Ý kiến (bắt buộc)' : 'Ghi chú / lý do nếu chưa đủ'}
          value={reason}
          onChangeText={setReason}
          maxLength={500}
        />
      ) : null}
      <div className="flex flex-wrap gap-xs">
        {can('receive') ? (
          <>
            <Button
              label="Tiếp nhận"
              size="sm"
              fullWidth={false}
              loading={act.isPending}
              onPress={() => act.mutate('receive')}
            />
            <Button
              label="Chưa đủ, trả lại"
              size="sm"
              variant="outline"
              fullWidth={false}
              disabled={!reason.trim()}
              onPress={() => act.mutate('incomplete')}
            />
          </>
        ) : null}
        {judging ? (
          <>
            <Button
              label={can('decide') ? 'Phê duyệt' : 'Đề xuất chấp thuận'}
              size="sm"
              variant="approve"
              fullWidth={false}
              disabled={!reason.trim()}
              loading={act.isPending}
              onPress={() => act.mutate('approve')}
            />
            <Button
              label={can('decide') ? 'Không chấp thuận' : 'Đề xuất từ chối'}
              size="sm"
              variant="danger"
              fullWidth={false}
              disabled={!reason.trim()}
              onPress={() => act.mutate('reject')}
            />
          </>
        ) : null}
        <Button
          label="Tải mẫu (PDF)"
          size="sm"
          variant="ghost"
          fullWidth={false}
          onPress={() => void download()}
        />
        <Button
          label={showHistory ? 'Ẩn lịch sử thay đổi' : 'Lịch sử thay đổi'}
          size="sm"
          variant="ghost"
          fullWidth={false}
          onPress={() => setShowHistory(!showHistory)}
        />
      </div>
      {showHistory ? (
        history.data?.length ? (
          <ul className="flex flex-col gap-xs">
            {history.data.map((v) => (
              <VersionRow key={v.id} version={v} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">
            {history.isLoading ? 'Đang tải…' : 'Hộ kinh doanh chưa có lần thay đổi nào được duyệt.'}
          </p>
        )
      ) : null}
    </li>
  );
}

/** Bước 9: change, suspension, termination, re-issue requests (Mẫu số 2–6) at the ward. */
export function ChangeRequestsScreen() {
  const client = useQueryClient();
  const open = useQuery({
    queryKey: [...KEY, 'open'],
    queryFn: () => wardChangeRequestApi.list(true),
  });
  const done = useQuery({
    queryKey: [...KEY, 'done'],
    queryFn: () => wardChangeRequestApi.list(false),
  });
  const failed = open.error ?? done.error;

  return (
    <Screen width="wide">
      <AppHeader
        title="Thay đổi, tạm ngừng, chấm dứt"
        back
        subtitle="Thủ tục sau đăng ký hộ kinh doanh (Mẫu số 2–6, Thông tư 68/2025)"
      />
      {failed ? (
        <ErrorState
          message={errorMessage(failed)}
          onRetry={() => void client.invalidateQueries({ queryKey: KEY })}
        />
      ) : null}
      <section className={card} aria-label="Đang xử lý">
        <h2 className="font-sign text-[19px] font-bold text-text">Đang xử lý</h2>
        {open.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {open.data.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Không có yêu cầu nào đang chờ.</p>
        )}
      </section>
      <section className={card} aria-label="Đã xử lý">
        <h2 className="font-sign text-[19px] font-bold text-text">Đã xử lý</h2>
        {done.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {done.data.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Chưa có yêu cầu nào.</p>
        )}
      </section>
    </Screen>
  );
}
