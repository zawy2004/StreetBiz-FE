import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';

import { Button, Icon } from '@/components/common';
import { EmptyState } from '@/components/feedback';
import { AppHeader, Screen } from '@/components/layout';
import { zoneStreetBearings } from '@/features/sidewalk-slots/slot-3d';
import { useAuthStore } from '@/store/auth-store';
import { WardGate } from '../components/WardGate';
import { GridError, GridLoading } from '../components/ops/grid/GridStates';
import { SlotLocationMap } from '../components/ops/grid/SlotLocationMap';
import { SlotPanel } from '../components/ops/grid/SlotPanel';
import { SlotSwitcher } from '../components/ops/grid/SlotSwitcher';
import { SlotTenancyCard } from '../components/ops/grid/SlotTenancyCard';
import { errorMessage, wardConfigApi } from '../ward-config-api';

/**
 * One slot on its own page, opened from the occupancy board: the slot's form (size, facilities,
 * photos, status) beside who rents it. Its place can be shown on a small map, and "Cấu hình lại"
 * opens it on the map editor, where it can be moved and turned. Another slot can be picked from
 * the list.
 */
export function SlotEditScreen() {
  return (
    <WardGate>
      <SlotEditContent />
    </WardGate>
  );
}

function SlotEditContent() {
  const { slotId } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const [showMap, setShowMap] = useState(false);
  const zones = useQuery({ queryKey: ['ward', userId, 'zones'], queryFn: wardConfigApi.listZones });
  // Same key as the occupancy board's grid, so the page opens warm.
  const grid = useQuery({
    queryKey: ['ward', userId, 'slot-grid', null],
    queryFn: () => wardConfigApi.slotGrid(),
  });

  if (zones.isPending || grid.isPending) return <GridLoading />;
  if (zones.error || grid.error)
    return (
      <GridError
        message={errorMessage(zones.error ?? grid.error)}
        onRetry={() => {
          void zones.refetch();
          void grid.refetch();
        }}
      />
    );

  const backToBoard = () => navigate('/ward/slots');
  const slots = grid.data.slots;
  const slot = slots.find((s) => String(s.slotId) === slotId);

  if (!slot) {
    return (
      <Screen width="narrow">
        <AppHeader title="Sửa ô" back />
        <EmptyState
          icon="map-marker-radius-outline"
          title="Không tìm thấy ô này"
          description="Ô có thể đã bị xoá. Quay lại lưới ô để chọn ô khác."
        />
        <Button label="Về lưới ô" variant="outline" fullWidth={false} onPress={backToBoard} />
      </Screen>
    );
  }

  const openSlot = (id: number) => navigate(`/ward/slots/${id}`);

  return (
    <Screen width="wide">
      <AppHeader title="Sửa ô" subtitle={`${slot.slotCode} · ${slot.zoneName}`} back />
      <div className="flex flex-col gap-sm md:flex-row md:items-end md:justify-between">
        <div className="w-full md:max-w-[480px]">
          <SlotSwitcher slots={slots} current={slot} onPick={(s) => openSlot(s.slotId)} />
        </div>
        <div className="flex flex-wrap gap-sm">
          <Button
            label={showMap ? 'Ẩn bản đồ' : 'Xem ô trên bản đồ'}
            variant="outline"
            fullWidth={false}
            icon={<Icon name="map-marker-outline" size={18} color="currentColor" />}
            onPress={() => setShowMap(!showMap)}
          />
          <Button
            label="Cấu hình lại trên lưới ô"
            variant="primary"
            fullWidth={false}
            icon={<Icon name="pencil-outline" size={18} color="currentColor" />}
            onPress={() => navigate(`/ward/slots/editor?slot=${slot.slotId}`)}
          />
        </div>
      </div>

      {showMap && (
        <div className="mt-md">
          <SlotLocationMap
            slot={slot}
            slots={slots}
            features={grid.data.features}
            onPickSlot={(s) => openSlot(s.slotId)}
            onClose={() => setShowMap(false)}
          />
        </div>
      )}

      <div className="mt-md grid items-start gap-md lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <SlotPanel
          key={`${slot.slotId}-${slot.versionToken}`}
          slot={slot}
          zones={zones.data}
          newPosition={null}
          standalone
          streetBearing={zoneStreetBearings(slots).get(slot.zoneId) ?? null}
          onClose={backToBoard}
          onChanged={() => void client.invalidateQueries({ queryKey: ['ward', userId] })}
        />
        <aside className="flex flex-col gap-md lg:sticky lg:top-md">
          <SlotTenancyCard slot={slot} />
        </aside>
      </div>
    </Screen>
  );
}
