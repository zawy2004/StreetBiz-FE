import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { CopyButton } from '@/components/common';
import { vendorRegistrationApi } from '@/core/api';
import { DISPOSED_EVIDENCE_URL } from '@/core/security/disposed-evidence';
import { EvidencePreview } from '@/features/business-registrations/components/EvidencePreview';
import { CaseDocuments } from '@/features/ward-administration/components/CaseDocuments';
import { EvidenceLightTable } from '@/features/ward-administration/components/review/RegistrationParts';
import { wardApi } from '@/features/ward-administration/ward-api';

vi.mock('@/core/config/env', () => ({
  env: { apiBaseUrl: 'https://api.example.test/api', useMockApi: false, appEnv: 'test' },
  isDev: true,
  isLiveApi: true,
}));

/**
 * BR-47 / PRI-06: the retention sweep deletes expired CCCD photos and leaves a marker in
 * `fileUrl`. Every evidence tile must say so in words, and must never try to fetch the marker.
 */

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const LABEL = 'Đã huỷ theo hạn lưu trữ';

describe('evidence disposed under the retention rule', () => {
  it('the ward case documents label it and fetch only the files that still exist', async () => {
    const document = vi.spyOn(wardApi, 'document').mockResolvedValue('blob:kept');
    render(
      <CaseDocuments
        documents={[
          { evidenceType: 'ID_CARD_FRONT', fileUrl: DISPOSED_EVIDENCE_URL, uploadedAt: '2024-01-02T00:00:00Z' },
          { evidenceType: 'PORTRAIT', fileUrl: '/api/uploads/evidence/7/kept.jpg', uploadedAt: '2026-11-02T00:00:00Z' },
        ]}
      />,
    );

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    await waitFor(() => expect(document).toHaveBeenCalledTimes(1));
    expect(document).toHaveBeenCalledWith('/api/uploads/evidence/7/kept.jpg');
  });

  it('the ward review gallery labels it instead of "Chưa có ảnh"', () => {
    render(
      <EvidenceLightTable
        evidence={[{ evidenceId: 1, type: 'ID_CARD_FRONT', label: 'CCCD mặt trước', fileUrl: DISPOSED_EVIDENCE_URL }]}
      />,
    );

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.queryByText('Chưa có ảnh')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it("the household's own preview labels it without downloading", () => {
    const download = vi.spyOn(vendorRegistrationApi, 'downloadEvidenceFile');
    render(<EvidencePreview evidence={{ evidenceType: 'ID_CARD_FRONT', fileUrl: DISPOSED_EVIDENCE_URL }} />);

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });
});

describe('CopyButton', () => {
  it('copies the exact value and is named after it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<CopyButton value="MOMO-123456" what="mã giao dịch" />);

    fireEvent.click(screen.getByRole('button', { name: 'Sao chép mã giao dịch' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('MOMO-123456'));
  });
});
