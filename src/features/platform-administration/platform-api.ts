import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { refreshAccessToken } from '@/core/api/client';
import type { CreateTaxPolicyRequest, TaxPolicyVersionDto } from '@/core/api/tax-api';
import { getAccessToken } from '@/core/api/token-storage';
import { env, isLiveApi } from '@/core/config/env';
import { useAuthStore } from '@/store/auth-store';

export type PlatformAdminProfile = { userId: number; name: string };

export type FoodCategory = {
  categoryId: number;
  categoryName: string;
  itemCount: number;
  createdByName: string | null;
};

export type ReportedContent = {
  reportId: number;
  contentType: string;
  contentId: number;
  contentTitle: string;
  contentBody: string | null;
  contentStatus: string;
  contentExists: boolean;
  reporterName: string;
  reason: string;
  status: string;
  reviewedByName: string | null;
  createdAt: string;
  reviewedAt: string | null;
};

export type OrderComplaint = {
  complaintId: number;
  orderId: number;
  orderCode: string;
  orderStatus: string;
  customerName: string;
  storefrontName: string;
  complaintType: string;
  description: string;
  requestedRefundAmount: number | null;
  status: string;
  resolutionNotes: string | null;
  resolvedByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
  paymentAmount: number | null;
  paymentProvider: string | null;
  refundedAmount: number;
  latestRefundId: number | null;
  latestRefundStatus: string | null;
};

export type PlatformPage<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
};

type PlatformSession = {
  token: string;
  admin: PlatformAdminProfile | null;
  generation: number;
  connect: (token: string, admin: PlatformAdminProfile) => void;
  disconnect: () => void;
};

export const usePlatformSession = create<PlatformSession>()(
  persist(
    (set) => ({
      token: '',
      admin: null,
      generation: 0,
      connect: (token, admin) =>
        set((state) => ({ token, admin, generation: state.generation + 1 })),
      disconnect: () =>
        set((state) => ({ token: '', admin: null, generation: state.generation + 1 })),
    }),
    {
      name: 'streetbiz-platform-api',
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ token, admin, generation }) => ({ token, admin, generation }),
    },
  ),
);

/**
 * Signed in to the app as a platform administrator against the real backend: that session's own access
 * token is the admin token, so there is nothing to connect. The backend still re-checks the role in the
 * database on every call. Without it (the offline demo) the separate connect form is used.
 */
export const useSharedAdminSession = (): boolean =>
  useAuthStore(
    (state) => isLiveApi && state.user?.role_code === 'PLATFORM_ADMIN' && Boolean(getAccessToken()),
  );

const sharedAdminToken = (): string | null =>
  isLiveApi && useAuthStore.getState().user?.role_code === 'PLATFORM_ADMIN'
    ? getAccessToken()
    : null;

/** The token the next admin call carries: the app session's when there is one, else the connected one. */
const currentToken = (): string => sharedAdminToken() ?? usePlatformSession.getState().token;

