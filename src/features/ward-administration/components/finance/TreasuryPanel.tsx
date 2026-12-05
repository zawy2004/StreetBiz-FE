import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Button, Icon, formatVnd } from '@/components/common';
import { ErrorState, Skeleton, showToast } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { Section } from '@/components/layout';
import { StatusChip } from '@/components/status';
import { saveFile } from '@/core/utils/save-file';
import { useAuthStore } from '@/store/auth-store';
import { errorMessage, formatDateVn } from '../../ward-config-api';
import {
  wardFinanceApi,
  type TreasuryImportSummary,
  type TreasuryLine,
  type TreasuryMatchResult,
} from '../../ward-finance-api';

const RESULT: Record<TreasuryMatchResult, { label: string; tone: 'ok' | 'pending' | 'danger' | 'neutral' }> = {
  RECEIPT_ACCEPTED: { label: 'Đã ghi nhận biên lai', tone: 'ok' },
  RECEIPT_CONFIRMED: { label: 'Kho bạc xác nhận', tone: 'ok' },
  PAID_WITHOUT_RECEIPT: { label: 'Đã nộp, hộ chưa gửi biên lai', tone: 'ok' },
  ALREADY_CHECKED: { label: 'Đã đối chiếu trước đó', tone: 'neutral' },
  AMOUNT_MISMATCH: { label: 'Thiếu tiền', tone: 'danger' },
  NOT_FOUND: { label: 'Không khớp khoản phạt nào', tone: 'danger' },
};

/**
 * The ward's side of the State Treasury: the account its sanction decisions name, and the
 * Treasury's own list of collected fines. A household's receipt is only a claim; the list is the
 * proof. Importing it matches each line to a fine by the Treasury document number, then by the
 * decision number, accepts the receipts it confirms, and lists whatever does not match.
 */
