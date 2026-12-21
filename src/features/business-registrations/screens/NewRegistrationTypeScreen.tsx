import { useId } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { useCachedRegistrations } from '../components/cached-data';
import { LegalBasisNote, PrepareChecklist, VendorTypeChoice } from '../components/wizard/TypeParts';
import {
  EntryRouteChoice,
  ExemptDeclaration,
  ExistingCertificateFields,
} from '../components/wizard/EntryRouteParts';
import { ENTRY_ROUTE, VENDOR_TYPE, WITH_WARD_STATUSES } from '@/core/api';
import {
  DraftNotice,
  EditingBanner,
  WizardProgress,
  WizardQuestion,
} from '../components/wizard/WizardFrame';
import { env, isLiveApi } from '@/core/config/env';
import { useNewRegistrationStore } from '../new-registration-store';
import { VoiceEntryCard } from '../voice/VoiceEntryCard';
import { VoiceReturnBanner } from '../voice/VoiceReturnBanner';
import { useVoiceSessionStore } from '../voice/voice-session-store';

/** REG-01 step 1: choose the vendor type (BR-07 drives what step 2 asks for). */
export function NewRegistrationTypeScreen() {
  const navigate = useNavigate();
  const questionId = useId();
  const vendorType = useNewRegistrationStore((s) => s.vendorType);
  const registrationId = useNewRegistrationStore((s) => s.registrationId);
  const displayName = useNewRegistrationStore((s) => s.displayName);
  const setField = useNewRegistrationStore((s) => s.setField);
  const entryRoute = useNewRegistrationStore((s) => s.entryRoute);
  const certificateCode = useNewRegistrationStore((s) => s.householdBusinessCode);
  const certificateIssuedOn = useNewRegistrationStore((s) => s.existingCertificateIssuedOn);
  const certificateIssuer = useNewRegistrationStore((s) => s.existingCertificateIssuer);
  const lowIncomeDeclared = useNewRegistrationStore((s) => s.lowIncomeDeclared);
  // While the wizard is editing a voice draft, the banner (not the entry card) is the way back.
  const voiceActive = useVoiceSessionStore((s) => s.active && s.handedOff);

  // Read from what VendorTopBar has already cached; this step sends no request.
  const cached = useCachedRegistrations();
  const pending = registrationId
    ? undefined
    : cached.find((r) => WITH_WARD_STATUSES.includes(r.registrationStatus));

  return (
    <Screen
      footer={
        <StickyActions>
          <Button label="Tiếp tục" onPress={() => navigate('/vendor/registrations/new/owner')} />
        </StickyActions>
      }
    >
      <AppHeader title={registrationId ? 'Cập nhật hồ sơ' : 'Đăng ký kinh doanh'} back />
      <WizardProgress step={1} />
      {registrationId ? <EditingBanner displayName={displayName} /> : null}
      <VoiceReturnBanner />
      {!registrationId && !voiceActive && isLiveApi && env.enableVoiceRegistration ? (
        <VoiceEntryCard />
      ) : null}

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-xl">
        <div className="flex min-w-0 flex-col gap-md">
          <WizardQuestion
            id={questionId}
            hint="Lựa chọn này quyết định các bước sau sẽ hỏi những gì."
          >
            Bạn bán theo cách nào?
          </WizardQuestion>
          <VendorTypeChoice
            value={vendorType}
            onChange={(v) => {
              setField('vendorType', v);
              // "Không kinh doanh tại trụ sở" goes with an itinerant seller; the exempt route is theirs only.
              setField('noFixedLocation', v === VENDOR_TYPE.itinerant);
              if (v !== VENDOR_TYPE.itinerant && entryRoute === ENTRY_ROUTE.exemptItinerant)
                setField('entryRoute', ENTRY_ROUTE.newRegistration);
            }}
            labelledBy={questionId}
          />

          <EntryRouteChoice
            value={entryRoute}
            vendorType={vendorType}
            onChange={(r) => setField('entryRoute', r)}
          />
          {entryRoute === ENTRY_ROUTE.existingCertificate ? (
            <ExistingCertificateFields
              code={certificateCode}
              issuedOn={certificateIssuedOn}
              issuer={certificateIssuer}
              onChange={(field, value) => setField(field, value)}
            />
          ) : null}
          {entryRoute === ENTRY_ROUTE.exemptItinerant ? (
            <ExemptDeclaration
              checked={lowIncomeDeclared}
              onChange={(v) => setField('lowIncomeDeclared', v)}
            />
          ) : null}

          <LegalBasisNote vendorType={vendorType} />

          {pending ? (
            <div className="flex flex-col gap-xs rounded-[16px] bg-[#FFF3D1] p-md text-[#6B4100] dark:bg-[#3A2A08] dark:text-[#FFD27A]">
              <p className="flex items-start gap-sm text-[15px] font-medium leading-[22px]">
                <Icon
                  name="alert-circle-outline"
                  size={20}
                  color="currentColor"
                  className="mt-0.5 shrink-0"
                />
                <span>
                  Bạn đang có hồ sơ {pending.displayName} chờ phường xét. Muốn sửa hồ sơ đó, mở hồ
                  sơ rồi chọn “Chỉnh sửa”.
                </span>
              </p>
              <Link
                to={`/vendor/registrations/${pending.registrationId}`}
                className="ml-[32px] inline-flex min-h-11 w-fit items-center gap-1 rounded-[10px] text-[15px] font-bold underline underline-offset-4"
              >
                Mở hồ sơ {pending.displayName}
                <Icon name="chevron-right" size={16} color="currentColor" />
              </Link>
            </div>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-md xl:sticky xl:top-0">
          <PrepareChecklist vendorType={vendorType} />
          <DraftNotice />
        </div>
      </div>
    </Screen>
  );
}
