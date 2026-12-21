import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Button, formatVnd, Icon } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { SegmentedControl, TextField } from '@/components/forms';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { Checkbox, MoneyInput } from '@/features/ward-administration/components/ConfigFields';
import { Facts, LiveOnlyNotice, Panel } from '../components/SanctionParts';
import {
  SANCTION_LIMITS,
  vendorSanctionApi,
  type ComplaintTarget,
  type RequestedOutcome,
} from '../sanction-api';
import { counter, day } from '../sanction-view';

const DECLARATION =
  'Tôi cam đoan nội dung đơn là đúng sự thật. Đơn gửi bằng tài khoản của tôi được coi là đơn có chữ ký (Điều 8 Luật Khiếu nại).';

/**
 * A first complaint against one decision (Điều 8 Luật Khiếu nại): what the household asks for (annul,
 * or a lower fine), why, up to 5 documents, and its declaration that the content is true. The
 * decision comes from the list of decisions it may still complain about.
 */
export function VendorComplaintFormScreen() {
  const [params] = useSearchParams();
  const type = params.get('type');
  const id = Number(params.get('id'));
  const targets = useQuery({
    queryKey: ['vendor', 'complaint-targets'],
    queryFn: () => vendorSanctionApi.targets(),
    enabled: isLiveApi,
  });
  const target = targets.data?.find((t) => t.targetType === type && t.targetId === id);

  return (
    <Screen>
      <AppHeader title="Gửi đơn khiếu nại" subtitle="Khiếu nại lần đầu đến người đã ra quyết định" back />
      {!isLiveApi ? (
        <LiveOnlyNotice what="Đơn khiếu nại" />
      ) : targets.isPending ? (
        <Skeleton className="h-[200px] w-full !rounded-[20px]" />
      ) : targets.isError ? (
        <ErrorState message={errorMessage(targets.error)} onRetry={() => void targets.refetch()} />
      ) : !target ? (
        <ErrorState message="Không tìm thấy quyết định này trong hồ sơ của bạn." />
      ) : !target.canComplain ? (
        <ErrorState message={target.blockedReason ?? 'Quyết định này không còn khiếu nại được trên StreetBiz.'} />
      ) : (
        <ComplaintForm target={target} />
      )}
    </Screen>
  );
}

