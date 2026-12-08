/** The words for a slot survey: size, orientation, neighbours and fixed marks, for a tape check. */
import type { SlotSurvey } from '@/core/api/side-api';
import { bearingLabel } from './slot-3d';

const metres = (value: number) =>
  `${value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} m`;

const COMPASS = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];

export const compassWord = (degrees: number) =>
  COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]!;

export function surveyRows(survey: SlotSurvey): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (survey.widthMeters != null && survey.lengthMeters != null) {
    const area =
      survey.areaSquareMeters != null
        ? ` (${survey.areaSquareMeters.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} m²)`
        : '';
    rows.push({
      label: 'Kích thước',
      value: `Rộng ${metres(survey.widthMeters)} × dài ${metres(survey.lengthMeters)}${area}`,
    });
  } else {
    rows.push({ label: 'Kích thước', value: 'Chưa có số đo' });
  }
  if (survey.bearingDegrees != null) {
    rows.push({ label: 'Hướng cạnh dài', value: bearingLabel(survey.bearingDegrees) });
  }
  for (const n of survey.neighbors) {
    rows.push({
      label: `Ô liền kề ${n.slotCode}`,
      value:
        n.edgeGapMeters > 0
          ? `Cách mép ${metres(n.edgeGapMeters)}, về phía ${compassWord(n.directionDegrees)}`
          : `Sát mép, về phía ${compassWord(n.directionDegrees)}`,
    });
  }
  for (const mark of survey.landmarks) {
    const along = mark.alongMeters > 0 ? `${metres(mark.alongMeters)} dọc vỉa hè` : null;
    const cross = mark.crossMeters > 0 ? `${metres(mark.crossMeters)} ngang vỉa hè` : null;
    const gap = [along, cross].filter(Boolean).join(', ') || 'Ngay tại ô';
    rows.push({
      label: `Mốc: ${mark.label}`,
      value: `${gap} (phía ${compassWord(mark.directionDegrees)})`,
    });
  }
  return rows;
}

export const surveySourceNote = (survey: SlotSurvey) =>
  survey.source === 'CONTRACT'
    ? 'Số đo ghi trên hợp đồng lúc ký.'
    : 'Hợp đồng chưa ghi số đo: đây là số đo hiện tại của ô.';
