import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { Button, Icon } from '@/components/common';
import { BottomSheet } from '@/components/layout/BottomSheet';

import { SELFIE_MAX_EDGE, selfieCameraProblem } from './live-selfie-support';
import { HelpLine } from '@/components/forms';

type Props = {
  label: string;
  /** Preview of the portrait already taken. */
  uri?: string;
  /** Receives a preview URL plus the JPEG, exactly like DocPicker's onChange. */
  onCapture: (uri: string, file: File) => void;
  onRemove?: () => void;
  /** Checked before `onCapture`; return a message to reject the file. */
  validate?: (file: File) => string | undefined;
  onInvalid?: (message: string) => void;
  /** Drawing shown while no portrait has been taken. */
  placeholder: ReactNode;
  /** Words for the empty slot's accessible name, e.g. "không bắt buộc". */
  need?: string;
  /** Status pill drawn at the bottom of the portrait. */
  badge?: ReactNode;
  className?: string;
};

const JPEG_QUALITY = 0.9;

/**
 * REG-02 portrait for the liveness check, taken live with the front camera. There is deliberately
 * no file picker: a liveness check on a photo chosen from the gallery would only test that photo.
 * The camera stream is stopped as soon as the sheet closes or the shot is taken.
 */
export function LiveSelfieCapture({
  label,
  uri,
  onCapture,
  onRemove,
  validate,
  onInvalid,
  placeholder,
  need,
  badge,
  className = '',
}: Props) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      {uri ? (
        <div
          className={`relative aspect-square w-full overflow-hidden rounded-full bg-sunken shadow-card ring-1 ring-border ${className}`}
        >
          <button
            type="button"
            aria-label={`${label}, đã chụp. Chụp lại`}
            onClick={() => setOpen(true)}
            className="block h-full w-full"
          >
            <img
              src={uri}
              alt={label}
              className="h-full w-full animate-[sb-pop_200ms_var(--ease-out)_both] object-cover"
            />
          </button>
          {badge ? (
            <span className="pointer-events-none absolute inset-x-0 bottom-1 flex justify-center">
              {badge}
            </span>
          ) : null}
          {onRemove ? (
            <button
              type="button"
              onClick={onRemove}
              aria-label={`Xoá ảnh ${label}`}
              className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full bg-card text-text shadow-card ring-1 ring-border transition-colors hover:bg-[#FDEBEA] hover:text-[#8F1717]"
            >
              <Icon name="close" size={18} color="currentColor" />
            </button>
          ) : null}
        </div>
      ) : (
        <div className={`relative aspect-square w-full ${className}`}>
          <button
            type="button"
            aria-label={
              need
                ? `${label}, ${need}, chưa chụp. Mở camera trước`
                : `${label}, chưa chụp. Mở camera trước`
            }
            onClick={() => setOpen(true)}
            className="group flex h-full w-full flex-col items-center justify-center rounded-full border-[2.5px] border-dashed border-brand/45 bg-[#FFF3E8] p-xs text-center transition-colors hover:bg-[#FFEBD9] dark:bg-[#2A2420] dark:hover:bg-[#33291F]"
          >
            {placeholder}
            <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11.5px] font-bold leading-4 text-primary">
              <Icon name="camera-plus-outline" size={13} color="currentColor" />
              Chụp
            </span>
          </button>
        </div>
      )}

      <BottomSheet visible={open} onClose={close}>
        {open ? (
          <SelfieCamera
            label={label}
            onCancel={close}
            onDone={(file) => {
              const problem = validate?.(file);
              if (problem) {
                onInvalid?.(problem);
                return;
              }
              close();
              onCapture(URL.createObjectURL(file), file);
            }}
          />
        ) : null}
      </BottomSheet>
    </>
  );
}

type CameraProps = {
  label: string;
  onCancel: () => void;
  onDone: (file: File) => void;
};

