import { useState, type ReactNode } from 'react';

import { Button, Icon } from '@/components/common';
import { SelectField, TextField } from '@/components/forms';
import { StatusChip } from '@/components/status';
import { DateInput } from '../../ConfigFields';
import type {
  ExhibitHoldExtensionGround,
  ExhibitHoldGround,
  ViolationExhibit,
  ViolationExhibitInput,
} from '../../../ward-api';
import {
  EMPTY_EXHIBIT,
  HOLD_EXTENSION_OPTIONS,
  HOLD_GROUND_OPTIONS,
  calendarDay,
  exhibitFromDraft,
  exhibitLine,
  extensionLimit,
  holdGroundLabel,
  holdWarning,
  parseSuspensionMonths,
  type ExhibitDraft,
} from './sanction-form-utils';

/** Terms offered as one tap when no frame narrows them; any other whole number can be typed. */
const TERM_PRESETS = [1, 3, 6, 12, 24] as const;

/** A ticked line, for the yes/no facts of an exhibit and of a decision. */
export function Tick({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-12 items-center gap-sm rounded-[14px] border-[1.5px] border-border bg-card px-sm py-sm has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-text/30'
      }`}
    >
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-body-md text-text">{children}</span>
    </label>
  );
}

/**
 * How long a permit is suspended. With `frame`, the term of a tước-giấy-phép sanction (Điều 25
 * Luật XLVPHC) inside the decree's frame, defaulting to its middle. Without it, the ward's own
 * suspension as the permit's issuer, 1 to 24 months; with `allowNone` it may stay open.
 */
export function SuspensionTermField({
  label,
  value,
  onChange,
  allowNone = false,
  frame,
}: {
  label: string;
  /** Months as typed ('' = no term). */
  value: string;
  onChange: (value: string) => void;
  allowNone?: boolean;
  frame?: { min: number; max: number; middle: number } | null;
}) {
  const presets = frame
    ? [...new Set([frame.min, frame.middle, frame.max])]
    : (TERM_PRESETS as readonly number[]);
  const options = [
    ...(allowNone ? [{ value: '', label: 'Không ghi thời hạn' }] : []),
    ...presets.map((m) => ({
      value: String(m),
      label: frame && m === frame.middle ? `${m} tháng (mức trung bình)` : `${m} tháng`,
    })),
  ];
  const typed = value.trim();
  const range = frame ?? { min: 1, max: 24 };
  const invalid = typed !== '' && parseSuspensionMonths(typed, range) === null;
  return (
    <div className="flex flex-col gap-sm">
      <SelectField
        label={label}
        layout="inline"
        value={value}
        onChange={onChange}
        options={options}
      />
      <TextField
        label="Hoặc nhập số tháng"
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        maxLength={2}
        error={invalid ? `Thời hạn từ ${range.min} đến ${range.max} tháng.` : undefined}
        helperText={
          typed === ''
            ? allowNone
              ? 'Không ghi thời hạn: giấy phép bị đình chỉ đến khi phường gỡ.'
              : undefined
            : 'Hết thời hạn, giấy phép tự có hiệu lực trở lại và hộ kinh doanh được báo.'
        }
      />
    </div>
  );
}

/**
 * Exhibits being held: name, quantity, unit, condition, the ground for holding and the sealing
 * (Điều 125 khoản 1, 3, 9). `later`: held after the record, so who signed its hold record too.
 */
export function ExhibitDraftList({
  items,
  onChange,
  later = false,
}: {
  items: ExhibitDraft[];
  onChange: (items: ExhibitDraft[]) => void;
  later?: boolean;
}) {
  const update = (index: number, patch: Partial<ExhibitDraft>) =>
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  return (
    <div className="flex flex-col gap-sm">
      {items.map((item, index) => (
        <fieldset
          key={index}
          aria-label={`Tang vật ${index + 1}`}
          className="flex flex-col gap-xs rounded-[14px] border-[1.5px] border-border bg-card p-sm"
        >
          <div className="flex items-center justify-between gap-sm">
            <span className="text-body-md font-semibold text-text">Tang vật {index + 1}</span>
            <button
              type="button"
              aria-label={`Bỏ tang vật ${index + 1}`}
              className="min-h-12 rounded-sm px-xs text-body-sm font-semibold text-danger hover:underline"
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              Bỏ
            </button>
          </div>
          <TextField
            label="Tên tang vật, phương tiện"
            value={item.description}
            onChangeText={(description) => update(index, { description })}
            maxLength={300}
            placeholder="Ví dụ: Bàn nhựa, ô che nắng, xe đẩy..."
          />
          <div className="grid grid-cols-2 gap-sm">
            <TextField
              label="Số lượng"
              value={item.quantity}
              onChangeText={(quantity) =>
                update(index, { quantity: quantity.replace(/[^0-9.,]/g, '') })
              }
              keyboardType="numeric"
              maxLength={9}
            />
            <TextField
              label="Đơn vị tính"
              value={item.unit}
              onChangeText={(unit) => update(index, { unit })}
              maxLength={30}
            />
          </div>
          <TextField
            label="Tình trạng khi tạm giữ"
            value={item.condition}
            onChangeText={(condition) => update(index, { condition })}
            maxLength={300}
            placeholder="Ví dụ: Còn sử dụng được, trầy xước nhẹ"
          />
          <SelectField
            label="Căn cứ tạm giữ"
            value={item.holdGround}
            onChange={(holdGround) =>
              update(index, { holdGround: holdGround as ExhibitHoldGround })
            }
            options={HOLD_GROUND_OPTIONS}
          />
          <Tick checked={item.sealed} onChange={(sealed) => update(index, { sealed })}>
            Đã niêm phong trước sự chứng kiến của người vi phạm
          </Tick>
          {item.sealed ? null : (
            <TextField
              label="Lý do không niêm phong"
              value={item.unsealedReason}
              onChangeText={(unsealedReason) => update(index, { unsealedReason })}
              maxLength={300}
              placeholder="Ví dụ: Phương tiện cồng kềnh, không niêm phong được"
            />
          )}
          {later ? (
            <>
              <Tick
                checked={item.violatorSigned}
                onChange={(violatorSigned) => update(index, { violatorSigned })}
              >
                Người vi phạm ký biên bản tạm giữ
              </Tick>
              {item.violatorSigned ? null : (
                <TextField
                  label="Người chứng kiến ký thay"
                  value={item.witnessName}
                  onChangeText={(witnessName) => update(index, { witnessName })}
                  maxLength={150}
                  helperText="Điều 125 khoản 9: người vi phạm không ký thì phải có ít nhất một người chứng kiến ký."
                />
              )}
            </>
          ) : null}
        </fieldset>
      ))}
      {later ? null : (
        <Button
          label="Thêm tang vật tạm giữ"
          variant="outline"
          fullWidth={false}
          icon={<Icon name="plus" size={18} color="currentColor" />}
          onPress={() => onChange([...items, { ...EMPTY_EXHIBIT }])}
        />
      )}
    </div>
  );
}

/** One exhibit as the record lists it, with where its hold stands. */
function ExhibitRow({ exhibit, children }: { exhibit: ViolationExhibit; children?: ReactNode }) {
  const warning = holdWarning(exhibit);
  const facts = [
    exhibit.condition ? `Tình trạng: ${exhibit.condition}` : null,
    holdGroundLabel(exhibit.holdGround),
    exhibit.sealed === false
      ? `Không niêm phong: ${exhibit.unsealedReason ?? ''}`
      : exhibit.sealed
        ? 'Đã niêm phong'
        : null,
    exhibit.holdDecisionNumber ? `Quyết định tạm giữ số ${exhibit.holdDecisionNumber}` : null,
    exhibit.status === 'HELD' && exhibit.holdUntil
      ? `Tạm giữ đến hết ngày ${calendarDay(exhibit.holdUntil)}${
          exhibit.holdExtensionDecisionNumber
            ? ` (kéo dài theo Quyết định số ${exhibit.holdExtensionDecisionNumber})`
            : ''
        }`
      : null,
  ].filter(Boolean);
  return (
    <li className="flex flex-col gap-xs rounded-[14px] bg-sunken/60 px-sm py-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <span className="text-body-lg text-text">{exhibitLine(exhibit)}</span>
        <StatusChip code={exhibit.status} />
      </div>
      {facts.length > 0 ? <p className="text-body-sm text-muted">{facts.join(' · ')}</p> : null}
      {warning ? (
        <p
          role={exhibit.holdDecisionOverdue || exhibit.holdExpired ? 'alert' : undefined}
          className={`text-body-sm font-semibold ${
            exhibit.holdDecisionOverdue || exhibit.holdExpired ? 'text-danger' : 'text-gold'
          }`}
        >
          {warning}
        </p>
      ) : null}
      {exhibit.resolutionNote ? (
        <p className="text-body-sm text-muted">{exhibit.resolutionNote}</p>
      ) : null}
      {children}
    </li>
  );
}

export type ExtendHoldInput = {
  ground: ExhibitHoldExtensionGround;
  until: string;
  decisionNumber: string;
  reason: string;
};

type RowAction = { kind: 'return' } | { kind: 'decide' } | { kind: 'extend' };

/**
 * Step 2, before the decision: the exhibits held so far (Điều 125 Luật XLVPHC). One more can be
 * held under its own hold record; a holder of the power to hold (`canDecide`) issues the hold
 * decision within 24 hours and may extend the hold; a held one can be given back with its reason.
 */
export function HeldExhibitsPanel({
  exhibits,
  onAdd,
  onReturn,
  canDecide = false,
  onDecide,
  onExtend,
  onDownload,
}: {
  exhibits: ViolationExhibit[];
  onAdd: (exhibit: ViolationExhibitInput) => Promise<boolean>;
  onReturn: (exhibitId: number, note: string) => Promise<boolean>;
  canDecide?: boolean;
  onDecide?: (exhibitId: number, decisionNumber: string) => Promise<boolean>;
  onExtend?: (exhibitId: number, input: ExtendHoldInput) => Promise<boolean>;
  onDownload?: (exhibitId: number) => void;
}) {
  const [draft, setDraft] = useState<ExhibitDraft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: number; action: RowAction } | null>(null);
  const [note, setNote] = useState('');
  const [decisionNumber, setDecisionNumber] = useState('');
  const [ground, setGround] = useState<ExhibitHoldExtensionGround>('EXPLANATION_OR_VERIFICATION');
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!draft) return;
    const input = exhibitFromDraft(draft, true);
    if (typeof input === 'string') {
      setDraftError(input);
      return;
    }
    setBusy(true);
    if (await onAdd(input)) setDraft(null);
    setBusy(false);
  };

  const run = async (task: () => Promise<boolean>) => {
    setBusy(true);
    if (await task()) setOpen(null);
    setBusy(false);
  };

  const openAction = (id: number, action: RowAction) => {
    setOpen({ id, action });
    setNote('');
    setDecisionNumber('');
    setUntil('');
  };

  const actionLink = (label: string, onClick: () => void) => (
    <button
      type="button"
      className="min-h-12 rounded-sm px-xs text-body-sm font-semibold text-primary hover:underline"
      onClick={onClick}
    >
      {label}
    </button>
  );

  const cancel = (
    <Button label="Huỷ" variant="outline" fullWidth={false} onPress={() => setOpen(null)} />
  );

  const rowForm = (exhibit: ViolationExhibit) => {
    if (open?.id !== exhibit.exhibitId) return null;
    if (open.action.kind === 'return')
      return (
        <div className="flex flex-col gap-xs">
          <TextField
            label="Lý do trả lại *"
            value={note}
            onChangeText={setNote}
            maxLength={500}
            placeholder="Ví dụ: Không phải tang vật của hành vi vi phạm"
          />
          <div className="flex gap-sm">
            {cancel}
            <Button
              label={busy ? 'Đang ghi...' : 'Xác nhận trả lại'}
              variant="approve"
              fullWidth={false}
              disabled={busy || !note.trim()}
              onPress={() => run(() => onReturn(exhibit.exhibitId, note.trim()))}
            />
          </div>
        </div>
      );
    if (open.action.kind === 'decide')
      return (
        <div className="flex flex-col gap-xs">
          <TextField
            label="Số quyết định tạm giữ *"
            value={decisionNumber}
            onChangeText={setDecisionNumber}
            maxLength={50}
            placeholder="Ví dụ: 01/QĐ-TGTV"
          />
          <div className="flex gap-sm">
            {cancel}
            <Button
              label={busy ? 'Đang ghi...' : 'Xác nhận quyết định tạm giữ'}
              variant="approve"
              fullWidth={false}
              disabled={busy || !decisionNumber.trim() || !onDecide}
              onPress={() => run(() => onDecide!(exhibit.exhibitId, decisionNumber.trim()))}
            />
          </div>
        </div>
      );
    const option = HOLD_EXTENSION_OPTIONS.find((o) => o.value === ground)!;
    const max = extensionLimit(exhibit.heldAt, option.months);
    return (
      <div className="flex flex-col gap-xs">
        <SelectField
          label="Căn cứ kéo dài"
          value={ground}
          onChange={(value) => setGround(value as ExhibitHoldExtensionGround)}
          options={HOLD_EXTENSION_OPTIONS.map(({ value, label }) => ({ value, label }))}
        />
        <DateInput
          label="Tạm giữ đến hết ngày *"
          value={until}
          min={exhibit.holdUntil}
          max={max}
          onChange={setUntil}
          helperText={`Không quá ${calendarDay(max)} (kể từ ngày tạm giữ).`}
        />
        <TextField
          label="Số quyết định kéo dài *"
          value={decisionNumber}
          onChangeText={setDecisionNumber}
          maxLength={50}
        />
        <TextField
          label="Lý do kéo dài *"
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
        />
        <div className="flex gap-sm">
          {cancel}
          <Button
            label={busy ? 'Đang ghi...' : 'Xác nhận kéo dài'}
            variant="approve"
            fullWidth={false}
            disabled={busy || !until || !decisionNumber.trim() || !note.trim() || !onExtend}
            onPress={() =>
              run(() =>
                onExtend!(exhibit.exhibitId, {
                  ground,
                  until,
                  decisionNumber: decisionNumber.trim(),
                  reason: note.trim(),
                }),
              )
            }
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-sm">
      {exhibits.length === 0 ? (
        <p className="text-body-md text-muted">Không tạm giữ tang vật nào.</p>
      ) : (
        <ul className="flex flex-col gap-xs">
          {exhibits.map((exhibit) => {
            const held = exhibit.status === 'HELD';
            return (
              <ExhibitRow key={exhibit.exhibitId} exhibit={exhibit}>
                {open?.id === exhibit.exhibitId ? (
                  rowForm(exhibit)
                ) : (
                  <div className="flex flex-wrap gap-xs">
                    {held &&
                    canDecide &&
                    !exhibit.holdDecisionNumber &&
                    !exhibit.holdDecisionOverdue
                      ? actionLink('Ra quyết định tạm giữ', () =>
                          openAction(exhibit.exhibitId, { kind: 'decide' }),
                        )
                      : null}
                    {held && canDecide && exhibit.holdDecisionNumber && !exhibit.holdExpired
                      ? actionLink('Kéo dài thời hạn tạm giữ', () =>
                          openAction(exhibit.exhibitId, { kind: 'extend' }),
                        )
                      : null}
                    {exhibit.heldWithRecord === false && onDownload
                      ? actionLink('Tải biên bản tạm giữ', () => onDownload(exhibit.exhibitId))
                      : null}
                    {held
                      ? actionLink('Trả lại trước khi ra quyết định', () =>
                          openAction(exhibit.exhibitId, { kind: 'return' }),
                        )
                      : null}
                  </div>
                )}
              </ExhibitRow>
            );
          })}
        </ul>
      )}
      {draft ? (
        <div className="flex flex-col gap-xs">
          <p className="text-body-sm text-muted">
            Tang vật tạm giữ sau khi lập biên bản có biên bản tạm giữ riêng, lập thành 02 bản, giao
            người vi phạm 01 bản.
          </p>
          <ExhibitDraftList
            items={[draft]}
            later
            onChange={(items) => {
              setDraft(items[0] ?? null);
              setDraftError(null);
            }}
          />
          {draftError ? (
            <p role="alert" className="text-body-sm text-danger">
              {draftError}
            </p>
          ) : null}
          <Button
            label={busy ? 'Đang ghi...' : 'Ghi nhận tạm giữ'}
            variant="approve"
            fullWidth={false}
            disabled={busy}
            onPress={add}
          />
        </div>
      ) : (
        <Button
          label="Tạm giữ thêm tang vật"
          variant="outline"
          fullWidth={false}
          icon={<Icon name="plus" size={18} color="currentColor" />}
          onPress={() => setDraft({ ...EMPTY_EXHIBIT })}
        />
      )}
    </div>
  );
}

/**
 * The decision's choice for each held exhibit: confiscated (Điều 26) or returned. Only an exhibit
 * under a hold decision can be confiscated.
 */
export function ConfiscationChoice({
  exhibits,
  confiscated,
  onChange,
}: {
  exhibits: ViolationExhibit[];
  confiscated: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-xs">
      <legend className="mb-xs text-body-md font-semibold text-text">
        Tang vật đang tạm giữ: đánh dấu tang vật bị tịch thu, còn lại trả cho người vi phạm
      </legend>
      {exhibits.map((exhibit) => {
        const checked = confiscated.includes(exhibit.exhibitId);
        // Older servers send no hold details; the server still refuses an undecided one.
        const undecided = exhibit.holdUntil !== undefined && !exhibit.holdDecisionNumber;
        return (
          <label
            key={exhibit.exhibitId}
            className={`flex min-h-12 items-center gap-sm rounded-[14px] border-[1.5px] border-border bg-card px-sm py-sm has-[:checked]:border-danger ${
              undecided ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-[#B42318]"
              checked={checked}
              disabled={undecided}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...confiscated, exhibit.exhibitId]
                    : confiscated.filter((id) => id !== exhibit.exhibitId),
                )
              }
            />
            <span className="flex-1 text-body-lg text-text">
              {exhibitLine(exhibit)}
              {undecided ? (
                <span className="block text-body-sm text-muted">
                  Chưa có quyết định tạm giữ nên không tịch thu được
                </span>
              ) : null}
            </span>
            <span
              className={`text-body-sm font-semibold ${checked ? 'text-danger' : 'text-muted'}`}
            >
              {checked ? 'Tịch thu' : 'Trả lại'}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** A decided case's exhibits, read only. */
export function ExhibitList({ exhibits }: { exhibits: ViolationExhibit[] }) {
  return (
    <ul className="flex flex-col gap-xs">
      {exhibits.map((exhibit) => (
        <ExhibitRow key={exhibit.exhibitId} exhibit={exhibit} />
      ))}
    </ul>
  );
}
