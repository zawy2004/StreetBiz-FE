import type { RegistrationStatus } from '@/core/api';

/**
 * BR-06 / HKD-03 (Nghị định 168/2025/NĐ-CP): one live household business per account. A file
 * stops holding the account only once it is rejected, withdrawn or terminated -- the same rule as
 * the backend's RegistrationStatuses.Live and the UX_BusinessRegistrations_OneLivePerVendor index.
 * Drafts count: a draft is resumed from its own page, not started again.
 */
export const ENDED_REGISTRATION_STATUSES: readonly RegistrationStatus[] = [
  'REJECTED',
  'WITHDRAWN',
  'TERMINATED',
];

export function isLiveRegistration(status: RegistrationStatus): boolean {
  return !ENDED_REGISTRATION_STATUSES.includes(status);
}

/** The account's live registration, if any (there is at most one). */
export function findLiveRegistration<T extends { registrationStatus: RegistrationStatus }>(
  registrations: readonly T[],
): T | undefined {
  return registrations.find((r) => isLiveRegistration(r.registrationStatus));
}

export const LIVE_REGISTRATION_NOTICE =
  'Mỗi cá nhân chỉ được đăng ký 01 hộ kinh doanh (Nghị định 168/2025/NĐ-CP). ' +
  'Tài khoản của bạn đã có một hồ sơ còn hiệu lực, nên không lập thêm hồ sơ mới. ' +
  'Muốn bán thêm điểm, hãy thêm địa điểm kinh doanh cho hộ đã có; muốn lập hồ sơ khác, hãy rút hồ sơ đang có trước.';
