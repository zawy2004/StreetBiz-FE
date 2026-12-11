import { useId, useState, type KeyboardEvent } from 'react';

import { Button, Icon } from '@/components/common';
import type { ApiBusinessLine } from '@/core/api';
import {
  filterBusinessLines,
  findBusinessLine,
  useBusinessLineCatalog,
} from '../../business-line-catalog';
import type { DraftBusinessLine } from '../../new-registration-store';

/**
 * Mẫu số 1 mục 3: STT | Tên ngành | Mã ngành | Ngành chính. Every line opens the catalogue on a
 * tap and filters it by code, official name or everyday words ("trà đá" finds 5630), each entry
 * showing examples; a known code typed in fills its name. The main line must come from the
 * catalogue (a level-4 code, ghi chú 2 of the form); other lines may stay free text. A conditional
 * line shows a yellow warning (HKD-07): it is registered, but trading needs its sub-licence first.
 */
export function BusinessLinesTable({
  lines,
  onChange,
  error,
}: {
  lines: DraftBusinessLine[];
  onChange: (lines: DraftBusinessLine[]) => void;
  error?: string;
}) {
  const catalogue = useBusinessLineCatalog();
  const update = (index: number, patch: Partial<DraftBusinessLine>) =>
    onChange(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const setMain = (index: number) => onChange(lines.map((l, i) => ({ ...l, isMain: i === index })));
  const remove = (index: number) => {
    const rest = lines.filter((_, i) => i !== index);
    if (rest.length > 0 && !rest.some((l) => l.isMain)) rest[0] = { ...rest[0]!, isMain: true };
    onChange(rest.length > 0 ? rest : [{ lineCode: '', lineName: '', isMain: true }]);
  };

  return (
    <div data-field-error={error ? 'true' : undefined} className="flex flex-col gap-sm">
      <div className="overflow-x-auto rounded-[14px] ring-1 ring-border">
        <table className="w-full min-w-[560px] border-collapse text-left text-body-sm">
          <caption className="sr-only">Ngành, nghề kinh doanh</caption>
          <thead>
            <tr className="border-b border-border bg-bg text-body-xs font-semibold text-muted">
              <th scope="col" className="w-10 px-sm py-xs">
                STT
              </th>
              <th scope="col" className="px-sm py-xs">
                Tên ngành
              </th>
              <th scope="col" className="w-28 px-sm py-xs">
                Mã ngành
              </th>
              <th scope="col" className="w-24 px-sm py-xs text-center">
                Ngành chính
              </th>
              <th scope="col" className="w-12 px-sm py-xs">
                <span className="sr-only">Xoá</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <LineRow
                key={index}
                index={index}
                line={line}
                catalogue={catalogue}
                onChange={(patch) => update(index, patch)}
                onMain={() => setMain(index)}
                onRemove={() => remove(index)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {lines.some((l) => l.isConditional) ? (
        <p className="flex items-start gap-xs rounded-[12px] bg-[#FFF3D1] px-sm py-xs text-body-sm text-[#6B4100] dark:bg-[#3A2A08] dark:text-[#FFD27A]">
          <Icon
            name="alert-circle-outline"
            size={16}
            color="currentColor"
            className="mt-0.5 shrink-0"
          />
          HKD-07: Có ngành, nghề kinh doanh có điều kiện. Được đăng ký, nhưng chỉ được hoạt động khi
          đã có giấy phép con (ví dụ an toàn thực phẩm).
        </p>
      ) : null}
      {error ? <p className="text-body-sm font-medium text-error">{error}</p> : null}
      <div>
        <Button
          label="+ Thêm ngành"
          variant="outline"
          fullWidth={false}
          onPress={() => onChange([...lines, { lineCode: '', lineName: '', isMain: false }])}
        />
      </div>
    </div>
  );
}

function LineRow({
  index,
  line,
  catalogue,
  onChange,
  onMain,
  onRemove,
}: {
  index: number;
  line: DraftBusinessLine;
  catalogue: ApiBusinessLine[];
  onChange: (patch: Partial<DraftBusinessLine>) => void;
  onMain: () => void;
  onRemove: () => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = open ? filterBusinessLines(catalogue, query) : [];
  const unknownCode =
    line.lineCode.length === 4 && catalogue.length > 0 && !findBusinessLine(catalogue, line.lineCode);

  const pick = (r: ApiBusinessLine) => {
    onChange({ lineCode: r.code, lineName: r.name, isConditional: r.isConditional });
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) setOpen(true);
      const n = Math.max(results.length, 1);
      setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n));
    } else if (e.key === 'Enter' && open && results[active]) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <tr className="border-t border-border align-top">
      <td className="px-sm py-xs font-tabular">{index + 1}</td>
      <td className="relative px-sm py-xs">
        <input
          role="combobox"
          aria-label={`Tên ngành ${index + 1}`}
          aria-expanded={open && results.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          value={line.lineName}
          onFocus={() => {
            setActive(0);
            setOpen(true);
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            // A typed name no longer matches the code picked from the catalogue. The main line must
            // come from the catalogue; other lines may stay free text (ghi chú 2 of the form).
            onChange({
              lineName: e.target.value,
              ...(line.isMain || line.lineCode ? { lineCode: '', isConditional: false } : {}),
            });
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          placeholder={line.isMain ? 'Bấm để chọn, hoặc gõ món bạn bán' : 'Chọn trong danh mục hoặc gõ tự do'}
          className="input-shell w-full rounded-sm border border-border bg-card px-xs py-1.5 text-[15px] text-text"
        />
        {open && results.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Ngành trong danh mục"
            className="absolute inset-x-sm top-full z-20 mt-1 max-h-72 overflow-auto rounded-[12px] bg-card shadow-sheet ring-1 ring-border"
          >
            {results.map((r, i) => (
              <li
                key={r.code}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Keep the focus in the input so the click lands before the list closes on blur.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(r)}
                className={`flex cursor-pointer flex-col gap-0.5 px-sm py-xs text-body-sm ${
                  i === active ? 'bg-sunken' : ''
                }`}
              >
                <span className="flex items-start gap-xs">
                  <span className="font-tabular font-semibold text-text">{r.code}</span>
                  <span className="text-text">{r.name}</span>
                  {r.isConditional ? (
                    <span className="ml-auto shrink-0 text-[#6B4100] dark:text-[#FFD27A]">có điều kiện</span>
                  ) : null}
                </span>
                {r.keywords ? <span className="pl-[3.25rem] text-muted">VD: {r.keywords}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {open && query.trim() && results.length === 0 && catalogue.length > 0 ? (
          <p className="mt-1 text-body-xs text-muted">
            {line.isMain
              ? 'Không thấy trong danh mục. Thử tên món khác (vd "trà đá", "bánh mì"), hoặc xoá ô để xem cả danh mục.'
              : 'Không thấy trong danh mục; dòng này vẫn được ghi theo tên bạn gõ.'}
          </p>
        ) : null}
      </td>
      <td className="px-sm py-xs">
        <input
          aria-label={`Mã ngành ${index + 1}`}
          value={line.lineCode}
          onChange={(e) => {
            const code = e.target.value.replace(/\D/g, '').slice(0, 4);
            // A known code fills its name, so a vendor who knows only the code need not search.
            const found = code.length === 4 ? findBusinessLine(catalogue, code) : undefined;
            onChange(
              found
                ? { lineCode: code, lineName: found.name, isConditional: found.isConditional }
                : { lineCode: code, isConditional: false },
            );
          }}
          inputMode="numeric"
          placeholder={line.isMain ? '4 số' : ''}
          aria-invalid={unknownCode || undefined}
          className="input-shell w-full rounded-sm border border-border bg-card px-xs py-1.5 font-tabular text-[15px] text-text"
        />
        {unknownCode ? (
          <p className="mt-1 text-body-xs font-medium text-error">Mã không có trong danh mục</p>
        ) : null}
      </td>
      <td className="px-sm py-xs text-center">
        <input
          type="radio"
          name="main-business-line"
          aria-label={`Ngành chính: dòng ${index + 1}`}
          checked={line.isMain}
          onChange={onMain}
          className="h-5 w-5 accent-[rgb(var(--c-primary))]"
        />
      </td>
      <td className="px-xs py-xs">
        <button
          type="button"
          aria-label={`Xoá ngành ${index + 1}`}
          onClick={onRemove}
          className="flex h-9 w-9 items-center justify-center rounded-[10px] text-muted hover:bg-sunken"
        >
          <Icon name="trash-can-outline" size={18} color="currentColor" />
        </button>
      </td>
    </tr>
  );
}
