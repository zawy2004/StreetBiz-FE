import { useEffect, useMemo, useState } from 'react';
import MapGL, { Marker, type MapEvent } from '@goongmaps/goong-map-react';
import '@goongmaps/goong-js/dist/goong-js.css';

import { env } from '@/core/config/env';
import type { SidewalkSlot } from '@/core/api/side-api';
import { palette } from '@/theme';
import { DEFAULT_CENTER } from '../map-constants';
import { MAP_MAX_ZOOM } from '../map-rail';
import { zoneStreetBearings } from '../slot-3d';
import {
  sceneStyle,
  slotBlocks,
  slotPins,
  type SceneSlot,
  type SceneSlotStatus,
} from '../slot-scene';
import {
  SCENE_MAP_OPTIONS,
  SCENE_MAX_ZOOM,
  SCENE_PITCH,
  useSceneCamera,
  type SceneViewport,
} from '../useSceneCamera';
import {
  GOONG_MAP_DEFAULT_PROPS,
  GOONG_MARKER_DEFAULT_PROPS,
  useMapBaseLayer,
} from './GoongMapBaseLayers';
import { MapRail, type RailButton } from './MapRail';
import { SlotBlocks, SlotPins } from './SceneLayers';

export type PickedPosition = { latitude: number; longitude: number };

/** The slot being proposed, drawn at the stake once its zone (street) and size are known. */
export type ProposalShape = {
  zoneId: number | null;
  widthMeters: number | null;
  lengthMeters: number | null;
};

type Props = {
  position: PickedPosition | null;
  /** Bump to re-centre the map on `position`, e.g. after the GPS fix; tapping the map never re-centres it. */
  viewKey: number;
  onPick: (position: PickedPosition) => void;
  /** The slots already on the grid around, so the stake is placed beside them, not on them. */
  slots?: readonly SidewalkSlot[];
  proposal?: ProposalShape;
};

// Six decimals is about 10 cm, which is all the database column keeps.
const round = (value: number) => Math.round(value * 1e6) / 1e6;

/** The proposal's own id in the scene: no real slot has it. */
const PROPOSAL_ID = -1;

const STATUSES: readonly SceneSlotStatus[] = [
  'AVAILABLE',
  'PENDING_APPLICATION',
  'ACTIVE',
  'SUSPENDED',
];
const toScene = (s: SidewalkSlot): SceneSlot => ({
  slotId: s.slotId,
  zoneId: s.zoneId,
  slotCode: s.slotCode,
  status: (STATUSES as readonly string[]).includes(s.slotStatus)
    ? (s.slotStatus as SceneSlotStatus)
    : 'AVAILABLE',
  latitude: s.latitude,
  longitude: s.longitude,
  widthMeters: s.widthMeters,
  lengthMeters: s.lengthMeters,
  bearingDegrees: s.bearingDegrees ?? null,
});

/**
 * A map where a tap places the pin; it starts on the pilot area until there is a position. "3D"
 * tilts it into the street scene of the slot map: the slots already there stand as blocks (taller
 * = taken) among the buildings and house numbers, and the proposed slot as an orange block of the
 * typed size, so a stake on top of a neighbour shows before the ward has to say so.
 */
