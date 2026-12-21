import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';

import { EmptySlotArt } from '@/components/illustrations';

import { ROLE_HOME_ROUTE } from '@/core/auth/role-routes';
import { env } from '@/core/config/env';
import { AuthGuard, RoleGuard } from '@/core/auth/RoleGuard';
import { useAuthStore } from '@/store/auth-store';
import { RoleShell } from '@/layouts/RoleShell';
import { VendorTopBar } from '@/layouts/VendorTopBar';
import { CUSTOMER_TABS, PLATFORM_TABS, VENDOR_TABS, WARD_TABS } from '@/layouts/role-tabs';
import { lazyScreen } from '@/core/routing/lazy-screen';
import { ScreenFallback } from '@/core/routing/ScreenFallback';

// The public pages are split too: their illustrated layouts would otherwise ride in
// the first bundle of every signed-in role.
const LandingScreen = lazyScreen(() => import('@/features/landing/screens'), 'LandingScreen');
const SignInScreen = lazyScreen(() => import('@/features/authentication/screens'), 'SignInScreen');
const OtpSignInScreen = lazyScreen(
  () => import('@/features/authentication/screens'),
  'OtpSignInScreen',
);
const RegisterScreen = lazyScreen(
  () => import('@/features/authentication/screens'),
  'RegisterScreen',
);
const VerifyPhoneScreen = lazyScreen(
  () => import('@/features/authentication/screens'),
  'VerifyPhoneScreen',
);
const ResetPasswordRequestScreen = lazyScreen(
  () => import('@/features/authentication/screens'),
  'ResetPasswordRequestScreen',
);
const ResetPasswordScreen = lazyScreen(
  () => import('@/features/authentication/screens'),
  'ResetPasswordScreen',
);
const TermsScreen = lazyScreen(() => import('@/features/legal/screens'), 'TermsScreen');
const PrivacyScreen = lazyScreen(() => import('@/features/legal/screens'), 'PrivacyScreen');
const DataPolicyScreen = lazyScreen(() => import('@/features/legal/screens'), 'DataPolicyScreen');
const SlotRulesScreen = lazyScreen(() => import('@/features/legal/screens'), 'SlotRulesScreen');
const LegalBasisScreen = lazyScreen(() => import('@/features/legal/screens'), 'LegalBasisScreen');
// BUY-06: what a phone camera opens from a printed price board, signed in or not.
const PublicPermitScreen = lazyScreen(
  () => import('@/features/price-board/screens/PublicPermitScreen'),
  'PublicPermitScreen',
);
// Bước 6: what the QR on a household business certificate opens, signed in or not.
const PublicHouseholdScreen = lazyScreen(
  () => import('@/features/price-board/screens/PublicHouseholdScreen'),
  'PublicHouseholdScreen',
);
const PrintPriceBoardScreen = lazyScreen(
  () => import('@/features/price-board/screens/PrintPriceBoardScreen'),
  'PrintPriceBoardScreen',
);

