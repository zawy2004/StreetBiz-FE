import { ConsentsPanel } from '../components/ConsentsPanel';
import { LegalPage } from '../components/LegalPage';
import { DATA_POLICY, LEGAL_BASIS, PRIVACY, SLOT_RULES, TERMS } from '../legal-content';

export function TermsScreen() {
  return <LegalPage doc={TERMS} />;
}

export function PrivacyScreen() {
  return <LegalPage doc={PRIVACY} />;
}

export function SlotRulesScreen() {
  return <LegalPage doc={SLOT_RULES} />;
}

export function LegalBasisScreen() {
  return <LegalPage doc={LEGAL_BASIS} />;
}

/** Bước 10: "Chính sách xử lý dữ liệu", with the signed-in person's consents. */
export function DataPolicyScreen() {
  return <LegalPage doc={DATA_POLICY} extra={<ConsentsPanel />} />;
}
