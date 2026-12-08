import { describe, expect, it } from 'vitest';

import type { SlotSurvey } from '@/core/api/side-api';
import { compassWord, surveyRows, surveySourceNote } from '@/features/sidewalk-slots/slot-survey';

const survey: SlotSurvey = {
  source: 'CONTRACT',
  latitude: 16,
  longitude: 108,
  widthMeters: 1.5,
  lengthMeters: 2,
  areaSquareMeters: 3,
  bearingDegrees: 0,
  neighbors: [{ slotCode: 'A-02', edgeGapMeters: 0.98, directionDegrees: 0 }],
  landmarks: [
    {
      label: 'Cây bàng',
      featureType: 'TREE',
      alongMeters: 0,
      crossMeters: 4.3,
      directionDegrees: 90,
    },
  ],
};

describe('slot survey', () => {
  it('words the figures an officer measures against', () => {
    expect(surveyRows(survey).map((r) => `${r.label}: ${r.value}`)).toEqual([
      'Kích thước: Rộng 1,5 m × dài 2 m (3 m²)',
      'Hướng cạnh dài: 0° · Bắc – Nam',
      'Ô liền kề A-02: Cách mép 0,98 m, về phía Bắc',
      'Mốc: Cây bàng: 4,3 m ngang vỉa hè (phía Đông)',
    ]);
  });

  it('says where the figures come from', () => {
    expect(surveySourceNote(survey)).toContain('hợp đồng');
    expect(surveySourceNote({ ...survey, source: 'SLOT' })).toContain('hiện tại');
  });

  it('names the eight compass points', () => {
    expect([0, 44, 90, 181, 315, 359].map(compassWord)).toEqual([
      'Bắc',
      'Đông Bắc',
      'Đông',
      'Nam',
      'Tây Bắc',
      'Bắc',
    ]);
  });
});
