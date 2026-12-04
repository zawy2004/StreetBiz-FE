import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '@/components/feedback';
import { AppHeader, Screen } from '@/components/layout';
import { errorMessage } from '@/core/api';
import { complianceApi } from '../ward-api';
import { RecordViolationScreen } from './RecordViolationScreen';

/**
 * A violation record opened again, from its notification: the same sheet as right after recording,
 * at step 2. The record is always read afresh, so one sanctioned meanwhile never offers its form.
 */
export function ViolationRecordScreen() {
  const id = Number(useParams().violationId);
  const valid = Number.isSafeInteger(id) && id > 0;
  const query = useQuery({
    queryKey: ['ward', 'violation', id],
    queryFn: () => complianceApi.getViolation(id),
    enabled: valid,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  if (valid && query.data) return <RecordViolationScreen key={id} recorded={query.data} />;
  return (
    <Screen>
      <AppHeader title="Biên bản vi phạm" back />
      {!valid ? (
        <ErrorState message="Không tìm thấy biên bản vi phạm." />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <LoadingState label="Đang tải biên bản" />
      )}
    </Screen>
  );
}
