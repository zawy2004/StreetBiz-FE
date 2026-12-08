/**
 * Vietnamese names for the audit action codes the backend writes. Codes are open-ended (some are
 * built from a decision, e.g. `PERMIT_SUSPENDED`), so an unknown one falls back to its module
 * name and the raw code is always shown beside it for anyone checking the database.
 */
const ACTIONS: Record<string, string> = {
  // Platform administrator
  ADM_ACCOUNT_SUSPEND: 'Khoá tài khoản',
  ADM_ACCOUNT_REACTIVATE: 'Mở khoá tài khoản',
  ADM_OFFICER_CREATE: 'Tạo tài khoản cán bộ',
  ADM_OFFICER_SUSPEND: 'Khoá tài khoản cán bộ',
  ADM_OFFICER_REACTIVATE: 'Mở khoá tài khoản cán bộ',
  ADM_OFFICER_SANCTION_AUTHORITY: 'Đổi thẩm quyền ký quyết định',
  ADM_OFFICER_PASSWORD_RESET: 'Cấp lại mật khẩu cán bộ',
  ADM_REFUND_MARKED: 'Ghi nhận đã hoàn tiền',
  ADM_REPORT_EXPORT: 'Xuất báo cáo',
  ADM_CATEGORY_CREATE: 'Thêm danh mục món',
  ADM_CATEGORY_RENAME: 'Đổi tên danh mục món',
  ADM_CATEGORY_DELETE: 'Xoá danh mục món',
  ADM_CONTENT_HIDE: 'Ẩn nội dung bị báo cáo',
  ADM_CONTENT_DISMISS: 'Bỏ qua báo cáo nội dung',
  ADM_CONTENT_RESTORE: 'Khôi phục nội dung',
  ADM_COMPLAINT_RESOLVE: 'Giải quyết khiếu nại đơn',
  ADM_COMPLAINT_REJECT: 'Từ chối khiếu nại đơn',
  TAX_POLICY_PUBLISHED: 'Ban hành chính sách thuế',
  // Sign-in and security
  LOGIN_SUCCESS: 'Đăng nhập',
  LOGIN_FAILED: 'Đăng nhập sai mật khẩu',
  ACCOUNT_LOCKED: 'Tạm khoá do nhập sai nhiều lần',
  PASSWORD_CHANGED: 'Đổi mật khẩu',
  PASSWORD_RESET: 'Đặt lại mật khẩu',
  SESSION_REVOKED: 'Đăng xuất một thiết bị',
  OTHER_SESSIONS_REVOKED: 'Đăng xuất các thiết bị khác',
  // Registration and permits
  ENROLLMENT_UNDER_REVIEW: 'Tiếp nhận hồ sơ đăng ký',
  ENROLLMENT_IDENTITY_VERIFIED: 'Xác minh danh tính',
  ENROLLMENT_APPROVED: 'Duyệt hồ sơ đăng ký',
  ENROLLMENT_REJECTED: 'Từ chối hồ sơ đăng ký',
  PERMIT_GRANTED: 'Cấp giấy phép',
  PERMIT_REJECTED: 'Từ chối cấp giấy phép',
  PERMIT_SUSPENDED: 'Đình chỉ giấy phép',
  PERMIT_REVOKED: 'Thu hồi giấy phép',
  PERMIT_REINSTATED: 'Khôi phục giấy phép',
  RENEWAL_APPROVED: 'Duyệt gia hạn',
  RENEWAL_REJECTED: 'Từ chối gia hạn',
  CONTRACT_EXPIRED: 'Hợp đồng thuê hết hạn',
  WARD_EXTEND_GRACE: 'Gia hạn thời gian ân hạn',
  SIDE10_RELEASE: 'Trả ô liền kề',
  // Violations and penalties
  VIOLATION_RECORDED: 'Lập biên bản vi phạm',
  VIOLATION_DELIVERED: 'Giao biên bản vi phạm',
  VIOLATION_DELIVERY_REFUSED: 'Hộ kinh doanh từ chối nhận biên bản',
  VIOLATION_EXPLANATION_RECEIVED: 'Nhận giải trình vi phạm',
  VIOLATION_EXHIBIT_HELD: 'Tạm giữ tang vật vi phạm',
  VIOLATION_EXHIBIT_RETURNED: 'Trả lại tang vật tạm giữ',
  SANCTION_DECISION_ISSUED: 'Ban hành quyết định xử phạt',
  PENALTY_WAIVED: 'Miễn tiền phạt',
  PENALTY_REDUCED: 'Giảm tiền phạt',
  TREASURY_STATEMENT_IMPORTED: 'Nhập sao kê Kho bạc',
  WARD_TREASURY_ACCOUNT_SET: 'Đặt tài khoản Kho bạc của phường',
  PENALTY_ANNULLED_AFTER_PAYMENT: 'Huỷ quyết định phạt đã nộp',
  PENALTY_RECEIPT_ACCEPTED: 'Chấp nhận biên lai nộp phạt',
  PENALTY_RECEIPT_REJECTED: 'Từ chối biên lai nộp phạt',
  PENALTY_RATE_SET: 'Đặt mức phạt',
  PENALTY_RATE_REVISED: 'Sửa mức phạt',
  PENALTY_RATE_CANCELLED: 'Huỷ mức phạt',
  // Fees and finance
  FEE_SCHEDULE_GENERATED: 'Lập lịch thu phí',
  FEE_ITEM_ADJUSTED: 'Điều chỉnh khoản phí',
  FEE_ITEM_WAIVED: 'Miễn khoản phí',
  FEE_DEBT_REMINDER_SENT: 'Nhắc nợ phí',
  OFFLINE_PAYMENT_RECORDED: 'Ghi nhận thu tiền mặt',
  DEPOSIT_REFUNDED: 'Hoàn tiền cọc',
  FINANCE_PAYMENT_REFUNDED: 'Hoàn tiền thanh toán',
  FINANCE_PAYMENT_REFUND_REQUIRED: 'Cần hoàn tiền thanh toán',
  PAYEE_ACCOUNT_CONNECTED: 'Kết nối tài khoản nhận tiền',
  PAYEE_ACCOUNT_RECONNECTED: 'Kết nối lại tài khoản nhận tiền',
  PAYEE_ACCOUNT_DISCONNECTED: 'Ngắt tài khoản nhận tiền',
  WARD_PAYOUT_CHANGE_PROPOSED: 'Đề nghị đổi tài khoản nhận tiền',
  WARD_PAYOUT_CHANGE_APPROVED: 'Duyệt đổi tài khoản nhận tiền',
  WARD_PAYOUT_CHANGE_REJECTED: 'Từ chối đổi tài khoản nhận tiền',
  // Slots and zones
  SLOT_CREATED: 'Tạo ô kinh doanh',
  SLOT_BATCH_CREATED: 'Tạo loạt ô kinh doanh',
  SLOT_UPDATED: 'Sửa ô kinh doanh',
  SLOT_DELETED: 'Xoá ô kinh doanh',
  SLOT_PRICE_SET: 'Đặt giá ô',
  SLOT_STATUS_CHANGED: 'Đổi trạng thái ô',
  ZONE_CREATED: 'Tạo khu vực giá',
  ZONE_UPDATED: 'Sửa khu vực giá',
  ZONE_DELETED: 'Xoá khu vực giá',
  ZONE_PLANNED_SLOTS_SET: 'Đặt số ô quy hoạch',
  ZONE_STREET_AXIS_SET: 'Đặt trục đường của khu vực',
  STREET_FEATURE_CREATED: 'Thêm đối tượng trên vỉa hè',
  STREET_FEATURE_UPDATED: 'Sửa đối tượng trên vỉa hè',
  STREET_FEATURE_DELETED: 'Xoá đối tượng trên vỉa hè',
  COMPLIANCE_POLICY_UPDATED: 'Sửa chính sách tuân thủ của phường',
  // Tax
  TAX_FILING_CONFIRMED: 'Xác nhận tờ khai thuế',
  TAX_FILING_UPDATED: 'Sửa tờ khai thuế',
  TAX_FILING_RETRACTED: 'Rút tờ khai thuế',
  TAX_ANNOUNCEMENT_SENT: 'Gửi thông báo thuế',
  TAX_BANK_ACCOUNTS_NOTIFIED: 'Báo đã khai tài khoản ngân hàng với thuế',
  TAX_BANK_ACCOUNTS_NOTICE_CLEARED: 'Bỏ đánh dấu đã khai tài khoản ngân hàng',
  TAX_REVENUE_SHARING_ON: 'Bật chia sẻ doanh thu cho phường',
  TAX_REVENUE_SHARING_OFF: 'Tắt chia sẻ doanh thu cho phường',
  REVENUE_ENTRY_VOIDED: 'Huỷ một dòng doanh thu',
  // Orders and stores
  ORD_PREPAID_CREATE: 'Đặt đơn trả trước',
  ORD_CANCEL: 'Người mua huỷ đơn',
  ORD_PAYMENT_SANDBOX_SUCCESS: 'Thanh toán thử thành công',
  ORD_SANDBOX_REFUND: 'Hoàn tiền thử',
  ORD_SANDBOX_FAILED: 'Thanh toán thử thất bại',
  ORD_REFUND_RECORDED: 'Hộ kinh doanh ghi nhận đã hoàn tiền',
  ORD_REFUND_CONFIRMED: 'Người mua xác nhận đã nhận lại tiền',
  ORD_REFUND_DISPUTED: 'Người mua báo chưa nhận được tiền hoàn',
  SORD_ACCEPT: 'Hộ kinh doanh nhận đơn',
  SORD_REJECT: 'Hộ kinh doanh từ chối đơn',
  SORD_HANDOVER: 'Giao đơn cho người mua',
  SORD_STATUS_UPDATE: 'Cập nhật trạng thái đơn',
  STORE_HOURS_UPDATE: 'Sửa giờ mở cửa',
  // Reports and AI
  CONTENT_REPORT_CREATE: 'Báo cáo nội dung',
  VENDOR_REPORT_RESOLVED: 'Xử lý phản ánh về hộ kinh doanh',
  AI_SUGGESTION_REVIEWED: 'Duyệt gợi ý AI',
  AI_DRAFT_ACCEPTED_BY_AUTHOR: 'Dùng bản nháp AI',
};

