import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Button } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { SegmentedControl, SelectField, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { WardGate } from '@/features/ward-administration/components/WardGate';
import { Checkbox } from '@/features/ward-administration/components/ConfigFields';
import { Panel, SettlementCard } from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  wardSanctionApi,
  type ExplanationMethod,
  type RevocationKind,
} from '../sanction-api';
import { REVOCATION_KIND_LABEL, counter } from '../sanction-view';
import { useWardAuthority } from '../useWardAuthority';

const KIND_HELP: Record<RevocationKind, string> = {
  VIOLATION:
    'Tiền thuê của kỳ đang dùng không hoàn (theo hợp đồng). Kỳ chưa bắt đầu bị huỷ; kỳ đã trả trước mà chưa bắt đầu được hoàn đủ. Tiền cọc hoàn sau khi trừ phí còn nợ, không trừ tiền phạt.',
  PUBLIC_INTEREST:
    'Phải thông báo trước 30 ngày, trừ trường hợp cấp bách. Hoàn tiền thuê của những ngày chưa dùng và hoàn đủ tiền cọc (trừ phí còn nợ).',
  FORCE_MAJEURE: 'Hoàn tiền thuê của những ngày chưa dùng và hoàn tiền cọc (trừ phí còn nợ).',
};

/**
 * Step one of a revocation: the notice of the intended revocation. The officer sees what it would
 * settle if decided today, names the grounds and the legal basis, and chooses how the household
 * explains (in person: 2 working days; in writing: 5). Nothing is revoked here.
 */
export function WardRevocationNoticeScreen() {
  const [params] = useSearchParams();
  const fromParam = Number(params.get('permitId'));
  const [permitText, setPermitText] = useState(Number.isInteger(fromParam) && fromParam > 0 ? String(fromParam) : '');
  const permitId = Number(permitText);
  const validPermit = Number.isInteger(permitId) && permitId > 0;
  const [kind, setKind] = useState<RevocationKind>('VIOLATION');

  return (
    <WardGate>
      <Screen width="wide">
        <AppHeader
          title="Thông báo dự kiến thu hồi ô"
          subtitle="Bước 1/2. Hộ kinh doanh được giải trình trước khi người có thẩm quyền quyết định."
          back
        />
        <div className="grid items-start gap-md xl:grid-cols-12 xl:gap-lg">
          <div className="flex flex-col gap-md xl:col-span-7">
            <Panel title="Giấy phép và loại thu hồi">
              <TextField
                label="Mã giấy phép (số trên kết quả quét mã)"
                value={permitText}
                onChangeText={(v) => setPermitText(v.replace(/\D/g, '').slice(0, 12))}
                keyboardType="numeric"
                helperText="Mở từ Tuần tra → quét mã giấy phép → Thu hồi giấy phép thì mã đã điền sẵn."
              />
              <SelectField<RevocationKind>
                label="Loại thu hồi"
                value={kind}
                onChange={setKind}
                options={(Object.keys(REVOCATION_KIND_LABEL) as RevocationKind[]).map((value) => ({
                  value,
                  label: REVOCATION_KIND_LABEL[value],
                  description: KIND_HELP[value],
                }))}
              />
            </Panel>
            {validPermit ? <NoticeForm permitId={permitId} kind={kind} /> : null}
          </div>
          <div className="flex flex-col gap-md xl:col-span-5">
            {validPermit ? <Preview permitId={permitId} kind={kind} /> : null}
          </div>
        </div>
      </Screen>
    </WardGate>
  );
}

function Preview({ permitId, kind }: { permitId: number; kind: RevocationKind }) {
  const preview = useQuery({
    queryKey: ['ward', 'revocation-preview', permitId, kind],
    queryFn: () => wardSanctionApi.preview(permitId, kind),
    retry: false,
  });
  if (preview.isPending) return <Skeleton className="h-[260px] w-full !rounded-[20px]" />;
  if (preview.isError) return <ErrorState message={errorMessage(preview.error)} onRetry={() => void preview.refetch()} />;
  return <SettlementCard settlement={preview.data} title="Nếu quyết định hôm nay" />;
}

