import type { SlotSurvey } from '@/core/api/side-api';
import { surveyRows, surveySourceNote } from '../slot-survey';

/** Size, neighbours and fixed marks of a let slot: what to hold a tape against in a dispute. */
export function SlotSurveyPanel({ survey }: { survey: SlotSurvey }) {
  return (
    <section aria-label="Số đo ô và mốc đối chiếu" className="flex flex-col gap-xs">
      <h2 className="text-label font-semibold text-text">Số đo ô và mốc đối chiếu</h2>
      <dl className="grid gap-px overflow-hidden rounded-[16px] bg-border ring-1 ring-border sm:grid-cols-2">
        {surveyRows(survey).map((row) => (
          <div key={row.label} className="flex flex-col gap-1 bg-card p-sm">
            <dt className="text-body-xs text-muted">{row.label}</dt>
            <dd className="text-body-md font-semibold text-text">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-body-sm text-muted">
        {surveySourceNote(survey)} Đo bằng thước từ mép ô tới ô liền kề hoặc mốc cố định; GPS điện
        thoại không đủ chính xác để phân định từng mét.
      </p>
    </section>
  );
}
