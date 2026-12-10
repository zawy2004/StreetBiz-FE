import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button, formatVnd, Icon } from '@/components/common';
import { SelectField, TextField } from '@/components/forms';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { OWNER_GENDER, REGISTRATION_FORM } from '@/core/api';
import { IdCardScanner, type AiFilledKey } from '../components/IdCardScanner';
import { focusFirstError, prefersReducedMotion } from '../components/ui-motion';
import { ownerRequirements, type OwnerSection } from '../components/wizard/owner-progress';
import {
  AiField,
  ConsentRow,
  FormSheet,
  MoneyEcho,
  SectionRail,
  type RailItem,
} from '../components/wizard/OwnerParts';
import { DraftNotice, EditingBanner, WizardProgress } from '../components/wizard/WizardFrame';
import { parseVndAmount, useNewRegistrationStore } from '../new-registration-store';
import { VoiceReturnBanner } from '../voice/VoiceReturnBanner';

const SECTIONS: { id: string; section: OwnerSection; label: string }[] = [
  { id: 'reg-owner-scan', section: 'scan', label: 'Quét CCCD [AI]' },
  { id: 'reg-owner-person', section: 'owner', label: 'Chủ hộ' },
  { id: 'reg-owner-members', section: 'members', label: 'Chủ thể & thành viên' },
  { id: 'reg-owner-commitment', section: 'commitment', label: 'Cam kết ATTP' },
];

/**
 * REG-01 step 3: chủ hộ kinh doanh + ngành nghề + cam kết ATTP.
 *
 * Field set mirrors Mẫu số 01 Phụ lục II, Thông tư 68/2025/TT-BTC (Giấy đề nghị đăng ký hộ
 * kinh doanh, hiệu lực 01/07/2025) -- StreetBiz's registration record stands in for that real
 * government form, so it collects the same fields rather than only what the ward sidewalk-use
 * check needs. Individual/household street-food vendors are exempt from the formal Giấy chứng
 * nhận cơ sở đủ điều kiện ATTP, but must still commit to food-safety conditions -- that
 * commitment (not a certificate upload) is the checkbox at the bottom of this screen.
 */
