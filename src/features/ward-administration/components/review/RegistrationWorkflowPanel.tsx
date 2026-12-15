import { useCallback, useEffect, useId, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { Dropdown, dropdownFieldClass, TextField } from '@/components/forms';
import { showToast } from '@/components/feedback';
import { errorMessage } from '@/core/api';
import { ApiError } from '@/core/api/problem';
import {
  complianceApi,
  SUPPLEMENT_ITEMS,
  WARD_FUNCTION_LABELS,
  type RegistrationWorkflow,
  type SupplementItemInput,
  type WardStaffFunctions,
} from '../../ward-api';
import { formatDateTimeVi } from './format';

type Verdict = 'APPROVE' | 'REJECT' | 'MORE_INFO';

const VERDICTS: { value: Verdict; label: string }[] = [
  { value: 'APPROVE', label: 'Đồng ý cấp' },
  { value: 'MORE_INFO', label: 'Yêu cầu bổ sung' },
  { value: 'REJECT', label: 'Từ chối' },
];

/** Ticks the supplement items, with a free label for "Nội dung khác". */
function SupplementPicker({
  value,
  onChange,
}: {
  value: SupplementItemInput[];
  onChange: (items: SupplementItemInput[]) => void;
}) {
  const other = value.find((i) => i.code === 'OTHER');
  const toggle = (code: string) =>
    onChange(
      value.some((i) => i.code === code)
        ? value.filter((i) => i.code !== code)
        : [...value, { code, label: code === 'OTHER' ? '' : null }],
    );
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-body-sm font-semibold text-text">Nội dung cần bổ sung</legend>
      {SUPPLEMENT_ITEMS.map((item) => (
        <label key={item.code} className="flex min-h-9 items-center gap-xs text-body-sm text-text">
          <input
            type="checkbox"
            checked={value.some((i) => i.code === item.code)}
            onChange={() => toggle(item.code)}
            className="h-5 w-5 accent-[rgb(var(--c-primary))]"
          />
          {item.label}
        </label>
      ))}
      {other ? (
        <TextField
          label="Ghi rõ nội dung khác"
          value={other.label ?? ''}
          onChangeText={(text) =>
            onChange(value.map((i) => (i.code === 'OTHER' ? { ...i, label: text } : i)))
          }
        />
      ) : null}
    </fieldset>
  );
}

/**
 * Bước 5: tiếp nhận -> phân công -> thẩm định -> quyết định. The steps taken so far (from
 * RegistrationReviews) and the one this officer may take now -- the server says which
 * (allowedActions) and checks it again. AI stays advisory: nothing here is decided by it.
 */
