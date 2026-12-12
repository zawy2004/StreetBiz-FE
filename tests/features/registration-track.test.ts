import { describe, expect, it } from 'vitest';

import { registrationTrack, TRACK_STEPS } from '@/features/business-registrations/registration-track';

const CREATED = '2026-09-26T03:00:00Z';
const REVIEWED = '2026-09-30T03:00:00Z';
const LABELS = ['Đã nộp', 'Đã tiếp nhận', 'Đang thẩm định', 'Chờ phê duyệt', 'Đang cấp mã số', 'Đã cấp'];

describe('registrationTrack (Bước 5: six stops)', () => {
  it('always draws the six stops the vendor reads, in the ward\'s order', () => {
    expect(TRACK_STEPS.map((s) => s.label)).toEqual(LABELS);
    for (const status of [
      'DRAFT',
      'SUBMITTED',
      'RECEIVED',
      'UNDER_REVIEW',
      'PENDING_APPROVAL',
      'AWAITING_TAX_CODE',
      'MORE_INFORMATION_REQUIRED',
      'APPROVED',
      'WITHDRAWN',
      'SOMETHING_NEW',
    ]) {
      const model = registrationTrack(status, CREATED, REVIEWED);
      expect(model.steps.map((s) => s.label)).toEqual(LABELS);
      expect(model.currentIndex).toBeGreaterThanOrEqual(0);
      expect(model.currentIndex).toBeLessThanOrEqual(5);
      expect(model.progress).toBeGreaterThanOrEqual(0);
      expect(model.progress).toBeLessThanOrEqual(1);
    }
  });

  it('shows a draft as not started', () => {
    const model = registrationTrack('DRAFT', null, null);

    expect(model.steps.map((s) => s.state)).toEqual(['current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    expect(model.steps[0]?.note).toBe('Nháp');
    expect(model).toMatchObject({ currentIndex: 0, tone: 'neutral', progress: 0 });
  });

  it.each([
    ['SUBMITTED', 1, 'Chờ tiếp nhận'],
    ['RECEIVED', 2, 'Chờ phân công'],
    ['UNDER_REVIEW', 2, 'Chuyên viên đang xem'],
    ['PENDING_APPROVAL', 3, 'Lãnh đạo đang xét'],
    ['AWAITING_TAX_CODE', 4, 'Đang cấp mã số hộ'],
  ])('puts %s at stop %i with the stops before it done', (status, index, note) => {
    const model = registrationTrack(status, CREATED, null);

    expect(model.currentIndex).toBe(index);
    expect(model.steps[index]).toMatchObject({ state: 'current', note });
    expect(model.steps.slice(0, index).every((s) => s.state === 'done')).toBe(true);
    expect(model.steps.slice(index + 1).every((s) => s.state === 'todo')).toBe(true);
    expect(model.steps[0]?.note).toMatch(/^\d{2}[/-]\d{2}$/);
    expect(model.tone).toBe('pending');
    expect(model.progress).toBeCloseTo(index / 5);
  });

  it('sends the arrow back to stop 1 when the ward asks for more information', () => {
    const model = registrationTrack('MORE_INFORMATION_REQUIRED', CREATED, REVIEWED);

    expect(model.steps.slice(0, 2).map((s) => s.state)).toEqual(['returned', 'paused']);
    expect(model.steps[0]?.note).toBe('Bạn cần bổ sung');
    expect(model.currentIndex).toBe(0);
    expect(model.tone).toBe('pending');
  });

  it('paints an issued file all the way, with the date', () => {
    const model = registrationTrack('APPROVED', CREATED, REVIEWED);

    expect(model.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'approved']);
    expect(model.steps[5]?.note).toMatch(/^Đã cấp \d{2}[/-]\d{2}$/);
    expect(model).toMatchObject({ currentIndex: 5, tone: 'ok', progress: 1 });
    expect(registrationTrack('APPROVED', CREATED, null).steps[5]?.note).toBe('Đã cấp');
  });

  it('marks a rejection in the danger tone and does not call it issued', () => {
    const model = registrationTrack('REJECTED', CREATED, REVIEWED);

    expect(model.steps[5]).toMatchObject({ state: 'rejected', label: 'Kết quả' });
    expect(model.steps[5]?.note).toMatch(/^Từ chối \d{2}[/-]\d{2}$/);
    expect(model.tone).toBe('danger');
    expect(registrationTrack('REJECTED', CREATED, null).steps[5]?.note).toBe('Từ chối');
  });

  it('keeps a suspended household certified and pauses the last stop (Bước 9)', () => {
    const model = registrationTrack('SUSPENDED', CREATED, REVIEWED);
    expect(model.steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done', 'paused']);
    expect(model.steps[5]?.note).toBe('Tạm ngừng');
    expect(model).toMatchObject({ currentIndex: 5, tone: 'pending', progress: 1 });
  });

  it('greys out a withdrawn or terminated file and stops the line at the start', () => {
    for (const [status, note] of [
      ['WITHDRAWN', 'Đã rút'],
      ['TERMINATED', 'Đã chấm dứt'],
    ]) {
      const model = registrationTrack(status!, CREATED, null);
      expect(model.steps.every((s) => s.state === 'withdrawn')).toBe(true);
      expect(model.steps[0]?.note).toBe(note);
      expect(model).toMatchObject({ tone: 'neutral', progress: 0, currentIndex: 0 });
    }
  });

  it('treats a status it does not know like a neutral start instead of throwing', () => {
    const model = registrationTrack('SOMETHING_NEW', CREATED, REVIEWED);

    expect(model.steps[0]?.state).toBe('current');
    expect(model).toMatchObject({ tone: 'neutral', progress: 0 });
  });
});