export function TreasuryPanel() {
  const client = useQueryClient();
  const userId = useAuthStore((s) => s.user?.id);
  const account = useQuery({
    queryKey: ['ward', userId, 'finance', 'treasury-account'],
    queryFn: () => wardFinanceApi.treasuryAccount(),
  });
  const imports = useQuery({
    queryKey: ['ward', userId, 'finance', 'treasury-statements'],
    queryFn: () => wardFinanceApi.treasuryStatements(),
  });
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [result, setResult] = useState<TreasuryImportSummary | null>(null);
  const [lines, setLines] = useState<{ title: string; rows: TreasuryLine[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = () => void client.invalidateQueries({ queryKey: ['ward', userId, 'finance'] });
  const save = useMutation({
    mutationFn: () =>
      wardFinanceApi.saveTreasuryAccount({
        accountNumber: number.trim(),
        accountName: name.trim(),
        bankName: bank.trim() || null,
      }),
    onSuccess: () => {
      showToast('Đã lưu tài khoản Kho bạc. Các quyết định xử phạt từ nay ghi tài khoản này.');
      setEditing(false);
      refresh();
    },
    onError: (error) => showToast(errorMessage(error)),
  });
  const upload = useMutation({
    mutationFn: (file: File) => wardFinanceApi.importTreasuryStatement(file),
    onSuccess: (summary) => {
      setResult(summary);
      showToast(`Đã nhập ${summary.lineCount} dòng từ bảng kê.`);
      refresh();
    },
    onError: (error) => showToast(errorMessage(error)),
  });

  const downloadTemplate = async () => {
    try {
      saveFile(await wardFinanceApi.treasuryTemplate(), 'Bang-ke-thu-phat-Kho-bac.xlsx');
    } catch (error) {
      showToast(errorMessage(error));
    }
  };
  const openImport = async (importId: number, fileName: string) => {
    try {
      setLines({ title: fileName, rows: await wardFinanceApi.treasuryStatement(importId) });
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  if (account.isError) {
    return <ErrorState message={errorMessage(account.error)} onRetry={() => void account.refetch()} />;
  }
  // Until the account arrives the card cannot say "not declared": that would flash, then flip.
  if (account.isPending) {
    return (
      <Section title="Kho bạc Nhà nước">
        <Skeleton aria-label="Đang tải tài khoản Kho bạc" className="h-40 w-full !rounded-[20px]" />
      </Section>
    );
  }
  const acc = account.data;
  const hasAccount = Boolean(acc?.accountNumber);

  return (
    <Section
      title="Kho bạc Nhà nước"
      description="Tài khoản thu tiền phạt ghi trên quyết định, và bảng kê các khoản Kho bạc đã thu để đối chiếu với biên lai của hộ."
    >
      <div className="grid gap-md lg:grid-cols-2">
        <div className="flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80">
          <div className="flex items-start justify-between gap-sm">
            <p className="flex items-center gap-xs font-sign text-[16px] font-bold text-text">
              <span className="text-tertiary">
                <Icon name="bank" size={20} color="currentColor" />
              </span>
              Tài khoản trên quyết định xử phạt
            </p>
            <StatusChip label={hasAccount ? 'Đã khai' : 'Chưa khai'} tone={hasAccount ? 'ok' : 'danger'} />
          </div>
          {hasAccount ? (
            <dl className="text-body-md text-text">
              <div className="flex justify-between gap-sm py-1">
                <dt className="text-muted">Số tài khoản</dt>
                <dd className="font-semibold tabular-nums">{acc?.accountNumber}</dd>
              </div>
              <div className="flex justify-between gap-sm py-1">
                <dt className="text-muted">Đơn vị</dt>
                <dd className="text-right">{acc?.accountName}</dd>
              </div>
              {acc?.bankName ? (
                <div className="flex justify-between gap-sm py-1">
                  <dt className="text-muted">Ngân hàng</dt>
                  <dd className="text-right">{acc.bankName}</dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="text-body-md text-text/80">
              Chưa khai tài khoản. Hộ sẽ phải tự đọc quyết định giấy để biết nộp vào đâu.
            </p>
          )}
          {editing ? (
            <div className="flex flex-col gap-sm rounded-[16px] bg-sunken p-sm ring-1 ring-border">
              <TextField label="Số tài khoản thu ngân sách *" value={number} onChangeText={setNumber} maxLength={50} />
              <TextField
                label="Tên đơn vị Kho bạc *"
                value={name}
                onChangeText={setName}
                maxLength={150}
                placeholder="Kho bạc Nhà nước khu vực …"
              />
              <TextField label="Ngân hàng (nếu nộp chuyển khoản)" value={bank} onChangeText={setBank} maxLength={150} />
              <div className="flex flex-wrap justify-end gap-xs">
                <Button label="Huỷ" variant="ghost" fullWidth={false} onPress={() => setEditing(false)} />
                <Button
                  label="Lưu tài khoản"
                  fullWidth={false}
                  loading={save.isPending}
                  disabled={!number.trim() || !name.trim()}
                  onPress={() => save.mutate()}
                />
              </div>
            </div>
          ) : acc?.canEdit ? (
            <div>
              <Button
                label={hasAccount ? 'Đổi tài khoản' : 'Khai tài khoản Kho bạc'}
                variant="outline"
                fullWidth={false}
                onPress={() => {
                  setNumber(acc.accountNumber ?? '');
                  setName(acc.accountName ?? '');
                  setBank(acc.bankName ?? '');
                  setEditing(true);
                }}
              />
            </div>
          ) : (
            <p className="text-body-xs text-muted">
              Chỉ Chủ tịch, Phó Chủ tịch UBND phường (hoặc người được giao) khai hoặc đổi tài khoản này; mọi
              cán bộ trong phường được báo khi có thay đổi.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80">
          <p className="flex items-center gap-xs font-sign text-[16px] font-bold text-text">
            <span className="text-primary">
              <Icon name="upload-outline" size={20} color="currentColor" />
            </span>
            Nhập bảng kê của Kho bạc
          </p>
          <p className="text-body-sm text-muted">
            Tải tệp Excel (.xlsx) Kho bạc gửi phường: mỗi dòng một khoản thu, có số tiền và số chứng từ hoặc số
            quyết định. Biên lai khớp được ghi nhận tự động; khoản nộp mà hộ chưa gửi biên lai cũng được ghi
            nhận.
          </p>
          {(imports.data?.uncheckedAcceptedCount ?? 0) > 0 ? (
            <p role="status" className="rounded-[12px] bg-[#FFF4DB] px-sm py-xs text-body-sm text-[#7A4D00] dark:bg-[#3A2A0A] dark:text-[#FFD27A]">
              {imports.data?.uncheckedAcceptedCount} biên lai đã ghi nhận nhưng chưa có trong bảng kê nào của Kho
              bạc.
            </p>
          ) : null}
          <input
            ref={fileInput}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            aria-label="Chọn bảng kê Kho bạc"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              if (picked) upload.mutate(picked);
              event.target.value = '';
            }}
          />
          <div className="flex flex-wrap gap-xs">
            <Button
              label="Chọn tệp bảng kê"
              fullWidth={false}
              loading={upload.isPending}
              onPress={() => fileInput.current?.click()}
            />
            <Button label="Tải tệp mẫu" variant="ghost" fullWidth={false} onPress={() => void downloadTemplate()} />
          </div>
        </div>
      </div>

      {result ? (
        <div role="status" className="mt-md flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80">
          <p className="font-sign text-[16px] font-bold text-text">Kết quả đối chiếu</p>
          <p className="text-body-md text-text">
            {result.lineCount} dòng · {result.acceptedCount} biên lai được ghi nhận · {result.confirmedCount} đã
            được Kho bạc xác nhận · {result.paidWithoutReceiptCount} khoản hộ chưa gửi biên lai ·{' '}
            <b className={result.unmatchedCount > 0 ? 'text-error' : undefined}>
              {result.unmatchedCount} dòng không khớp
            </b>
          </p>
          <LineTable rows={result.lines} onlyProblems />
        </div>
      ) : null}

      {(imports.data?.imports.length ?? 0) > 0 ? (
        <div className="mt-md flex flex-col gap-xs">
          <p className="text-label font-semibold text-muted">Các bảng kê đã nhập</p>
          <ul className="flex flex-col divide-y divide-border rounded-[16px] bg-card ring-1 ring-border/80">
            {imports.data?.imports.map((row) => (
              <li key={row.importId} className="flex flex-wrap items-center justify-between gap-sm px-md py-sm text-body-sm">
                <span className="min-w-0">
                  <span className="font-semibold text-text">{row.fileName}</span>
                  <span className="block text-muted">
                    {row.periodFrom && row.periodTo
                      ? `${formatDateVn(row.periodFrom)} – ${formatDateVn(row.periodTo)} · `
                      : ''}
                    {row.matchedCount}/{row.lineCount} dòng khớp · {formatDateVn(row.importedAt.slice(0, 10))}
                    {row.importedByName ? ` · ${row.importedByName}` : ''}
                  </span>
                </span>
                <Button
                  label="Xem dòng"
                  variant="ghost"
                  size="sm"
                  fullWidth={false}
                  onPress={() => void openImport(row.importId, row.fileName)}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {lines ? (
        <div className="mt-md flex flex-col gap-sm rounded-[20px] bg-card p-md ring-1 ring-border/80">
          <div className="flex items-center justify-between gap-sm">
            <p className="font-sign text-[16px] font-bold text-text">{lines.title}</p>
            <Button label="Đóng" variant="ghost" size="sm" fullWidth={false} onPress={() => setLines(null)} />
          </div>
          <LineTable rows={lines.rows} />
        </div>
      ) : null}
    </Section>
  );
}

function LineTable({ rows, onlyProblems }: { rows: TreasuryLine[]; onlyProblems?: boolean }) {
  const shown = onlyProblems
    ? rows.filter((row) => row.result === 'AMOUNT_MISMATCH' || row.result === 'NOT_FOUND')
    : rows;
  if (shown.length === 0) {
    return <p className="text-body-sm text-muted">Mọi dòng đều khớp với khoản phạt của phường.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-body-sm">
        <thead className="text-muted">
          <tr>
            <th className="py-1 pr-sm font-semibold">Dòng</th>
            <th className="py-1 pr-sm font-semibold">Số chứng từ / QĐ</th>
            <th className="py-1 pr-sm text-right font-semibold">Số tiền</th>
            <th className="py-1 pr-sm font-semibold">Kết quả</th>
            <th className="py-1 font-semibold">Ghi chú</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shown.map((row) => {
            const state = RESULT[row.result];
            return (
              <tr key={row.lineNo}>
                <td className="py-1.5 pr-sm tabular-nums">{row.lineNo}</td>
                <td className="py-1.5 pr-sm">
                  {row.reference ?? '—'}
                  {row.decisionNumber ? <span className="block text-muted">QĐ {row.decisionNumber}</span> : null}
                </td>
                <td className="py-1.5 pr-sm text-right tabular-nums">{formatVnd(row.amount)}</td>
                <td className="py-1.5 pr-sm">
                  <StatusChip label={state.label} tone={state.tone} />
                  {row.vendorName ? <span className="block text-muted">{row.vendorName}</span> : null}
                </td>
                <td className="py-1.5 text-muted">{row.note}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
