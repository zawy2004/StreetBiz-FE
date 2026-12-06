import { ReactNode } from 'react';

import { HelpTip } from '@/components/forms';

type Props = {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

export function Section({ title, description, action, children }: Props) {
  return (
    <section className="flex flex-col gap-sm">
      {title ? (
        <div className="flex items-end justify-between gap-sm">
          <div className="relative flex min-w-0 items-center gap-1">
            <h2 className="font-heading text-[21px] font-bold leading-[1.2] tracking-[-0.015em] text-text">
              {title}
            </h2>
            {description ? <HelpTip text={description} /> : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}