export function LocationPicker({ position, viewKey, onPick, slots = [], proposal }: Props) {
  const [mapStyle, , layerMode, isDark, setLayerMode] = useMapBaseLayer();
  const camera = useSceneCamera({
    latitude: position ? position.latitude : DEFAULT_CENTER[0],
    longitude: position ? position.longitude : DEFAULT_CENTER[1],
    zoom: position ? 18 : 16,
  });
  const { viewport, centreOn } = camera;
  const [raised, setRaised] = useState(false);

  // A new key (GPS fix, address search) re-centres on the position; a tap never does.
  useEffect(() => {
    if (position) centreOn(position, 18);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey]);

  const scene = useMemo(() => slots.map(toScene), [slots]);
  // Fitted on the real slots only: the stake must not bend its street's line.
  const bearings = useMemo(() => zoneStreetBearings(scene), [scene]);
  const proposalZone = proposal?.zoneId ?? null;
  const withProposal = useMemo<SceneSlot[]>(
    () =>
      position
        ? [
            ...scene,
            {
              slotId: PROPOSAL_ID,
              zoneId: proposalZone ?? PROPOSAL_ID,
              slotCode: 'Ô đề xuất',
              status: 'PENDING_APPLICATION',
              latitude: position.latitude,
              longitude: position.longitude,
              widthMeters: proposal?.widthMeters ?? null,
              lengthMeters: proposal?.lengthMeters ?? null,
              bearingDegrees: null,
            },
          ]
        : scene,
    [scene, position, proposalZone, proposal?.widthMeters, proposal?.lengthMeters],
  );
  // GeoJSON handed to the map keeps its identity between renders (panning re-renders this).
  const blocks = useMemo(
    () => slotBlocks(withProposal, bearings, { selectedId: PROPOSAL_ID }),
    [withProposal, bearings],
  );
  const pins = useMemo(() => slotPins(withProposal, { selectedId: PROPOSAL_ID }), [withProposal]);
  const sceneMapStyle = useMemo(() => sceneStyle(layerMode, isDark), [layerMode, isDark]);

  const streetBearing = proposalZone == null ? null : (bearings.get(proposalZone) ?? null);
  const toggleRaised = () => {
    const next = !raised;
    setRaised(next);
    camera.tilt(next, streetBearing);
  };
  const maxZoom = raised && layerMode === 'street' ? SCENE_MAX_ZOOM : MAP_MAX_ZOOM;
  const rail: RailButton[][] = [
    [
      {
        label: layerMode === 'satellite' ? 'Về bản đồ đường phố' : 'Xem ảnh vệ tinh',
        icon: 'satellite',
        pressed: layerMode === 'satellite',
        onPress: () => setLayerMode(layerMode === 'satellite' ? 'street' : 'satellite'),
      },
      {
        label: raised ? 'Về bản đồ phẳng (2D)' : 'Xem 3D: dựng ô và nhà thành khối',
        icon: 'cube-outline',
        text: '3D',
        pressed: raised,
        onPress: toggleRaised,
      },
    ],
    [
      { label: 'Phóng to', icon: 'plus', onPress: () => camera.zoomBy(1, maxZoom) },
      { label: 'Thu nhỏ', icon: 'minus', onPress: () => camera.zoomBy(-1, maxZoom) },
      ...(raised && Math.abs(viewport.bearing) > 0.5
        ? [
            {
              label: 'Quay về hướng Bắc',
              icon: 'compass-outline' as const,
              onPress: camera.resetNorth,
            },
          ]
        : []),
    ],
  ];

  return (
    <div className="location-picker-map relative h-[300px] overflow-hidden rounded-[16px] md:h-[380px] xl:h-[420px]">
      <MapGL
        {...GOONG_MAP_DEFAULT_PROPS}
        {...viewport}
        {...camera.transitionProps}
        maxPitch={SCENE_PITCH}
        maxZoom={maxZoom}
        mapOptions={SCENE_MAP_OPTIONS}
        width="100%"
        height="100%"
        onViewportChange={(v: SceneViewport) => camera.onUserMove(v)}
        mapStyle={raised ? sceneMapStyle : mapStyle}
        goongApiAccessToken={env.goongMaptilesKey}
        onClick={(event: MapEvent) =>
          onPick({ latitude: round(event.lngLat[1]), longitude: round(event.lngLat[0]) })
        }
      >
        <SlotBlocks data={blocks} raised={raised} />
        <SlotPins data={pins} visible={raised} />
        {position && (
          <Marker
            {...GOONG_MARKER_DEFAULT_PROPS}
            latitude={position.latitude}
            longitude={position.longitude}
            offsetLeft={-11}
            offsetTop={-46}
          >
            {/* A survey stake, striped orange and white with a flag; it drops in each time it moves. */}
            <div
              key={`${position.latitude},${position.longitude}`}
              className="sb-pop relative h-[48px] w-[22px]"
              style={{ filter: 'drop-shadow(0 3px 3px rgba(17,28,43,.35))' }}
            >
              <span
                aria-hidden="true"
                className="sb-ping absolute -bottom-3 -left-px h-6 w-6 rounded-full"
                style={{ background: 'rgb(255 106 31 / 0.35)' }}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 22 48"
                width="22"
                height="48"
                className="relative"
              >
                <path
                  d="M11 3 L21 7.5 L11 12 Z"
                  fill={palette.light.brand}
                  stroke={palette.light.primary}
                  strokeWidth="1"
                />
                <rect
                  x="9"
                  y="3"
                  width="4"
                  height="41"
                  rx="1.5"
                  fill="#fff"
                  stroke={palette.light.primary}
                  strokeWidth="1"
                />
                {[8, 18, 28].map((y) => (
                  <rect key={y} x="9.5" y={y} width="3" height="5" fill={palette.light.brand} />
                ))}
                <ellipse cx="11" cy="45.5" rx="6" ry="2" fill="rgba(17,28,43,.3)" />
              </svg>
            </div>
          </Marker>
        )}
      </MapGL>
      {raised ? (
        <p className="pointer-events-none absolute left-sm top-sm z-[2] max-w-[calc(100%-76px)] rounded-full bg-card/90 px-sm py-1 text-body-sm text-text shadow-card ring-1 ring-border">
          <span className="font-semibold text-brand">■</span> Ô đề xuất · khối cao = đã có người
          thuê
        </p>
      ) : null}
      <div className="pointer-events-none absolute right-sm top-sm z-[2]">
        <MapRail groups={rail} />
      </div>
    </div>
  );
}
