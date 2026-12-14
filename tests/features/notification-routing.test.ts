import { describe, expect, it } from 'vitest';

import {
  notificationGroup,
  notificationTarget,
  notificationVisual,
  splitByRecency,
} from '@/features/notifications/notification-routing';
import type { NotificationItem } from '@/features/notifications/notifications-api';

function note(type: string, entityType: string | null, entityId: number | null): NotificationItem {
  return { id: 1, type, title: 't', body: 'b', entityType, entityId, read: false, sentAt: '2026-10-01T00:00:00Z' };
}

describe('notificationTarget', () => {
  it('opens the order on the side that received it', () => {
    expect(notificationTarget(note('ORDER', 'ORDER', 42), 'CUSTOMER')).toBe('/customer/orders/42');
    expect(notificationTarget(note('ORDER', 'OrderArrivalAck', 42), 'CUSTOMER')).toBe('/customer/orders/42');
    expect(notificationTarget(note('ORDER', 'ORDER', 42), 'VENDOR')).toBe('/vendor/orders/42');
    expect(notificationTarget(note('ORDER', 'OrderArrival', 42), 'VENDOR')).toBe('/vendor/orders/42');
  });

  it('sends a vendor to the screen that owns each workflow', () => {
    const vendor = (type: string, entity: string, id = 7) => notificationTarget(note(type, entity, id), 'VENDOR');
    expect(vendor('FEE', 'FeeScheduleItem')).toBe('/vendor/finance');
    expect(vendor('FEE', 'RentalContract')).toBe('/vendor/finance/contracts/7');
    expect(vendor('PERMIT_ISSUED', 'RentalContract')).toBe('/vendor/slots/contracts/7');
    expect(vendor('FEE', 'PaymentTransaction')).toBe('/vendor/finance/payments');
    expect(vendor('PENALTY_OVERDUE', 'Penalty')).toBe('/vendor/finance/violations');
    expect(vendor('PENALTY_SANCTION_ISSUED', 'Violation')).toBe('/vendor/finance/violations');
    expect(vendor('ENROLLMENT_STATUS_UPDATE', 'BusinessRegistration')).toBe('/vendor/registrations/7');
    expect(vendor('PERMIT_APPLICATION_REJECTED', 'RentalApplication')).toBe('/vendor/slots/rental-applications/7');
    expect(vendor('RENEWAL_APPROVED', 'RenewalRequest')).toBe('/vendor/slots/contracts');
    expect(vendor('PERMIT_STATUS_SUSPENDED', 'DigitalPermit')).toBe('/vendor/slots/contracts');
    expect(vendor('WARD_REVIEW', 'proposals')).toBe('/vendor/slots/7');
    expect(vendor('WARD_REVIEW', 'conflicts')).toBe('/vendor/registrations');
    expect(vendor('WARD_REVIEW', 'transfers')).toBe('/vendor/slots/transfers');
    expect(vendor('SLOT_PRICE_CHANGED', 'SidewalkSlot')).toBe('/vendor/slots/7');
    expect(vendor('ZONE_PRICE_CHANGED', 'PricingZone')).toBe('/vendor/slots/mine');
    expect(vendor('FOOD_SAFETY', 'food-safety')).toBe('/vendor/store/food-safety');
  });

  it('opens the complaint, refund and revocation screens on both sides', () => {
    const vendor = (type: string, entity: string, id: number | null = 7) =>
      notificationTarget(note(type, entity, id), 'VENDOR');
    const ward = (type: string, entity: string, id: number | null = 7) =>
      notificationTarget(note(type, entity, id), 'WARD_AUTHORITY');
    expect(vendor('SANCTION_COMPLAINT', 'SanctionComplaint')).toBe('/vendor/finance/complaints/7');
    expect(vendor('SANCTION_COMPLAINT', 'SanctionComplaint', null)).toBe('/vendor/finance/complaints');
    expect(vendor('PENALTY_REFUND', 'PenaltyRefund')).toBe('/vendor/finance/complaints');
    expect(vendor('PERMIT_REVOCATION', 'PermitRevocation')).toBe('/vendor/slots/revocations');
    expect(ward('SANCTION_COMPLAINT', 'SanctionComplaint')).toBe('/ward/complaints/7');
    expect(ward('SANCTION_COMPLAINT', 'SanctionComplaint', null)).toBe('/ward/complaints');
    expect(ward('PENALTY_REFUND', 'PenaltyRefund')).toBe('/ward/penalty-refunds');
    expect(ward('PERMIT_REVOCATION', 'PermitRevocation')).toBe('/ward/revocations/7');
    expect(ward('PERMIT_REVOCATION', 'PermitRevocation', null)).toBe('/ward/revocations');
  });

  it('opens the exact file the ward has to act on', () => {
    const ward = (type: string, entity: string) => notificationTarget(note(type, entity, 7), 'WARD_AUTHORITY');
    expect(ward('WARD_REVIEW', 'BusinessRegistration')).toBe('/ward/inbox/registrations/7');
    expect(ward('WARD_REVIEW', 'RentalApplication')).toBe('/ward/inbox/rental-applications/7');
    expect(ward('WARD_REVIEW', 'RenewalRequest')).toBe('/ward/inbox/renewals/7');
    expect(ward('WARD_REVIEW', 'proposals')).toBe('/ward/inbox/reviews/proposals/7');
    expect(ward('WARD_REVIEW', 'transfers')).toBe('/ward/inbox/reviews/transfers/7');
    expect(ward('WARD_REVIEW', 'conflicts')).toBe('/ward/inbox/reviews/conflicts/7');
    expect(ward('WARD_REVIEW', 'food-safety')).toBe('/ward/inbox/food-safety/7');
    expect(ward('VIOLATION_RECORDED', 'Violation')).toBe('/ward/patrol/violations/7');
    expect(ward('VENDOR_REPORT_NEW', 'VendorReport')).toBe('/ward/inbox/vendor-reports/7');
    expect(ward('PENALTY', 'Penalty')).toBe('/ward/finance');
    expect(ward('SLOT_RETURNED', 'RentalContract')).toBe('/ward/finance/7');
    expect(ward('PAYMENT_ACCOUNT', 'PayeeAccount')).toBe('/ward/finance/payout-account');
  });

  it('opens the case a platform administrator has to decide', () => {
    const admin = (type: string, entity: string) => notificationTarget(note(type, entity, 7), 'PLATFORM_ADMIN');
    expect(admin('CONTENT_REPORT_NEW', 'ReportedContent')).toBe('/platform/moderation/content/7');
    expect(admin('ORDER_COMPLAINT_NEW', 'Complaint')).toBe('/platform/moderation/complaints/7');
  });

  it('leaves no vendor notice without a page', () => {
    const vendor = (type: string, entity: string) => notificationTarget(note(type, entity, 7), 'VENDOR');
    expect(vendor('VIOLATION_RECORDED', 'Violation')).toBe('/vendor/finance/violations');
    expect(vendor('PERMIT_EXPIRING', 'RentalContract')).toBe('/vendor/slots/contracts/7');
    expect(vendor('SLOT_TRANSFER_REQUEST', 'transfers')).toBe('/vendor/slots/transfers/7/accept');
    expect(vendor('SLOT_TRANSFER_ANSWERED', 'transfers')).toBe('/vendor/slots/transfers');
    expect(vendor('SLOT_RELEASE_BLOCKED', 'AddressChange')).toBe('/vendor/slots/mine');
    expect(vendor('PAYMENT_ACCOUNT', 'PayeeAccount')).toBe('/vendor/finance/payout-account');
    expect(vendor('ORDER_COMPLAINT_NEW', 'ORDER')).toBe('/vendor/orders/7');
    expect(vendor('ACCOUNT_STATUS', 'UserAccount')).toBe('/account');
  });

  it('reads the capitalised entity names of the demo seed too', () => {
    expect(notificationTarget(note('ENROLLMENT_STATUS_UPDATE', 'REGISTRATION', 4), 'VENDOR')).toBe('/vendor/registrations/4');
    expect(notificationTarget(note('PERMIT_ISSUED', 'CONTRACT', 4), 'VENDOR')).toBe('/vendor/slots/contracts/4');
    expect(notificationTarget(note('PENALTY_SANCTION_ISSUED', 'PENALTY', 4), 'VENDOR')).toBe('/vendor/finance/violations');
    expect(notificationTarget(note('WARD_REVIEW', 'REGISTRATION', 4), 'WARD_AUTHORITY')).toBe('/ward/inbox/registrations/4');
  });

  it('never routes a role into a screen it cannot open', () => {
    // A customer's report was closed: the moderation screen is the admin's.
    expect(notificationTarget(note('CONTENT_MODERATION', 'ReportedContent', 3), 'CUSTOMER')).toBeNull();
    // Vendor-only notices mean nothing to the ward or the platform admin.
    expect(notificationTarget(note('FEE', 'FeeScheduleItem', 3), 'WARD_AUTHORITY')).toBeNull();
    expect(notificationTarget(note('ORDER', 'ORDER', 3), 'PLATFORM_ADMIN')).toBeNull();
    expect(notificationTarget(note('UNKNOWN', null, null), 'VENDOR')).toBeNull();
  });

  it('opens the tax screen each tax notice is about', () => {
    const vendor = (entity: string | null, id: number | null) => notificationTarget(note('TAX', entity, id), 'VENDOR');
    expect(vendor('TAX_THRESHOLD', 20261)).toBe('/vendor/tax');
    expect(vendor('TAX_DEADLINE', 2026031)).toBe('/vendor/tax/filings');
    expect(vendor('TAX_ANNOUNCEMENT', 9)).toBe('/vendor/tax');
    expect(vendor(null, null)).toBe('/vendor/tax');
    // The evening reminder opens the add sheet on the day it was about, even the next morning.
    expect(vendor('TAX_REVENUE_DAY', 20261204)).toBe('/vendor/tax/ledger?add=2026-12-04');
    expect(vendor('TAX_REVENUE_DAY', null)).toBe('/vendor/tax/ledger');
    expect(vendor('TAX_REVENUE_DAY', 123)).toBe('/vendor/tax/ledger');
    // A household's tax notice means nothing to the ward.
    expect(notificationTarget(note('TAX', 'TAX_REVENUE_DAY', 20261204), 'WARD_AUTHORITY')).toBeNull();
  });

  it('opens the sessions screen for a security alert, whatever the role', () => {
    for (const role of ['CUSTOMER', 'VENDOR', 'WARD_AUTHORITY', 'PLATFORM_ADMIN'] as const) {
      expect(notificationTarget(note('SECURITY_ALERT', 'UserAccount', 1), role)).toBe('/account/sessions');
    }
  });
});

