function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return value === 'true' || value === '1';
}

export const env = {
  // Defaults to the build mode, so a deployment that never sets VITE_APP_ENV is
  // treated as production (no demo accounts on the sign-in page).
  appEnv: import.meta.env.VITE_APP_ENV ?? (import.meta.env.DEV ? 'development' : 'production'),
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
  /**
   * When true, Authentication and Vendor Onboarding run against `src/mocks`
   * instead of StreetBiz-BE, so the app is demoable with no server running.
   * Commerce, Authentication and Vendor Onboarding use this switch; remaining
   * modules may still use their feature-local mock fallback.
   */
  useMockApi: bool(import.meta.env.VITE_USE_MOCK_API),
  enableAiCompliance: bool(import.meta.env.VITE_ENABLE_AI_COMPLIANCE),
  enableChatbot: bool(import.meta.env.VITE_ENABLE_CHATBOT, true),
  enablePhase2: bool(import.meta.env.VITE_ENABLE_PHASE_2),
  enablePushNotifications: bool(import.meta.env.VITE_ENABLE_PUSH_NOTIFICATIONS),
  enablePaymentSandbox: bool(import.meta.env.VITE_ENABLE_PAYMENT_SANDBOX),
  /** "Nói để đăng ký" (voice registration). Hidden unless explicitly turned on. */
  enableVoiceRegistration: bool(import.meta.env.VITE_ENABLE_VOICE_REGISTRATION),
  /** Maptiles key from https://account.goong.io -- without it the vendor slot map falls back to Esri's keyless raster tiles. */
  goongMaptilesKey: import.meta.env.VITE_GOONG_MAPTILES_KEY ?? '',
  /** Free key from https://carto.com/basemaps/apikey/ -- used by the ward slot grid map (still on Leaflet); falls back to Esri without it. */
  cartoApiKey: import.meta.env.VITE_CARTO_API_KEY ?? '',
  /**
   * Đà Nẵng's citizen feedback line (1022), digits only. The public permit page links to it
   * for people who do not want a StreetBiz account: StreetBiz points to 1022, never replaces it.
   */
  cityFeedbackPhone: import.meta.env.VITE_CITY_FEEDBACK_PHONE || '02361022',
  /** The city's online feedback portal (Góp ý Đà Nẵng). */
  cityFeedbackUrl: import.meta.env.VITE_CITY_FEEDBACK_URL || 'https://gopy.danang.gov.vn',
} as const;

export const isDev = env.appEnv === 'development';

/** True when auth / onboarding screens should call StreetBiz-BE. */
export const isLiveApi = !env.useMockApi && env.apiBaseUrl.length > 0;
