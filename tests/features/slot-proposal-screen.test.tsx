import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FormGrid, TextField } from '@/components/forms';
import { sideApi } from '@/core/api/side-api';

vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return { ...actual, isLiveApi: true };
});
vi.mock('@/features/business-registrations/useRegistrations', () => ({
  useRegistrations: () => ({
    registrations: [{ registrationId: 9, displayName: 'Quán A' }],
    isLoading: false,
  }),
}));
// The map is a canvas; here a button stands in for a tap on it.
vi.mock('@/features/sidewalk-slots/components/LocationPicker', () => ({
  LocationPicker: ({
    onPick,
  }: {
    onPick: (p: { latitude: number; longitude: number }) => void;
  }) => (
    <button type="button" onClick={() => onPick({ latitude: 16.06, longitude: 108.22 })}>
      cắm mốc
    </button>
  ),
}));
vi.mock('@/services/map/reverse-geocode', () => ({ reverseGeocode: async () => '1 Trần Phú' }));

const { SlotProposalScreen } = await import('@/features/sidewalk-slots/screens/SlotProposalScreen');

const slot = (zoneId: number, zoneName: string, latitude: number) =>
  ({ slotId: zoneId * 10, zoneId, zoneName, latitude, longitude: 108.22 }) as never;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SlotProposalScreen', () => {
  it('chooses no zone before the stake, then the zone nearest it', async () => {
    // The far zone comes first in the answer: it must not be picked for being first.
    vi.spyOn(sideApi, 'searchSlots').mockResolvedValue([
      slot(1, 'Tuyến xa', 16.2),
      slot(2, 'Tuyến gần', 16.061),
    ]);
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <SlotProposalScreen />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole('tab', { name: /Tuyến xa/ });
    expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'cắm mốc' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Tuyến gần'),
    );
    expect(screen.getAllByRole('tab')[0]).toHaveTextContent('Tuyến gần');
  });
});

describe('FormGrid', () => {
  it('gives each field its own column container, so the label never squeezes the box', () => {
    const { container } = render(
      <FormGrid>
        <TextField label="Nghề nghiệp" value="" onChangeText={() => undefined} />
        <TextField label="Địa chỉ" value="" onChangeText={() => undefined} />
      </FormGrid>,
    );
    const columns = [...container.querySelector('.form-grid')!.children];
    expect(columns).toHaveLength(2);
    // The container is the wrapper; the field is inside it, where the container query reaches it.
    columns.forEach((column) => expect(column.classList.contains('field')).toBe(false));
    columns.forEach((column) => expect(column.querySelector('.field')).not.toBeNull());
  });
});