describe('notificationGroup', () => {
  it('puts every type in one group', () => {
    const groups = {
      files: ['ENROLLMENT_STATUS_UPDATE', 'WARD_REVIEW', 'PERMIT_ISSUED', 'PERMIT_EXPIRING', 'RENEWAL_REJECTED', 'CONTRACT_EXPIRED', 'SLOT_RETURNED', 'SLOT_TRANSFER_REQUEST', 'ZONE_HOURS_CHANGED', 'FOOD_SAFETY', 'PERMIT_REVOCATION'],
      violations: ['VIOLATION_RECORDED', 'PENALTY', 'PENALTY_SANCTION_ISSUED', 'VENDOR_REPORT_NEW', 'CONTENT_REPORT_NEW', 'CONTENT_MODERATION', 'SANCTION_COMPLAINT', 'PENALTY_REFUND'],
      orders: ['ORDER', 'ORDER_COMPLAINT', 'ORDER_COMPLAINT_NEW'],
      money: ['FEE', 'TAX', 'PAYMENT_ACCOUNT', 'SLOT_PRICE_CHANGED', 'ZONE_PRICE_CHANGED', 'ZONE_FEES_CHANGED'],
      other: ['SECURITY_ALERT', 'ACCOUNT_STATUS', 'SOMETHING_NEW'],
    } as const;
    for (const [group, types] of Object.entries(groups)) {
      for (const type of types) expect([type, notificationGroup(type)]).toEqual([type, group]);
    }
  });
});

describe('notificationVisual', () => {
  it('marks bad news red and falls back to a plain bell', () => {
    expect(notificationVisual(note('PERMIT_STATUS_SUSPENDED', null, null)).tone).toBe('error');
    expect(notificationVisual(note('PERMIT_ISSUED', null, null)).tone).toBe('success');
    expect(notificationVisual(note('SOMETHING_NEW', null, null))).toEqual({ icon: 'bell-outline', tone: 'neutral' });
    expect(notificationVisual(note('TAX', 'TAX_REVENUE_DAY', 20261204))).toEqual({ icon: 'calculator', tone: 'warning' });
  });
});

describe('splitByRecency', () => {
  it('puts the last 24 hours under "Mới"', () => {
    const now = new Date('2026-10-02T12:00:00Z');
    const { recent, earlier } = splitByRecency(
      [{ sentAt: '2026-10-02T08:00:00Z' }, { sentAt: '2026-09-30T08:00:00Z' }, { sentAt: 'bad' }],
      now,
    );
    expect(recent).toHaveLength(1);
    expect(earlier).toHaveLength(2);
  });
});
