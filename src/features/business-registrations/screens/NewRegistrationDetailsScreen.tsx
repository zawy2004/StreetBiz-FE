import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/common';
import { TextField } from '@/components/forms';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { WardSelect } from '@/features/authentication/components/WardSelect';
import {
  ENTRY_ROUTE,
  VENDOR_TYPE,
  vendorRegistrationApi,
  type ApiBusinessNameCheck,
} from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { BusinessLinesTable } from '../components/wizard/BusinessLinesTable';
import { FORM68_SECTIONS, householdBusinessName, vndInWords } from '../form68';
import { useWards } from '@/core/auth/useWards';
import {
  AddressPurposeBox,
  CharCounter,
  SignboardPreview,
  WardDestinationCard,
} from '../components/wizard/DetailsParts';
import {
  DraftNotice,
  EditingBanner,
  WizardProgress,
  WizardQuestion,
} from '../components/wizard/WizardFrame';
import { focusFirstError } from '../components/ui-motion';
import {
  parseOptionalCoordinate,
  parseVndAmount,
  useNewRegistrationStore,
} from '../new-registration-store';
import { VoiceReturnBanner } from '../voice/VoiceReturnBanner';

/**
 * REG-01 step 2: business details.
 *
 * BR-07: a fixed storefront must declare an address; an itinerant vendor may
 * leave it blank. The ward is always required because the backend routes the
 * application to that ward's reviewer.
 */