/** Module names for codes not listed above, matched on the code's prefix. */
const MODULES: [prefix: string, label: string][] = [
  ['ADM_', 'Quản trị nền tảng'],
  ['WARD_FOOD_SAFETY_', 'An toàn thực phẩm'],
  ['TREASURY_', 'Kho bạc'],
  ['WARD_', 'Thao tác của phường'],
  ['ENROLLMENT_', 'Hồ sơ đăng ký'],
  ['PERMIT_', 'Giấy phép'],
  ['RENEWAL_', 'Gia hạn'],
  ['VIOLATION_', 'Vi phạm'],
  ['PENALTY_', 'Xử phạt'],
  ['SANCTION_', 'Xử phạt'],
  ['FEE_', 'Phí thuê'],
  ['FINANCE_', 'Tài chính'],
  ['TAX_', 'Thuế'],
  ['SLOT_', 'Ô kinh doanh'],
  ['ZONE_', 'Khu vực giá'],
  ['ORD_', 'Đơn hàng'],
  ['SORD_', 'Đơn hàng'],
  ['AI_', 'Trợ lý AI'],
];

export function auditActionLabel(code: string): string {
  const known = ACTIONS[code];
  if (known) return known;
  const module = MODULES.find(([prefix]) => code.startsWith(prefix));
  return module ? module[1] : code;
}

