import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { vendorLevelApi, type LevelCheck } from '@/core/api';

const ACTION_PATH: Record<NonNullable<LevelCheck['action']>, string> = {
  registration: '/vendor/registrations',
  penalties: '/vendor/finance',
};

/**
 * Bước 8 "Cấp độ của bạn": the 0–5 ladder, the level held, and the checklist of the next level
 * with a button to whatever the vendor can do about it (the ward's steps have none).
 */
export function VendorLevelCard() {
  const headingId = useId();
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ['vendor-level'], queryFn: vendorLevelApi.mine });
  if (!data) return null;
  const next = data.levels.find((l) => l.level === data.currentLevel + 1);

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Cấp độ của bạn: cấp {data.currentLevel} – {data.currentName}
      </h2>
      <ol aria-label="Thang cấp độ 0 đến 5" className="grid grid-cols-6 gap-1">
        {data.levels.map((l) => (
          <li
            key={l.level}
            aria-current={l.level === data.currentLevel ? 'step' : undefined}
            title={`${l.level}. ${l.name}`}
            className={`flex h-10 items-center justify-center rounded-[10px] text-body-md font-bold ${
              l.reached ? 'bg-tertiary text-white dark:text-[#06140C]' : 'bg-sunken text-muted'
            } ${l.level === data.currentLevel ? 'ring-2 ring-text' : ''}`}
          >
            {l.level}
          </li>
        ))}
      </ol>
      {next ? (
        <div className="flex flex-col gap-xs">
          <p className="text-body-md font-semibold text-text">
            Để lên cấp {next.level} ({next.name}):
          </p>
          <ul className="flex flex-col gap-xs">
            {next.checks.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center justify-between gap-xs">
                <span className="flex items-center gap-xs text-body-md text-text">
                  <Icon
                    name={c.met ? 'check-circle' : 'circle-outline'}
                    size={18}
                    color={c.met ? 'rgb(var(--c-tertiary))' : 'currentColor'}
                  />
                  {c.label}
                </span>
                {!c.met && c.action ? (
                  <Button
                    label="Làm ngay"
                    variant="ghost"
                    size="sm"
                    fullWidth={false}
                    onPress={() => navigate(ACTION_PATH[c.action!])}
                  />
                ) : !c.met ? (
                  <span className="text-body-sm text-muted">Phường thực hiện</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-body-md text-text">Bạn đã đạt cấp cao nhất.</p>
      )}
    </section>
  );
}
