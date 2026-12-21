import { apiGet, apiGetBlob, apiPost } from './client';

/** Bước 9: the procedures after the certificate (Mẫu số 2–6, Thông tư 68/2025). */
export type ChangeKind =
  'CHANGE' | 'SUSPEND' | 'RESUME' | 'TERMINATE' | 'WITHDRAW_PROCEDURE' | 'REISSUE';

export type ChangeStatus =
  | 'SUBMITTED'
  | 'RECEIVED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'RECORDED'
  | 'REJECTED'
  | 'WITHDRAWN';

export const OPEN_CHANGE_STATUSES: ChangeStatus[] = ['SUBMITTED', 'RECEIVED', 'PENDING_APPROVAL'];

export type ApiFieldChange = {
  field: string;
  label: string;
  oldValue: string | null;
  newValue: string | null;
};

export type ApiChangeStep = {
  step: string;
  outcome: string;
  officerName: string;
  opinion: string | null;
  createdAt: string;
};

export type ApiChangeRequest = {
  id: number;
  registrationId: number;
  registrationName: string;
  kind: ChangeKind;
  kindLabel: string;
  form: string;
  status: ChangeStatus;
  statusLabel: string;
  wardUnitId: number;
  receiptNumber: string | null;
  dueDate: string | null;
  createdAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
  changes: ApiFieldChange[];
  fromDate: string | null;
  toDate: string | null;
  reason: string | null;
  /** Ward side: what the caller's functions allow now (receive, opinion, decide). */
  allowedActions: string[];
  timeline: ApiChangeStep[];
};

export type ApiRegistrationVersion = {
  id: number;
  version: number;
  changeRequestId: number | null;
  /** The registration as it stood before the change (JSON). */
  snapshot: string;
  createdAt: string;
};

/** Mẫu số 2: only the fields given are changed. */
export type ChangeInput = {
  name?: string;
  address?: string;
  wardUnitId?: number;
  businessLine?: string;
  businessLineCode?: string;
  capitalAmount?: number;
  ownerName?: string;
  ownerIdNumber?: string;
  authorizationEvidenceId?: number;
};

export type FileChangeBody = {
  kind: ChangeKind;
  change?: ChangeInput;
  fromDate?: string;
  toDate?: string;
  reason?: string;
  targetChangeRequestId?: number;
};

export const registrationChangeApi = {
  list: (registrationId: number) =>
    apiGet<ApiChangeRequest[]>(`/vendor/registrations/${registrationId}/change-requests`),
  file: (registrationId: number, body: FileChangeBody) =>
    apiPost<ApiChangeRequest>(`/vendor/registrations/${registrationId}/change-requests`, body),
  downloadForm: (registrationId: number, requestId: number): Promise<Blob> =>
    apiGetBlob(`/vendor/registrations/${registrationId}/change-requests/${requestId}/form`),
  history: (registrationId: number) =>
    apiGet<ApiRegistrationVersion[]>(`/vendor/registrations/${registrationId}/history`),
};

export const wardChangeRequestApi = {
  list: (open = true) => apiGet<ApiChangeRequest[]>(`/ward/change-requests?open=${open}`),
  get: (id: number) => apiGet<ApiChangeRequest>(`/ward/change-requests/${id}`),
  receive: (id: number, complete: boolean, reason?: string) =>
    apiPost<ApiChangeRequest>(`/ward/change-requests/${id}/receive`, { complete, reason }),
  opinion: (id: number, opinion: 'APPROVE' | 'REJECT', reason: string) =>
    apiPost<ApiChangeRequest>(`/ward/change-requests/${id}/opinion`, { opinion, reason }),
  decide: (id: number, decision: 'APPROVE' | 'REJECT', reason: string) =>
    apiPost<ApiChangeRequest>(`/ward/change-requests/${id}/decide`, { decision, reason }),
  downloadForm: (id: number): Promise<Blob> => apiGetBlob(`/ward/change-requests/${id}/form`),
  history: (registrationId: number) =>
    apiGet<ApiRegistrationVersion[]>(`/ward/registrations/${registrationId}/history`),
};
