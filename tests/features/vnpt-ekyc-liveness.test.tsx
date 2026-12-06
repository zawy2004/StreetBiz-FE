import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mode = vi.hoisted(() => ({ live: true }));
vi.mock('@/core/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/core/config/env')>();
  return {
    ...actual,
    get isLiveApi() {
      return mode.live;
    },
  };
});

const { LiveSelfieCapture } = await import(
  '@/features/business-registrations/components/LiveSelfieCapture'
);
const { selfieCameraProblem } = await import(
  '@/features/business-registrations/components/live-selfie-support'
);
const { IdCardScanner } = await import(
  '@/features/business-registrations/components/IdCardScanner'
);
const { KycCheckBars, EvidenceLightTable } = await import(
  '@/features/ward-administration/components/review/RegistrationParts'
);
const { vendorKycApi, vendorRegistrationApi, EVIDENCE_TYPE } = await import('@/core/api');
const { useNewRegistrationStore } = await import(
  '@/features/business-registrations/new-registration-store'
);

type Track = { stop: ReturnType<typeof vi.fn> };

/** A fake front camera: every getUserMedia call hands out a stream with one track. */
function fakeCamera() {
  const tracks: Track[] = [];
  const getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => {
    const track = { stop: vi.fn() };
    tracks.push(track);
    return { getTracks: () => [track] } as unknown as MediaStream;
  });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  return { getUserMedia, tracks };
}

beforeEach(() => {
  mode.live = true;
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => undefined,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (callback) {
    callback(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }));
  });
  if (!URL.createObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:x' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
  }
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:selfie');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  useNewRegistrationStore.getState().reset();
});

function mountCapture(onCapture = vi.fn()) {
  render(
    <LiveSelfieCapture
      label="Ảnh chân dung"
      onCapture={onCapture}
      placeholder={<span>chân dung</span>}
      need="không bắt buộc"
    />,
  );
  return onCapture;
}

const openCamera = () =>
  fireEvent.click(screen.getByRole('button', { name: /Ảnh chân dung, không bắt buộc, chưa chụp/ }));

describe('LiveSelfieCapture', () => {
  it('opens the front camera and offers no way to pick a photo from the gallery', async () => {
    const camera = fakeCamera();
    mountCapture();

    expect(document.querySelector('input[type="file"]')).toBeNull();
    openCamera();

    await waitFor(() => expect(camera.getUserMedia).toHaveBeenCalledTimes(1));
    expect(camera.getUserMedia.mock.calls[0]![0]).toMatchObject({
      video: { facingMode: 'user' },
      audio: false,
    });
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it('hands over a JPEG once the vendor keeps the shot, and stops the camera', async () => {
    const camera = fakeCamera();
    const onCapture = mountCapture();
    openCamera();

    const shoot = await screen.findByRole('button', { name: 'Chụp' });
    await waitFor(() => expect(shoot).toBeEnabled());
    fireEvent.click(shoot);
    expect(camera.tracks[0]!.stop).toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('button', { name: 'Dùng ảnh này' }));

    expect(onCapture).toHaveBeenCalledTimes(1);
    const [uri, file] = onCapture.mock.calls[0]! as [string, File];
    expect(uri).toBe('blob:selfie');
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('chan-dung.jpg');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the camera again for a retake', async () => {
    const camera = fakeCamera();
    mountCapture();
    openCamera();

    const shoot = await screen.findByRole('button', { name: 'Chụp' });
    await waitFor(() => expect(shoot).toBeEnabled());
    fireEvent.click(shoot);
    fireEvent.click(await screen.findByRole('button', { name: 'Chụp lại' }));

    await waitFor(() => expect(camera.getUserMedia).toHaveBeenCalledTimes(2));
  });

  it('stops the camera when the vendor closes the sheet', async () => {
    const camera = fakeCamera();
    const onCapture = mountCapture();
    openCamera();

    const shoot = await screen.findByRole('button', { name: 'Chụp' });
    await waitFor(() => expect(shoot).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));

    expect(camera.tracks[0]!.stop).toHaveBeenCalled();
    expect(onCapture).not.toHaveBeenCalled();
  });

  it('says how to allow the camera when permission is refused', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    mountCapture();
    openCamera();

    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn chưa cho phép dùng camera');
  });

  it('blames plain http, not the device, when the browser hides the camera', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    mountCapture();
    openCamera();

    expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS');
  });

  it('explains a missing camera and that the portrait is optional', () => {
    expect(selfieCameraProblem(new DOMException('none', 'NotFoundError'))).toMatch(
      /Không tìm thấy camera trước.*không bắt buộc/,
    );
  });
});

