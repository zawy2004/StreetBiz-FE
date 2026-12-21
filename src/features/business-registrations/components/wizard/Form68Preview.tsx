import { useState } from 'react';

import { Button, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import { errorMessage, REGISTRATION_FORM, vendorRegistrationApi } from '@/core/api';
import { isLiveApi } from '@/core/config/env';
import { saveFile } from '@/core/utils/save-file';
import { commitments, FORM68_SECTIONS, householdBusinessName, vndInWords } from '../../form68';
import { parseVndAmount, useNewRegistrationStore } from '../../new-registration-store';

const or = (v: string | null | undefined) => (v && v.trim() ? v.trim() : '……');

/**
 * "Xem lại": the draft laid out as Mẫu số 1 prints it (quốc hiệu, kính gửi, the owner, the seven
 * sections, the commitments), so the household reads what the ward will receive. Once the draft is
 * saved on the server it can be downloaded as .docx or .pdf, exactly as the ward prints it.
 */
export function Form68Preview({ wardName }: { wardName: string | null }) {
  const d = useNewRegistrationStore();
  const [busy, setBusy] = useState<'docx' | 'pdf' | null>(null);
  const household = d.registrationForm === REGISTRATION_FORM.household;
  const capital = parseVndAmount(d.capitalAmount);
  const savedId = d.registrationId ?? d.createdRegistrationId;
  const members = d.householdMembers.filter((m) => m.fullName.trim());

  const download = async (format: 'docx' | 'pdf') => {
    if (!savedId || busy) return;
    setBusy(format);
    try {
      saveFile(
        await vendorRegistrationApi.downloadDocument(savedId, format),
        `DangKyHKD_${savedId}.${format}`,
      );
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Bản xem trước Mẫu số 1" className="flex flex-col gap-sm">
      <div className="rounded-[6px] bg-white p-md font-serif text-[13px] leading-[1.55] text-[#111C2B] shadow-card ring-1 ring-border">
        <p className="text-right text-[11px]">Mẫu số 1</p>
        <p className="text-center font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p className="text-center font-bold">Độc lập - Tự do - Hạnh phúc</p>
        <p className="mt-sm text-center text-[15px] font-bold">
          GIẤY ĐỀ NGHỊ ĐĂNG KÝ HỘ KINH DOANH
        </p>
        <p className="text-center">
          Kính gửi: Ủy ban nhân dân {wardName ? wardName.replace(/^Phường/i, 'phường') : '……'}
        </p>
        <p className="mt-sm">
          Sinh ngày: {or(d.ownerDateOfBirth)} · Giới tính:{' '}
          {d.ownerGender === 'MALE' ? 'Nam' : d.ownerGender === 'FEMALE' ? 'Nữ' : '……'}
        </p>
        <p>
          Dân tộc: {or(d.ownerEthnicity)} · Quốc tịch: {or(d.ownerNationality)}
        </p>
        <p>Nơi thường trú: {or(d.permanentAddress)}</p>
        <p>Nơi ở hiện tại: {or(d.currentAddress || d.permanentAddress)}</p>
        <p className="mt-xs font-bold">
          {FORM68_SECTIONS.name}: {householdBusinessName(d.displayName)}
        </p>
        <p className="font-bold">{FORM68_SECTIONS.premises}:</p>
        <p>
          {or(d.declaredAddress)} · Điện thoại: {or(d.hqPhone)} · [{d.noFixedLocation ? 'X' : ' '}]
          Không kinh doanh tại trụ sở
        </p>
        <p className="font-bold">{FORM68_SECTIONS.lines}:</p>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              {['STT', 'Tên ngành', 'Mã ngành', 'Ngành chính'].map((h) => (
                <th key={h} className="border border-[#566173] px-1 font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {d.businessLines
              .filter((l) => l.lineName.trim())
              .map((l, i) => (
                <tr key={i}>
                  <td className="border border-[#566173] px-1 text-center">{i + 1}</td>
                  <td className="border border-[#566173] px-1">{l.lineName}</td>
                  <td className="border border-[#566173] px-1 text-center">{l.lineCode}</td>
                  <td className="border border-[#566173] px-1 text-center">
                    {l.isMain ? 'X' : ''}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="font-bold">{FORM68_SECTIONS.capital}:</p>
        <p>
          {capital != null
            ? `${capital.toLocaleString('vi-VN')} đồng (${vndInWords(capital)})`
            : '……'}
        </p>
        <p className="font-bold">{FORM68_SECTIONS.tax}:</p>
        <p>
          5.1: {or(d.taxNoticeAddress)} · 5.2: {or(d.plannedStartDate)} · 5.3: {or(d.laborCount)} ·
          5.4: Phương pháp kê khai
        </p>
        <p className="font-bold">{FORM68_SECTIONS.form}:</p>
        <p>
          [{household ? ' ' : 'X'}] Cá nhân · [{household ? 'X' : ' '}] Các thành viên hộ gia đình
        </p>
        {household ? (
          <>
            <p className="font-bold">{FORM68_SECTIONS.members}:</p>
            <ol className="list-decimal pl-md">
              {members.map((m, i) => (
                <li key={i}>
                  {m.fullName} · {or(m.dateOfBirth)} · {or(m.idNumber)}
                </li>
              ))}
            </ol>
          </>
        ) : null}
        <p className="mt-xs font-bold">Tôi xin cam kết:</p>
        <ul className="list-disc pl-md">
          {commitments(household, d.noFixedLocation).map((c) => (
            <li key={c.key}>{c.text}</li>
          ))}
        </ul>
        <p className="mt-sm text-right font-bold">CHỦ HỘ KINH DOANH</p>
        <p className="text-right italic">(Ký và ghi họ tên)</p>
        <p className="mt-sm text-center text-[11px] italic">
          Bản mô phỏng phục vụ đồ án – không có giá trị pháp lý.
        </p>
      </div>
      {isLiveApi && savedId ? (
        <div className="flex flex-wrap gap-sm">
          {(['docx', 'pdf'] as const).map((format) => (
            <Button
              key={format}
              label={`Tải .${format}`}
              variant="outline"
              fullWidth={false}
              size="sm"
              loading={busy === format}
              icon={<Icon name="download" size={16} color="currentColor" />}
              onPress={() => void download(format)}
            />
          ))}
        </div>
      ) : (
        <p className="text-body-sm text-muted">
          Sau khi lưu hồ sơ, bạn tải được bản .docx/.pdf đúng mẫu.
        </p>
      )}
    </section>
  );
}