function NoticeForm({ permitId, kind }: { permitId: number; kind: RevocationKind }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { canDecide } = useWardAuthority();
  const [grounds, setGrounds] = useState('');
  const [legalBasis, setLegalBasis] = useState('');
  const [method, setMethod] = useState<ExplanationMethod>('WRITTEN');
  const [threshold, setThreshold] = useState(false);
  const notice = useMutation({
    mutationFn: () =>
      wardSanctionApi.notice({
        permitId,
        kind,
        grounds: grounds.trim(),
        legalBasis: legalBasis.trim(),
        explanationMethod: method,
        basedOnThreshold: kind === 'VIOLATION' && threshold,
      }),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['ward', 'revocations'] });
      navigate(result.id ? `/ward/revocations/${result.id}` : '/ward/revocations', { replace: true });
    },
  });

  if (canDecide === false) {
    return (
      <Panel title="Cần người có thẩm quyền" tone="pending">
        <p className="text-body-md text-text">
          Thông báo và quyết định thu hồi do Chủ tịch, Phó Chủ tịch UBND phường hoặc người được giao ký.
          Cán bộ chuẩn bị hồ sơ (biên bản, quyết định xử phạt liên quan) rồi chuyển người có thẩm quyền.
        </p>
      </Panel>
    );
  }

  const ready =
    grounds.trim().length > 0 &&
    grounds.trim().length <= SANCTION_LIMITS.grounds &&
    legalBasis.trim().length > 0 &&
    legalBasis.trim().length <= SANCTION_LIMITS.legalBasis;

  return (
    <Panel title="Nội dung thông báo">
      <TextField
        label="Hành vi / sự việc dẫn đến thu hồi *"
        value={grounds}
        onChangeText={setGrounds}
        multiline
        maxLength={SANCTION_LIMITS.grounds}
        counter={counter(grounds, SANCTION_LIMITS.grounds)}
        helperText="Nêu số biên bản, số quyết định xử phạt liên quan."
      />
      <TextField
        label="Căn cứ (điều khoản hợp đồng, giấy phép, văn bản pháp luật) *"
        value={legalBasis}
        onChangeText={setLegalBasis}
        multiline
        maxLength={SANCTION_LIMITS.legalBasis}
        counter={counter(legalBasis, SANCTION_LIMITS.legalBasis)}
      />
      <div className="flex flex-col gap-xs">
        <p className="text-label text-text">Hình thức giải trình</p>
        <SegmentedControl
          value={method}
          onChange={setMethod}
          options={[
            { value: 'WRITTEN', label: 'Bằng văn bản (5 ngày làm việc)' },
            { value: 'DIRECT', label: 'Trực tiếp (2 ngày làm việc)' },
          ]}
        />
      </div>
      {kind === 'VIOLATION' ? (
        <Checkbox
          label="Dựa trên số lần vi phạm đã bị xử phạt đạt ngưỡng của phường (ghi vào hồ sơ)"
          checked={threshold}
          onChange={setThreshold}
        />
      ) : null}
      {notice.isError ? (
        <p role="alert" className="text-body-md font-semibold text-error">
          {errorMessage(notice.error)}
        </p>
      ) : null}
      <Button
        label="Gửi thông báo dự kiến thu hồi"
        variant="danger"
        loading={notice.isPending}
        disabled={!ready || notice.isPending}
        onPress={() => notice.mutate()}
      />
      <p className="text-body-sm text-muted">
        Hộ kinh doanh nhận thông báo kèm hạn giải trình. Giấy phép vẫn có hiệu lực cho đến khi có quyết
        định thu hồi.
      </p>
    </Panel>
  );
}