export function RegistrationWorkflowPanel({
  id,
  entryRoute,
  declaredCode,
  onChanged,
}: {
  id: string;
  entryRoute?: string | null;
  declaredCode?: string | null;
  onChanged: () => void;
}) {
  const headingId = useId();
  const [flow, setFlow] = useState<RegistrationWorkflow | null>(null);
  const [staff, setStaff] = useState<WardStaffFunctions | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [verdict, setVerdict] = useState<Verdict>('APPROVE');
  const [items, setItems] = useState<SupplementItemInput[]>([]);
  const [incomplete, setIncomplete] = useState(false);
  const [assignee, setAssignee] = useState<string>('');
  const assigneeId = useId();
  const [code, setCode] = useState(declaredCode ?? '');
  const [signed, setSigned] = useState(false);
  const [notarized, setNotarized] = useState(false);

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([
        complianceApi.registrationTimeline(id),
        complianceApi.myFunctions(),
      ]);
      setFlow(f);
      setStaff(s);
    } catch (err) {
      showToast(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!flow) return null;
  const can = (action: string) => flow.allowedActions.includes(action as never);
  const expected = flow.status;

  const run = async (work: () => Promise<RegistrationWorkflow>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      setFlow(await work());
      setReason('');
      setItems([]);
      setIncomplete(false);
      showToast(done);
      onChanged();
    } catch (err) {
      showToast(errorMessage(err));
      // Another officer moved the file first: show it, and the dossier around it, as it is now.
      if (err instanceof ApiError && err.status === 409) {
        void load();
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const cleanItems = () => items.filter((i) => i.code !== 'OTHER' || (i.label ?? '').trim());
  const needsReason = (v: Verdict) => v !== 'APPROVE' && !reason.trim();

  return (
    <section
      aria-labelledby={headingId}
      id="workflow"
      className="flex flex-col gap-md rounded-[20px] bg-card p-md shadow-sheet ring-1 ring-border md:p-lg"
    >
      <div className="flex flex-wrap items-start justify-between gap-sm">
        <h2 id={headingId} className="font-sign text-[19px] font-bold text-text">
          Quy trình xử lý hồ sơ
        </h2>
        {staff ? (
          <p className="text-body-sm text-muted">
            Chức năng của bạn: {staff.functions.map((f) => WARD_FUNCTION_LABELS[f]).join(', ')}
          </p>
        ) : null}
      </div>

      <ol className="flex flex-col gap-xs" aria-label="Các bước đã thực hiện">
        {flow.timeline.length === 0 ? (
          <li className="text-body-sm text-muted">Chưa có bước nào được ghi nhận.</li>
        ) : null}
        {flow.timeline.map((t) => (
          <li key={t.id} className="rounded-[12px] bg-sunken/60 px-sm py-xs">
            <p className="text-body-sm text-text">
              <strong>{t.stepLabel}</strong> · {t.outcomeLabel} · {t.officerName}
              <span className="text-muted"> · {formatDateTimeVi(t.createdAt)}</span>
            </p>
            {t.opinion ? <p className="text-body-sm text-muted">{t.opinion}</p> : null}
            {t.items.length > 0 ? (
              <ul className="ml-md list-disc text-body-sm text-muted">
                {t.items.map((i) => (
                  <li key={`${t.id}-${i.code}-${i.label}`}>
                    {i.label}
                    {i.reason ? `: ${i.reason}` : ''}
                  </li>
                ))}
              </ul>
            ) : null}
            {t.singleOfficerDecision ? (
              <p className="text-badge text-on-secondary">
                Phường một cán bộ: cùng người thẩm định và quyết định
              </p>
            ) : null}
          </li>
        ))}
      </ol>

      {flow.assignedToName ? (
        <p className="text-body-sm text-text">
          Chuyên viên thẩm định: <strong>{flow.assignedToName}</strong>
        </p>
      ) : null}

      {flow.supplementRequests.some((r) => !r.resolvedAt) ? (
        <div className="rounded-[12px] bg-tint-primary px-sm py-xs text-body-sm text-text">
          <p className="font-semibold">Đang chờ người bán bổ sung:</p>
          <ul className="ml-md list-disc">
            {flow.supplementRequests
              .filter((r) => !r.resolvedAt)
              .map((r) => (
                <li key={r.id}>{r.label}</li>
              ))}
          </ul>
        </div>
      ) : null}

      {can('receive') ? (
        <div className="flex flex-col gap-sm border-t border-border pt-md">
          <p className="text-body-sm text-muted">
            Bộ phận tiếp nhận: kiểm tra thành phần hồ sơ. Đủ thì tiếp nhận (cấp số biên nhận), thiếu
            thì yêu cầu bổ sung đúng nội dung còn thiếu.
          </p>
          {incomplete ? (
            <>
              <SupplementPicker value={items} onChange={setItems} />
              <TextField
                label="Ghi chú (không bắt buộc)"
                value={reason}
                onChangeText={setReason}
                multiline
              />
              <div className="flex flex-wrap gap-sm">
                <Button
                  label="Gửi yêu cầu bổ sung"
                  variant="outline"
                  fullWidth={false}
                  disabled={busy || cleanItems().length === 0}
                  onPress={() =>
                    run(
                      () =>
                        complianceApi.receiveRegistration(id, {
                          complete: false,
                          items: cleanItems(),
                          reason: reason.trim() || undefined,
                          expectedStatus: expected,
                        }),
                      'Đã yêu cầu bổ sung hồ sơ',
                    )
                  }
                />
                <Button
                  label="Quay lại"
                  variant="ghost"
                  fullWidth={false}
                  onPress={() => setIncomplete(false)}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-sm">
              <Button
                label="Tiếp nhận hồ sơ"
                variant="approve"
                fullWidth={false}
                disabled={busy}
                onPress={() =>
                  run(
                    () =>
                      complianceApi.receiveRegistration(id, {
                        complete: true,
                        expectedStatus: expected,
                      }),
                    'Đã tiếp nhận hồ sơ',
                  )
                }
              />
              <Button
                label="Hồ sơ chưa đủ"
                variant="outline"
                fullWidth={false}
                onPress={() => setIncomplete(true)}
              />
            </div>
          )}
        </div>
      ) : null}

      {can('authorization-check') ? (
        <fieldset className="flex flex-col gap-1 border-t border-border pt-md">
          <legend className="mb-1 text-body-sm font-semibold text-text">
            Kiểm tra văn bản ủy quyền của hộ (HKD-10)
          </legend>
          <p className="text-body-sm text-muted">
            Cán bộ tự đối chiếu biên bản họp / văn bản ủy quyền; hệ thống không xác minh chữ ký.
          </p>
          <label className="flex min-h-9 items-center gap-xs text-body-sm text-text">
            <input
              type="checkbox"
              checked={signed}
              onChange={(e) => setSigned(e.target.checked)}
              className="h-5 w-5 accent-[rgb(var(--c-primary))]"
            />
            Đủ chữ ký các thành viên
          </label>
          <label className="flex min-h-9 items-center gap-xs text-body-sm text-text">
            <input
              type="checkbox"
              checked={notarized}
              onChange={(e) => setNotarized(e.target.checked)}
              className="h-5 w-5 accent-[rgb(var(--c-primary))]"
            />
            Có dấu công chứng / chứng thực
          </label>
          <Button
            label="Ghi kết quả kiểm tra"
            variant="outline"
            size="sm"
            fullWidth={false}
            disabled={busy}
            onPress={() =>
              run(
                () =>
                  complianceApi.authorizationCheck(id, {
                    allMembersSigned: signed,
                    notarized,
                    note: reason.trim() || null,
                  }),
                'Đã ghi kết quả kiểm tra ủy quyền',
              )
            }
          />
        </fieldset>
      ) : null}

      {can('assign') || can('claim') ? (
        <div className="flex flex-col gap-sm border-t border-border pt-md">
          {can('assign') ? (
            <>
              <div className="flex flex-col gap-1">
                <label htmlFor={assigneeId} className="text-body-sm text-text">
                  Phân công chuyên viên thẩm định
                </label>
                <Dropdown
                  id={assigneeId}
                  ariaLabel="Phân công chuyên viên thẩm định"
                  value={assignee}
                  options={[
                    { value: '', label: 'Tự động (chuyên viên ít hồ sơ nhất)' },
                    ...(staff?.specialists ?? []).map((s) => ({
                      value: String(s.userId),
                      label: `${s.name} (${s.openFiles} hồ sơ đang thẩm định)`,
                    })),
                  ]}
                  onChange={setAssignee}
                  searchPlaceholder="Tìm chuyên viên, không cần dấu…"
                  menuMinWidth={280}
                  triggerClassName={dropdownFieldClass()}
                  chevronClassName="text-muted"
                />
              </div>
              <Button
                label="Phân công"
                fullWidth={false}
                disabled={busy}
                onPress={() =>
                  run(
                    () =>
                      complianceApi.assignRegistration(
                        id,
                        assignee ? Number(assignee) : null,
                        expected,
                      ),
                    'Đã phân công thẩm định',
                  )
                }
              />
            </>
          ) : null}
          {can('claim') && staff ? (
            <Button
              label="Tôi nhận thẩm định hồ sơ này"
              variant="outline"
              fullWidth={false}
              disabled={busy}
              onPress={() =>
                run(
                  () => complianceApi.assignRegistration(id, staff.userId, expected),
                  'Đã nhận thẩm định',
                )
              }
            />
          ) : null}
        </div>
      ) : null}

      {can('opinion') || can('decide') ? (
        <div className="flex flex-col gap-sm border-t border-border pt-md">
          <p className="text-body-sm text-muted">
            {can('opinion')
              ? 'Chuyên viên ghi ý kiến thẩm định; lãnh đạo phường quyết định sau. Gợi ý AI chỉ để tham khảo.'
              : 'Lãnh đạo phường quyết định trên cơ sở ý kiến thẩm định. Phê duyệt cần đã đối chiếu CCCD.'}
          </p>
          <div role="radiogroup" aria-label="Ý kiến" className="flex flex-wrap gap-xs">
            {VERDICTS.map((v) => (
              <label
                key={v.value}
                className="flex min-h-10 items-center gap-xs rounded-full bg-sunken px-sm text-body-sm"
              >
                <input
                  type="radio"
                  name={`${headingId}-verdict`}
                  checked={verdict === v.value}
                  onChange={() => setVerdict(v.value)}
                />
                {v.label}
              </label>
            ))}
          </div>
          {verdict === 'MORE_INFO' ? <SupplementPicker value={items} onChange={setItems} /> : null}
          {can('decide') && verdict === 'APPROVE' && entryRoute === 'EXISTING_CERTIFICATE' ? (
            <TextField
              label="Mã số hộ kinh doanh đã đối chiếu trên bản chính"
              value={code}
              onChangeText={setCode}
            />
          ) : null}
          <TextField
            label={can('opinion') ? 'Ý kiến thẩm định (bắt buộc)' : 'Lý do quyết định'}
            value={reason}
            onChangeText={setReason}
            multiline
          />
          <div className="flex flex-wrap gap-sm">
            {can('opinion') ? (
              <Button
                label="Ghi ý kiến, chuyển lãnh đạo"
                fullWidth={false}
                disabled={busy || !reason.trim()}
                onPress={() =>
                  run(
                    () =>
                      complianceApi.registrationOpinion(id, {
                        opinion: verdict,
                        reason: reason.trim(),
                        items: verdict === 'MORE_INFO' ? cleanItems() : undefined,
                        expectedStatus: expected,
                      }),
                    'Đã ghi ý kiến thẩm định',
                  )
                }
              />
            ) : null}
            {can('decide') ? (
              <Button
                label={
                  verdict === 'APPROVE'
                    ? 'Phê duyệt'
                    : verdict === 'REJECT'
                      ? 'Từ chối'
                      : 'Yêu cầu bổ sung'
                }
                variant={verdict === 'REJECT' ? 'danger' : 'approve'}
                fullWidth={false}
                disabled={busy || needsReason(verdict)}
                onPress={() =>
                  run(
                    () =>
                      complianceApi.decideRegistration(id, {
                        decision: verdict,
                        reason:
                          reason.trim() ||
                          'Hồ sơ hợp lệ, đủ điều kiện cấp Giấy chứng nhận đăng ký hộ kinh doanh',
                        items: verdict === 'MORE_INFO' ? cleanItems() : undefined,
                        expectedStatus: expected,
                        confirmedHouseholdCode:
                          entryRoute === 'EXISTING_CERTIFICATE' && code.trim() ? code.trim() : null,
                      }),
                    verdict === 'APPROVE' ? 'Đã phê duyệt hồ sơ' : 'Đã ghi quyết định',
                  )
                }
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {can('return') ? (
        <div className="flex flex-col gap-sm border-t border-border pt-md">
          {!can('decide') ? (
            <TextField
              label="Lý do trả lại chuyên viên"
              value={reason}
              onChangeText={setReason}
              multiline
            />
          ) : null}
          <Button
            label="Trả lại chuyên viên thẩm định thêm"
            variant="outline"
            fullWidth={false}
            disabled={busy || !reason.trim()}
            onPress={() =>
              run(
                () => complianceApi.returnRegistration(id, reason.trim(), expected),
                'Đã trả lại chuyên viên',
              )
            }
          />
          {!can('decide') && flow.status === 'PENDING_APPROVAL' ? (
            <p className="flex items-start gap-xs text-body-sm text-muted">
              <Icon
                name="lock-outline"
                size={15}
                color="currentColor"
                className="mt-0.5 shrink-0"
              />
              Bạn đã ghi ý kiến thẩm định hồ sơ này nên không tự quyết định; lãnh đạo khác của
              phường sẽ phê duyệt.
            </p>
          ) : null}
        </div>
      ) : null}

      {flow.status === 'AWAITING_TAX_CODE' ? (
        <p className="text-body-sm text-muted">
          Đã phê duyệt. Hệ thống đăng ký thuế (mô phỏng) đang cấp mã số hộ kinh doanh; Giấy chứng
          nhận được phát hành khi có mã.
        </p>
      ) : null}
    </section>
  );
}
