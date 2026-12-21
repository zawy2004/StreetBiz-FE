import { useState } from 'react';

import { Button } from '@/components/common';
import { ConfirmDialog } from '@/components/feedback';
import { TextField } from '@/components/forms';
import { errorMessage, wardPersonalDataApi } from '@/core/api';

/**
 * Bước 10: the number is masked by default; the officer handling the file may see it in full
 * after stating why. The backend logs each view (PersonalDataAccessLogs).
 */
export function RevealIdNumber({ registrationId }: { registrationId: number }) {
  const [open, setOpen] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [full, setFull] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (full) {
    return (
      <span className="font-sign text-[16px] font-bold tracking-[0.02em] font-tabular text-text">
        {full}
      </span>
    );
  }
  return (
    <>
      <Button
        label="Xem đầy đủ"
        size="sm"
        variant="ghost"
        fullWidth={false}
        onPress={() => setOpen(true)}
      />
      <ConfirmDialog
        visible={open}
        title="Xem số định danh đầy đủ"
        description="Lần xem này được ghi nhật ký cùng mục đích bạn nhập."
        confirmLabel="Xem"
        busy={busy}
        error={error}
        confirmDisabled={purpose.trim().length < 10}
        onCancel={() => {
          setOpen(false);
          setError(undefined);
        }}
        onConfirm={async () => {
          setBusy(true);
          try {
            const result = await wardPersonalDataApi.revealIdNumber(registrationId, purpose.trim());
            setFull(result.idNumber);
            setOpen(false);
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <TextField
          label="Mục đích (ít nhất 10 ký tự)"
          value={purpose}
          onChangeText={setPurpose}
          maxLength={500}
        />
      </ConfirmDialog>
    </>
  );
}
