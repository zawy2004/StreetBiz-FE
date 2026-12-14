import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Button, Icon } from '@/components/common';
import { ConfirmDialog, showToast } from '@/components/feedback';
import { HelpTip, TextField } from '@/components/forms';
import { effectiveBearing } from '@/features/sidewalk-slots/slot-3d';
import { useAuthStore } from '@/store/auth-store';
import type { MapPoint } from '../../SlotGridMap';
import {
  errorMessage,
  isConflict,
  wardConfigApi,
  type SlotFacilities,
  type WardSlot,
  type WardZone,
} from '../../../ward-config-api';
import {
  FacilitiesFields,
  InspectorCard,
  SheetRule,
  SizeGrid,
  WarningAck,
  ZoneSelect,
} from './fields';
import { BearingField } from './BearingField';
import { CheckingLine, PlacementVerdict, VerdictSlip } from './PlacementVerdict';
import { hasBlock, sizeValue, usePlacementCheck } from './placement';
import { SlotHistory } from './SlotHistory';
import { SlotPhotosField } from './SlotPhotosField';
import { SlotInspectorHeader } from './SlotInspectorHeader';

/** A muted explanation line inside the sheet, with an info glyph. */
function Note({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-xs rounded-[12px] bg-sunken px-sm py-xs text-body-md text-text">
      <Icon
        name="information-outline"
        size={18}
        color="currentColor"
        className="mt-0.5 shrink-0 text-muted"
      />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Why the server keeps a slot where it is: only a free one may be moved, turned or resized. */
const GEOMETRY_LOCKED: Record<WardSlot['status'], string> = {
  ACTIVE:
    'Ô đang cho thuê: không dời, xoay hay đổi cỡ được vì hợp đồng ghi vị trí này. Chỉ sửa tiện ích và ngành hàng.',
  PENDING_APPLICATION:
    'Ô đang có đơn chờ duyệt: không dời, xoay hay đổi cỡ được vì đơn xin đúng vị trí này. Chỉ sửa tiện ích và ngành hàng.',
  SUSPENDED: 'Ô đang tạm ngưng: mở lại (Trống) rồi mới dời, xoay hay đổi cỡ được.',
  AVAILABLE: 'Ô này không sửa được vị trí.',
};

export function SlotPanel({
  slot,
  zones,
  newPosition,
  standalone = false,
  streetBearing = null,
  draftBearing,
  onDraftBearing,
  onClose,
  onChanged,
}: {
  slot: WardSlot;
  zones: WardZone[];
  newPosition: MapPoint | null;
  /** Opened on its own page, without the map: the position can only change on the map editor. */
  standalone?: boolean;
  /** The bearing of the street the slot's zone runs along, when the slots there line up. */
  streetBearing?: number | null;
  /**
   * The turn being tried, owned by the map screen so the map's turn handle and this field move
   * together. Left out (the standalone page), the panel keeps it itself.
   */
  draftBearing?: number | null;
  onDraftBearing?: (bearing: number | null) => void;
  onClose: () => void;
  onChanged: (slot: WardSlot) => void;
}) {
  const client = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id);
  const readOnly = slot.source === 'VENDOR_PROPOSED';
  const [zoneId, setZoneId] = useState(slot.zoneId);
  const [width, setWidth] = useState(String(slot.widthMeters ?? 2));
  const [length, setLength] = useState(String(slot.lengthMeters ?? 2));
  const [code, setCode] = useState(slot.slotCode);
  const [facilities, setFacilities] = useState<SlotFacilities>({
    hasPower: slot.hasPower,
    hasWater: slot.hasWater,
    hasTrashBin: slot.hasTrashBin,
    businessCategory: slot.businessCategory,
  });
  const [imageUrls, setImageUrls] = useState<string[]>(slot.imageUrls);
  const [ownDraft, setOwnDraft] = useState<number | null>(null);
  const turning = draftBearing !== undefined ? draftBearing : ownDraft;
  const setTurning = onDraftBearing ?? setOwnDraft;
  const bearingChanged = turning != null && turning !== (slot.bearingDegrees ?? null);
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  // Display only: the conflict message stays on the sheet (the toast goes away) while it is stale.
  const [conflictNote, setConflictNote] = useState<string | null>(null);
  const w = sizeValue(width);
  const l = sizeValue(length);
  const position = newPosition ?? { latitude: slot.latitude, longitude: slot.longitude };
  const geometryChanged =
    !!newPosition ||
    zoneId !== slot.zoneId ||
    w !== slot.widthMeters ||
    l !== slot.lengthMeters ||
    bearingChanged ||
    code.trim() !== slot.slotCode;
  const check = usePlacementCheck(
    zoneId,
    geometryChanged ? position : null,
    w,
    l,
    slot.slotId,
    bearingChanged ? turning : undefined,
  );
  const issues = geometryChanged ? (check.data?.issues ?? []) : [];
  const onError = (error: unknown) => {
    showToast(errorMessage(error));
    if (isConflict(error)) {
      setConflictNote(errorMessage(error));
      void client.invalidateQueries({ queryKey: ['ward', userId] });
    }
  };

  const save = useMutation({
    mutationFn: () =>
      wardConfigApi.updateSlot(slot, {
        zoneId,
        latitude: position.latitude,
        longitude: position.longitude,
        widthMeters: w!,
        lengthMeters: l!,
        slotCode: code.trim(),
        bearingDegrees: bearingChanged ? turning : undefined,
        ...facilities,
        imageUrls,
        acknowledgeWarnings: issues.length > 0,
        warningReason: issues.length > 0 ? reason.trim() : null,
      }),
    onSuccess: (result) => {
      showToast('Đã lưu ô');
      onChanged(result.slot);
    },
    onError,
  });
  const status = useMutation({
    mutationFn: (next: 'AVAILABLE' | 'SUSPENDED') =>
      wardConfigApi.setSlotStatus(slot, next, statusReason.trim()),
    onSuccess: (updated) => {
      showToast('Đã đổi trạng thái ô');
      setStatusReason('');
      onChanged(updated);
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: () => wardConfigApi.deleteSlot(slot),
    onSuccess: () => {
      showToast('Đã xoá ô');
      void client.invalidateQueries({ queryKey: ['ward', userId] });
      onClose();
    },
    onError,
  });

  const canSave =
    !readOnly &&
    w != null &&
    l != null &&
    code.trim() &&
    (!geometryChanged || (check.data && !hasBlock(issues))) &&
    (issues.length === 0 || (ack && reason.trim()));
  const canToggle = slot.status === 'AVAILABLE' || slot.status === 'SUSPENDED';

  return (
    <InspectorCard
      header={
        <SlotInspectorHeader
          slot={slot}
          action={<Button label="Đóng" variant="ghost" fullWidth={false} onPress={onClose} />}
        />
      }
    >
      {conflictNote && (
        <p
          role="alert"
          className="flex items-start gap-xs rounded-[12px] bg-[#FDEBEA] px-sm py-xs text-body-md font-semibold text-[#8F1717] dark:bg-[#3A1414] dark:text-[#FF9A90]"
        >
          <Icon
            name="alert-octagon-outline"
            size={18}
            color="currentColor"
            className="mt-0.5 shrink-0"
          />
          <span className="min-w-0">{conflictNote}</span>
        </p>
      )}
      {readOnly && <Note>Ô do hộ đề xuất: xử lý ở luồng duyệt đề xuất, không sửa tại đây.</Note>}
      {!readOnly && !slot.canEditGeometry && <Note>{GEOMETRY_LOCKED[slot.status]}</Note>}
      {!readOnly && (
        <>
          <SheetRule>Ảnh ô</SheetRule>
          <SlotPhotosField value={imageUrls} onChange={setImageUrls} />
        </>
      )}
      {slot.canEditGeometry && (
        <>
          {standalone ? null : (
            <p
              className={`flex items-center gap-xs rounded-[12px] px-sm py-xs text-body-md ${
                newPosition ? 'bg-tint-primary font-semibold text-primary' : 'bg-sunken text-text'
              }`}
            >
              <Icon name="map-marker-outline" size={18} color="currentColor" className="shrink-0" />
              <span>
                Chạm bản đồ hoặc kéo chấm của ô để dời ô. {newPosition ? 'Đã chọn vị trí mới.' : ''}
              </span>
            </p>
          )}
          <TextField label="Mã ô" value={code} onChangeText={setCode} maxLength={30} />
          <ZoneSelect zones={zones} value={zoneId} onChange={setZoneId} />
          <SizeGrid columns={2}>
            <TextField
              label="Rộng (m)"
              value={width}
              onChangeText={setWidth}
              keyboardType="numeric"
            />
            <TextField
              label="Dài (m)"
              value={length}
              onChangeText={setLength}
              keyboardType="numeric"
            />
          </SizeGrid>
          <BearingField
            value={turning ?? effectiveBearing(slot, streetBearing)}
            streetBearing={streetBearing}
            own={turning != null || slot.bearingDegrees != null}
            onChange={setTurning}
          />
        </>
      )}
      {!readOnly && (
        <>
          <SheetRule>Tiện ích</SheetRule>
          <FacilitiesFields value={facilities} onChange={setFacilities} />
        </>
      )}
      {geometryChanged && (check.isFetching || check.data) && (
        <VerdictSlip>
          {check.isFetching && <CheckingLine />}
          <PlacementVerdict check={check.data} />
        </VerdictSlip>
      )}
      <WarningAck issues={issues} ack={ack} reason={reason} onAck={setAck} onReason={setReason} />
      {!readOnly && (
        <Button
          label="Lưu ô"
          variant="approve"
          disabled={!canSave}
          loading={save.isPending}
          onPress={() => save.mutate()}
        />
      )}

      {canToggle && (
        <div className="flex flex-col gap-sm border-t border-border pt-md">
          <SheetRule>
            {slot.status === 'AVAILABLE'
              ? 'Tạm ngưng ô (thi công, sửa vỉa hè…)'
              : 'Mở lại ô cho thuê'}
          </SheetRule>
          <TextField
            label={slot.status === 'AVAILABLE' ? 'Lý do tạm ngưng' : 'Lý do mở lại'}
            value={statusReason}
            onChangeText={setStatusReason}
            maxLength={500}
          />
          <Button
            label={slot.status === 'AVAILABLE' ? 'Tạm ngưng ô' : 'Mở lại ô'}
            variant="outline"
            disabled={!statusReason.trim()}
            loading={status.isPending}
            onPress={() => status.mutate(slot.status === 'AVAILABLE' ? 'SUSPENDED' : 'AVAILABLE')}
          />
        </div>
      )}
      {slot.status === 'PENDING_APPLICATION' && (
        <div className="border-t border-border pt-md">
          <Note>Ô có đơn thuê chờ xử lý: duyệt hoặc từ chối ở Hộp duyệt trước khi tạm ngưng.</Note>
        </div>
      )}
      {slot.status === 'ACTIVE' && (
        <div className="border-t border-border pt-md">
          <Note>
            Ô đang có hợp đồng: muốn dừng, đình chỉ hoặc thu hồi giấy phép ở mục Tuần tra.
          </Note>
        </div>
      )}
      {slot.canHardDelete ? (
        <Button label="Xoá ô" variant="danger" onPress={() => setConfirmDelete(true)} />
      ) : (
        !readOnly && (
          <p className="relative flex items-center gap-1 text-body-sm text-muted">
            Không xoá được ô này
            <HelpTip text="Ô đã có lịch sử (đơn, hợp đồng, vi phạm…) nên không xoá được; dùng Tạm ngưng." />
          </p>
        )
      )}

      <div className="flex flex-col gap-sm border-t border-border pt-sm">
        <Button
          label={showHistory ? 'Ẩn lịch sử thay đổi' : 'Lịch sử thay đổi'}
          variant="ghost"
          fullWidth={false}
          icon={<Icon name="history" size={18} color="currentColor" />}
          onPress={() => setShowHistory(!showHistory)}
        />
        {showHistory && <SlotHistory slotId={slot.slotId} zones={zones} />}
      </div>
      <ConfirmDialog
        visible={confirmDelete}
        title={`Xoá ô ${slot.slotCode}?`}
        description="Chỉ xoá ô vẽ nhầm, chưa từng phát sinh giao dịch."
        confirmLabel="Xoá"
        confirmVariant="danger"
        onConfirm={() => {
          setConfirmDelete(false);
          remove.mutate();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </InspectorCard>
  );
}