export class PlatformApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The request itself, with the shared failure handling; callers decide how to read a success. */
async function platformFetch(
  path: string,
  init: RequestInit = {},
  token = currentToken(),
  retried = false,
): Promise<Response> {
  const base = env.apiBaseUrl.replace(/\/$/, '');
  if (!base) throw new PlatformApiError(0, 'Ứng dụng chưa được cấu hình địa chỉ máy chủ.');

  let response: Response;
  try {
    response = await fetch(base + path, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(15_000),
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new PlatformApiError(0, 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.');
  }

  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as {
      title?: string;
      detail?: string;
      errors?: Record<string, string[]>;
    };
    if (response.status === 401 && token && token === sharedAdminToken() && !retried) {
      // The app session's access token ran out: rotate it once and ask again.
      try {
        const next = await refreshAccessToken();
        return await platformFetch(path, init, next.accessToken, true);
      } catch (refreshFailure) {
        if (refreshFailure instanceof PlatformApiError) throw refreshFailure;
        throw new PlatformApiError(401, 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
    }
    if (response.status === 401 && token === usePlatformSession.getState().token) {
      usePlatformSession.getState().disconnect();
    }
    throw new PlatformApiError(
      response.status,
      Object.values(problem.errors ?? {})[0]?.[0] ??
        problem.detail ??
        problem.title ??
        (response.status === 401
          ? 'Phiên quản trị đã hết hạn.'
          : response.status === 403
            ? 'Tài khoản không có quyền quản trị nền tảng.'
            : 'Không thể xử lý yêu cầu.'),
    );
  }

  return response;
}

async function platformRequest<T>(
  path: string,
  init: RequestInit = {},
  token = currentToken(),
): Promise<T> {
  const response = await platformFetch(path, init, token);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export type PlatformFile = { blob: Blob; fileName: string; exportId: number | null };

/** A file answer (ADM-07): the bytes plus the name the server chose in Content-Disposition. */
async function platformFile(path: string, init: RequestInit = {}): Promise<PlatformFile> {
  const response = await platformFetch(path, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(60_000),
  });
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  const exportId = Number(response.headers.get('X-Export-Id'));
  return {
    blob: await response.blob(),
    fileName: encoded ? decodeURIComponent(encoded) : (plain ?? 'bao-cao'),
    exportId: Number.isFinite(exportId) && exportId > 0 ? exportId : null,
  };
}

type LoginResponse = {
  accessToken: string;
  user: { userId: number; fullName: string | null; roleCode: string };
};

export const platformApi = {
  login: async (phoneNumber: string, password: string) => {
    const result = await platformRequest<LoginResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ phoneNumber, password }) },
      '',
    );
    if (result.user.roleCode !== 'PLATFORM_ADMIN') {
      await platformRequest<unknown>('/auth/logout', { method: 'POST' }, result.accessToken).catch(
        () => undefined,
      );
      throw new PlatformApiError(403, 'Vui lòng đăng nhập bằng tài khoản quản trị nền tảng.');
    }
    const admin = {
      userId: result.user.userId,
      name: result.user.fullName || `Quản trị viên #${result.user.userId}`,
    };
    usePlatformSession.getState().connect(result.accessToken, admin);
    return admin;
  },
  logout: async () => {
    const token = usePlatformSession.getState().token;
    try {
      if (token) {
        await platformRequest<unknown>('/auth/logout', { method: 'POST' }, token);
      }
    } finally {
      usePlatformSession.getState().disconnect();
    }
  },
  me: (token?: string) => platformRequest<PlatformAdminProfile>('/platform/me', {}, token),
  taxPolicies: () => platformRequest<TaxPolicyVersionDto[]>('/platform/tax-policies'),
  createTaxPolicy: (request: CreateTaxPolicyRequest) =>
    platformRequest<TaxPolicyVersionDto>('/platform/tax-policies', {
      method: 'POST',
      body: JSON.stringify(request),
    }),
  categories: () => platformRequest<FoodCategory[]>('/platform/food-categories'),
  createCategory: (name: string) =>
    platformRequest<FoodCategory>('/platform/food-categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameCategory: (categoryId: number, name: string) =>
    platformRequest<FoodCategory>(`/platform/food-categories/${categoryId}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (categoryId: number) =>
    platformRequest<void>(`/platform/food-categories/${categoryId}`, { method: 'DELETE' }),
  reportedContent: (status?: string) =>
    platformRequest<PlatformPage<ReportedContent>>(
      `/platform/reported-content${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
  reportedContentDetail: (reportId: string | number) =>
    platformRequest<ReportedContent>(`/platform/reported-content/${encodeURIComponent(reportId)}`),
  decideReportedContent: (
    reportId: string | number,
    decision: 'dismiss' | 'hide',
    expectedStatus: string,
  ) =>
    platformRequest<ReportedContent>(
      `/platform/reported-content/${encodeURIComponent(reportId)}/${decision}`,
      { method: 'POST', body: JSON.stringify({ expectedStatus }) },
    ),
  /** Undoes a hide: the seller gets the content back (a store stays paused, a dish sold out). */
  restoreReportedContent: (reportId: string | number, expectedStatus: string) =>
    platformRequest<ReportedContent>(
      `/platform/reported-content/${encodeURIComponent(reportId)}/restore`,
      { method: 'POST', body: JSON.stringify({ expectedStatus }) },
    ),
  complaints: (status?: string) =>
    platformRequest<PlatformPage<OrderComplaint>>(
      `/platform/order-complaints${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
  complaintDetail: (complaintId: string | number) =>
    platformRequest<OrderComplaint>(
      `/platform/order-complaints/${encodeURIComponent(complaintId)}`,
    ),
  decideComplaint: (
    complaintId: string | number,
    request: {
      decision: 'RESOLVE' | 'REJECT';
      notes: string;
      expectedStatus: string;
      approvedRefundAmount?: number;
    },
  ) =>
    platformRequest<OrderComplaint>(
      `/platform/order-complaints/${encodeURIComponent(complaintId)}/decision`,
      { method: 'POST', body: JSON.stringify(request) },
    ),
  dashboard: (params: { from?: string; to?: string } = {}) =>
    platformRequest<PlatformDashboard>(`/platform/dashboard${query(params)}`),
  exportReport: (request: ExportRequest) =>
    platformFile('/platform/reports/export', { method: 'POST', body: JSON.stringify(request) }),
  exports: (page = 1) =>
    platformRequest<PlatformPage<PlatformExport>>(
      `/platform/reports/exports${query({ page, pageSize: 10 })}`,
    ),
  downloadExport: (exportId: number) =>
    platformFile(`/platform/reports/exports/${exportId}/download`),
  accounts: (params: AccountListParams = {}) =>
    platformRequest<PlatformPage<PlatformAccount>>(`/platform/accounts${query(params)}`),
  accountDetail: (userId: number) =>
    platformRequest<PlatformAccountDetail>(`/platform/accounts/${userId}`),
  suspendAccount: (userId: number, reason: string) =>
    platformRequest<PlatformAccountDetail>(`/platform/accounts/${userId}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason, expectedStatus: 'ACTIVE' }),
    }),
  reactivateAccount: (userId: number, note?: string) =>
    platformRequest<PlatformAccountDetail>(`/platform/accounts/${userId}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({ note: note || null, expectedStatus: 'SUSPENDED' }),
    }),
  officers: (params: OfficerListParams = {}) =>
    platformRequest<PlatformPage<PlatformOfficer>>(`/platform/officers${query(params)}`),
  /** The temporary password is in this answer only: show it once, never store it. */
  createOfficer: (request: CreateOfficerRequest) =>
    platformRequest<OfficerCredential>('/platform/officers', {
      method: 'POST',
      body: JSON.stringify(request),
    }),
  suspendOfficer: (userId: number, reason: string) =>
    platformRequest<PlatformOfficer>(`/platform/officers/${userId}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason, expectedStatus: 'ACTIVE' }),
    }),
  reactivateOfficer: (userId: number, note?: string) =>
    platformRequest<PlatformOfficer>(`/platform/officers/${userId}/reactivate`, {
      method: 'POST',
      body: JSON.stringify({ note: note || null, expectedStatus: 'SUSPENDED' }),
    }),
  /** `null` withdraws the authority to sign sanction decisions. */
  setSanctionAuthority: (userId: number, title: string | null) =>
    platformRequest<PlatformOfficer>(`/platform/officers/${userId}/sanction-authority`, {
      method: 'PUT',
      body: JSON.stringify({ title }),
    }),
  /** Bước 5: the officer's steps on a registration file (RECEPTION, SPECIALIST, APPROVER). */
  setOfficerFunctions: (userId: number, functions: OfficerFunction[]) =>
    platformRequest<PlatformOfficer>(`/platform/officers/${userId}/functions`, {
      method: 'PUT',
      body: JSON.stringify({ functions }),
    }),
  resetOfficerPassword: (userId: number) =>
    platformRequest<OfficerCredential>(`/platform/officers/${userId}/reset-password`, {
      method: 'POST',
    }),
  auditLogs: (params: AuditLogParams = {}) =>
    platformRequest<PlatformPage<AuditLogEntry>>(`/platform/audit-logs${query(params)}`),
  auditLogFacets: (includeSignIns = false) =>
    platformRequest<AuditLogFacets>(
      `/platform/audit-logs/facets${query({ includeSignIns: includeSignIns ? 'true' : undefined })}`,
    ),
  refunds: (params: RefundListParams = {}) =>
    platformRequest<PlatformPage<PlatformRefund>>(`/platform/refunds${query(params)}`),
  markRefunded: (refundId: number, reference: string) =>
    platformRequest<PlatformRefund>(`/platform/refunds/${refundId}/mark-refunded`, {
      method: 'POST',
      body: JSON.stringify({ reference, expectedStatus: 'PENDING' }),
    }),
};