// Everything past sign-in is split per feature and fetched on first visit.
const WardCasesScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardCasesScreen'),
  'WardCasesScreen',
);
const WardCaseScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardCaseScreen'),
  'WardCaseScreen',
);
const AccountScreen = lazyScreen(
  () => import('@/features/account-management/screens'),
  'AccountScreen',
);
const ChangePasswordScreen = lazyScreen(
  () => import('@/features/account-management/screens'),
  'ChangePasswordScreen',
);
const SessionsScreen = lazyScreen(
  () => import('@/features/account-management/screens'),
  'SessionsScreen',
);
const LoginHistoryScreen = lazyScreen(
  () => import('@/features/account-management/screens'),
  'LoginHistoryScreen',
);
const VendorHomeScreen = lazyScreen(
  () => import('@/features/vendor-home/screens/VendorHomeScreen'),
  'VendorHomeScreen',
);
const VendorOnboardingScreen = lazyScreen(
  () => import('@/features/vendor-home/screens/VendorOnboardingScreen'),
  'VendorOnboardingScreen',
);
const VendorAssistantScreen = lazyScreen(
  () => import('@/features/ai-compliance/screens/VendorAssistantScreen'),
  'VendorAssistantScreen',
);
const AddressUpdateScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/AddressUpdateScreen'),
  'AddressUpdateScreen',
);
const AdjacentSlotScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/AdjacentSlotScreen'),
  'AdjacentSlotScreen',
);
const NewRegistrationDetailsScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/NewRegistrationDetailsScreen'),
  'NewRegistrationDetailsScreen',
);
const NewRegistrationEvidenceScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/NewRegistrationEvidenceScreen'),
  'NewRegistrationEvidenceScreen',
);
const NewRegistrationOwnerScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/NewRegistrationOwnerScreen'),
  'NewRegistrationOwnerScreen',
);
const NewRegistrationTypeScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/NewRegistrationTypeScreen'),
  'NewRegistrationTypeScreen',
);
const VoiceRegistrationScreen = lazyScreen(
  () => import('@/features/business-registrations/voice/VoiceRegistrationScreen'),
  'VoiceRegistrationScreen',
);
// BR-06 / HKD-03: the new-registration wizard is closed to an account that already holds a live file.
const NewRegistrationGuard = lazy(async () => ({
  default: (await import('@/features/business-registrations/components/NewRegistrationGuard'))
    .NewRegistrationGuard,
}));
const RegistrationDetailScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/RegistrationDetailScreen'),
  'RegistrationDetailScreen',
);
const RegistrationsListScreen = lazyScreen(
  () => import('@/features/business-registrations/screens/RegistrationsListScreen'),
  'RegistrationsListScreen',
);
const RentalApplicationDetailScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'RentalApplicationDetailScreen',
);
const MySlotsScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'MySlotsScreen',
);
const RentalApplicationsScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'RentalApplicationsScreen',
);
const SlotDetailScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'SlotDetailScreen',
);
const SlotMapScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'SlotMapScreen',
);
const SlotProposalScreen = lazyScreen(
  () => import('@/features/sidewalk-slots/screens'),
  'SlotProposalScreen',
);
const AcceptTransferScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'AcceptTransferScreen',
);
const ContractDetailScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'ContractDetailScreen',
);
const ContractsListScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'ContractsListScreen',
);
const DigitalPermitScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'DigitalPermitScreen',
);
const RenewalRequestScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'RenewalRequestScreen',
);
const ReturnSlotScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'ReturnSlotScreen',
);
const TransferInitiateScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'TransferInitiateScreen',
);
const TransfersListScreen = lazyScreen(
  () => import('@/features/rental-contracts/screens'),
  'TransfersListScreen',
);
const FeePaymentScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'FeePaymentScreen',
);
const FinanceHomeScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'FinanceHomeScreen',
);
const InvoiceDetailScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'InvoiceDetailScreen',
);
const InvoicesListScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'InvoicesListScreen',
);
const PaymentHistoryScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'PaymentHistoryScreen',
);
const PenaltyPaymentScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'PenaltyPaymentScreen',
);
const VendorViolationsScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'VendorViolationsScreen',
);
const ContractScheduleScreen = lazyScreen(
  () => import('@/features/fee-schedules/screens'),
  'ContractScheduleScreen',
);
const MenuScreen = lazyScreen(() => import('@/features/storefronts/screens'), 'MenuScreen');
const CounterSaleScreen = lazyScreen(
  () => import('@/features/storefronts/screens'),
  'CounterSaleScreen',
);
const SalesSummaryScreen = lazyScreen(
  () => import('@/features/storefronts/screens'),
  'SalesSummaryScreen',
);
const StoreScreen = lazyScreen(() => import('@/features/storefronts/screens'), 'StoreScreen');
const VendorOrdersScreen = lazyScreen(
  () => import('@/features/storefronts/screens'),
  'VendorOrdersScreen',
);
const CommentFormScreen = lazyScreen(
  () => import('@/features/vendor-map/screens'),
  'CommentFormScreen',
);
const ExploreScreen = lazyScreen(() => import('@/features/vendor-map/screens'), 'ExploreScreen');
const PublicScanScreen = lazyScreen(
  () => import('@/features/vendor-map/screens'),
  'PublicScanScreen',
);
const VendorProfileScreen = lazyScreen(
  () => import('@/features/vendor-map/screens'),
  'VendorProfileScreen',
);
const ReportContentScreen = lazyScreen(
  () => import('@/features/vendor-reports/screens'),
  'ReportContentScreen',
);
const VendorReportFormScreen = lazyScreen(
  () => import('@/features/vendor-reports/screens'),
  'VendorReportFormScreen',
);
const MyReportsScreen = lazyScreen(
  () => import('@/features/vendor-reports/screens'),
  'MyReportsScreen',
);
const ItemDetailScreen = lazyScreen(
  () => import('@/features/buyer-discovery/screens'),
  'ItemDetailScreen',
);
const SearchScreen = lazyScreen(() => import('@/features/buyer-discovery/screens'), 'SearchScreen');
const StorefrontDetailScreen = lazyScreen(
  () => import('@/features/buyer-discovery/screens'),
  'StorefrontDetailScreen',
);
const FoodSafetyListScreen = lazyScreen(
  () => import('@/features/food-safety/screens'),
  'FoodSafetyListScreen',
);
const FoodSafetyApplyScreen = lazyScreen(
  () => import('@/features/food-safety/screens'),
  'FoodSafetyApplyScreen',
);
const WardFoodSafetyListScreen = lazyScreen(
  () => import('@/features/food-safety/screens'),
  'WardFoodSafetyListScreen',
);
const WardFoodSafetyReviewScreen = lazyScreen(
  () => import('@/features/food-safety/screens'),
  'WardFoodSafetyReviewScreen',
);
const CartScreen = lazyScreen(() => import('@/features/cart/screens'), 'CartScreen');
const CheckoutScreen = lazyScreen(() => import('@/features/cart/screens'), 'CheckoutScreen');
const ConversationsScreen = lazyScreen(
  () => import('@/features/chat/screens'),
  'ConversationsScreen',
);
const ChatThreadScreen = lazyScreen(() => import('@/features/chat/screens'), 'ChatThreadScreen');
const OrderPaymentScreen = lazyScreen(
  () => import('@/features/orders/screens/OrderPaymentScreen'),
  'OrderPaymentScreen',
);
const CustomerOrdersScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'CustomerOrdersScreen',
);
const OrderComplaintScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'OrderComplaintScreen',
);
const OrderDetailScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'OrderDetailScreen',
);
const OrderReviewScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'OrderReviewScreen',
);
const VendorPickupScanScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'VendorPickupScanScreen',
);
const VendorOrderDetailScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'VendorOrderDetailScreen',
);
const VendorRefundsScreen = lazyScreen(
  () => import('@/features/orders/screens'),
  'VendorRefundsScreen',
);
// Complaints against sanction and revocation decisions, Treasury refunds of fines, two-step revocation.
const VendorComplaintDetailScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'VendorComplaintDetailScreen',
);
const VendorComplaintFormScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'VendorComplaintFormScreen',
);
const VendorComplaintsScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'VendorComplaintsScreen',
);
const VendorRevocationsScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'VendorRevocationsScreen',
);
const WardComplaintDetailScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardComplaintDetailScreen',
);
const WardComplaintsScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardComplaintsScreen',
);
const WardPenaltyRefundsScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardPenaltyRefundsScreen',
);
const WardRevocationDetailScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardRevocationDetailScreen',
);
const WardRevocationNoticeScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardRevocationNoticeScreen',
);
const WardRevocationsScreen = lazyScreen(
  () => import('@/features/sanction-complaints/screens'),
  'WardRevocationsScreen',
);
const AddressConflictReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/AddressConflictReviewScreen'),
  'AddressConflictReviewScreen',
);
const CollectionReportScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/CollectionReportScreen'),
  'CollectionReportScreen',
);
const WardFinanceScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardFinanceScreen'),
  'WardFinanceScreen',
);
const WardPenaltiesScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardPenaltiesScreen'),
  'WardPenaltiesScreen',
);
const WardReceiptsScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardReceiptsScreen'),
  'WardReceiptsScreen',
);
const VendorPayoutAccountScreen = lazyScreen(
  () => import('@/features/payout-accounts/screens'),
  'VendorPayoutAccountScreen',
);
const WardPayoutAccountScreen = lazyScreen(
  () => import('@/features/payout-accounts/screens'),
  'WardPayoutAccountScreen',
);
const WardDebtorsScreen = lazyScreen(
  () => import('@/features/ward-administration/screens'),
  'WardDebtorsScreen',
);
const InboxScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/InboxScreen'),
  'InboxScreen',
);
const PenaltyScheduleScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/PenaltyScheduleScreen'),
  'PenaltyScheduleScreen',
);
const PermitActionScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/PermitActionScreen'),
  'PermitActionScreen',
);
const PermitScanScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/PermitScanScreen'),
  'PermitScanScreen',
);
const PricingScheduleScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/PricingScheduleScreen'),
  'PricingScheduleScreen',
);
const ViolationRecordScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/ViolationRecordScreen'),
  'ViolationRecordScreen',
);
const ViolationLogScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/ViolationLogScreen'),
  'ViolationLogScreen',
);
const RecordViolationScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/RecordViolationScreen'),
  'RecordViolationScreen',
);
const RegistrationReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/RegistrationReviewScreen'),
  'RegistrationReviewScreen',
);
const RentalApplicationReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/RentalApplicationReviewScreen'),
  'RentalApplicationReviewScreen',
);
const RenewalReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/RenewalReviewScreen'),
  'RenewalReviewScreen',
);
const SlotGridEditorScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/SlotGridEditorScreen'),
  'SlotGridEditorScreen',
);
const SlotEditScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/SlotEditScreen'),
  'SlotEditScreen',
);
const SlotOccupancyScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/SlotOccupancyScreen'),
  'SlotOccupancyScreen',
);
const SlotProposalReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/SlotProposalReviewScreen'),
  'SlotProposalReviewScreen',
);
const SlotTransferReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/SlotTransferReviewScreen'),
  'SlotTransferReviewScreen',
);
const VendorReportReviewScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/VendorReportReviewScreen'),
  'VendorReportReviewScreen',
);
const WardVendorReportsScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardVendorReportsScreen'),
  'WardVendorReportsScreen',
);
const VendorLevelsScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/VendorLevelsScreen'),
  'VendorLevelsScreen',
);
const ChangeRequestsScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/ChangeRequestsScreen'),
  'ChangeRequestsScreen',
);
const QualityScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/QualityScreen'),
  'QualityScreen',
);
const WardDashboardScreen = lazyScreen(
  () => import('@/features/ward-administration/screens/WardDashboardScreen'),
  'WardDashboardScreen',
);
const AccountsScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'AccountsScreen',
);
const CategoriesScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'CategoriesScreen',
);
const OfficersScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'OfficersScreen',
);
const RefundsScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'RefundsScreen',
);
const AuditLogsScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'AuditLogsScreen',
);
const ModerationScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'ModerationScreen',
);
const ReportedContentReviewScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'ReportedContentReviewScreen',
);
const OrderComplaintReviewScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'OrderComplaintReviewScreen',
);
const PlatformDashboardScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'PlatformDashboardScreen',
);

