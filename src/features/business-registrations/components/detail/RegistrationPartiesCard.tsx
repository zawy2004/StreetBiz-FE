import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Button } from '@/components/common';
import { showToast } from '@/components/feedback';
import { Field, inputShellClass, PhoneField, TextField } from '@/components/forms';
import {
  errorMessage,
  REGISTRATION_FORM,
  vendorRegistrationApi,
  type ApiFoodSafety,
  type ApiRegistration,
} from '@/core/api';
import { toLocalPhone } from '@/core/utils/phone';
import { saveFile } from '@/core/utils/save-file';

const cardClass =
  'flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg';

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('vi-VN') : '';
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <Field htmlFor={id} label={label}>
      <input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputShellClass()} h-12 w-full px-sm text-body-lg text-text`}
      />
    </Field>
  );
}

/** Bước 7: ATTP-01 (street food signs a commitment) and ATTP-02 (other food holds a certificate). */
function FoodSafetySection({
  registrationId,
  editable,
}: {
  registrationId: number;
  editable: boolean;
}) {
  const client = useQueryClient();
  const key = ['vendor-registrations', registrationId, 'food-safety'];
  const query = useQuery({
    queryKey: key,
    queryFn: () => vendorRegistrationApi.getFoodSafety(registrationId),
  });
  const [number, setNumber] = useState('');
  const [issuedOn, setIssuedOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const done = (data: ApiFoodSafety) => client.setQueryData(key, data);
  const sign = useMutation({
    mutationFn: () => vendorRegistrationApi.signFoodSafetyCommitment(registrationId),
    onSuccess: (data) => {
      done(data);
      showToast('Đã ký bản cam kết an toàn thực phẩm.');
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const certify = useMutation({
    mutationFn: () =>
      vendorRegistrationApi.setFoodSafetyCertificate(registrationId, {
        certificateNumber: number.trim(),
        issuedOn,
        expiresOn,
      }),
    onSuccess: (data) => {
      done(data);
      showToast('Đã lưu giấy chứng nhận an toàn thực phẩm.');
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const download = async () => {
    try {
      saveFile(
        await vendorRegistrationApi.downloadFoodSafetyCommitment(registrationId),
        `cam-ket-attp-${registrationId}.pdf`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  const data = query.data;
  if (!data || data.mode === 'NOT_APPLICABLE') return null;

  return (
    <div className="flex flex-col gap-sm">
      <h3 className="text-title-sm font-bold text-text">An toàn thực phẩm — {data.modeLabel}</h3>
      {data.notices.map((n) => (
        <p
          key={n.code}
          role="note"
          className="rounded-[14px] bg-tint-accent p-sm text-body-md text-text"
        >
          <strong>{n.code}:</strong> {n.message}
        </p>
      ))}
      {data.mode === 'COMMITMENT' ? (
        data.commitmentAt ? (
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span className="text-body-md text-text">
              Đã ký cam kết ngày {formatDate(data.commitmentAt)}.
            </span>
            <Button label="Tải bản cam kết (PDF)" variant="outline" size="sm" onPress={download} />
          </div>
        ) : (
          <div className="flex flex-col gap-xs">
            <p className="text-body-sm text-muted">
              Chưa có mẫu thống nhất – Điều 17 NĐ 46/2026. StreetBiz lập bản cam kết theo nội dung
              chung; bạn ký trong ứng dụng.
            </p>
            {editable ? (
              <Button
                label="Ký bản cam kết"
                loading={sign.isPending}
                onPress={() => sign.mutate()}
              />
            ) : null}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-sm">
          {data.certificateNumber ? (
            <p className="text-body-md text-text">
              Giấy chứng nhận số {data.certificateNumber}, cấp ngày{' '}
              {formatDate(data.certificateIssuedOn)}, hết hạn{' '}
              {formatDate(data.certificateExpiresOn)}. Ảnh giấy chứng nhận tải lên ở phần giấy tờ
              minh chứng.
            </p>
          ) : null}
          {editable ? (
            <>
              <TextField
                label="Số giấy chứng nhận"
                value={number}
                onChangeText={setNumber}
                maxLength={50}
              />
              <DateField label="Ngày cấp" value={issuedOn} onChange={setIssuedOn} />
              <DateField label="Ngày hết hạn" value={expiresOn} onChange={setExpiresOn} />
              <Button
                label="Lưu giấy chứng nhận"
                variant="outline"
                disabled={!number.trim() || !issuedOn || !expiresOn}
                loading={certify.isPending}
                onPress={() => certify.mutate()}
              />
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Bước 7: someone else files for the household head, who confirms in their own account (HKD-11). */
function FilerSection({ registrationId, editable }: { registrationId: number; editable: boolean }) {
  const client = useQueryClient();
  const key = ['vendor-registrations', registrationId, 'filer'];
  const query = useQuery({
    queryKey: key,
    queryFn: () => vendorRegistrationApi.getFiler(registrationId),
  });
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState('');
  const save = useMutation({
    mutationFn: (clear: boolean) =>
      vendorRegistrationApi.setFiler(
        registrationId,
        clear ? null : toLocalPhone(phone),
        clear ? null : relationship.trim(),
      ),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ['vendor-registrations', registrationId] });
    },
    onError: (err) => showToast(errorMessage(err)),
  });
  const filer = query.data;
  if (!filer && !editable) return null;

  return (
    <div className="flex flex-col gap-sm">
      <h3 className="text-title-sm font-bold text-text">Nộp hồ sơ thay chủ hộ</h3>
      {filer ? (
        <>
          <p className="text-body-md text-text">
            Chủ hộ: {filer.ownerName} ({filer.ownerPhoneMasked})
            {filer.relationship ? ` — quan hệ: ${filer.relationship}` : ''}.
          </p>
          <p className="text-body-md text-text">
            {filer.ownerConfirmedAt
              ? `Chủ hộ đã xác nhận ngày ${formatDate(filer.ownerConfirmedAt)}.`
              : 'Chờ chủ hộ xác nhận trong tài khoản StreetBiz của mình (không gửi SMS).'}{' '}
            {filer.authorizationOnFile
              ? 'Đã có giấy ủy quyền.'
              : 'Cần tải lên giấy ủy quyền nộp hồ sơ ở phần giấy tờ.'}
          </p>
          {editable ? (
            <Button
              label="Tôi là chủ hộ, tự nộp"
              variant="ghost"
              size="sm"
              loading={save.isPending}
              onPress={() => save.mutate(true)}
            />
          ) : null}
        </>
      ) : (
        <>
          <p className="text-body-sm text-muted">
            Nếu bạn nộp thay, nhập số điện thoại tài khoản StreetBiz của chủ hộ. Chủ hộ xác nhận
            trong ứng dụng trước khi hồ sơ được nộp.
          </p>
          <PhoneField label="Số điện thoại chủ hộ" value={phone} onChangeText={setPhone} />
          <TextField
            label="Quan hệ với chủ hộ"
            value={relationship}
            onChangeText={setRelationship}
            placeholder="Ví dụ: Con"
            maxLength={50}
          />
          <Button
            label="Lưu người nộp thay"
            variant="outline"
            disabled={!phone.trim() || !relationship.trim()}
            loading={save.isPending}
            onPress={() => save.mutate(false)}
          />
        </>
      )}
    </div>
  );
}

/** Bước 7: food safety, filing on behalf, and the household authorisation template (HKD-10). */
export function RegistrationPartiesCard({
  registration,
  editable,
}: {
  registration: ApiRegistration;
  editable: boolean;
}) {
  const headingId = useId();
  const id = registration.registrationId;
  const household = registration.registrationForm === REGISTRATION_FORM.household;
  const template = async () => {
    try {
      saveFile(
        await vendorRegistrationApi.downloadHouseholdAuthorizationTemplate(id),
        `uy-quyen-chu-ho-${id}.docx`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    }
  };

  return (
    <section aria-labelledby={headingId} className={cardClass}>
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Người nộp và điều kiện kèm theo
      </h2>
      <FoodSafetySection registrationId={id} editable={editable} />
      <FilerSection registrationId={id} editable={editable} />
      {household && editable ? (
        <div className="flex flex-col gap-xs">
          <h3 className="text-title-sm font-bold text-text">Văn bản ủy quyền của hộ</h3>
          <p className="text-body-sm text-muted">
            Hộ kinh doanh cần biên bản họp hoặc văn bản ủy quyền cho chủ hộ (HKD-10). Tải mẫu đã
            điền sẵn thành viên, in, ký rồi tải lên ở phần giấy tờ.
          </p>
          <Button label="Tải mẫu ủy quyền (DOCX)" variant="outline" size="sm" onPress={template} />
        </div>
      ) : null}
    </section>
  );
}
