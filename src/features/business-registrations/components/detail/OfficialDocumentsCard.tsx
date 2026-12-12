import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { Button, Icon } from '@/components/common';
import { showToast } from '@/components/feedback';
import { errorMessage, vendorRegistrationApi, type ApiRegistrationDocument } from '@/core/api';
import { saveFile } from '@/core/utils/save-file';

type Group = {
  key: string;
  label: string;
  number: string;
  createdAt: string;
  files: ApiRegistrationDocument[];
};

/** One row per issued document (number + kind), each offered as PDF and DOCX. */
function groupDocuments(documents: ApiRegistrationDocument[]): Group[] {
  const groups = new Map<string, Group>();
  for (const d of documents) {
    const key = `${d.kind}|${d.documentNumber}|${d.createdAt.slice(0, 16)}`;
    const group =
      groups.get(key) ??
      groups
        .set(key, {
          key,
          label: d.kindLabel,
          number: d.documentNumber,
          createdAt: d.createdAt,
          files: [],
        })
        .get(key)!;
    group.files.push(d);
  }
  return [...groups.values()];
}

/**
 * Bước 6: the documents the ward and the tax office issued for this file — the receipt, any
 * supplement notice, the certificate (with its QR) and the tax-office notice.
 */
export function OfficialDocumentsCard({ registrationId }: { registrationId: number }) {
  const headingId = useId();
  const [busy, setBusy] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ['vendor-registrations', registrationId, 'documents'],
    queryFn: () => vendorRegistrationApi.listDocuments(registrationId),
  });
  const groups = groupDocuments(query.data ?? []);
  if (groups.length === 0) return null;

  const download = async (file: ApiRegistrationDocument) => {
    if (busy) return;
    setBusy(file.id);
    try {
      saveFile(
        await vendorRegistrationApi.downloadIssuedDocument(registrationId, file.id),
        file.fileName,
      );
    } catch (err) {
      showToast(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-[24px] bg-card p-md shadow-card ring-1 ring-border md:p-lg"
    >
      <h2 id={headingId} className="font-sign text-[21px] font-extrabold leading-tight text-text">
        Văn bản của hồ sơ
      </h2>
      <ul className="flex flex-col gap-sm">
        {groups.map((g) => (
          <li key={g.key} className="flex flex-wrap items-center justify-between gap-sm">
            <span className="min-w-0">
              <span className="block text-body-md font-semibold text-text">{g.label}</span>
              <span className="block text-body-sm text-muted">
                Số {g.number} · {new Date(g.createdAt).toLocaleString('vi-VN')}
              </span>
            </span>
            <span role="group" aria-label={`Tải ${g.label}`} className="flex gap-xs">
              {g.files.map((f) => (
                <Button
                  key={f.id}
                  label={f.format}
                  variant="outline"
                  fullWidth={false}
                  loading={busy === f.id}
                  icon={<Icon name="download" size={18} color="currentColor" />}
                  onPress={() => void download(f)}
                />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-body-sm text-muted">
        Văn bản do hệ thống mô phỏng phát hành để minh hoạ quy trình, không thay thế văn bản của cơ
        quan nhà nước.
      </p>
    </section>
  );
}