/** The live view, then the still to keep or retake. Mounted only while the sheet is open. */
function SelfieCamera({ label, onCancel, onDone }: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<{ file: File; preview: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (shot) return undefined;
    if (!navigator.mediaDevices?.getUserMedia) {
      setProblem(selfieCameraProblem());
      return undefined;
    }

    let disposed = false;
    setProblem(null);
    setReady(false);
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        if (!disposed) setReady(true);
      } catch (error) {
        if (!disposed) setProblem(selfieCameraProblem(error));
      }
    })();

    return () => {
      disposed = true;
      stop();
    };
  }, [shot, attempt, stop]);

  // The still's preview URL belongs to this sheet until it is handed over.
  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.preview);
    },
    [shot],
  );

  const capture = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const scale = Math.min(1, SELFIE_MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setProblem(selfieCameraProblem(new Error('no 2d context')));
      return;
    }
    // The preview is mirrored like a mirror; the saved photo is not, so it reads like any photo.
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setProblem(selfieCameraProblem(new Error('empty capture')));
          return;
        }
        stop();
        const file = new File([blob], 'chan-dung.jpg', { type: 'image/jpeg' });
        setShot({ file, preview: URL.createObjectURL(file) });
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  };

  return (
    <div className="flex flex-col gap-md">
      <div>
        <h2 className="text-headline-md text-text">{label}</h2>
        <HelpLine
          className="mt-xs text-body-md text-muted"
          label="Chụp trực tiếp, nhìn thẳng vào camera"
          text="Mặt nằm trong khung, đủ sáng và chỉ một người trong hình. Ảnh được chụp trực tiếp, không chọn từ thư viện."
        />
      </div>

      <div className="relative mx-auto aspect-[3/4] w-full max-w-[360px] overflow-hidden rounded-[24px] bg-[#1C1714]">
        {problem ? (
          <div
            role="alert"
            className="flex h-full w-full flex-col items-center justify-center gap-sm p-lg text-center"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-card text-muted shadow-card">
              <Icon name="camera-plus-outline" size={28} color="currentColor" />
            </span>
            <p className="max-w-[30ch] text-[15px] font-medium leading-[22px] text-white">
              {problem}
            </p>
          </div>
        ) : shot ? (
          <img
            src={shot.preview}
            alt={`${label} vừa chụp`}
            className="h-full w-full object-cover"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Camera trước"
              className="h-full w-full -scale-x-100 object-cover"
            />
            {/* Oval guide: where the face goes. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-[46%] h-[62%] w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] shadow-[0_0_0_999px_rgb(0_0_0/0.45)] ring-[3px] ring-white/90"
            />
            {!ready ? (
              <span className="absolute inset-x-0 bottom-sm text-center text-[13px] font-semibold text-white/85">
                Đang mở camera…
              </span>
            ) : null}
          </>
        )}
      </div>

      <div className="grid gap-sm sm:grid-cols-2">
        {shot ? (
          <>
            <Button
              label="Chụp lại"
              variant="outline"
              icon={<Icon name="camera-plus-outline" size={18} color="currentColor" />}
              onPress={() => {
                setShot(null);
                setAttempt((n) => n + 1);
              }}
            />
            <Button
              label="Dùng ảnh này"
              icon={<Icon name="check" size={18} color="currentColor" />}
              onPress={() => onDone(shot.file)}
            />
          </>
        ) : problem ? (
          <>
            <Button label="Đóng" variant="outline" onPress={onCancel} />
            <Button label="Thử lại" onPress={() => setAttempt((n) => n + 1)} />
          </>
        ) : (
          <>
            <Button label="Huỷ" variant="outline" onPress={onCancel} />
            <Button
              label="Chụp"
              disabled={!ready}
              icon={<Icon name="camera-plus-outline" size={18} color="currentColor" />}
              onPress={capture}
            />
          </>
        )}
      </div>
    </div>
  );
}