const ENTITIES: Record<string, string> = {
  UserAccount: 'Tài khoản',
  BusinessRegistration: 'Hồ sơ đăng ký',
  DigitalPermit: 'Giấy phép',
  RentalApplication: 'Đơn thuê ô',
  RentalContract: 'Hợp đồng thuê',
  RenewalRequest: 'Yêu cầu gia hạn',
  SidewalkSlot: 'Ô kinh doanh',
  PricingZone: 'Khu vực giá',
  Violation: 'Vi phạm',
  Penalty: 'Quyết định phạt',
  FeeSchedule: 'Lịch thu phí',
  FeeScheduleItem: 'Khoản phí',
  Order: 'Đơn hàng',
  ORDER: 'Đơn hàng',
  RefundTransaction: 'Khoản hoàn tiền',
  Complaint: 'Khiếu nại',
  ReportedContent: 'Báo cáo nội dung',
  FoodCategory: 'Danh mục món',
  ReportExport: 'Báo cáo xuất',
  Storefront: 'Điểm bán',
  TaxPolicy: 'Chính sách thuế',
  PayeeAccount: 'Tài khoản nhận tiền',
};

export const auditEntityLabel = (type: string): string => ENTITIES[type] ?? type;

/** Pretty JSON when the details are JSON; the text as written otherwise. */
export function formatAuditDetails(details: string | null): string | null {
  if (!details) return null;
  try {
    return JSON.stringify(JSON.parse(details), null, 2);
  } catch {
    return details;
  }
}
