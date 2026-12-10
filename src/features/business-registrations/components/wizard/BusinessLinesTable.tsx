import { useEffect, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { vendorRegistrationApi, type ApiBusinessLine } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import type { DraftBusinessLine } from '../../new-registration-store';

/**
 * Mẫu số 1 mục 3: STT | Tên ngành | Mã ngành | Ngành chính. The main line is picked from the
 * catalogue (a level-4 code, ghi chú 2 of the form); other lines may be typed freely. A conditional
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
  onChange,
  onMain,
  onRemove,
}: {
  index: number;
  line: DraftBusinessLine;
  onChange: (patch: Partial<DraftBusinessLine>) => void;
  onMain: () => void;
  onRemove: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ApiBusinessLine[]>([]);

  // The main line is chosen from the catalogue: search as the name is typed (debounced).
  useEffect(() => {
    if (!line.isMain || !isLiveApi || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const handle = window.setTimeout(() => {
      vendorRegistrationApi
        .searchBusinessLines(query.trim())
        .then((found) => setResults(found.slice(0, 6)))
        .catch(() => setResults([]));
    }, 300);
    return () => window.clearTimeout(handle);
  }, [query, line.isMain]);

  return (
    <tr className="border-t border-border align-top">
      <td className="px-sm py-xs font-tabular">{index + 1}</td>
      <td className="relative px-sm py-xs">
        <input
          aria-label={`Tên ngành ${index + 1}`}
          value={line.lineName}
          onChange={(e) => {
            // A typed name no longer matches the code picked from the catalogue.
            onChange({
              lineName: e.target.value,
              ...(line.isMain ? { lineCode: '', isConditional: false } : {}),
            });
            setQuery(e.target.value);
          }}
          placeholder={line.isMain ? 'Gõ để tìm trong danh mục ngành' : 'Ngành khác (gõ tự do)'}
          className="input-shell w-full rounded-sm border border-border bg-card px-xs py-1.5 text-[15px] text-text"
        />
        {results.length > 0 ? (
          <ul
            role="listbox"
            aria-label="Ngành trong danh mục"
            className="absolute inset-x-sm top-full z-20 mt-1 max-h-60 overflow-auto rounded-[12px] bg-card shadow-sheet ring-1 ring-border"
          >
            {results.map((r) => (
              <li key={r.code} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      lineCode: r.code,
                      lineName: r.name,
                      isConditional: r.isConditional,
                    });
                    setResults([]);
                    setQuery('');
                  }}
                  className="flex w-full items-start gap-xs px-sm py-xs text-left text-body-sm hover:bg-sunken/70"
                >
                  <span className="font-tabular font-semibold text-text">{r.code}</span>
                  <span className="text-text">{r.name}</span>
                  {r.isConditional ? (
                    <span className="ml-auto text-[#6B4100]">có điều kiện</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </td>
      <td className="px-sm py-xs">
        <input
          aria-label={`Mã ngành ${index + 1}`}
          value={line.lineCode}
          onChange={(e) => onChange({ lineCode: e.target.value.replace(/\D/g, '').slice(0, 4) })}
          inputMode="numeric"
          placeholder={line.isMain ? '4 số' : ''}
          className="input-shell w-full rounded-sm border border-border bg-card px-xs py-1.5 font-tabular text-[15px] text-text"
        />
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