export function NewRegistrationDetailsScreen() {
  const navigate = useNavigate();
  const draft = useNewRegistrationStore();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  // Same ['wards'] query the picker below runs; used only to name the ward on the preview.
  const { wards } = useWards();
  const formRef = useRef<HTMLDivElement>(null);
  // What the person typed, kept as text: echoing the parsed number back would turn "16." into
  // "16" and swallow the decimal point, so 16.0678 typed key by key would end up as 160678.
  const [latitudeText, setLatitudeText] = useState(() => draft.addressLatitude?.toString() ?? '');
  const [longitudeText, setLongitudeText] = useState(
    () => draft.addressLongitude?.toString() ?? '',
  );

  const needsAddress = draft.vendorType === VENDOR_TYPE.fixedStorefront;
  const household = draft.entryRoute !== ENTRY_ROUTE.exemptItinerant;
  const fullForm = draft.entryRoute === ENTRY_ROUTE.newRegistration;

  // Mục 1 as it is typed: the printed name, a reserved word, and whether the ward already has it.
  const [nameCheck, setNameCheck] = useState<ApiBusinessNameCheck | null>(null);
  useEffect(() => {
    const name = draft.displayName.trim();
    if (!household || !isLiveApi || !draft.wardUnitId || name.length < 2) {
      setNameCheck(null);
      return;
    }
    const handle = window.setTimeout(() => {
      vendorRegistrationApi
        .checkName(name, draft.wardUnitId!, draft.registrationId ?? draft.createdRegistrationId)
        .then(setNameCheck)
        .catch(() => setNameCheck(null));
    }, 500);
    return () => window.clearTimeout(handle);
  }, [
    draft.displayName,
    draft.wardUnitId,
    household,
    draft.registrationId,
    draft.createdRegistrationId,
  ]);

  const capital = parseVndAmount(draft.capitalAmount);

  const submit = () => {
    const next: Record<string, string | undefined> = {};
    if (!draft.displayName.trim()) next.displayName = 'Vui lòng nhập tên hộ kinh doanh.';
    if (nameCheck?.forbiddenWord)
      next.displayName = `HKD-04: Tên hộ kinh doanh không được dùng từ "${nameCheck.forbiddenWord}".`;
    if (!draft.wardUnitId) next.ward = 'Vui lòng chọn phường/xã.';
    if (needsAddress && !draft.declaredAddress.trim()) {
      next.address = 'Cửa hàng cố định cần nhập địa chỉ kinh doanh.';
    }
    const named = draft.businessLines.filter((l) => l.lineName.trim());
    const main = named.filter((l) => l.isMain);
    if (named.length === 0)
      next.businessLines = 'HKD-06: Vui lòng kê khai ít nhất một ngành, nghề kinh doanh.';
    else if (fullForm && (main.length !== 1 || !/^\d{4}$/.test(main[0]!.lineCode)))
      next.businessLines = 'HKD-06: Chọn đúng một ngành chính từ danh mục (mã ngành cấp 4).';
    if (fullForm && capital == null) next.capitalAmount = 'Vui lòng nhập vốn kinh doanh.';
    if (draft.laborCount.trim() && !/^\d+$/.test(draft.laborCount.trim()))
      next.laborCount = 'HKD-08: Số lao động phải là số nguyên không âm.';

    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    navigate('/vendor/registrations/new/evidence');
  };

  // After a submit that flagged something, bring the first flagged field into view.
  // Presentation only: when and what is validated is unchanged.
  useEffect(() => {
    if (Object.values(errors).some(Boolean)) focusFirstError(formRef.current);
  }, [errors]);

  const wardName = wards.find((w) => w.unitId === draft.wardUnitId)?.unitName ?? null;

  return (
    <Screen
      footer={
        <StickyActions>
          <Button label="Tiếp tục" onPress={submit} />
        </StickyActions>
      }
    >
      <AppHeader title={draft.registrationId ? 'Cập nhật hồ sơ' : 'Đăng ký kinh doanh'} back />
      <WizardProgress step={3} />
      {draft.registrationId ? <EditingBanner displayName={draft.displayName} /> : null}
      <VoiceReturnBanner />

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-xl">
        {/* Preview: a strip above the form on phones and tablets, a sticky column on wide screens. */}
        <aside className="grid min-w-0 gap-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center xl:sticky xl:top-0 xl:col-start-2 xl:row-start-1 xl:grid-cols-1 xl:items-stretch">
          <SignboardPreview
            vendorType={draft.vendorType}
            displayName={draft.displayName}
            declaredAddress={draft.declaredAddress}
            wardName={wardName}
          />
          <div className="hidden md:block">
            <WardDestinationCard wardUnitId={draft.wardUnitId} />
          </div>
          <div className="hidden xl:block">
            <DraftNotice />
          </div>
        </aside>

        <div
          ref={formRef}
          className="cq flex min-w-0 max-w-[620px] flex-col gap-md xl:col-start-1 xl:row-start-1"
        >
          <WizardQuestion>{household ? FORM68_SECTIONS.name : 'Tên quầy hàng'}</WizardQuestion>

          <div className="flex flex-col gap-xs">
            <TextField
              label={household ? 'Tên riêng của hộ kinh doanh' : 'Tên quầy hàng'}
              value={draft.displayName}
              onChangeText={(v) => draft.setField('displayName', v)}
              placeholder="VD: Xôi gà Bà Năm"
              error={errors.displayName}
              maxLength={180}
            />
            <CharCounter length={draft.displayName.length} max={180} />
            {household ? (
              <p className="rounded-[12px] bg-bg px-sm py-xs text-body-sm ring-1 ring-inset ring-border">
                In trên giấy tờ:{' '}
                <strong className="font-sign tracking-wide text-text">
                  {nameCheck?.householdBusinessName ?? householdBusinessName(draft.displayName)}
                </strong>
                {nameCheck?.taken ? (
                  <span className="mt-1 block font-semibold text-[#8F1717] dark:text-[#FF9A90]">
                    HKD-04: Phường đã có hộ kinh doanh mang tên này. Vui lòng chọn tên khác.
                  </span>
                ) : null}
                {nameCheck?.forbiddenWord ? (
                  <span className="mt-1 block font-semibold text-[#8F1717] dark:text-[#FF9A90]">
                    HKD-04: Tên không được dùng từ "{nameCheck.forbiddenWord}".
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          {fullForm ? (
            <div className="grid gap-sm md:grid-cols-2">
              <TextField
                label="Tên viết bằng tiếng nước ngoài (nếu có)"
                value={draft.businessNameForeign}
                onChangeText={(v) => draft.setField('businessNameForeign', v)}
              />
              <TextField
                label="Tên viết tắt (nếu có)"
                value={draft.businessNameShort}
                onChangeText={(v) => draft.setField('businessNameShort', v)}
                maxLength={60}
              />
            </div>
          ) : null}

          <WizardQuestion>{FORM68_SECTIONS.premises}</WizardQuestion>

          <WardSelect
            value={draft.wardUnitId ?? undefined}
            onChange={(v) => draft.setField('wardUnitId', v ?? null)}
            label="Phường/xã quản lý"
            error={errors.ward}
            helperText="Hồ sơ sẽ được chuyển tới cán bộ của phường này."
          />
          <div className="md:hidden">
            <WardDestinationCard wardUnitId={draft.wardUnitId} />
          </div>

          <TextField
            label={needsAddress ? 'Địa chỉ kinh doanh' : 'Địa chỉ kinh doanh (không bắt buộc)'}
            value={draft.declaredAddress}
            onChangeText={(v) => draft.setField('declaredAddress', v)}
            placeholder="Số nhà, đường, phường"
            error={errors.address}
            helperText={
              needsAddress
                ? undefined
                : 'Bán hàng lưu động có thể bỏ trống và chọn ô vỉa hè sau khi được duyệt.'
            }
          />

          {needsAddress ? (
            <AddressPurposeBox>
              <div className="min-w-0">
                <TextField
                  label="Vĩ độ (không bắt buộc)"
                  value={latitudeText}
                  onChangeText={(v) => {
                    const parsed = parseOptionalCoordinate(v);
                    if (parsed === undefined) return;
                    setLatitudeText(v);
                    draft.setField('addressLatitude', parsed);
                  }}
                  keyboardType="numeric"
                  placeholder="16.0678"
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label="Kinh độ (không bắt buộc)"
                  value={longitudeText}
                  onChangeText={(v) => {
                    const parsed = parseOptionalCoordinate(v);
                    if (parsed === undefined) return;
                    setLongitudeText(v);
                    draft.setField('addressLongitude', parsed);
                  }}
                  keyboardType="numeric"
                  placeholder="108.2208"
                />
              </div>
            </AddressPurposeBox>
          ) : null}

          <div className="grid gap-sm md:grid-cols-2">
            <TextField
              label="Điện thoại trụ sở"
              value={draft.hqPhone}
              onChangeText={(v) => draft.setField('hqPhone', v)}
              keyboardType="phone-pad"
            />
            <label className="flex min-h-11 items-center gap-xs text-body-md text-text">
              <input
                type="checkbox"
                checked={draft.vendorType === VENDOR_TYPE.itinerant || draft.noFixedLocation}
                disabled={draft.vendorType === VENDOR_TYPE.itinerant}
                onChange={(e) => draft.setField('noFixedLocation', e.target.checked)}
                className="h-5 w-5 accent-[rgb(var(--c-primary))]"
              />
              Không kinh doanh tại trụ sở
            </label>
          </div>

          <WizardQuestion>{FORM68_SECTIONS.lines}</WizardQuestion>
          <BusinessLinesTable
            lines={draft.businessLines}
            onChange={(lines) => draft.setField('businessLines', lines)}
            error={errors.businessLines}
          />

          {fullForm ? (
            <>
              <WizardQuestion>{FORM68_SECTIONS.capital}</WizardQuestion>
              <TextField
                label="Tổng số vốn (VNĐ)"
                value={draft.capitalAmount}
                onChangeText={(v) => draft.setField('capitalAmount', v)}
                keyboardType="numeric"
                placeholder="VD: 20000000"
                error={errors.capitalAmount}
              />
              {capital != null ? (
                <p className="text-body-sm text-muted">
                  Bằng chữ: <span className="font-semibold text-text">{vndInWords(capital)}</span>
                </p>
              ) : null}

              <WizardQuestion>{FORM68_SECTIONS.tax}</WizardQuestion>
              <TextField
                label="5.1. Địa chỉ nhận thông báo thuế (nếu khác trụ sở)"
                value={draft.taxNoticeAddress}
                onChangeText={(v) => draft.setField('taxNoticeAddress', v)}
              />
              <div className="grid gap-sm md:grid-cols-2">
                <TextField
                  label="5.2. Ngày bắt đầu hoạt động (nếu có)"
                  value={draft.plannedStartDate}
                  onChangeText={(v) => draft.setField('plannedStartDate', v)}
                  placeholder="YYYY-MM-DD"
                />
                <TextField
                  label="5.3. Tổng số lao động (dự kiến)"
                  value={draft.laborCount}
                  onChangeText={(v) => draft.setField('laborCount', v)}
                  keyboardType="number-pad"
                  error={errors.laborCount}
                />
              </div>
              <p className="text-body-sm text-text">
                5.4. Phương pháp tính thuế GTGT: <strong>Phương pháp kê khai</strong>
                <span className="block text-muted">
                  Phương pháp khoán chỉ áp dụng khi phường cho phép theo quy định thuế hiện hành.
                </span>
              </p>
            </>
          ) : null}

          <div className="xl:hidden">
            <DraftNotice />
          </div>
        </div>
      </div>
    </Screen>
  );
}
