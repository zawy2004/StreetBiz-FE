import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';

import { Spinner } from '@/components/common';
import { findLiveRegistration } from '../live-registration';
import { useNewRegistrationStore } from '../new-registration-store';
import { useRegistrations } from '../useRegistrations';

/**
 * BR-06 / HKD-03: the new-registration wizard opens only for an account without a live file, so
 * nobody fills in a whole Mẫu số 1 just to be refused at "Nộp hồ sơ". Editing the account's own
 * file (the wizard loaded with its registrationId) is always allowed. The backend still refuses a
 * second file with 409; this only stops the vendor earlier.
 */
export function NewRegistrationGuard({ children }: { children: ReactNode }) {
  const editingId = useNewRegistrationStore((s) => s.registrationId);
  const { registrations, isLoading } = useRegistrations();

  if (editingId != null) return <>{children}</>;
  if (isLoading) {
    return (
      <div className="flex justify-center py-2xl text-muted">
        <Spinner size={24} />
      </div>
    );
  }
  if (findLiveRegistration(registrations)) {
    return <Navigate to="/vendor/registrations" replace />;
  }
  return <>{children}</>;
}
