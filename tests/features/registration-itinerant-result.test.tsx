import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ApiRegistration, ApiRegistrationProcedure } from '@/core/api';
import { ProcedureCard } from '@/features/business-registrations/components/detail/ProcedureCard';
import { registrationTrack } from '@/features/business-registrations/registration-track';

// Lối C (khoản 3 Điều 82 Nghị định 168/2025): a street seller who need not register is confirmed by
// the ward without a household code or a certificate. An approved file of that kind has its result.
const procedure: ApiRegistrationProcedure = {
  receiptNumber: '00010-261211-0001',
  submittedAt: '2026-12-11T06:00:00Z',
  receivedAt: '2026-12-11T06:02:43Z',
  resultDueOn: null,
  isOverdue: false,
  feeStatus: null,
  feeAmount: null,
  feeReceiptNumber: null,
  certificateNumber: null,
  certificateIssuedAt: null,
};

function card(entryRoute: ApiRegistration['entryRoute'], certificateNumber: string | null) {
  const registration = {
    registrationId: 47,
    registrationStatus: 'APPROVED',
    entryRoute,
    reviewDecisionReason: null,
    procedure: { ...procedure, certificateNumber },
  } as unknown as ApiRegistration;
  render(<ProcedureCard registration={registration} />);
}

afterEach(cleanup);

describe('result of an approved file', () => {
  it('says the ward confirmed a street seller, who gets no certificate', () => {
    card('EXEMPT_ITINERANT', null);
    expect(screen.getByText(/Phường đã xác nhận người bán hàng rong/)).toBeInTheDocument();
    expect(screen.queryByText('Chưa có')).not.toBeInTheDocument();
  });

  it('names the certificate of a registered household', () => {
    card('NEW_REGISTRATION', 'SIM0000000047');
    expect(screen.getByText('Đã cấp Giấy chứng nhận số SIM0000000047')).toBeInTheDocument();
  });
});

describe('track of a street seller', () => {
  it('ends with the confirmation, not a household code or a certificate', () => {
    const model = registrationTrack('APPROVED', '2026-12-11T06:00:00Z', '2026-12-11T07:00:00Z', true);
    expect(model.steps.map((s) => s.label).slice(-2)).toEqual(['Không cấp mã số', 'Đã xác nhận']);
    expect(model.steps.at(-1)?.note).toMatch(/^Xác nhận /);
  });

  it('keeps the six standard stops for a registered household', () => {
    const model = registrationTrack('APPROVED', '2026-12-11T06:00:00Z', '2026-12-11T07:00:00Z');
    expect(model.steps.map((s) => s.label).slice(-2)).toEqual(['Đang cấp mã số', 'Đã cấp']);
  });
});