export function NewRegistrationOwnerScreen() {
  const navigate = useNavigate();
  const draft = useNewRegistrationStore();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  // Which fields OCR filled; a field loses its [AI] tag once the person edits it (BR-42).
  const [aiFilled, setAiFilled] = useState<Set<AiFilledKey>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(SECTIONS[0]?.id ?? null);
  const formRef = useRef<HTMLDivElement>(null);

  const submit = () => {
    const next: Record<string, string | undefined> = {};
    if (!draft.ownerDateOfBirth)
      next.ownerDateOfBirth = 'Vui lòng nhập ngày sinh của chủ hộ kinh doanh.';
    if (!draft.ownerGender) next.ownerGender = 'Vui lòng chọn giới tính.';
    if (!draft.ownerNationality.trim()) next.ownerNationality = 'Vui lòng nhập quốc tịch.';
    if (!draft.idExpiryDate) next.idExpiryDate = 'Vui lòng nhập ngày hết hạn của thẻ căn cước.';
    if (!draft.permanentAddress.trim())
      next.permanentAddress = 'Vui lòng nhập nơi thường trú theo căn cước.';
    if (aiFilled.size > 0 && !draft.ocrConfirmed)
      next.ocrConfirmed =
        'HKD-01: Vui lòng soát lại và xác nhận các thông tin đã điền sẵn từ ảnh căn cước.';
    if (draft.ownerEthnicity.trim() && !draft.ethnicityConsent)
      next.ethnicityConsent =
        'Dân tộc là dữ liệu cá nhân nhạy cảm: vui lòng đồng ý hoặc để trống ô dân tộc.';
    if (
      draft.registrationForm === REGISTRATION_FORM.household &&
      draft.householdMembers.filter((m) => m.fullName.trim()).length < 2
    )
      next.registrationForm =
        'HKD-09: Hộ gia đình cùng đăng ký cần ít nhất 2 người trong bảng thành viên (dòng đầu là chủ hộ).';
    if (!draft.foodSafetyCommitment)
      next.foodSafetyCommitment = 'Vui lòng xác nhận cam kết an toàn thực phẩm.';

    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    // The legacy contact address mirrors "Nơi ở hiện tại".
    draft.setField('contactAddress', draft.currentAddress);
    draft.setField('idType', 'CCCD');
    navigate('/vendor/registrations/new/details');
  };

  // After a submit that flagged something, bring the first flagged field into view
  // (presentation only: what and when `submit` validates is unchanged).
  useEffect(() => {
    if (Object.values(errors).some(Boolean)) focusFirstError(formRef.current);
  }, [errors]);

  // Highlight the section on screen in the rail.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActiveId(top.target.id);
      },
      { rootMargin: '-15% 0px -60% 0px' },
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const jump = (id: string) => {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    setActiveId(id);
  };

  // Opened at a section ("Sửa" on the voice confirm card links to #reg-owner-business).
  const { hash } = useLocation();
  useEffect(() => {
    const id = hash.slice(1);
    if (SECTIONS.some((s) => s.id === id)) jump(id);
  }, [hash]);

  const clearAi = (key: AiFilledKey) =>
    setAiFilled((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  const aiOrder = (key: AiFilledKey) => [...aiFilled].indexOf(key);

  const requirements = ownerRequirements(draft);
  const filledCount = requirements.filter((r) => r.filled).length;
  const railItems: RailItem[] = SECTIONS.map((s) => {
    const reqs = requirements.filter((r) => r.section === s.section);
    const hasError = reqs.some((r) => errors[r.key]);
    let state: RailItem['state'];
    if (s.section === 'scan') {
      const has = (t: string) => draft.evidence.some((e) => e.evidenceType === t);
      state = has('IDENTITY_DOCUMENT') && has('IDENTITY_DOCUMENT_BACK') ? 'done' : 'optional';
    } else if (s.section === 'members') {
      state = draft.householdMembers.length > 0 ? 'done' : 'optional';
    } else {
      state = hasError ? 'error' : reqs.every((r) => r.filled) ? 'done' : 'todo';
    }
    return { ...s, state };
  });

  return (
    <Screen
      footer={
        <StickyActions>
          <Button label="Tiếp tục" onPress={submit} />
        </StickyActions>
      }
    >
      <AppHeader title="Đăng ký kinh doanh" back />
      <WizardProgress step={2} />
      {draft.registrationId ? <EditingBanner displayName={draft.displayName} /> : null}
      <VoiceReturnBanner />
      <SectionRail
        variant="chips"
        items={railItems}
        activeId={activeId}
        filled={filledCount}
        total={requirements.length}
        onJump={jump}
      />

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,1fr)_280px] xl:gap-xl">
        <div ref={formRef} className="flex min-w-0 max-w-[680px] flex-col gap-lg">
          <IdCardScanner
            id="reg-owner-scan"
            onExtracted={(keys) => setAiFilled((current) => new Set([...current, ...keys]))}
          />

          <FormSheet
            id="reg-owner-person"
            number={1}
            title="Thông tin chủ hộ kinh doanh (theo CCCD)"
          >
            <div className="form-grid grid grid-cols-1 gap-x-md gap-y-md md:grid-cols-2">
              <AiField
                filled={aiFilled.has('ownerDateOfBirth')}
                order={aiOrder('ownerDateOfBirth')}
              >
                <TextField
                  label="Ngày sinh"
                  value={draft.ownerDateOfBirth}
                  onChangeText={(v) => {
                    draft.setField('ownerDateOfBirth', v);
                    clearAi('ownerDateOfBirth');
                  }}
                  placeholder="YYYY-MM-DD"
                  error={errors.ownerDateOfBirth}
                />
              </AiField>
              <AiField filled={aiFilled.has('ownerGender')} order={aiOrder('ownerGender')}>
                <div
                  data-field-error={errors.ownerGender ? 'true' : undefined}
                  className="flex flex-col gap-1.5"
                >
                  <SelectField
                    label="Giới tính"
                    layout="inline"
                    value={draft.ownerGender || undefined}
                    onChange={(v) => {
                      draft.setField('ownerGender', v);
                      clearAi('ownerGender');
                    }}
                    // Mẫu số 1 prints the gender on the card: Nam or Nữ.
                    options={[
                      { value: OWNER_GENDER.male, label: 'Nam' },
                      { value: OWNER_GENDER.female, label: 'Nữ' },
                    ]}
                  />
                  {errors.ownerGender ? <FieldError>{errors.ownerGender}</FieldError> : null}
                </div>
              </AiField>
              <AiField filled={aiFilled.has('ownerEthnicity')} order={aiOrder('ownerEthnicity')}>
                <TextField
                  label="Dân tộc"
                  value={draft.ownerEthnicity}
                  onChangeText={(v) => {
                    draft.setField('ownerEthnicity', v);
                    clearAi('ownerEthnicity');
                  }}
                  placeholder="VD: Kinh"
                />
                <label className="mt-1 flex items-start gap-xs text-body-sm text-text">
                  <input
                    type="checkbox"
                    checked={draft.ethnicityConsent}
                    onChange={(e) => draft.setField('ethnicityConsent', e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[rgb(var(--c-primary))]"
                  />
                  <span>
                    Tôi đồng ý cho ghi dân tộc (dữ liệu nhạy cảm), chỉ dùng để in đúng Mẫu số 1.
                    {errors.ethnicityConsent ? (
                      <span className="block font-medium text-error">
                        {errors.ethnicityConsent}
                      </span>
                    ) : null}
                  </span>
                </label>
              </AiField>
              <AiField
                filled={aiFilled.has('ownerNationality')}
                order={aiOrder('ownerNationality')}
              >
                <TextField
                  label="Quốc tịch"
                  value={draft.ownerNationality}
                  onChangeText={(v) => {
                    draft.setField('ownerNationality', v);
                    clearAi('ownerNationality');
                  }}
                  error={errors.ownerNationality}
                />
              </AiField>
              <TextField
                label="Có giá trị đến (ngày hết hạn căn cước)"
                value={draft.idExpiryDate}
                onChangeText={(v) => draft.setField('idExpiryDate', v)}
                placeholder="YYYY-MM-DD"
                error={errors.idExpiryDate}
              />
              <div className="min-w-0 md:col-span-2">
                <AiField
                  filled={aiFilled.has('permanentAddress')}
                  order={aiOrder('permanentAddress')}
                >
                  <TextField
                    label="Nơi thường trú (theo căn cước)"
                    value={draft.permanentAddress}
                    onChangeText={(v) => {
                      draft.setField('permanentAddress', v);
                      clearAi('permanentAddress');
                    }}
                    error={errors.permanentAddress}
                  />
                </AiField>
              </div>
              <div className="min-w-0 md:col-span-2">
                <TextField
                  label="Nơi ở hiện tại (nếu khác nơi thường trú)"
                  value={draft.currentAddress}
                  onChangeText={(v) => draft.setField('currentAddress', v)}
                />
              </div>
            </div>
            {aiFilled.size > 0 || draft.ocrConfirmed ? (
              <div
                data-field-error={errors.ocrConfirmed ? 'true' : undefined}
                className="mt-md flex flex-col gap-xs rounded-[14px] bg-[#FFF3D1] p-sm text-[#6B4100] dark:bg-[#3A2A08] dark:text-[#FFD27A]"
              >
                <p className="text-body-md">
                  Các ô có nhãn <strong>AI đọc – cần kiểm tra</strong> được điền từ ảnh căn cước.
                  Hãy soát từng ô với thẻ của bạn.
                </p>
                <Button
                  label={draft.ocrConfirmed ? 'Đã xác nhận thông tin đúng' : 'Tôi đã kiểm tra đúng'}
                  variant={draft.ocrConfirmed ? 'outline' : 'primary'}
                  fullWidth={false}
                  icon={<Icon name="check" size={18} color="currentColor" />}
                  onPress={() => draft.setField('ocrConfirmed', true)}
                />
                {errors.ocrConfirmed ? <FieldError>{errors.ocrConfirmed}</FieldError> : null}
              </div>
            ) : null}
          </FormSheet>

          <FormSheet
            id="reg-owner-members"
            number={2}
            title="6–7. Chủ thể thành lập và thành viên hộ gia đình"
          >
            <RegistrationFormChoice error={errors.registrationForm} />
            {draft.registrationForm === REGISTRATION_FORM.household ? <HouseholdMembers /> : null}
          </FormSheet>

          <FormSheet id="reg-owner-commitment" number={3} title="Cam kết an toàn thực phẩm">
            <ConsentRow
              checked={draft.foodSafetyCommitment}
              onChange={(checked) => draft.setField('foodSafetyCommitment', checked)}
              invalid={!!errors.foodSafetyCommitment}
            >
              Tôi cam kết bảo đảm điều kiện an toàn thực phẩm trong quá trình kinh doanh (hộ kinh
              doanh nhỏ lẻ được miễn Giấy chứng nhận cơ sở đủ điều kiện ATTP nhưng vẫn phải tự chịu
              trách nhiệm đáp ứng các điều kiện an toàn thực phẩm theo quy định).
            </ConsentRow>
            {errors.foodSafetyCommitment ? (
              <div className="mt-xs">
                <FieldError>{errors.foodSafetyCommitment}</FieldError>
              </div>
            ) : null}
          </FormSheet>

          <div className="xl:hidden">
            <DraftNotice />
          </div>
        </div>

        <aside className="hidden min-w-0 flex-col gap-md xl:sticky xl:top-0 xl:flex">
          <SectionRail
            variant="column"
            items={railItems}
            activeId={activeId}
            filled={filledCount}
            total={requirements.length}
            onJump={jump}
          />
          <DraftNotice />
        </aside>
      </div>
    </Screen>
  );
}

/** A validation line set apart for reading in sunlight; the words are the baseline's. */
function FieldError({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-1.5 text-body-sm font-medium text-error">
      <Icon
        name="alert-circle-outline"
        size={16}
        color="currentColor"
        className="mt-0.5 shrink-0"
      />
      {children}
    </p>
  );
}

/** Mẫu số 1 mục 6: one person, or the members of a household (who then fill mục 7). */
function RegistrationFormChoice({ error }: { error?: string }) {
  const value = useNewRegistrationStore((s) => s.registrationForm);
  const setField = useNewRegistrationStore((s) => s.setField);
  const members = useNewRegistrationStore((s) => s.householdMembers);
  const addHouseholdMember = useNewRegistrationStore((s) => s.addHouseholdMember);
  const updateHouseholdMember = useNewRegistrationStore((s) => s.updateHouseholdMember);
  const choose = (form: typeof value) => {
    setField('registrationForm', form);
    if (form === REGISTRATION_FORM.household && members.length === 0) {
      // Ghi chú 5 of the form: the owner is the first row of the members table.
      const s = useNewRegistrationStore.getState();
      addHouseholdMember();
      updateHouseholdMember(0, {
        dateOfBirth: s.ownerDateOfBirth,
        gender: s.ownerGender,
        nationality: s.ownerNationality,
        ethnicity: s.ownerEthnicity,
        permanentAddress: s.permanentAddress,
        currentAddress: s.currentAddress,
        relationshipToOwner: 'Chủ hộ',
      });
    }
  };
  return (
    <div data-field-error={error ? 'true' : undefined} className="mb-md flex flex-col gap-xs">
      <div className="flex flex-wrap gap-md text-body-md text-text">
        {[
          { v: REGISTRATION_FORM.individual, label: 'Cá nhân' },
          { v: REGISTRATION_FORM.household, label: 'Các thành viên hộ gia đình' },
        ].map((o) => (
          <label key={o.v} className="inline-flex min-h-11 cursor-pointer items-center gap-xs">
            <input
              type="radio"
              name="registration-form"
              checked={value === o.v}
              onChange={() => choose(o.v)}
              className="h-5 w-5 accent-[rgb(var(--c-primary))]"
            />
            {o.label}
          </label>
        ))}
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
    </div>
  );
}

/**
 * "Sổ hộ": one row per household member who puts capital in. With four or more
 * rows each folds to a one-line summary and opens to edit. Adding one focuses its
 * name; removing one is immediate, as before.
 */
function HouseholdMembers() {
  const members = useNewRegistrationStore((s) => s.householdMembers);
  const capitalAmount = useNewRegistrationStore((s) => s.capitalAmount);
  const addHouseholdMember = useNewRegistrationStore((s) => s.addHouseholdMember);
  const updateHouseholdMember = useNewRegistrationStore((s) => s.updateHouseholdMember);
  const removeHouseholdMember = useNewRegistrationStore((s) => s.removeHouseholdMember);
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const nameRefs = useRef<(HTMLInputElement | HTMLTextAreaElement | null)[]>([]);
  const previousCount = useRef(members.length);

  useEffect(() => {
    if (members.length > previousCount.current) {
      const last = members.length - 1;
      setOpenIdx(last);
      window.setTimeout(() => nameRefs.current[last]?.focus(), 0);
    }
    previousCount.current = members.length;
  }, [members.length]);

  const compact = members.length >= 4;
  const contributions = members.reduce(
    (sum, m) => sum + (parseVndAmount(m.capitalContribution) ?? 0),
    0,
  );
  const capital = parseVndAmount(capitalAmount);

  return (
    <div className="flex flex-col gap-sm">
      {members.length === 0 ? (
        <p className="text-body-md text-muted">
          Chưa có thành viên nào. Bỏ qua mục này nếu chỉ một mình chủ hộ góp vốn.
        </p>
      ) : null}

      {members.map((m, idx) => {
        const initial = m.fullName.trim().charAt(0).toUpperCase() || String(idx + 1);
        const isOpen = !compact || openIdx === idx;
        return (
          <div
            key={idx}
            className="sb-rise flex flex-col gap-sm rounded-[18px] bg-sunken/50 p-sm ring-1 ring-border md:p-md"
          >
            <div className="flex items-center gap-sm">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFF3E8] font-sign text-[17px] font-extrabold text-primary ring-1 ring-brand/30 dark:bg-[#2A2420]"
              >
                {initial}
              </span>
              <p className="min-w-0 flex-1 truncate text-[15px] font-semibold text-text">
                {m.fullName.trim() || `Thành viên ${idx + 1}`}
                {!isOpen ? (
                  <span className="block truncate text-body-sm font-normal text-muted">
                    {[
                      m.relationshipToOwner,
                      m.capitalContribution &&
                        formatVnd(parseVndAmount(m.capitalContribution) ?? 0),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Chưa điền đủ'}
                  </span>
                ) : null}
              </p>
              {compact ? (
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="flex h-11 shrink-0 items-center gap-1 rounded-[10px] px-sm text-label font-semibold text-primary hover:bg-tint-primary"
                >
                  {isOpen ? 'Thu gọn' : 'Sửa'}
                  <span className="sr-only"> thành viên {idx + 1}</span>
                </button>
              ) : null}
            </div>
            {isOpen ? (
              <>
                <div className="form-grid grid grid-cols-1 gap-x-md gap-y-sm md:grid-cols-2">
                  <div className="min-w-0 md:col-span-2">
                    <TextField
                      ref={(el) => {
                        nameRefs.current[idx] = el;
                      }}
                      label="Họ tên"
                      value={m.fullName}
                      onChangeText={(v) => updateHouseholdMember(idx, { fullName: v })}
                    />
                  </div>
                  <div className="min-w-0">
                    <TextField
                      label="Ngày sinh"
                      value={m.dateOfBirth}
                      onChangeText={(v) => updateHouseholdMember(idx, { dateOfBirth: v })}
                      placeholder="YYYY-MM-DD"
                    />
                  </div>
                  <div className="min-w-0">
                    <TextField
                      label="Quan hệ với chủ hộ"
                      value={m.relationshipToOwner}
                      onChangeText={(v) => updateHouseholdMember(idx, { relationshipToOwner: v })}
                      placeholder="VD: Vợ, chồng, con"
                    />
                  </div>
                  <div className="min-w-0">
                    <TextField
                      label="Số định danh cá nhân"
                      value={m.idNumber}
                      onChangeText={(v) => updateHouseholdMember(idx, { idNumber: v })}
                      keyboardType="numeric"
                    />
                  </div>
                  <div className="min-w-0">
                    <SelectField
                      label="Giới tính"
                      layout="inline"
                      value={m.gender || undefined}
                      onChange={(v) => updateHouseholdMember(idx, { gender: v })}
                      options={[
                        { value: OWNER_GENDER.male, label: 'Nam' },
                        { value: OWNER_GENDER.female, label: 'Nữ' },
                      ]}
                    />
                  </div>
                  <div className="min-w-0">
                    <TextField
                      label="Quốc tịch"
                      value={m.nationality}
                      onChangeText={(v) => updateHouseholdMember(idx, { nationality: v })}
                    />
                  </div>
                  <div className="min-w-0">
                    <TextField
                      label="Dân tộc"
                      value={m.ethnicity}
                      onChangeText={(v) => updateHouseholdMember(idx, { ethnicity: v })}
                    />
                  </div>
                  <div className="min-w-0 md:col-span-2">
                    <TextField
                      label="Nơi thường trú"
                      value={m.permanentAddress}
                      onChangeText={(v) => updateHouseholdMember(idx, { permanentAddress: v })}
                    />
                  </div>
                  <div className="min-w-0 md:col-span-2">
                    <TextField
                      label="Nơi ở hiện tại"
                      value={m.currentAddress}
                      onChangeText={(v) => updateHouseholdMember(idx, { currentAddress: v })}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-xs">
                    <TextField
                      label="Vốn góp (VNĐ)"
                      value={m.capitalContribution}
                      onChangeText={(v) => updateHouseholdMember(idx, { capitalContribution: v })}
                      keyboardType="numeric"
                    />
                    <MoneyEcho text={m.capitalContribution} />
                  </div>
                </div>
                <div className="sm:max-w-[220px]">
                  <Button
                    label="Xoá thành viên"
                    variant="outline"
                    icon={<Icon name="trash-can-outline" size={18} color="currentColor" />}
                    onPress={() => removeHouseholdMember(idx)}
                  />
                </div>
              </>
            ) : null}
          </div>
        );
      })}

      {members.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-sm gap-y-1 rounded-[14px] bg-[#FFF3E8] px-sm py-xs text-body-md text-text dark:bg-[#2A2420]">
          <span>
            Tổng vốn góp của thành viên:{' '}
            <strong className="font-sign font-bold font-tabular">{formatVnd(contributions)}</strong>
          </span>
          {capital != null ? (
            <span className="text-muted">
              trên vốn kinh doanh{' '}
              <span className="font-sign font-bold text-text font-tabular">
                {formatVnd(capital)}
              </span>
            </span>
          ) : null}
        </p>
      ) : null}

      <Button
        label="+ Thêm thành viên hộ gia đình"
        variant="outline"
        onPress={addHouseholdMember}
      />
    </div>
  );
}
