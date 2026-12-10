import { useEffect, useRef, useState } from 'react';
import { LegalBasisLink } from '@/features/legal/components/LegalBasisLink';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button, Icon } from '@/components/common';
import { AppHeader, Screen, StickyActions } from '@/components/layout';
import { AiHint } from '@/components/status';
import { showToast } from '@/components/feedback';
import {
  ENTRY_ROUTE,
  errorMessage,
  EVIDENCE_TYPE,
  REGISTRATION_FORM,
  VENDOR_TYPE,
  type ApiEvidenceType,
} from '@/core/api';
import { Form68Preview } from '../components/wizard/Form68Preview';
import { commitments, filingProblems, stepOfField, type FilingProblem } from '../form68';
import { env, isLiveApi } from '@/core/config/env';
import { useMockDb } from '@/mocks/db';
import { useAuthStore } from '@/store/auth-store';
import { useCachedWards } from '../components/cached-data';
import { playOnce, prefersReducedMotion } from '../components/ui-motion';
import { DocPicker } from '../components/wizard/DocPicker';
import {
  DocProgressBadge,
  EvidenceEnvelope,
  NeedChip,
  ReviewSheet,
  SubmitPipeline,
} from '../components/wizard/EvidenceParts';
import { pipelineState, reviewItems } from '../components/wizard/evidence-review';
import { ConsentRow } from '../components/wizard/OwnerParts';
import { DocMiniArt } from '../components/wizard/TypeParts';
import {
  DraftNotice,
  EditingBanner,
  WizardProgress,
  WizardQuestion,
} from '../components/wizard/WizardFrame';
import {
  EVIDENCE_LABELS,
  evidenceFileProblem,
  evidenceSlot,
  missingSlots,
  requiredSlots,
  useNewRegistrationStore,
  type EvidenceSlot,
} from '../new-registration-store';
import { submitRegistrationDraft } from '../submit-registration';
import { REGISTRATIONS_KEY } from '../useRegistrations';
import { afterWizardFiled } from '../voice/voice-filing';
import { VoiceReturnBanner } from '../voice/VoiceReturnBanner';

const DOC_ART: Partial<
  Record<ApiEvidenceType, 'id-front' | 'id-back' | 'license' | 'address' | 'portrait'>
> = {
  IDENTITY_DOCUMENT: 'id-front',
  IDENTITY_DOCUMENT_BACK: 'id-back',
  BUSINESS_LICENSE: 'license',
  ADDRESS_PROOF: 'address',
  PORTRAIT_SELFIE: 'portrait',
  HOUSEHOLD_MEMBER_ID: 'id-front',
};

/**
 * REG-01 step 4: supporting documents, then submit.
 *
 * MSG14 / BR-07: a new application needs both sides of the owner's CCCD; when household
 * members register together, also each member's ID, the members' meeting minutes and the
 * authorisation of the household head. When editing (REG-04) documents already on file
 * are kept, so new ones are optional — typically what the ward asked for.
 */
export function NewRegistrationEvidenceScreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const draft = useNewRegistrationStore();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const registerVendor = useMockDb((s) => s.registerVendor);
  const submitMockRegistration = useMockDb((s) => s.submitRegistration);

  const [error, setError] = useState<string>();
  const [missing, setMissing] = useState<string[]>([]);
  // Every finding of a refused filing (HKD-xx), each a link to the step holding its field.
  const [problems, setProblems] = useState<FilingProblem[]>([]);

  const isEditing = draft.registrationId !== null;
  const household = draft.entryRoute !== ENTRY_ROUTE.exemptItinerant;
  const commitmentList = household
    ? commitments(draft.registrationForm === REGISTRATION_FORM.household, draft.noFixedLocation)
    : [];
  // Lối vào A: the photo of the certificate the household already holds.
  const required = [
    ...requiredSlots(
      draft.householdMembers,
      draft.registrationForm === REGISTRATION_FORM.household,
    ),
    ...(draft.entryRoute === ENTRY_ROUTE.existingCertificate
      ? [
          {
            slot: EVIDENCE_TYPE.businessCertificate,
            type: EVIDENCE_TYPE.businessCertificate,
            label: EVIDENCE_LABELS[EVIDENCE_TYPE.businessCertificate],
          },
        ]
      : []),
  ];
  // When editing, offer the same slots plus proof of address for "more information" requests.
  const slots: EvidenceSlot[] = isEditing
    ? [
        ...required,
        {
          slot: EVIDENCE_TYPE.addressProof,
          type: EVIDENCE_TYPE.addressProof,
          label: EVIDENCE_LABELS[EVIDENCE_TYPE.addressProof],
        },
      ]
    : required;
  const slotKeys = slots.map((s) => s.slot);

  const fileIn = (slot: string) => draft.evidence.find((e) => evidenceSlot(e) === slot);
  const uriFor = (slot: string) => fileIn(slot)?.uri;

  const submission = useMutation({
    mutationFn: submitRegistrationDraft,
    onSuccess: async (registration) => {
      // Began as a voice interview? Keep the officer's [AI] label (no-op otherwise).
      await afterWizardFiled(registration);
      await queryClient.invalidateQueries({ queryKey: REGISTRATIONS_KEY });
      draft.reset();
      if (registration.feeDue) {
        // Bước 4: the ward charges the fee online; the filing goes to the ward once it is paid.
        showToast('Hồ sơ đã sẵn sàng. Nộp lệ phí đăng ký để gửi hồ sơ tới phường.');
        navigate(`/vendor/registrations/${registration.registrationId}`, { replace: true });
        return;
      }
      showToast(isEditing ? 'Đã cập nhật và gửi lại hồ sơ' : 'Đã nộp hồ sơ đăng ký');
      navigate('/vendor/registrations', { replace: true });
    },
    onError: (err) => {
      const found = filingProblems(err);
      setProblems(found);
      setError(
        found.length > 0
          ? `Hồ sơ chưa nộp được: ${found.length} nội dung cần sửa.`
          : errorMessage(err),
      );
    },
  });

  const submit = () => {
    if (!isEditing && (!draft.displayName.trim() || !draft.wardUnitId)) {
      setError(
        'Thông tin bước 1 và 2 chưa đầy đủ (tên hộ kinh doanh, phường/xã). Vui lòng quay lại kiểm tra.',
      );
      return;
    }

    const absent = isEditing ? [] : missingSlots(required, (slot) => !!uriFor(slot));
    setMissing(absent.map((s) => s.slot));
    if (absent.length > 0) {
      setError(`Vui lòng tải: ${absent.map((s) => s.label).join('; ')}.`);
      return;
    }
    if (commitmentList.some((c) => !draft[c.key])) {
      setError(
        'HKD-13: Vui lòng xác nhận đủ các cam kết trong Giấy đề nghị đăng ký hộ kinh doanh.',
      );
      return;
    }
    setError(undefined);
    setProblems([]);

    if (isLiveApi) {
      submission.mutate();
      return;
    }

    submitMock();
    draft.reset();
    showToast('Đã nộp hồ sơ đăng ký');
    navigate('/vendor/registrations', { replace: true });
  };

  /** Offline demo path: write the registration into the mock database. */
  function submitMock() {
    if (!user) return;
    let vendorId = user.vendorId;
    if (!vendorId) {
      const vendor = registerVendor({
        userId: user.id,
        vendor_type: draft.vendorType,
        business_name: draft.displayName,
        owner_name: user.fullName,
        phone: user.phone,
        address: draft.declaredAddress || undefined,
        ward_unit_type: 'Phường Hải Châu',
      });
      vendorId = vendor.id;
      setUser({ ...user, vendorId });
    }
    submitMockRegistration({
      vendorId,
      vendor_type: draft.vendorType,
      business_name: draft.displayName,
      owner_name: user.fullName,
      id_number: '',
      address: draft.declaredAddress || 'Lưu trú tại phường',
      ward_unit_type: 'Phường Hải Châu',
      fast_track: draft.vendorType === VENDOR_TYPE.fixedStorefront,
      evidence: draft.evidence.map((e) => ({ type: e.evidenceType, uri: e.uri, label: e.label })),
    });
  }

  // ---- presentation, read back from the store and the mutation ------------------------------

  const cardRefs = useRef<Partial<Record<string, HTMLDivElement | null>>>({});
  const previousMissing = useRef<string[]>([]);
  // A file the step asked for is missing (after pressing submit): shake it and bring the
  // first one into view. Picking one of them only shrinks the list, which does not shake.
  useEffect(() => {
    const shrank =
      missing.length < previousMissing.current.length &&
      missing.every((t) => previousMissing.current.includes(t));
    previousMissing.current = missing;
    if (missing.length === 0 || shrank) return;
    const first = missing[0];
    const el = first ? cardRefs.current[first] : null;
    el?.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    for (const type of missing) {
      playOnce(
        cardRefs.current[type],
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-6px)' },
          { transform: 'translateX(6px)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 240 },
      );
    }
  }, [missing]);

  const wards = useCachedWards();
  const wardName = wards.find((w) => w.unitId === draft.wardUnitId)?.unitName ?? null;
  const review = reviewItems(draft, wardName);
  const pipeline = pipelineState(
    draft.evidence,
    draft.createdRegistrationId,
    submission.isPending,
    submission.isError,
  );
  const showPipeline = isLiveApi && (submission.isPending || submission.isError);
  const submitLabel = isEditing ? 'Cập nhật & Gửi lại' : 'Nộp hồ sơ';
  // The one file submitRegistrationDraft is uploading right now (it goes in order).
  const uploadingNow = submission.isPending
    ? draft.evidence.find((e) => e.file && !e.uploadedUrl)
    : undefined;
  // Files already in the store that have no slot here (the portrait from step 3) still go with the file.
  const extras = draft.evidence.filter((e) => !slotKeys.includes(evidenceSlot(e)));

  const progressBadge = (slot: string) => {
    const item = fileIn(slot);
    if (!item || !isLiveApi) return undefined;
    if (item.attached) return <DocProgressBadge state="attached" />;
    if (item.uploadedUrl) return <DocProgressBadge state="saved" />;
    if (submission.isPending)
      return (
        <DocProgressBadge
          state={uploadingNow && evidenceSlot(uploadingNow) === slot ? 'uploading' : 'waiting'}
        />
      );
    return undefined;
  };

  return (
    <Screen
      footer={
        <>
          {showPipeline ? <SubmitPipeline pipeline={pipeline} /> : null}
          <StickyActions>
            <Button label={submitLabel} loading={submission.isPending} onPress={submit} />
          </StickyActions>
        </>
      }
    >
      <AppHeader title={isEditing ? 'Cập nhật hồ sơ' : 'Đăng ký kinh doanh'} back />
      <WizardProgress step={4} />
      {isEditing ? <EditingBanner displayName={draft.displayName} /> : null}
      <VoiceReturnBanner />

      <div className="grid items-start gap-lg xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-xl">
        <div className="flex min-w-0 flex-col gap-md">
          <WizardQuestion
            hint={
              isEditing
                ? 'Giấy tờ đã nộp trước đó vẫn được giữ. Chỉ tải thêm giấy tờ nếu phường yêu cầu. Cập nhật sẽ gửi hồ sơ đi duyệt lại.'
                : 'Ảnh JPG, PNG, WEBP hoặc file PDF, tối đa 5 MB mỗi tệp.'
            }
          >
            Giấy tờ minh chứng
          </WizardQuestion>

          {env.enableAiCompliance ? (
            <AiHint title="Tự động điền từ giấy tờ">
              Tải ảnh rõ nét, hệ thống sẽ đọc và đối chiếu thông tin với dữ liệu bạn đã nhập ở bước
              trước.
            </AiHint>
          ) : null}

          <EvidenceEnvelope title="Giấy tờ trong hồ sơ">
            {slots.map(({ slot, type, label, oneOf }) => {
              const item = fileIn(slot);
              const sent = submission.isPending && !!item?.uploadedUrl;
              const need =
                isEditing || type === EVIDENCE_TYPE.addressProof ? 'optional' : 'required';
              return (
                <div
                  key={slot}
                  ref={(el) => {
                    cardRefs.current[slot] = el;
                  }}
                  className={`flex min-w-0 flex-col gap-xs transition-transform duration-[420ms] [transition-timing-function:var(--ease-out)] ${
                    sent ? 'translate-y-1 scale-[.97]' : ''
                  }`}
                >
                  <DocPicker
                    label={label}
                    uri={uriFor(slot)}
                    fileType={item?.file?.type}
                    error={missing.includes(slot)}
                    accept="image/*,application/pdf"
                    validate={evidenceFileProblem}
                    onInvalid={setError}
                    onChange={(uri, file) => {
                      draft.addEvidence({
                        evidenceType: type,
                        ...(slot !== type ? { slot } : {}),
                        uri,
                        file,
                        label,
                      });
                      setMissing((current) => current.filter((s) => s !== slot));
                      setError(undefined);
                    }}
                    onRemove={() => draft.removeEvidence(slot)}
                    need={
                      need !== 'required'
                        ? 'thêm nếu cần'
                        : oneOf
                          ? 'bắt buộc 1 trong 2'
                          : 'bắt buộc'
                    }
                    shape="sheet"
                    badge={progressBadge(slot)}
                    className={item?.attached ? 'ring-[3px] !ring-tertiary' : ''}
                    placeholder={
                      <span className="flex flex-col items-center gap-1">
                        <DocMiniArt
                          kind={DOC_ART[type] ?? 'license'}
                          className="h-14 w-14 md:h-16 md:w-16"
                        />
                        <span className="flex items-center gap-1 text-[12.5px] font-semibold text-primary">
                          <Icon name="camera-plus-outline" size={15} color="currentColor" />
                          Chọn ảnh hoặc PDF
                        </span>
                      </span>
                    }
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[15px] font-semibold leading-5 text-text">{label}</span>
                    <NeedChip need={need} />
                  </div>
                </div>
              );
            })}
            {extras.map((item) => (
              <div key={evidenceSlot(item)} className="flex min-w-0 flex-col gap-xs">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[16px] bg-card shadow-card ring-1 ring-border">
                  {item.file && !item.file.type.startsWith('image/') ? (
                    <span className="flex h-full w-full flex-col items-center justify-center gap-1">
                      <Icon
                        name="file-document-outline"
                        size={30}
                        color="currentColor"
                        className="text-muted"
                      />
                      <span className="text-body-sm font-semibold text-muted">Đã chọn file</span>
                    </span>
                  ) : (
                    <img src={item.uri} alt={item.label} className="h-full w-full object-cover" />
                  )}
                  {progressBadge(evidenceSlot(item)) ? (
                    <span className="absolute bottom-2 left-2">
                      {progressBadge(evidenceSlot(item))}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[15px] font-semibold leading-5 text-text">
                    {item.label}
                  </span>
                  <NeedChip need="fromStep3" />
                </div>
              </div>
            ))}
          </EvidenceEnvelope>

          {slotKeys.includes(EVIDENCE_TYPE.identityDocument) ? (
            <ConsentRow
              checked={draft.biometricConsent}
              onChange={(checked) => draft.setField('biometricConsent', checked)}
              aside={
                draft.biometricConsent ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[12.5px] font-semibold text-[#0B5D33] ring-1 ring-tertiary/40 dark:text-[#8BE3B0]">
                    <Icon name="check" size={13} color="currentColor" />
                    Đã đồng ý ở bước 3
                  </span>
                ) : null
              }
            >
              Tôi đồng ý (đồng ý <strong>riêng</strong> cho mục này) để hệ thống dùng công nghệ nhận
              dạng chữ (OCR) đối chiếu ảnh CCCD. Không đồng ý vẫn nộp hồ sơ được — cán bộ phường sẽ
              đối chiếu giấy tờ thủ công thay vì tự động. <LegalBasisLink anchor="du-lieu" />
            </ConsentRow>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex flex-col gap-xs rounded-[16px] bg-[#FDEBEA] p-md text-[15px] font-medium leading-[22px] text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]"
            >
              <span className="flex items-start gap-sm">
                <Icon
                  name="alert-circle-outline"
                  size={20}
                  color="currentColor"
                  className="mt-0.5 shrink-0"
                />
                <span>{error}</span>
              </span>
              {submission.isError && pipeline.partial ? (
                <span className="ml-[28px] rounded-[12px] bg-[#FFF3D1] p-sm text-[14px] leading-5 text-[#6B4100] dark:bg-[#3A2A08] dark:text-[#FFD27A]">
                  Đã lưu {pipeline.uploaded}/{pipeline.upload.total} giấy tờ
                  {pipeline.created ? ' và đã tạo hồ sơ' : ''}. Bấm “{submitLabel}” lần nữa để gửi
                  nốt, hồ sơ không bị tạo hai lần. Đừng tải lại trang.
                </span>
              ) : null}
            </div>
          ) : null}

          {commitmentList.length > 0 ? (
            <fieldset className="flex flex-col gap-sm rounded-[18px] bg-card p-md ring-1 ring-border">
              <legend className="px-1 text-headline-sm text-text">Tôi xin cam kết</legend>
              {commitmentList.map((c) => (
                <label
                  key={c.key}
                  className="flex cursor-pointer items-start gap-sm text-body-md text-text"
                >
                  <input
                    type="checkbox"
                    checked={draft[c.key]}
                    onChange={(e) => draft.setField(c.key, e.target.checked)}
                    className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
                  />
                  <span>{c.text}</span>
                </label>
              ))}
            </fieldset>
          ) : null}

          {problems.length > 0 ? (
            <section
              aria-label="Nội dung cần sửa"
              className="flex flex-col gap-xs rounded-[18px] bg-[#FDEBEA] p-md text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]"
            >
              <p className="font-semibold">Phường chưa nhận hồ sơ. Bấm từng mục để sửa:</p>
              <ul className="flex flex-col gap-1">
                {problems.map((p, i) => (
                  <li key={`${p.field}-${i}`}>
                    <button
                      type="button"
                      onClick={() => {
                        const step = stepOfField(p.field);
                        if (step !== 'evidence') navigate(`/vendor/registrations/new/${step}`);
                      }}
                      className="text-left text-body-md underline-offset-4 hover:underline"
                    >
                      {p.message}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {household ? <Form68Preview wardName={wardName} /> : null}

          <div className="xl:hidden">
            <ReviewSheet items={review} />
          </div>
          <div className="xl:hidden">
            <DraftNotice />
          </div>
        </div>

        <aside className="hidden min-w-0 flex-col gap-md xl:sticky xl:top-0 xl:flex">
          <ReviewSheet items={review} />
          <DraftNotice />
        </aside>
      </div>
    </Screen>
  );
}