function ComplaintForm({ target }: { target: ComplaintTarget }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const amendable = target.targetType === 'PENALTY' && target.amount != null;
  const [outcome, setOutcome] = useState<RequestedOutcome>('ANNUL');
  const [amount, setAmount] = useState<number | null>(null);
  const [content, setContent] = useState('');
  const [attachments, setAttachments] = useState<{ url: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [declared, setDeclared] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const file = useMutation({
    mutationFn: () =>
      vendorSanctionApi.file({
        targetType: target.targetType,
        targetId: target.targetId,
        content: content.trim(),
        requestedOutcome: outcome,
        requestedAmount: outcome === 'AMEND' ? amount : null,
        attachmentUrls: attachments.map((a) => a.url),
        declaration: declared,
      }),
    onSuccess: (result) => {
      showToast(result.message);
      void cache.invalidateQueries({ queryKey: ['vendor', 'sanction-complaints'] });
      void cache.invalidateQueries({ queryKey: ['vendor', 'complaint-targets'] });
      navigate(result.id ? `/vendor/finance/complaints/${result.id}` : '/vendor/finance/complaints', { replace: true });
    },
  });

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const room = SANCTION_LIMITS.attachments - attachments.length;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    if (picked.length === 0) return;
    setUploading(true);
    try {
      for (const f of picked) {
        const uploaded = await vendorSanctionApi.uploadAttachment(f);
        setAttachments((list) => [...list, { url: uploaded.fileUrl, name: f.name }]);
      }
    } catch (error) {
      showToast(errorMessage(error));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const amountError =
    outcome === 'AMEND' && amount != null && target.amount != null && amount >= target.amount
      ? `Phải nhỏ hơn ${formatVnd(target.amount)}.`
      : undefined;
  const ready =
    declared &&
    content.trim().length > 0 &&
    content.trim().length <= SANCTION_LIMITS.content &&
    !amountError &&
    !uploading;

  return (
    <div className="flex flex-col gap-md">
      <Panel title="Quyết định bị khiếu nại">
        <Facts
          rows={[
            ['Quyết định', target.title],
            ['Số quyết định', target.decisionNumber],
            ['Ngày quyết định', day(target.decisionDate)],
            ['Số tiền', target.amount != null ? formatVnd(target.amount) : null],
            ['Khiếu nại đến hết ngày', day(target.lastDayToComplain)],
          ]}
        />
      </Panel>
      <Panel title="Nội dung khiếu nại">
        {amendable ? (
          <div className="flex flex-col gap-xs">
            <p className="text-label text-text">Bạn đề nghị</p>
            <SegmentedControl
              value={outcome}
              onChange={setOutcome}
              options={[
                { value: 'ANNUL', label: 'Huỷ quyết định' },
                { value: 'AMEND', label: 'Giảm tiền phạt' },
              ]}
            />
          </div>
        ) : null}
        {outcome === 'AMEND' ? (
          <MoneyInput
            label="Số tiền phạt bạn cho là đúng (không bắt buộc)"
            value={amount}
            onChange={setAmount}
            error={amountError}
          />
        ) : null}
        <TextField
          label="Lý do và căn cứ khiếu nại *"
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={SANCTION_LIMITS.content}
          counter={counter(content, SANCTION_LIMITS.content)}
          helperText="Nêu điều bạn cho là sai: hành vi không xảy ra, ghi sai thời gian / địa điểm, mức phạt không đúng khung..."
        />
        <div className="flex flex-col gap-xs">
          <p className="text-label text-text">
            Tài liệu kèm theo ({attachments.length}/{SANCTION_LIMITS.attachments})
          </p>
          {attachments.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {attachments.map((a) => (
                <li key={a.url} className="flex items-center justify-between gap-sm text-body-md text-text">
                  <span className="truncate">{a.name}</span>
                  <button
                    type="button"
                    className="text-body-sm font-semibold text-error"
                    onClick={() => setAttachments((list) => list.filter((x) => x.url !== a.url))}
                  >
                    Bỏ
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            className="sr-only"
            aria-label="Chọn tệp đính kèm"
            onChange={(e) => void addFiles(e.target.files)}
          />
          {attachments.length < SANCTION_LIMITS.attachments ? (
            <Button
              label={uploading ? 'Đang tải lên…' : 'Thêm ảnh hoặc PDF'}
              variant="outline"
              size="sm"
              fullWidth={false}
              loading={uploading}
              icon={<Icon name="upload-outline" size={16} color="currentColor" />}
              onPress={() => fileInput.current?.click()}
            />
          ) : null}
          <p className="text-body-sm text-muted">Ảnh hiện trường, hoá đơn, giấy tờ liên quan. Mỗi tệp tối đa 5 MB.</p>
        </div>
        <Checkbox label={DECLARATION} checked={declared} onChange={setDeclared} />
        {file.isError ? (
          <p role="alert" className="text-body-md font-semibold text-error">
            {errorMessage(file.error)}
          </p>
        ) : null}
        <Button
          label="Gửi đơn khiếu nại"
          loading={file.isPending}
          disabled={!ready || file.isPending}
          onPress={() => file.mutate()}
        />
        <p className="text-body-sm text-muted">
          Phường thụ lý hoặc trả lời không thụ lý trong 7 ngày làm việc. Việc khiếu nại không tự dừng
          việc thi hành quyết định, trừ khi phường quyết định tạm đình chỉ.
        </p>
      </Panel>
    </div>
  );
}