describe('IdCardScanner liveness', () => {
  it('runs the liveness check on the captured portrait and labels the result with its source', async () => {
    fakeCamera();
    vi.spyOn(vendorRegistrationApi, 'uploadEvidenceFile').mockResolvedValue({
      fileUrl: '/api/uploads/evidence/7/1111222233334444555566667777aaaa.jpg',
    } as Awaited<ReturnType<typeof vendorRegistrationApi.uploadEvidenceFile>>);
    const checkLiveness = vi.spyOn(vendorKycApi, 'checkLiveness').mockResolvedValue({
      isLive: true,
      scorePercent: 90.8,
      needsManualVerification: false,
      warnings: [],
      isAiGenerated: true,
      summary: '[AI - VNPT eKYC] Ảnh chân dung được chụp từ người thật. Kết quả này không so với ảnh trên CCCD.',
      provider: 'VNPT eKYC',
    });
    useNewRegistrationStore.getState().setField('biometricConsent', true);
    render(
      <MemoryRouter>
        <IdCardScanner />
      </MemoryRouter>,
    );

    expect(screen.getByText(/kiểm tra người thật \(liveness\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ảnh chân dung.*chưa chụp/ }));
    const shoot = await screen.findByRole('button', { name: 'Chụp' });
    await waitFor(() => expect(shoot).toBeEnabled());
    fireEvent.click(shoot);
    fireEvent.click(await screen.findByRole('button', { name: 'Dùng ảnh này' }));
    await waitFor(() =>
      expect(
        useNewRegistrationStore
          .getState()
          .evidence.find((e) => e.evidenceType === EVIDENCE_TYPE.portraitSelfie)?.uploadedUrl,
      ).toBeTruthy(),
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra người thật' }));
    });

    expect(checkLiveness).toHaveBeenCalledWith({
      selfieFileUrl: '/api/uploads/evidence/7/1111222233334444555566667777aaaa.jpg',
      biometricConsent: true,
    });
    expect(await screen.findByText('Kiểm tra người thật [AI - VNPT eKYC]')).toBeInTheDocument();
    // VNPT's verdict alone: its liveness_prob is not a live-person score, so no percentage.
    expect(screen.getByText('Người thật')).toBeInTheDocument();
    expect(screen.queryByText(/91%|90\.8/)).not.toBeInTheDocument();
    expect(screen.getByText(/không so với ảnh trên CCCD; cán bộ phường sẽ/)).toBeInTheDocument();
  });

  it('asks for consent before spending a liveness request', async () => {
    const checkLiveness = vi.spyOn(vendorKycApi, 'checkLiveness');
    render(
      <MemoryRouter>
        <IdCardScanner />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra người thật' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('kiểm tra người thật');
    expect(checkLiveness).not.toHaveBeenCalled();
  });
});

describe('ward review: eKYC results and evidence', () => {
  const base = { confidencePercent: null, warnings: null, createdAt: '2026-12-01T08:00:00Z' };

  it('shows liveness as a verdict with its provider, and an older face match as a past result', () => {
    render(
      <KycCheckBars
        checks={[
          { ...base, checkType: 'ID_CARD_OCR', provider: 'VNPT eKYC', isMatch: null, similarityPercent: null, confidencePercent: 92 },
          // As VNPT really answered for a photo of a CCCD: a high liveness_prob on a failure.
          { ...base, checkType: 'LIVENESS', provider: 'VNPT eKYC', isMatch: false, similarityPercent: 98.7, warnings: 'Ảnh khuôn mặt không hợp lệ' },
          { ...base, checkType: 'FACE_MATCH', provider: 'Nhà cung cấp cũ', isMatch: true, similarityPercent: 87.5 },
        ]}
      />,
    );

    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Độ tin cậy 92%')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Kiểm tra người thật (liveness)')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('[AI - VNPT eKYC]')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Nghi giả mạo')).toBeInTheDocument();
    expect(rows[1]!.textContent).not.toMatch(/98|%/);
    expect(within(rows[1]!).getByText('Ảnh khuôn mặt không hợp lệ')).toBeInTheDocument();
    expect(within(rows[2]!).getByText(/\(kết quả cũ\)/)).toBeInTheDocument();
  });

  it('puts the portrait right after the CCCD front so the officer compares the faces', () => {
    const ev = (evidenceId: number, type: string) => ({
      evidenceId,
      type,
      label: type,
      fileUrl: `/api/uploads/evidence/6/${String(evidenceId).padStart(32, '0')}.jpg`,
    });
    render(
      <EvidenceLightTable
        evidence={[
          ev(1, 'BUSINESS_LICENSE'),
          ev(2, 'IDENTITY_DOCUMENT_BACK'),
          ev(3, 'PORTRAIT_SELFIE'),
          ev(4, 'IDENTITY_DOCUMENT'),
        ]}
      />,
    );

    expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      'CCCD mặt trước',
      'Ảnh chân dung',
      'CCCD mặt sau',
      'Giấy phép kinh doanh (ngành có điều kiện)',
    ]);
  });
});
