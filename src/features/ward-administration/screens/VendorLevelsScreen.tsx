import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Button } from '@/components/common';
import { ErrorState, showToast } from '@/components/feedback';
import { Field, inputShellClass, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import {
  errorMessage,
  INSPECTION_POINTS,
  wardVendorLevelApi,
  type InspectionCandidate,
  type InspectionChecklist,
  type SiteInspection,
} from '@/core/api';

const KEY = ['ward-vendor-levels'];
const card =
  'flex flex-col gap-sm rounded-[20px] bg-card p-md shadow-card ring-1 ring-border md:p-lg';
const when = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

function useRefresh() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: KEY });
}

/** A level 3 vendor: pick a time and schedule the inspection. */
function CandidateRow({ candidate }: { candidate: InspectionCandidate }) {
  const id = useId();
  const refresh = useRefresh();
  const [at, setAt] = useState('');
  const schedule = useMutation({
    mutationFn: () =>
      wardVendorLevelApi.schedule({
        vendorId: candidate.vendorId,
        locationId: candidate.locationId,
        scheduledAt: new Date(at).toISOString(),
      }),
    onSuccess: () => {
      showToast('Đã đặt lịch kiểm tra thực địa.');
      refresh();
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  return (
    <li className="flex flex-wrap items-end justify-between gap-sm border-t border-border pt-sm first:border-0 first:pt-0">
      <span className="min-w-0">
        <span className="block text-body-md font-semibold text-text">{candidate.vendorName}</span>
        <span className="block text-body-sm text-muted">
          {candidate.address ?? 'Kinh doanh lưu động'}
        </span>
      </span>
      <div className="flex flex-wrap items-end gap-xs">
        <Field htmlFor={id} label="Thời gian">
          <input
            id={id}
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            className={`${inputShellClass()} h-11 px-sm text-body-md text-text`}
          />
        </Field>
        <Button
          label="Đặt lịch"
          size="sm"
          fullWidth={false}
          disabled={!at}
          loading={schedule.isPending}
          onPress={() => schedule.mutate()}
        />
      </div>
    </li>
  );
}

const NONE: InspectionChecklist = {
  correctLocation: false,
  correctBusinessLine: false,
  hygiene: false,
  walkwayClear: false,
};

/** The four points, then Đạt (needs all four) or Không đạt. */
function InspectionRow({ inspection }: { inspection: SiteInspection }) {
  const refresh = useRefresh();
  const [checklist, setChecklist] = useState<InspectionChecklist>(NONE);
  const [note, setNote] = useState('');
  const all = INSPECTION_POINTS.every((p) => checklist[p.key]);
  const record = useMutation({
    mutationFn: (result: 'PASS' | 'FAIL') =>
      wardVendorLevelApi.recordResult(inspection.id, {
        result,
        checklist,
        photos: [],
        note: note.trim() || null,
      }),
    onSuccess: (row) => {
      showToast(
        row.result === 'PASS'
          ? 'Đã ghi kết quả Đạt và mở niêm yết công khai.'
          : 'Đã ghi kết quả Không đạt.',
      );
      refresh();
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  return (
    <li className="flex flex-col gap-xs border-t border-border pt-sm first:border-0 first:pt-0">
      <p className="text-body-md text-text">
        <strong>{inspection.vendorName}</strong> · {when(inspection.scheduledAt)}
        {inspection.address ? ` · ${inspection.address}` : ''}
      </p>
      <fieldset className="flex flex-wrap gap-x-md gap-y-1">
        <legend className="sr-only">Tiêu chí kiểm tra</legend>
        {INSPECTION_POINTS.map((p) => (
          <label key={p.key} className="flex min-h-9 items-center gap-xs text-body-sm text-text">
            <input
              type="checkbox"
              checked={checklist[p.key]}
              onChange={(e) => setChecklist({ ...checklist, [p.key]: e.target.checked })}
              className="h-5 w-5 accent-[rgb(var(--c-primary))]"
            />
            {p.label}
          </label>
        ))}
      </fieldset>
      <TextField label="Ghi chú" value={note} onChangeText={setNote} maxLength={500} />
      <div className="flex flex-wrap gap-sm">
        <Button
          label="Đạt"
          variant="approve"
          size="sm"
          fullWidth={false}
          disabled={!all || record.isPending}
          onPress={() => record.mutate('PASS')}
        />
        <Button
          label="Không đạt"
          variant="outline"
          size="sm"
          fullWidth={false}
          disabled={record.isPending}
          onPress={() => record.mutate('FAIL')}
        />
      </div>
    </li>
  );
}

/**
 * Bước 8, ward portal: who is ready for a site inspection (level 3), the inspections scheduled
 * and their result form, and the public notices running (a pass opens one for 7 days).
 */
export function VendorLevelsScreen() {
  const refresh = useRefresh();
  const candidates = useQuery({
    queryKey: [...KEY, 'candidates'],
    queryFn: wardVendorLevelApi.candidates,
  });
  const open = useQuery({
    queryKey: [...KEY, 'open'],
    queryFn: () => wardVendorLevelApi.inspections(true),
  });
  const notices = useQuery({
    queryKey: [...KEY, 'notices'],
    queryFn: () => wardVendorLevelApi.notices(true),
  });
  const [objection, setObjection] = useState<Record<number, string>>({});
  const object = useMutation({
    mutationFn: (id: number) =>
      wardVendorLevelApi.recordObjection(id, (objection[id] ?? '').trim()),
    onSuccess: () => {
      showToast('Đã ghi nhận ý kiến phản đối.');
      refresh();
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const failed = candidates.error ?? open.error ?? notices.error;

  return (
    <Screen width="wide">
      <AppHeader
        title="Kiểm tra thực địa & niêm yết"
        back
        subtitle="Công nhận cấp 4: kiểm tra đạt, niêm yết công khai 7 ngày không có phản đối"
      />
      {failed ? <ErrorState message={errorMessage(failed)} onRetry={refresh} /> : null}

      <section className={card} aria-label="Chờ đặt lịch kiểm tra">
        <h2 className="font-sign text-[19px] font-bold text-text">Chờ đặt lịch (cấp 3)</h2>
        {candidates.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {candidates.data.map((c) => (
              <CandidateRow key={c.vendorId} candidate={c} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Không có hộ nào chờ kiểm tra.</p>
        )}
      </section>

      <section className={card} aria-label="Lịch kiểm tra thực địa">
        <h2 className="font-sign text-[19px] font-bold text-text">Lịch kiểm tra thực địa</h2>
        {open.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {open.data.map((i) => (
              <InspectionRow key={i.id} inspection={i} />
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Chưa có lịch kiểm tra nào.</p>
        )}
      </section>

      <section className={card} aria-label="Niêm yết đang chạy">
        <h2 className="font-sign text-[19px] font-bold text-text">Niêm yết đang chạy</h2>
        {notices.data?.length ? (
          <ul className="flex flex-col gap-sm">
            {notices.data.map((n) => (
              <li
                key={n.id}
                className="flex flex-col gap-xs border-t border-border pt-sm first:border-0 first:pt-0"
              >
                <p className="text-body-md text-text">
                  <strong>{n.vendorName}</strong> · đến {when(n.endsAt)} · {n.objectionsCount} ý
                  kiến phản đối
                </p>
                <p className="text-body-sm text-muted">{n.content}</p>
                <div className="flex flex-wrap items-end gap-xs">
                  <div className="min-w-[240px] flex-1">
                    <TextField
                      label="Ý kiến phản đối nhận được"
                      value={objection[n.id] ?? ''}
                      onChangeText={(text) => setObjection({ ...objection, [n.id]: text })}
                      maxLength={500}
                    />
                  </div>
                  <Button
                    label="Ghi nhận phản đối"
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    disabled={!(objection[n.id] ?? '').trim()}
                    loading={object.isPending && object.variables === n.id}
                    onPress={() => object.mutate(n.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-muted">Không có niêm yết nào đang chạy.</p>
        )}
      </section>
    </Screen>
  );
}
