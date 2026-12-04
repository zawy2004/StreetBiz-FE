import { useEffect, useId, useState } from 'react';

import { Icon } from '@/components/common';
import { Skeleton } from '@/components/feedback';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  complianceApi,
  type WardViolationTarget,
  type WardViolationTargetSlot,
  type WardViolationTargets,
} from '../../../ward-api';
import { SlotPlate } from './CaseRail';
import { foldText } from './violation-utils';

/**
 * Who the record is against. `household` may carry the slot it was caught on (the contract then
 * names vendor and slot on the server); `unregistered` is someone the ward has no record of, such
 * as a hawker on a banned street: the record is made with no vendor and the description says who.
 */
export type PickedTarget =
  | {
      kind: 'household';
      vendorId: number;
      name: string;
      ownerName: string;
      phone: string;
      slot: WardViolationTargetSlot | null;
    }
  | { kind: 'unregistered' };

type Props = {
  value: PickedTarget | null;
  onChange: (value: PickedTarget | null) => void;
  /** Id of the numbered section title that names the choice. */
  labelledBy: string;
};

const storeName = (t: WardViolationTarget) =>
  t.storeNames.length > 0 ? t.storeNames.join(' · ') : t.ownerName;

/**
 * Search-first household picker for a violation record. The server searches the whole ward by
 * store name, owner, phone or slot code, so a ward with hundreds of households is as quick as
 * one with five; nothing is chosen until the officer picks, so a record never lands on the first
 * name in a list by accident. Picking a slot chip also fixes the contract and slot.
 */
