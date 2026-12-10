import { useId } from 'react';

import { Icon } from '@/components/common';
import { TextField } from '@/components/forms';
import { ENTRY_ROUTE, VENDOR_TYPE, type ApiEntryRoute, type ApiVendorType } from '@/core/api';

type Route = { value: ApiEntryRoute; title: string; text: string; basis: string };

/** The three ways into StreetBiz (Bước 2), each with one sentence and its legal basis. */
const ENTRY_ROUTES: Route[] = [
  {
    value: ENTRY_ROUTE.existingCertificate,
    title: 'Tôi đã có Giấy chứng nhận hộ kinh doanh',
    text: 'Nhập mã số hộ kinh doanh và tải ảnh giấy chứng nhận; phường đối chiếu rồi xác nhận, không thu lệ phí.',
    basis: 'Giấy chứng nhận đã cấp theo Nghị định 168/2025/NĐ-CP',
  },
  {
    value: ENTRY_ROUTE.newRegistration,
    title: 'Đăng ký hộ kinh doanh mới',
    text: 'Kê khai theo Mẫu số 1; phường tiếp nhận, kiểm tra trong 03 ngày làm việc và cấp giấy chứng nhận.',
    basis: 'Điều 99 Nghị định 168/2025/NĐ-CP; Mẫu số 1 Phụ lục II Thông tư 68/2025/TT-BTC',
  },
  {
    value: ENTRY_ROUTE.exemptItinerant,
    title: 'Bán hàng rong, không phải đăng ký',
    text: 'Người bán rong, quà vặt, kinh doanh lưu động thu nhập thấp không phải đăng ký hộ kinh doanh; chỉ cần danh tính, ngành hàng và cam kết an toàn thực phẩm.',
    basis: 'Khoản 3 Điều 82 Nghị định 168/2025/NĐ-CP (trừ ngành, nghề kinh doanh có điều kiện)',
  },
];

/** Bước 0: which way in. The exempt route is offered only to an itinerant seller. */
export function EntryRouteChoice({
  value,
  vendorType,
  onChange,
}: {
  value: ApiEntryRoute;
  vendorType: ApiVendorType;
  onChange: (route: ApiEntryRoute) => void;
}) {
  const headingId = useId();
  const routes = ENTRY_ROUTES.filter(
    (r) => r.value !== ENTRY_ROUTE.exemptItinerant || vendorType === VENDOR_TYPE.itinerant,
  );
  return (
    <fieldset aria-labelledby={headingId} className="flex flex-col gap-sm">
      <legend id={headingId} className="mb-xs text-headline-sm text-text">
        Bạn đến StreetBiz theo đường nào?
      </legend>
      {routes.map((r) => {
        const active = r.value === value;
        return (
          <label
            key={r.value}
            className={`flex cursor-pointer items-start gap-sm rounded-[18px] p-md ring-1 transition-colors ${
              active
                ? 'bg-tint-primary ring-2 ring-primary'
                : 'bg-card ring-border hover:bg-sunken/60'
            }`}
          >
            <input
              type="radio"
              name="entry-route"
              value={r.value}
              checked={active}
              onChange={() => onChange(r.value)}
              className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
            />
            <span className="min-w-0">
              <span className="block text-[17px] font-semibold leading-6 text-text">{r.title}</span>
              <span className="mt-0.5 block text-body-md text-text/80">{r.text}</span>
              <span className="mt-1 flex items-center gap-1 text-body-sm text-muted">
                <Icon name="information-outline" size={14} color="currentColor" />
                {r.basis}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Lối vào A: the certificate the household already holds, as printed on it. */
export function ExistingCertificateFields({
  code,
  issuedOn,
  issuer,
  onChange,
}: {
  code: string;
  issuedOn: string;
  issuer: string;
  onChange: (
    field: 'householdBusinessCode' | 'existingCertificateIssuedOn' | 'existingCertificateIssuer',
    value: string,
  ) => void;
}) {
  return (
    <div className="flex flex-col gap-sm rounded-[18px] bg-card p-md ring-1 ring-border">
      <p className="text-body-md font-semibold text-text">
        Thông tin trên Giấy chứng nhận đăng ký hộ kinh doanh
      </p>
      <TextField
        label="Mã số hộ kinh doanh"
        value={code}
        onChangeText={(v) => onChange('householdBusinessCode', v)}
      />
      <TextField
        label="Ngày cấp"
        value={issuedOn}
        onChangeText={(v) => onChange('existingCertificateIssuedOn', v)}
        placeholder="YYYY-MM-DD"
      />
      <TextField
        label="Cơ quan cấp"
        value={issuer}
        onChangeText={(v) => onChange('existingCertificateIssuer', v)}
        placeholder="VD: Phòng Kinh tế UBND phường Hải Châu"
      />
      <p className="text-body-sm text-muted">Ảnh giấy chứng nhận được tải ở bước Giấy tờ.</p>
    </div>
  );
}

/** Lối vào C: the seller declares the low-income exemption and no conditional line. */
export function ExemptDeclaration({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-sm rounded-[18px] bg-card p-md ring-1 ring-border">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-[rgb(var(--c-primary))]"
      />
      <span className="text-body-md text-text">
        Tôi bán hàng rong, quà vặt hoặc kinh doanh lưu động có thu nhập thấp theo mức Ủy ban nhân
        dân thành phố quy định, và không kinh doanh ngành, nghề có điều kiện. Kết quả là{' '}
        <strong>hồ sơ người bán</strong>, không phải hộ kinh doanh.
      </span>
    </label>
  );
}