const TaxHomeScreen = lazyScreen(() => import('@/features/tax/screens'), 'TaxHomeScreen');
const RevenueLedgerScreen = lazyScreen(
  () => import('@/features/tax/screens'),
  'RevenueLedgerScreen',
);
const TaxFilingsScreen = lazyScreen(() => import('@/features/tax/screens'), 'TaxFilingsScreen');
const TaxEstimateScreen = lazyScreen(() => import('@/features/tax/screens'), 'TaxEstimateScreen');
const TaxSettingsScreen = lazyScreen(() => import('@/features/tax/screens'), 'TaxSettingsScreen');
const TaxFilingGuideScreen = lazyScreen(
  () => import('@/features/tax/screens'),
  'TaxFilingGuideScreen',
);
const WardTaxScreen = lazyScreen(() => import('@/features/tax/screens'), 'WardTaxScreen');
const TaxPoliciesScreen = lazyScreen(
  () => import('@/features/platform-administration/screens'),
  'TaxPoliciesScreen',
);

/** Guests land on the public landing page; signed-in users go straight to their role home. */
function IndexRoute() {
  const user = useAuthStore((s) => s.user);
  return user ? <Navigate to={ROLE_HOME_ROUTE[user.role_code]} replace /> : <LandingScreen />;
}

