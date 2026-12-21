import { Icon } from '@/components/common';
import { DISPOSED_EVIDENCE_HINT, DISPOSED_EVIDENCE_LABEL } from '@/core/security/disposed-evidence';

/**
 * What a document tile shows once the retention sweep has deleted the file: a plain statement
 * instead of a broken image, an endless spinner or "Chưa có ảnh" (which would read as if the
 * household never submitted it). Fills whatever frame the tile gives it.
 */
export function DisposedEvidence({ compact = false }: { compact?: boolean }) {
  return (
    <span
      role="note"
      title={DISPOSED_EVIDENCE_HINT}
      aria-label={`${DISPOSED_EVIDENCE_LABEL}. ${DISPOSED_EVIDENCE_HINT}`}
      className="flex h-full w-full flex-col items-center justify-center gap-1 bg-sunken p-xs text-center text-muted"
    >
      <Icon name="calendar-clock-outline" size={compact ? 22 : 28} color="currentColor" />
      <span
        className={`${compact ? 'text-[12px] leading-4' : 'text-body-sm'} font-semibold text-text`}
      >
        {DISPOSED_EVIDENCE_LABEL}
      </span>
    </span>
  );
}
