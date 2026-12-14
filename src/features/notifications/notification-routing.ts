import type { IconName } from '@/components/common/Icon';
import type { RoleCode } from '@/core/types/role';

import type { NotificationItem } from './notifications-api';

/*
 * Who receives what (from the StreetBiz-BE writers of the Notifications table).
 *
 * VENDOR
 *   ORDER                     ORDER / OrderArrival           new paid order, buyer cancelled, buyer arrived
 *   FEE                       FeeScheduleItem                due soon, overdue, paid, adjusted, waived
 *                             RentalContract                 fees closed at contract end, deposit refunded, ward reminder
 *                             PaymentTransaction             duplicate payment refunded
 *   PENALTY, PENALTY_OVERDUE  Penalty                        paid, waived, still unpaid
 *   PENALTY_SANCTION_ISSUED   Violation                      sanction decision issued
 *   ENROLLMENT_STATUS_UPDATE  BusinessRegistration           registration reviewed
 *   PERMIT_ISSUED             RentalContract                 application approved, permit issued
 *   PERMIT_APPLICATION_REJECTED RentalApplication            application rejected
 *   PERMIT_STATUS_SUSPENDED   DigitalPermit                  permit suspended or revoked
 *   PERMIT_REINSTATED         DigitalPermit                  suspension lifted
 *   PERMIT_EXPIRING           RentalContract                 permit ends in 30 / 7 days: time to renew
 *   CONTRACT_EXPIRED          RentalContract                 term over, slot open to others again
 *   RENEWAL_APPROVED/REJECTED RenewalRequest                 renewal reviewed
 *   WARD_REVIEW               proposals / conflicts / transfers   ward decided a slot case
 *   SLOT_TRANSFER_REQUEST     transfers                      another household offers them a slot
 *   SLOT_TRANSFER_ANSWERED    transfers                      the other household accepted or declined
 *   SLOT_RELEASED / _BLOCKED  AddressChange                  the old slot of an address change
 *   VIOLATION_RECORDED        Violation                      a record was made, no decision yet
 *   ORDER_COMPLAINT_NEW       ORDER                          a buyer complained about an order
 *   PAYMENT_ACCOUNT           PayeeAccount                   payOS refused the keys: reconnect
 *   SANCTION_COMPLAINT        SanctionComplaint              the ward received, decided or closed a complaint
 *   PENALTY_REFUND            PenaltyRefund                  a fine to be refunded: give an account, confirm receipt
 *   PERMIT_REVOCATION         PermitRevocation               notice of revocation, decision, deposit/rent settlement
 *   SLOT_PRICE_CHANGED        SidewalkSlot                   price of a slot the vendor applied for
 *   ZONE_*_CHANGED            PricingZone                    price, fees or hours of the vendor's zone
 *   FOOD_SAFETY               food-safety                    food-safety application reviewed
 *   CONTENT_MODERATION        ReportedContent                the vendor's menu item or storefront was hidden
 *   VENDOR_REPORT_AGAINST_YOU VendorReport                   a buyer reported the stall (no reporter identity)
 *   VENDOR_REPORT_RESOLVED    VendorReport                   the ward closed a report about the stall
 *   TAX                       TAX_THRESHOLD                  revenue near, over or forecast to cross the threshold
 *                             TAX_DEADLINE                   a revenue notice or quarterly return coming due / overdue
 *                             TAX_REVENUE_DAY (yyyymmdd)     evening reminder: no direct sale recorded that day
 *                             TAX_ANNOUNCEMENT               the ward's message about tax
 * CUSTOMER
 *   ORDER                     ORDER / OrderArrivalAck        payment, accepted, ready, completed, cancelled
 *   ORDER_COMPLAINT           Complaint                      complaint resolved
 *   CONTENT_MODERATION        ReportedContent                the customer's report closed, or their review hidden
 *   VENDOR_REPORT_RESOLVED    VendorReport                   the ward closed the customer's report
 * WARD_AUTHORITY
 *   WARD_REVIEW               BusinessRegistration / RentalApplication / RenewalRequest /
 *                             proposals / transfers / conflicts / food-safety   a file waits for review
 *   VIOLATION_RECORDED        Violation                      a record waits for the sanction decision
 *   VENDOR_REPORT_NEW         VendorReport                   a citizen report waits in the ward
 *   PENALTY                   Penalty                        a Treasury receipt waits to be checked
 *   SLOT_RETURNED             RentalContract                 a household gave a slot back
 *   PAYMENT_ACCOUNT           PayeeAccount                   the ward's payOS keys were refused
 *   SANCTION_COMPLAINT        SanctionComplaint              a complaint filed or withdrawn
 *   PENALTY_REFUND            PenaltyRefund                  the household gave an account or disputed a refund
 *   PERMIT_REVOCATION         PermitRevocation               an explanation arrived, a deadline passed
 * PLATFORM_ADMIN
 *   CONTENT_REPORT_NEW        ReportedContent                reported content waits for a moderator
 *   ORDER_COMPLAINT_NEW       Complaint                      a complaint or refund request waits
 * EVERY ROLE
 *   SECURITY_ALERT            UserAccount                    sign-in from a new device, password changed
 *   ACCOUNT_STATUS            UserAccount                    the account was suspended or reopened
 *
 * The demo seed names entities in capitals (REGISTRATION, CONTRACT, PENALTY);
 * the workflows write BusinessRegistration, RentalContract, Penalty. Both are read.
 */