function NotFoundScreen() {
  const role = useAuthStore((s) => s.user?.role_code);
  const home = role ? ROLE_HOME_ROUTE[role] : '/';
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-md bg-bg px-lg text-center">
      <EmptySlotArt variant="sign" className="h-[160px] w-[240px]" />
      <p className="font-heading text-[22px] font-bold leading-tight text-text">
        Không tìm thấy trang.
      </p>
      <p className="max-w-[40ch] text-body-md text-muted">
        Không có trang nào ở địa chỉ này. Có thể trang đã được chuyển đi hoặc địa chỉ bị gõ nhầm.
      </p>
      <Link
        to={home}
        className="mt-xs flex h-12 items-center rounded-[12px] bg-primary px-lg text-[15px] font-semibold text-on-primary shadow-[0_10px_22px_-12px_rgb(var(--c-primary)/0.9)] transition-colors hover:bg-primary-pressed"
      >
        Về trang chủ
      </Link>
    </div>
  );
}

function LegacyWardReviewRedirect() {
  const { kind, id } = useParams();
  const suffix = kind && id ? `/${kind}/${id}` : '';
  return <Navigate to={`/ward/inbox/reviews${suffix}`} replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<ScreenFallback />}>
      <Routes>
        <Route path="/" element={<IndexRoute />} />
        <Route path="/assistant" element={<div className="min-h-screen bg-bg" />} />
        <Route path="/ward-reviews" element={<LegacyWardReviewRedirect />} />
        <Route path="/ward-reviews/:kind/:id" element={<LegacyWardReviewRedirect />} />

        <Route path="/auth/sign-in" element={<SignInScreen />} />
        <Route path="/auth/sign-in/otp" element={<OtpSignInScreen />} />
        <Route path="/auth/register" element={<RegisterScreen />} />
        <Route path="/auth/verify-phone" element={<VerifyPhoneScreen />} />
        <Route path="/auth/password/reset-request" element={<ResetPasswordRequestScreen />} />
        <Route path="/auth/password/reset" element={<ResetPasswordScreen />} />

        <Route path="/legal/terms" element={<TermsScreen />} />
        <Route path="/legal/privacy" element={<PrivacyScreen />} />
        <Route path="/legal/data-policy" element={<DataPolicyScreen />} />
        <Route path="/legal/slot-rules" element={<SlotRulesScreen />} />
        <Route path="/legal/basis" element={<LegalBasisScreen />} />

        <Route path="/q/:token" element={<PublicPermitScreen />} />
        <Route path="/q/:token/print" element={<PrintPriceBoardScreen />} />
        <Route path="/tra-cuu-ho-kinh-doanh/:code" element={<PublicHouseholdScreen />} />

        <Route
          path="/account"
          element={
            <AuthGuard>
              <AccountScreen />
            </AuthGuard>
          }
        />
        <Route
          path="/account/password"
          element={
            <AuthGuard>
              <ChangePasswordScreen />
            </AuthGuard>
          }
        />
        <Route
          path="/account/sessions"
          element={
            <AuthGuard>
              <SessionsScreen />
            </AuthGuard>
          }
        />
        <Route
          path="/account/login-history"
          element={
            <AuthGuard>
              <LoginHistoryScreen />
            </AuthGuard>
          }
        />

        <Route
          path="/orders"
          element={
            <RoleGuard role="CUSTOMER">
              <CustomerOrdersScreen />
            </RoleGuard>
          }
        />
        <Route
          path="/orders/:orderId"
          element={
            <RoleGuard role="CUSTOMER">
              <OrderDetailScreen />
            </RoleGuard>
          }
        />

        <Route
          path="/customer"
          element={
            <RoleShell
              role="CUSTOMER"
              allowGuest
              roleLabel="Người mua"
              items={CUSTOMER_TABS}
              navigation="topnav"
            />
          }
        >
          <Route path="explore" element={<ExploreScreen />} />
          <Route path="explore/search" element={<SearchScreen />} />
          <Route path="explore/cart" element={<CartScreen />} />
          <Route path="explore/report-content" element={<ReportContentScreen />} />
          <Route path="explore/vendors/:vendorId" element={<VendorProfileScreen />} />
          <Route path="explore/vendors/:vendorId/comments/new" element={<CommentFormScreen />} />
          <Route
            path="explore/vendors/:vendorId/reports/new"
            element={<VendorReportFormScreen />}
          />
          <Route path="explore/items/:itemId" element={<ItemDetailScreen />} />
          <Route path="explore/stores/:storefrontId" element={<StorefrontDetailScreen />} />
          <Route path="scan" element={<PublicScanScreen />} />
          <Route path="reports" element={<MyReportsScreen />} />
          <Route path="chat" element={<ConversationsScreen />} />
          <Route path="chat/:conversationId" element={<ChatThreadScreen />} />
          <Route path="checkout" element={<CheckoutScreen />} />
          <Route path="account" element={<AccountScreen />} />
          <Route path="orders" element={<CustomerOrdersScreen />} />
          <Route path="orders/:orderId" element={<OrderDetailScreen />} />
          <Route path="orders/:orderId/payment" element={<OrderPaymentScreen />} />
          <Route path="orders/:orderId/review" element={<OrderReviewScreen />} />
          <Route path="orders/:orderId/complaint" element={<OrderComplaintScreen />} />
        </Route>

        <Route
          path="/vendor"
          element={
            <RoleShell
              role="VENDOR"
              roleLabel="Hộ kinh doanh"
              items={VENDOR_TABS}
              header={<VendorTopBar />}
            />
          }
        >
          <Route path="home" element={<VendorHomeScreen />} />
          <Route path="onboarding" element={<VendorOnboardingScreen />} />
          <Route path="account" element={<AccountScreen />} />
          <Route path="assistant" element={<VendorAssistantScreen />} />
          <Route path="registrations" element={<RegistrationsListScreen />} />
          <Route
            path="registrations/new/type"
            element={
              <NewRegistrationGuard>
                <NewRegistrationTypeScreen />
              </NewRegistrationGuard>
            }
          />
          <Route
            path="registrations/new/voice"
            element={
              env.enableVoiceRegistration ? (
                <NewRegistrationGuard>
                  <VoiceRegistrationScreen />
                </NewRegistrationGuard>
              ) : (
                <Navigate to="/vendor/registrations/new/type" replace />
              )
            }
          />
          <Route
            path="registrations/new/details"
            element={
              <NewRegistrationGuard>
                <NewRegistrationDetailsScreen />
              </NewRegistrationGuard>
            }
          />
          <Route
            path="registrations/new/owner"
            element={
              <NewRegistrationGuard>
                <NewRegistrationOwnerScreen />
              </NewRegistrationGuard>
            }
          />
          <Route
            path="registrations/new/evidence"
            element={
              <NewRegistrationGuard>
                <NewRegistrationEvidenceScreen />
              </NewRegistrationGuard>
            }
          />
          <Route path="registrations/:id" element={<RegistrationDetailScreen />} />
          <Route path="registrations/:id/address" element={<AddressUpdateScreen />} />
          <Route path="registrations/:id/adjacent-slot" element={<AdjacentSlotScreen />} />
          <Route path="slots" element={<SlotMapScreen />} />
          <Route path="slots/:slotId" element={<SlotDetailScreen />} />
          <Route path="slots/mine" element={<MySlotsScreen />} />
          <Route path="slots/rental-applications" element={<RentalApplicationsScreen />} />
          <Route path="slots/rental-applications/:id" element={<RentalApplicationDetailScreen />} />
          <Route path="slots/slot-proposals/new" element={<SlotProposalScreen />} />
          <Route path="slots/contracts" element={<ContractsListScreen />} />
          <Route path="slots/contracts/:id" element={<ContractDetailScreen />} />
          <Route path="slots/contracts/:id/permit" element={<DigitalPermitScreen />} />
          <Route path="slots/contracts/:id/renewal" element={<RenewalRequestScreen />} />
          <Route path="slots/contracts/:id/return" element={<ReturnSlotScreen />} />
          <Route path="slots/contracts/:id/transfer" element={<TransferInitiateScreen />} />
          <Route path="slots/transfers" element={<TransfersListScreen />} />
          <Route path="slots/transfers/:id/accept" element={<AcceptTransferScreen />} />
          <Route path="slots/revocations" element={<VendorRevocationsScreen />} />
          <Route path="finance" element={<FinanceHomeScreen />} />
          <Route path="finance/fees/:id/payment" element={<FeePaymentScreen />} />
          <Route path="finance/penalties/:id/payment" element={<PenaltyPaymentScreen />} />
          <Route path="finance/invoices" element={<InvoicesListScreen />} />
          <Route path="finance/invoices/:id" element={<InvoiceDetailScreen />} />
          <Route path="finance/payments" element={<PaymentHistoryScreen />} />
          <Route path="finance/violations" element={<VendorViolationsScreen />} />
          <Route path="finance/complaints" element={<VendorComplaintsScreen />} />
          <Route path="finance/complaints/new" element={<VendorComplaintFormScreen />} />
          <Route path="finance/complaints/:complaintId" element={<VendorComplaintDetailScreen />} />
          <Route path="finance/contracts/:id" element={<ContractScheduleScreen />} />
          <Route path="finance/payout-account" element={<VendorPayoutAccountScreen />} />
          <Route path="tax" element={<TaxHomeScreen />} />
          <Route path="tax/ledger" element={<RevenueLedgerScreen />} />
          <Route path="tax/filings" element={<TaxFilingsScreen />} />
          <Route path="tax/estimate" element={<TaxEstimateScreen />} />
          <Route path="tax/settings" element={<TaxSettingsScreen />} />
          <Route path="tax/guide" element={<TaxFilingGuideScreen />} />
          <Route path="chat" element={<ConversationsScreen />} />
          <Route path="chat/:conversationId" element={<ChatThreadScreen />} />
          <Route path="store" element={<StoreScreen />} />
          <Route path="store/menu" element={<MenuScreen />} />
          <Route path="store/food-safety" element={<FoodSafetyListScreen />} />
          <Route path="store/food-safety/new" element={<FoodSafetyApplyScreen />} />
          <Route path="store/food-safety/:id/edit" element={<FoodSafetyApplyScreen />} />
          <Route path="store/orders" element={<VendorOrdersScreen />} />
          <Route path="store/sales" element={<SalesSummaryScreen />} />
          <Route path="store/counter" element={<CounterSaleScreen />} />
          <Route path="orders" element={<VendorOrdersScreen />} />
          <Route path="orders/sales-summary" element={<SalesSummaryScreen />} />
          <Route path="orders/scan" element={<VendorPickupScanScreen />} />
          <Route path="orders/refunds" element={<VendorRefundsScreen />} />
          <Route path="orders/:orderId" element={<VendorOrderDetailScreen />} />
        </Route>

        <Route
          path="/ward"
          element={<RoleShell role="WARD_AUTHORITY" roleLabel="Cán bộ phường" items={WARD_TABS} />}
        >
          <Route path="dashboard" element={<WardDashboardScreen />} />
          <Route path="reports" element={<CollectionReportScreen />} />
          <Route path="finance" element={<WardFinanceScreen />} />
          <Route path="finance/payout-account" element={<WardPayoutAccountScreen />} />
          <Route path="finance/receipts" element={<WardReceiptsScreen />} />
          <Route path="penalties" element={<WardPenaltiesScreen />} />
          <Route path="penalty-refunds" element={<WardPenaltyRefundsScreen />} />
          <Route path="complaints" element={<WardComplaintsScreen />} />
          <Route path="complaints/:complaintId" element={<WardComplaintDetailScreen />} />
          <Route path="revocations" element={<WardRevocationsScreen />} />
          <Route path="revocations/new" element={<WardRevocationNoticeScreen />} />
          <Route path="revocations/:revocationId" element={<WardRevocationDetailScreen />} />
          <Route path="finance/:contractId" element={<WardFinanceScreen />} />
          <Route path="tax" element={<WardTaxScreen />} />
          <Route path="reports/debtors" element={<WardDebtorsScreen />} />
          <Route path="inbox" element={<InboxScreen />} />
          <Route path="inbox/reviews" element={<WardCasesScreen />} />
          <Route path="inbox/reviews/:kind/:id" element={<WardCaseScreen />} />
          <Route path="inbox/registrations/:id" element={<RegistrationReviewScreen />} />
          <Route path="inbox/food-safety" element={<WardFoodSafetyListScreen />} />
          <Route path="inbox/vendor-levels" element={<VendorLevelsScreen />} />
          <Route path="inbox/change-requests" element={<ChangeRequestsScreen />} />
          <Route path="inbox/quality" element={<QualityScreen />} />
          <Route path="inbox/food-safety/:id" element={<WardFoodSafetyReviewScreen />} />
          <Route path="inbox/rental-applications/:id" element={<RentalApplicationReviewScreen />} />
          <Route path="inbox/renewals/:id" element={<RenewalReviewScreen />} />
          <Route path="inbox/slot-proposals/:id" element={<SlotProposalReviewScreen />} />
          <Route path="inbox/slot-transfers/:id" element={<SlotTransferReviewScreen />} />
          <Route path="inbox/address-conflicts/:id" element={<AddressConflictReviewScreen />} />
          <Route path="inbox/vendor-reports" element={<WardVendorReportsScreen />} />
          <Route path="inbox/vendor-reports/:id" element={<VendorReportReviewScreen />} />
          <Route path="slots" element={<SlotOccupancyScreen />} />
          <Route path="slots/editor" element={<SlotGridEditorScreen />} />
          <Route path="slots/:slotId" element={<SlotEditScreen />} />
          <Route path="patrol" element={<PermitScanScreen />} />
          <Route path="patrol/violations" element={<ViolationLogScreen />} />
          <Route path="patrol/violations/new" element={<RecordViolationScreen />} />
          <Route path="patrol/violations/:violationId" element={<ViolationRecordScreen />} />
          <Route path="patrol/permits/:permitId/action" element={<PermitActionScreen />} />
          <Route path="settings/pricing" element={<PricingScheduleScreen />} />
          <Route path="settings/penalties" element={<PenaltyScheduleScreen />} />
        </Route>

        <Route
          path="/platform"
          element={
            <RoleShell role="PLATFORM_ADMIN" roleLabel="Quản trị viên" items={PLATFORM_TABS} />
          }
        >
          <Route path="dashboard" element={<PlatformDashboardScreen />} />
          <Route path="accounts" element={<AccountsScreen />} />
          <Route path="officers" element={<OfficersScreen />} />
          <Route path="refunds" element={<RefundsScreen />} />
          <Route path="audit-logs" element={<AuditLogsScreen />} />
          <Route path="categories" element={<CategoriesScreen />} />
          <Route path="moderation" element={<ModerationScreen />} />
          <Route path="tax-policies" element={<TaxPoliciesScreen />} />
          <Route path="moderation/content/:reportId" element={<ReportedContentReviewScreen />} />
          <Route
            path="moderation/complaints/:complaintId"
            element={<OrderComplaintReviewScreen />}
          />
        </Route>

        <Route path="*" element={<NotFoundScreen />} />
      </Routes>
    </Suspense>
  );
}
