import { useState } from 'react';

import { showToast } from '@/components/feedback';
import { sideApi, SideApiError } from '@/core/api/side-api';
import { saveFile } from '@/core/utils/save-file';

/**
 * SIDE-05: downloads the rental contract as a .docx the backend fills in from the ward's and
 * the household's records. `downloadingId` is the contract being fetched, so a list can show
 * the wait on that one card.
 */
export function useContractDocument() {
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const download = async (contractId: number) => {
    if (downloadingId !== null) return;
    setDownloadingId(contractId);
    try {
      saveFile(await sideApi.contractDocument(contractId), `HopDongThueO_${contractId}.docx`);
    } catch (err) {
      showToast(
        err instanceof SideApiError ? err.message : 'Không tải được hợp đồng. Thử lại sau.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return { download, downloadingId };
}