const ENTITY_ALIASES: Record<string, string> = {
  REGISTRATION: 'BusinessRegistration',
  CONTRACT: 'RentalContract',
  PENALTY: 'Penalty',
  VIOLATION: 'Violation',
};

function entityOf(item: NotificationItem): string | null {
  const raw = item.entityType;
  if (!raw) return null;
  return ENTITY_ALIASES[raw] ?? raw;
}

/** Where a notification leads for the signed-in role, or null when it has nowhere to open. */
export function notificationTarget(
  item: NotificationItem,
  role: RoleCode | undefined,
): string | null {
  const id = item.entityId;
  const entity = entityOf(item);

  if (item.type === 'SECURITY_ALERT') return '/account/sessions';
  if (item.type === 'ACCOUNT_STATUS') return '/account';

  if (role === 'WARD_AUTHORITY') return wardTarget(item.type, entity, id);

  if (role === 'PLATFORM_ADMIN') {
    if (entity === 'ReportedContent' && id) return `/platform/moderation/content/${id}`;
    if (entity === 'Complaint' && id) return `/platform/moderation/complaints/${id}`;
    return null;
  }

  if (role === 'CUSTOMER') {
    if (entity === 'VendorReport' || item.type === 'VENDOR_REPORT_RESOLVED') {
      return id ? `/customer/reports?report=${id}` : '/customer/reports';
    }
    if ((entity === 'ORDER' || entity === 'OrderArrivalAck') && id) return `/customer/orders/${id}`;
    if (item.type === 'ORDER_COMPLAINT' || item.type === 'ORDER') return '/customer/orders';
    return null;
  }

  if (role !== 'VENDOR') return null;

  switch (entity) {
    case 'ORDER':
    case 'OrderArrival':
      return id ? `/vendor/orders/${id}` : '/vendor/orders';
    case 'FeeScheduleItem':
      return '/vendor/finance';
    case 'RentalContract':
      // A fee notice about a contract opens its schedule; a permit notice opens the contract.
      if (!id) return '/vendor/slots/contracts';
      return /^(PERMIT|CONTRACT)_/.test(item.type)
        ? `/vendor/slots/contracts/${id}`
        : `/vendor/finance/contracts/${id}`;
    case 'PaymentTransaction':
      return '/vendor/finance/payments';
    case 'Penalty':
    case 'Violation':
      return '/vendor/finance/violations';
    case 'BusinessRegistration':
      return id ? `/vendor/registrations/${id}` : '/vendor/registrations';
    case 'RentalApplication':
      return id ? `/vendor/slots/rental-applications/${id}` : '/vendor/slots/rental-applications';
    case 'RenewalRequest':
    case 'DigitalPermit':
      // Both ids belong to the contract's children; the contract list is where they show.
      return '/vendor/slots/contracts';
    case 'proposals':
    case 'SidewalkSlot':
      return id ? `/vendor/slots/${id}` : '/vendor/slots';
    case 'conflicts':
      return '/vendor/registrations';
    case 'transfers':
      return item.type === 'SLOT_TRANSFER_REQUEST' && id
        ? `/vendor/slots/transfers/${id}/accept`
        : '/vendor/slots/transfers';
    case 'AddressChange':
      return '/vendor/slots/mine';
    case 'PayeeAccount':
      return '/vendor/finance/payout-account';
    case 'PricingZone':
      return '/vendor/slots/mine';
    case 'food-safety':
      return '/vendor/store/food-safety';
    case 'ReportedContent':
      return '/vendor/store/menu';
    case 'VendorReport':
      // The reporter is never named to the vendor: the notice leads to the stall's own price
      // board and history, where a wrong price is fixed and the board reprinted.
      return '/vendor/store/menu';
    case 'SanctionComplaint':
      return id ? `/vendor/finance/complaints/${id}` : '/vendor/finance/complaints';
    case 'PenaltyRefund':
      // Refunds are listed above the complaints, where the account form and receipt live.
      return '/vendor/finance/complaints';
    case 'PermitRevocation':
      return '/vendor/slots/revocations';
    case 'TAX_REVENUE_DAY': {
      // The id spells the day the reminder was about (20261204): open the add sheet on that day,
      // which is still right when the reminder is opened the next morning.
      const digits = id === null || id === undefined ? '' : String(id);
      return /^\d{8}$/.test(digits)
        ? `/vendor/tax/ledger?add=${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
        : '/vendor/tax/ledger';
    }
    case 'TAX_DEADLINE':
      return '/vendor/tax/filings';
    case 'TAX_THRESHOLD':
    case 'TAX_ANNOUNCEMENT':
      return '/vendor/tax';
    default:
      if (item.type === 'ORDER') return '/vendor/orders';
      if (item.type.startsWith('FEE')) return '/vendor/finance';
      if (item.type.startsWith('VENDOR_REPORT')) return '/vendor/store/menu';
      if (item.type === 'TAX') return '/vendor/tax';
      return null;
  }
}

function wardTarget(type: string, entity: string | null, id: number | null): string | null {
  switch (entity) {
    case 'BusinessRegistration':
      return id ? `/ward/inbox/registrations/${id}` : '/ward/inbox';
    case 'RentalApplication':
      return id ? `/ward/inbox/rental-applications/${id}` : '/ward/inbox';
    case 'RenewalRequest':
      return id ? `/ward/inbox/renewals/${id}` : '/ward/inbox';
    case 'proposals':
    case 'transfers':
    case 'conflicts':
      return id ? `/ward/inbox/reviews/${entity}/${id}` : '/ward/inbox/reviews';
    case 'food-safety':
      return id ? `/ward/inbox/food-safety/${id}` : '/ward/inbox/food-safety';
    case 'VendorReport':
      return id ? `/ward/inbox/vendor-reports/${id}` : '/ward/inbox/vendor-reports';
    case 'Violation':
      return id ? `/ward/patrol/violations/${id}` : null;
    case 'Penalty':
      // The receipts to check are the first panel of the collection screen.
      return '/ward/finance';
    case 'RentalContract':
      return id ? `/ward/finance/${id}` : '/ward/finance';
    case 'PayeeAccount':
      return '/ward/finance/payout-account';
    case 'SanctionComplaint':
      return id ? `/ward/complaints/${id}` : '/ward/complaints';
    case 'PenaltyRefund':
      return '/ward/penalty-refunds';
    case 'PermitRevocation':
      return id ? `/ward/revocations/${id}` : '/ward/revocations';
    default:
      if (type === 'VENDOR_REPORT_NEW') return '/ward/inbox/vendor-reports';
      return type === 'WARD_REVIEW' ? '/ward/inbox' : null;
  }
}

/** What a notice is about, for the filter of the panel. Every type belongs to exactly one group. */
export type NotificationGroup = 'files' | 'violations' | 'orders' | 'money' | 'other';

export const NOTIFICATION_GROUPS: { key: NotificationGroup; label: string }[] = [
  { key: 'files', label: 'Hồ sơ & ô thuê' },
  { key: 'violations', label: 'Vi phạm & phản ánh' },
  { key: 'orders', label: 'Đơn hàng' },
  { key: 'money', label: 'Phí & thuế' },
  { key: 'other', label: 'Khác' },
];

export function notificationGroup(type: string): NotificationGroup {
  if (type.startsWith('ORDER')) return 'orders';
  if (/^(VIOLATION|PENALTY|VENDOR_REPORT|CONTENT|SANCTION_COMPLAINT)/.test(type)) return 'violations';
  if (/^(FEE|INVOICE|TAX|PAYMENT|SLOT_PRICE|ZONE_PRICE|ZONE_FEES)/.test(type)) return 'money';
  if (/^(ENROLLMENT|PERMIT|CONTRACT|RENEWAL|WARD_REVIEW|SLOT|ZONE|FOOD_SAFETY)/.test(type)) {
    return 'files';
  }
  return 'other';
}

export type NotificationTone = 'primary' | 'success' | 'warning' | 'error' | 'neutral';

/** The icon badge on a notification, chosen from its type. */
export function notificationVisual(item: NotificationItem): {
  icon: IconName;
  tone: NotificationTone;
} {
  switch (item.type) {
    case 'ORDER':
      return { icon: 'cart-outline', tone: 'primary' };
    case 'ORDER_COMPLAINT':
    case 'ORDER_COMPLAINT_NEW':
      return { icon: 'chat-alert-outline', tone: 'primary' };
    case 'FEE':
    case 'FEE_DUE':
    case 'INVOICE':
      return { icon: 'receipt-text-outline', tone: 'warning' };
    case 'PENALTY':
      return { icon: 'cash-multiple', tone: 'warning' };
    case 'PENALTY_OVERDUE':
    case 'PENALTY_SANCTION_ISSUED':
    case 'VIOLATION_RECORDED':
      return { icon: 'alert-octagon-outline', tone: 'error' };
    case 'PERMIT_ISSUED':
    case 'PERMIT_REINSTATED':
    case 'RENEWAL_APPROVED':
      return { icon: 'shield-check-outline', tone: 'success' };
    case 'PERMIT_STATUS_SUSPENDED':
      return { icon: 'shield-alert-outline', tone: 'error' };
    case 'PERMIT_APPLICATION_REJECTED':
    case 'RENEWAL_REJECTED':
      return { icon: 'close-circle-outline', tone: 'error' };
    case 'ENROLLMENT_STATUS_UPDATE':
      return { icon: 'file-document-outline', tone: 'primary' };
    case 'WARD_REVIEW':
      return /^(proposals|conflicts|transfers)$/.test(item.entityType ?? '')
        ? { icon: 'map-marker-outline', tone: 'primary' }
        : { icon: 'file-document-outline', tone: 'primary' };
    case 'SLOT_TRANSFER_REQUEST':
    case 'SLOT_TRANSFER_ANSWERED':
      return { icon: 'swap-horizontal', tone: 'primary' };
    case 'SLOT_RETURNED':
    case 'SLOT_RELEASED':
      return { icon: 'map-marker-outline', tone: 'neutral' };
    case 'SLOT_RELEASE_BLOCKED':
      return { icon: 'map-marker-outline', tone: 'warning' };
    case 'PAYMENT_ACCOUNT':
      return { icon: 'cash-multiple', tone: 'error' };
    case 'SLOT_PRICE_CHANGED':
    case 'ZONE_PRICE_CHANGED':
    case 'ZONE_FEES_CHANGED':
      return { icon: 'tag-outline', tone: 'warning' };
    case 'PERMIT_EXPIRING':
      return { icon: 'clock-outline', tone: 'warning' };
    case 'CONTRACT_EXPIRED':
    case 'ZONE_HOURS_CHANGED':
      return { icon: 'clock-outline', tone: 'neutral' };
    case 'FOOD_SAFETY':
      return { icon: 'silverware-fork-knife', tone: 'primary' };
    case 'CONTENT_MODERATION':
      return { icon: 'flag-outline', tone: 'neutral' };
    case 'CONTENT_REPORT_NEW':
    case 'VENDOR_REPORT_NEW':
      return { icon: 'flag-outline', tone: 'warning' };
    case 'VENDOR_REPORT_AGAINST_YOU':
      return { icon: 'chat-alert-outline', tone: 'warning' };
    case 'VENDOR_REPORT_RESOLVED':
      return { icon: 'check-circle-outline', tone: 'success' };
    case 'SECURITY_ALERT':
    case 'ACCOUNT_STATUS':
      return { icon: 'lock-outline', tone: 'error' };
    case 'TAX':
      return { icon: 'calculator', tone: 'warning' };
    default:
      return { icon: 'bell-outline', tone: 'neutral' };
  }
}

/** "Mới" for the last 24 hours, "Trước đó" for the rest, like a social feed. */
export function splitByRecency<T extends { sentAt: string }>(
  items: T[],
  now: Date = new Date(),
): { recent: T[]; earlier: T[] } {
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  const recent: T[] = [];
  const earlier: T[] = [];
  for (const item of items) {
    const at = new Date(item.sentAt).getTime();
    (Number.isFinite(at) && at >= cutoff ? recent : earlier).push(item);
  }
  return { recent, earlier };
}