export type PlatformOfficer = {
  userId: number;
  fullName: string | null;
  /** In full: the officer's work sign-in, provisioned by the administrator. */
  phoneNumber: string;
  wardUnitId: number | null;
  wardName: string | null;
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  sanctionAuthorityTitle: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  activeSessions: number;
  /** Empty or missing = legacy officer, who still holds all three steps. */
  functions?: OfficerFunction[];
};

export type OfficerFunction = 'RECEPTION' | 'SPECIALIST' | 'APPROVER';

export const OFFICER_FUNCTIONS: { code: OfficerFunction; label: string }[] = [
  { code: 'RECEPTION', label: 'Tiếp nhận hồ sơ' },
  { code: 'SPECIALIST', label: 'Chuyên viên thẩm định' },
  { code: 'APPROVER', label: 'Lãnh đạo phê duyệt' },
];

export type OfficerCredential = { officer: PlatformOfficer; temporaryPassword: string };

export type CreateOfficerRequest = {
  phoneNumber: string;
  fullName: string;
  wardUnitId: number;
  sanctionAuthorityTitle: string | null;
  functions?: OfficerFunction[];
};

export type OfficerListParams = {
  wardUnitId?: number;
  status?: 'ACTIVE' | 'SUSPENDED';
  search?: string;
  page?: number;
  pageSize?: number;
};

