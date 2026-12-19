/** Where the E2E stack runs. Defaults match e2e/README.md and the CI workflow. */
export const E2E = {
  /** The web app Playwright starts (a port of its own, so a normal `npm run dev` can keep 5173). */
  webUrl: process.env.E2E_WEB_URL ?? 'http://localhost:4174',
  /** StreetBiz-BE origin, without /api. */
  apiUrl: process.env.E2E_API_URL ?? 'http://localhost:5123',
  /**
   * The API's console output. With Sms__Provider=Logging the API writes each OTP there
   * instead of sending an SMS ("[DEV-SMS] To 09...: ... 123456"); sign-up reads it back.
   */
  apiLog: process.env.E2E_API_LOG ?? 'e2e-api.log',
  /** Every demo account in db/StreetBiz_Demo_Seed.sql uses this password. */
  demoPassword: 'Password123!',
} as const;

/** Demo accounts from db/StreetBiz_Demo_Seed.sql (StreetBiz-BE docs/database.md). */
export const ACCOUNTS = {
  /** WARD_AUTHORITY of ward 10 Hải Châu. */
  /** Hải Châu ward leader: RECEPTION, SPECIALIST and APPROVER. */
  wardHaiChau: '0983000001',
  /** Hải Châu one-stop desk: RECEPTION only (Bước 5). */
  wardReception: '0983000005',
  /** Hải Châu specialist: SPECIALIST only (Bước 5). */
  wardSpecialist: '0983000004',
  /** VENDOR with storefront 1 "Bánh mì & Xôi Cô Lan" on slot BD-01, ward 10. */
  vendorCoLan: '0905000101',
  /** PLATFORM_ADMIN (no ward): accounts, audit log, moderation. */
  platformAdmin: '0900000001',
  /** CUSTOMER in ward 10. */
  customer: '0905000201',
} as const;

export const WARD_HAI_CHAU = { id: 10, name: 'Phường Hải Châu' } as const;

/** Đường Bạch Đằng in the seed: rented by the month. The map may open on a street rented by the day. */
export const MONTHLY_ZONE_ID = 1;

/** Storefront 1 stands on slot BD-01 (16.072626, 108.224773); a customer 30 m away may order. */
export const NEAR_STOREFRONT_1 = { latitude: 16.0728, longitude: 108.225, accuracy: 25 } as const;
