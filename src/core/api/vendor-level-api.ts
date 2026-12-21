import { apiGet, apiPost } from './client';

/** Bước 8: one check of a level; `action` says where the vendor fixes it. */
export type LevelCheck = {
  code: string;
  label: string;
  met: boolean;
  action: 'registration' | 'penalties' | null;
};

export type VendorLevelStep = {
  level: number;
  name: string;
  description: string;
  reached: boolean;
  checks: LevelCheck[];
};

export type VendorLevel = {
  vendorId: number;
  currentLevel: number;
  currentName: string;
  storedLevel: number | null;
  levels: VendorLevelStep[];
  nextMissing: LevelCheck[];
};

export type InspectionChecklist = {
  correctLocation: boolean;
  correctBusinessLine: boolean;
  hygiene: boolean;
  walkwayClear: boolean;
};

export const INSPECTION_POINTS: { key: keyof InspectionChecklist; label: string }[] = [
  { key: 'correctLocation', label: 'Đúng vị trí đăng ký' },
  { key: 'correctBusinessLine', label: 'Đúng ngành nghề' },
  { key: 'hygiene', label: 'Bảo đảm vệ sinh' },
  { key: 'walkwayClear', label: 'Không lấn lối đi bộ' },
];

export type SiteInspection = {
  id: number;
  vendorId: number;
  vendorName: string;
  locationId: number | null;
  address: string | null;
  scheduledAt: string;
  doneAt: string | null;
  result: 'PASS' | 'FAIL' | null;
  checklist: InspectionChecklist | null;
  photos: string[];
  inspectorName: string | null;
  note: string | null;
};

export type InspectionCandidate = {
  vendorId: number;
  vendorName: string;
  locationId: number | null;
  address: string | null;
  currentLevel: number;
};

export type PublicNotice = {
  id: number;
  vendorId: number;
  vendorName: string;
  content: string;
  startsAt: string;
  endsAt: string;
  objectionsCount: number;
  running: boolean;
};

export const vendorLevelApi = {
  mine: () => apiGet<VendorLevel>('/vendor/level'),
};

export const wardVendorLevelApi = {
  vendor: (vendorId: number) => apiGet<VendorLevel>(`/ward/vendor-levels/vendors/${vendorId}`),
  candidates: () => apiGet<InspectionCandidate[]>('/ward/vendor-levels/inspection-candidates'),
  inspections: (open: boolean) =>
    apiGet<SiteInspection[]>(`/ward/vendor-levels/inspections?open=${open}`),
  schedule: (body: {
    vendorId: number;
    locationId: number | null;
    scheduledAt: string;
    note?: string | null;
  }) => apiPost<SiteInspection>('/ward/vendor-levels/inspections', body),
  recordResult: (
    id: number,
    body: {
      result: 'PASS' | 'FAIL';
      checklist: InspectionChecklist;
      photos: string[];
      note?: string | null;
    },
  ) => apiPost<SiteInspection>(`/ward/vendor-levels/inspections/${id}/result`, body),
  notices: (running: boolean) =>
    apiGet<PublicNotice[]>(`/ward/vendor-levels/notices?running=${running}`),
  recordObjection: (id: number, note: string) =>
    apiPost<PublicNotice>(`/ward/vendor-levels/notices/${id}/objections`, { note }),
};