export type RefundStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export type PlatformRefund = {
  refundId: number;
  orderId: number;
  orderCode: string;
  customerName: string | null;
  storefrontName: string;
  amount: number;
  refundReason: 'ORDER_REJECTED' | 'ORDER_CANCELLED' | 'COMPLAINT_RESOLVED';
  complaintId: number | null;
  provider: string;
  status: RefundStatus;
  reference: string | null;
  requestedAt: string;
  completedAt: string | null;
  /** payOS: paid into the household's own account, so the household refunds it and the admin only follows. */
  refundedByHousehold: boolean;
  /** payOS, still owed: the household's deadline (a customer's "not received" restarts it). */
  dueAt: string | null;
  overdue: boolean;
  customerConfirmedAt: string | null;
  disputedAt: string | null;
  disputeNote: string | null;
};

export type AuditLogEntry = {
  auditId: number;
  createdAt: string;
  actorUserId: number;
  actorName: string | null;
  actorMaskedPhone: string;
  actorRole: 'CUSTOMER' | 'VENDOR' | 'WARD_AUTHORITY' | 'PLATFORM_ADMIN';
  actorWardName: string | null;
  action: string;
  entityType: string;
  entityId: number;
  /** The JSON the module wrote, trimmed by the server when very long. */
  details: string | null;
};

export type AuditFacet = { value: string; count: number };
export type AuditLogFacets = { actions: AuditFacet[]; entityTypes: AuditFacet[] };

export type AuditLogParams = {
  actorUserId?: number;
  actorRole?: AuditLogEntry['actorRole'];
  actor?: string;
  action?: string;
  entityType?: string;
  entityId?: number;
  /** yyyy-mm-dd, Vietnam days. */
  from?: string;
  to?: string;
  includeSignIns?: 'true';
  page?: number;
  pageSize?: number;
};

export type RefundListParams = { status?: RefundStatus; page?: number; pageSize?: number };

export type PlatformAccount = {
  userId: number;
  fullName: string | null;
  /** The server hides the middle digits ("090****567"); never a full number. */
  maskedPhone: string;
  roleCode: 'CUSTOMER' | 'VENDOR';
  accountStatus: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  createdAt: string;
  lastLoginAt: string | null;
  activeSessions: number;
  storefrontCount: number;
};

export type PlatformAccountEvent = {
  action: 'ADM_ACCOUNT_SUSPEND' | 'ADM_ACCOUNT_REACTIVATE';
  actorName: string;
  reason: string | null;
  createdAt: string;
};

export type PlatformAccountDetail = {
  account: PlatformAccount;
  history: PlatformAccountEvent[];
};

/** A figure with the previous period beside it; `changePercent` is null when that period was zero. */
export type DashboardMetric = { value: number; previous: number; changePercent: number | null };

export type PlatformDashboard = {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  users: {
    newUsers: DashboardMetric;
    total: number;
    customers: number;
    vendors: number;
    wardAuthorities: number;
    platformAdmins: number;
    suspended: number;
  };
  marketplace: {
    vendorAccounts: number;
    storefrontsOpen: number;
    storefrontsPaused: number;
    storefrontsClosed: number;
    storefrontsHidden: number;
  };
  orders: {
    placed: DashboardMetric;
    completed: DashboardMetric;
    gmv: DashboardMetric;
    /** Cancelled + rejected as a percentage of orders placed. */
    cancelRejectRate: DashboardMetric;
    byStatus: { status: string; count: number }[];
  };
  moderation: {
    pendingReports: number;
    reportsFiled: DashboardMetric;
    averageReviewHours: number | null;
    openComplaints: number;
    pendingRefunds: number;
    pendingRefundAmount: number;
  };
  ordersByDay: { day: string; ordersPlaced: number; ordersCompleted: number; gmv: number }[];
  topStorefronts: {
    storefrontId: number;
    storefrontName: string;
    completedOrders: number;
    revenue: number;
  }[];
};

export type ReportType = 'OPERATIONS_SUMMARY' | 'ORDERS' | 'MODERATION' | 'ACCOUNTS';
export type ReportFormat = 'xlsx' | 'csv';

export type ExportRequest = {
  reportType: ReportType;
  from: string;
  to: string;
  format: ReportFormat;
};

export type PlatformExport = {
  exportId: number;
  reportType: ReportType;
  from: string | null;
  to: string | null;
  format: ReportFormat;
  status: 'PENDING' | 'READY' | 'FAILED';
  failureReason: string | null;
  fileName: string | null;
  requestedAt: string;
  completedAt: string | null;
};

export type AccountListParams = {
  role?: 'CUSTOMER' | 'VENDOR';
  status?: 'ACTIVE' | 'SUSPENDED';
  q?: string;
  page?: number;
  pageSize?: number;
};

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};
