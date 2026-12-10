import { apiDelete, apiGet, apiPost } from './client';

/** Bước 10: the purposes a person consents to (ConsentRecords). */
export type ConsentPurpose =
  'REGISTRATION_PROCESSING' | 'ID_IMAGE_STORAGE' | 'ETHNICITY' | 'SELFIE';

export type ApiConsent = {
  purpose: ConsentPurpose;
  label: string;
  granted: boolean;
  version: string | null;
  grantedAt: string | null;
  withdrawnAt: string | null;
};

export type PostAuditStatus = 'PENDING' | 'PASSED' | 'NEEDS_ADJUSTMENT' | 'VIOLATION';

export type ApiPostAudit = {
  registrationId: number;
  name: string;
  householdBusinessCode: string | null;
  approvedAt: string | null;
  status: PostAuditStatus;
  statusLabel: string;
  selectedAt: string | null;
  recordedAt: string | null;
  note: string | null;
};

export type KpiCount = { key: string; label: string; count: number };

export type ApiWardKpi = {
  from: string;
  to: string;
  byStatus: KpiCount[];
  decided: number;
  decidedOnTime: number;
  onTimeRate: number | null;
  averageProcessingDays: number | null;
  received: number;
  supplementsByCode: KpiCount[];
  supplementRate: number | null;
  postAudited: number;
  postAuditPassed: number;
  postAuditPassRate: number | null;
};

export const consentApi = {
  list: () => apiGet<ApiConsent[]>('/me/consents'),
  grant: (purpose: ConsentPurpose) => apiPost<ApiConsent[]>(`/me/consents/${purpose}`),
  /** ETHNICITY clears the stored value; SELFIE deletes the portrait. */
  withdraw: (purpose: ConsentPurpose) => apiDelete<ApiConsent[]>(`/me/consents/${purpose}`),
};

export const wardPersonalDataApi = {
  /** The full identification number, for the officer handling the file; the purpose is logged. */
  revealIdNumber: (registrationId: number, purpose: string) =>
    apiPost<{ registrationId: number; idNumber: string }>(
      `/ward/registrations/${registrationId}/personal-data/id-number`,
      { purpose },
    ),
  evidenceLink: (registrationId: number, evidenceId: number, purpose: string) =>
    apiPost<{ url: string; expiresAt: string }>(
      `/ward/registrations/${registrationId}/evidence/${evidenceId}/link`,
      { purpose },
    ),
};

export const wardQualityApi = {
  postAudits: (open = true) => apiGet<ApiPostAudit[]>(`/ward/post-audits?open=${open}`),
  recordPostAudit: (
    registrationId: number,
    result: Exclude<PostAuditStatus, 'PENDING'>,
    note: string,
  ) => apiPost<ApiPostAudit>(`/ward/post-audits/${registrationId}`, { result, note: note || null }),
  kpi: (from?: string, to?: string) => {
    const q = new URLSearchParams();
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    return apiGet<ApiWardKpi>(`/ward/kpi${q.size ? `?${q}` : ''}`);
  },
};
