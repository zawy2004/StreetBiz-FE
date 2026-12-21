import { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { TextField } from '@/components/forms';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { ErrorState, showToast } from '@/components/feedback';
import { errorMessage } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { useMockDb } from '@/mocks/db';
import {
  ActionChoice,
  AfterConfirmList,
  ReasonMeter,
  ReasonTemplates,
  StampPreview,
  type PermitActionKind,
} from '../components/ops/permit-action/PermitActionParts';
import { SuspensionTermField } from '../components/ops/violation/SanctionFormParts';
import { parseSuspensionMonths } from '../components/ops/violation/sanction-form-utils';
import { complianceApi } from '../ward-api';

const DONE: Record<PermitActionKind, string> = {
  SUSPEND: 'Đã tạm đình chỉ giấy phép sử dụng hè phố',
  REINSTATE: 'Đã gỡ đình chỉ, giấy phép có hiệu lực trở lại',
};
const SPOKEN: Record<PermitActionKind, string> = {
  SUSPEND: 'Sẽ tạm đình chỉ',
  REINSTATE: 'Sẽ gỡ đình chỉ',
};

/**
 * W16: suspend or reinstate a permit. Revoking it is not a click here: it opens the two-step
 * revocation (a notice, the household's explanation, then a decision of the sanction authority),
 * as the server refuses a one-step revoke. The screen slows the officer down by one beat: the chosen action is stamped on a faded permit, the reason has a
 * ruler, and what happens next is spelled out right above the one danger
 * button. The button itself is the confirmation (no dialog, as before).
 */
export function PermitActionScreen() {
  const { permitId } = useParams<{ permitId: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  // Mock DB fallback
  const permit = useMockDb((s) => s.permits.find((p) => p.id === permitId));
  const vendors = useMockDb((s) => s.vendors);
  const contracts = useMockDb((s) => s.contracts);
  const slots = useMockDb((s) => s.slots);
  const suspend = useMockDb((s) => s.suspendPermit);
  const reactivate = useMockDb((s) => s.reactivatePermit);

  // The patrol result passes the state it just read; the server checks it again.
  const suspended = isLiveApi ? params.has('suspended') : permit?.permit_status === 'SUSPENDED';
  const [action, setAction] = useState<PermitActionKind>(suspended ? 'REINSTATE' : 'SUSPEND');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  // The ward suspends the permit it issued (a management measure, not the tước-giấy-phép sanction
  // of Điều 25 Luật XLVPHC, which only a sanction decision imposes): 1 to 24 months, or '' to
  // leave it open until reinstated.
  const [suspensionMonths, setSuspensionMonths] = useState('');
  const termInvalid =
    action === 'SUSPEND' &&
    suspensionMonths.trim() !== '' &&
    parseSuspensionMonths(suspensionMonths) === null;
  const reasonRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);

  if (!permit && !isLiveApi)
    return (
      <Screen width="narrow">
        <div className="mt-xl rounded-[28px] bg-card shadow-card ring-1 ring-border">
          <ErrorState message="Không tìm thấy giấy phép." />
        </div>
      </Screen>
    );
  const contract = contracts.find((c) => c.id === permit?.contractId);
  const vendor = vendors.find((v) => v.id === contract?.vendorId);
  // Display only, mock store: the slot the permit's contract is for.
  const slot = slots.find((s) => s.id === contract?.slotId);

  const submit = async () => {
    const trimmed = reason.trim();
    if (!trimmed || trimmed.length < 5 || trimmed.length > 500) {
      showToast('Vui lòng nhập lý do xử lý cụ thể (từ 5 đến 500 ký tự)');
      return;
    }
    if (termInvalid) {
      showToast('Thời hạn đình chỉ từ 1 đến 24 tháng.');
      return;
    }
    const months =
      action === 'SUSPEND' ? (parseSuspensionMonths(suspensionMonths) ?? undefined) : undefined;

    if (isLiveApi && permitId) {
      setLoading(true);
      try {
        const idNum = Number(permitId);
        await complianceApi.permitAction(idNum, action, trimmed, months);
        showToast(months ? `${DONE[action]} trong ${months} tháng` : DONE[action]);
        navigate(-1);
        return;
      } catch (err) {
        showToast(errorMessage(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    // Mock fallback
    if (permit) {
      if (action === 'SUSPEND') suspend(permit.id);
      else reactivate(permit.id);
      showToast(DONE[action]);
      navigate(-1);
    }
  };

  /** A sentence starter goes on the end of what is typed, and the caret follows it. */
  const insertTemplate = (text: string) => {
    const next = reason.trim() ? `${reason.trimEnd()} ${text}` : text;
    setReason(next);
    requestAnimationFrame(() => {
      const el = reasonRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  const permitLabel = `Giấy phép #${permitId}`;
  const spoken = `${SPOKEN[action]} giấy phép #${permitId}`;

  return (
    <Screen
      width="default"
      footer={
        <StickyActions>
          <Button
            label={loading ? 'Đang xử lý...' : 'Xác nhận xử lý'}
            variant={action === 'REINSTATE' ? 'approve' : 'danger'}
            disabled={loading || reason.trim().length < 5 || termInvalid}
            onPress={submit}
          />
        </StickyActions>
      }
    >
      <AppHeader
        title={suspended ? 'Gỡ đình chỉ / Thu hồi giấy phép' : 'Đình chỉ / Thu hồi giấy phép'}
        subtitle={vendor?.business_name ?? `Giấy phép #${permitId}`}
        back
      />

      {/* One quiet line: in live mode the state comes from the patrol result, not a fresh read. */}
      <div className="-mt-xs flex flex-wrap items-center gap-x-sm gap-y-1 text-body-sm text-muted">
        <span>Trạng thái giấy phép hiện tại</span>
        <StatusChip code={permit?.permit_status ?? (suspended ? 'SUSPENDED' : 'ACTIVE')} />
        <span className="text-body-xs text-muted">Mã: {permitId}</span>
      </div>

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)] xl:gap-xl">
        <div className="xl:sticky xl:top-0">
          <StampPreview
            action={action}
            permitLabel={permitLabel}
            slotCode={slot?.slot_code ?? null}
            vendorName={vendor?.business_name ?? null}
            spoken={spoken}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-lg">
          <ActionChoice
            label="Biện pháp quản lý giấy phép"
            value={action}
            onChange={setAction}
            busy={loading}
            suspended={suspended}
          />

          {action === 'SUSPEND' ? (
            <>
              <SuspensionTermField
                label="Thời hạn đình chỉ"
                value={suspensionMonths}
                onChange={setSuspensionMonths}
                allowNone
              />
              <p className="text-body-sm text-muted">
                Đây là biện pháp của phường với tư cách cơ quan cấp phép. Tước quyền sử dụng giấy
                phép theo Điều 25 Luật XLVPHC chỉ áp dụng bằng quyết định xử phạt vi phạm hành
                chính.
              </p>
            </>
          ) : null}

          <div className="flex flex-col gap-sm [&_textarea]:text-[16px]">
            <TextField
              ref={reasonRef}
              label="Lý do xử lý (bắt buộc, 5–500 ký tự)"
              value={reason}
              onChangeText={setReason}
              multiline
              placeholder={
                action === 'REINSTATE'
                  ? 'Ghi rõ hộ đã khắc phục những gì...'
                  : 'Ghi rõ hành vi vi phạm, số biên bản hoặc căn cứ pháp lý để đình chỉ...'
              }
            />
            <ReasonMeter length={reason.trim().length} />
            <ReasonTemplates action={action} onPick={insertTemplate} />
          </div>

          <RevocationEntry
            onOpen={
              isLiveApi && permitId
                ? () => navigate(`/ward/revocations/new?permitId=${encodeURIComponent(permitId)}`)
                : null
            }
          />

          <AfterConfirmList
            footnote={
              <>
                * Ngay sau khi quyết định có hiệu lực, Giấy phép số QR sẽ lập tức chuyển sang trạng
                thái tương ứng trên máy chủ.
              </>
            }
          />
        </div>
      </div>
    </Screen>
  );
}

/**
 * Revocation is not one of the choices above: the ward first notices the household of the intended
 * revocation, gives it time to explain (2 working days in person, 5 in writing), and only then may
 * the sanction authority decide. Rent of the current period and the deposit are settled on the
 * revocation screen.
 */
function RevocationEntry({ onOpen }: { onOpen: (() => void) | null }) {
  return (
    <section
      aria-labelledby="revocation-entry-title"
      className="flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-inset ring-border md:p-lg"
    >
      <div className="flex items-start gap-sm">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunken text-error"
        >
          <Icon name="block-helper" size={20} color="currentColor" />
        </span>
        <div className="min-w-0">
          <h2 id="revocation-entry-title" className="text-[17px] font-semibold text-text">
            Thu hồi giấy phép
          </h2>
          <p className="mt-0.5 text-body-md text-text/80">
            Không thu hồi bằng một thao tác. Phường gửi thông báo dự kiến thu hồi, hộ kinh doanh có
            thời hạn giải trình, sau đó người có thẩm quyền mới ra quyết định. Tiền thuê, tiền đặt
            cọc và các kỳ chưa bắt đầu được tính ngay trên màn hình thu hồi.
          </p>
        </div>
      </div>
      {onOpen ? (
        <Button label="Mở thủ tục thu hồi" variant="outline" fullWidth={false} onPress={onOpen} />
      ) : (
        <p className="text-body-sm text-muted">Chỉ có khi kết nối máy chủ.</p>
      )}
    </section>
  );
}
