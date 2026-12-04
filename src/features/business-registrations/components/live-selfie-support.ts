/** Longest edge of the saved portrait: plenty for a face check, well under the 5 MB limit. */
export const SELFIE_MAX_EDGE = 1280;

/**
 * Why the front camera cannot be opened, in words the vendor can act on. Browsers hide the
 * camera entirely on plain http (other than localhost), which is not a missing camera.
 */
export function selfieCameraProblem(error?: unknown): string {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return 'Trình duyệt chỉ cho mở camera trên trang HTTPS. Trang này đang mở qua http nên không chụp được ảnh chân dung.';
  }
  const name = error instanceof DOMException ? error.name : undefined;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Bạn chưa cho phép dùng camera. Mở quyền camera cho trang này trong cài đặt trình duyệt rồi thử lại.';
  }
  if (name === 'NotReadableError') {
    return 'Camera đang được ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại.';
  }
  if (!error || name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Không tìm thấy camera trước trên thiết bị này. Ảnh chân dung không bắt buộc — bạn vẫn nộp hồ sơ được.';
  }
  return 'Không mở được camera. Thử lại, hoặc bỏ qua ảnh chân dung — cán bộ phường sẽ đối chiếu trực tiếp.';
}