export function ViolationTargetPicker({ value, onChange, labelledBy }: Props) {
  const inputId = useId();
  const hintId = useId();
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query.trim(), 300);
  const [answer, setAnswer] = useState<(WardViolationTargets & { query: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const open = value === null;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setFailed(false);
    complianceApi
      .searchViolationTargets(debounced)
      .then((res) => {
        if (!cancelled) setAnswer({ ...res, query: debounced });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  if (value) return <PickedCard value={value} onChange={() => onChange(null)} />;

  const searching = !failed && (answer === null || answer.query !== query.trim());
  // Letters and digits only, as the server compares codes: "bd01" lights up the BD-01 chip.
  const compact = (text: string) => foldText(text).replace(/[^a-z0-9]/g, '');
  const folded = compact(query);
  const pick = (t: WardViolationTarget, slot: WardViolationTargetSlot | null) =>
    onChange({
      kind: 'household',
      vendorId: t.vendorId,
      name: storeName(t),
      ownerName: t.ownerName,
      phone: t.phone,
      slot,
    });

  return (
    <div className="flex flex-col gap-sm">
      <div className="input-shell flex h-12 items-center gap-xs rounded-sm border border-border bg-card px-sm hover:border-muted/50">
        <Icon name="magnify" size={20} color="currentColor" className="shrink-0 text-muted" />
        <label htmlFor={inputId} className="sr-only">
          Tìm hộ kinh doanh
        </label>
        <input
          id={inputId}
          type="text"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-describedby={hintId}
          autoComplete="off"
          placeholder="Tên quán, chủ hộ, số điện thoại hoặc mã ô"
          className="h-full min-w-0 flex-1 bg-transparent text-body-lg text-text outline-none placeholder:text-muted/80"
        />
        {searching && answer !== null ? (
          <span
            aria-hidden="true"
            className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent"
          />
        ) : null}
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Xoá ô tìm"
            className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-text"
          >
            <Icon name="close" size={18} color="currentColor" />
          </button>
        ) : null}
      </div>

      <p id={hintId} className="text-body-sm text-muted" aria-live="polite">
        {failed
          ? 'Không tải được danh sách hộ kinh doanh. Kiểm tra mạng rồi gõ lại.'
          : answer === null
            ? 'Đang tải danh sách hộ kinh doanh…'
            : answer.total > answer.items.length
              ? `Hiện ${answer.items.length}/${answer.total} hộ. Gõ thêm tên, số điện thoại hoặc mã ô để thu hẹp.`
              : answer.query
                ? `${answer.total} hộ khớp “${answer.query}”.`
                : `${answer.total} hộ kinh doanh của phường. Chọn ô đang thuê nếu biết.`}
      </p>

      {answer === null && !failed ? (
        <div role="status" className="flex flex-col gap-xs">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              aria-hidden="true"
              className="flex min-h-14 items-center gap-sm rounded-[14px] border-[1.5px] border-border px-sm"
            >
              <Skeleton className="h-5 w-5 rounded-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : answer && answer.items.length === 0 ? (
        <p className="rounded-[14px] bg-sunken/70 p-md text-body-md text-text">
          Không có hộ nào khớp “{answer.query}”. Thử tên chủ hộ, số điện thoại hoặc mã ô.
        </p>
      ) : answer ? (
        <ul
          role="radiogroup"
          aria-labelledby={labelledBy}
          className="flex max-h-[420px] flex-col gap-xs overflow-y-auto overscroll-contain pr-1"
        >
          {answer.items.map((t) => (
            <li
              key={t.vendorId}
              className="rounded-[14px] border-[1.5px] border-border bg-card transition-colors hover:border-text/30"
            >
              <button
                type="button"
                role="radio"
                aria-checked={false}
                aria-label={`${storeName(t)} (${t.ownerName})`}
                onClick={() => pick(t, null)}
                className="group flex min-h-14 w-full items-start gap-sm px-sm py-sm text-left"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 h-5 w-5 shrink-0 rounded-full border-2 border-muted/60 group-hover:border-text/50"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold leading-snug text-text">
                    {storeName(t)} <span className="font-normal text-muted">({t.ownerName})</span>
                  </span>
                  <span className="mt-0.5 block text-body-sm text-muted">
                    {t.phone}
                    {' · '}
                    {t.slots.length > 0 ? `${t.slots.length} ô đang thuê` : 'Không có ô đang thuê'}
                  </span>
                </span>
              </button>
              {t.slots.length > 0 ? (
                <div className="flex flex-wrap gap-xs px-sm pb-sm sm:pl-[44px]">
                  {t.slots.map((s) => {
                    const exact = folded !== '' && compact(s.slotCode) === folded;
                    return (
                      <button
                        key={s.contractId}
                        type="button"
                        role="radio"
                        aria-checked={false}
                        aria-label={`Ô ${s.slotCode} · ${s.zoneName} — ${storeName(t)}`}
                        onClick={() => pick(t, s)}
                        className={[
                          'flex min-h-10 items-center gap-1.5 rounded-full border-[1.5px] px-sm text-body-sm transition-colors',
                          exact
                            ? 'border-primary bg-tint-primary text-primary'
                            : 'border-border bg-sunken/50 text-text hover:border-primary/60',
                        ].join(' ')}
                      >
                        <span className="font-sign text-[15px] font-extrabold tracking-[0.03em] [font-stretch:80%]">
                          {s.slotCode}
                        </span>
                        <span className="text-muted">{s.zoneName}</span>
                        {s.contractStatus === 'SUSPENDED' ? (
                          <span className="rounded-full bg-[#FFF1D6] px-1.5 text-[12px] font-semibold text-[#7A4B00] dark:bg-[#3A2A08] dark:text-[#FFD27A]">
                            tạm ngưng
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        onClick={() => onChange({ kind: 'unregistered' })}
        className="flex min-h-12 items-center gap-xs self-start rounded-sm px-xs text-body-md font-semibold text-primary hover:underline"
      >
        <Icon name="account-outline" size={18} color="currentColor" />
        Người vi phạm chưa đăng ký với phường
      </button>
    </div>
  );
}

/** The choice once made, folded to one card so the rest of the record moves up. */
function PickedCard({ value, onChange }: { value: PickedTarget; onChange: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-sm rounded-[14px] border-[1.5px] border-primary bg-tint-primary px-sm py-sm">
      <Icon
        name={value.kind === 'household' ? 'storefront-outline' : 'account-outline'}
        size={22}
        color="currentColor"
        className="shrink-0 text-primary"
      />
      <div className="min-w-0 flex-1">
        {value.kind === 'household' ? (
          <>
            <p className="text-[16px] font-semibold leading-snug text-text">
              {value.name} <span className="font-normal text-muted">({value.ownerName})</span>
            </p>
            <p className="text-body-sm text-muted">
              {value.phone}
              {value.slot ? '' : ' · Không gắn ô cụ thể'}
            </p>
          </>
        ) : (
          <>
            <p className="text-[16px] font-semibold leading-snug text-text">
              Người vi phạm chưa đăng ký
            </p>
            <p className="text-body-sm text-muted">
              Ghi họ tên, đặc điểm nhận dạng của người vi phạm vào phần mô tả ở Mục 3.
            </p>
          </>
        )}
      </div>
      {value.kind === 'household' && value.slot ? (
        <SlotPlate slotCode={value.slot.slotCode} place={value.slot.zoneName} size="sm" />
      ) : null}
      <button
        type="button"
        onClick={onChange}
        className="min-h-12 rounded-sm px-xs text-label text-primary hover:underline"
      >
        Đổi
      </button>
    </div>
  );
}
