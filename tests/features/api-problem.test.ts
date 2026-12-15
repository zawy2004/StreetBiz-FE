import {
  ApiError,
  errorMessage,
  errorMessageWithWait,
  formatWait,
  isTokenFailure,
  toApiError,
} from '@/core/api/problem';

describe('ProblemDetails mapping', () => {
  it('surfaces the backend detail message for an AppException', () => {
    const error = toApiError(409, {
      title: 'conflict',
      status: 409,
      detail: 'Bạn đang có một hồ sơ chờ xét duyệt.',
    });

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('conflict');
    expect(error.message).toBe('Bạn đang có một hồ sơ chờ xét duyệt.');
  });

  it('exposes field errors from a validation failure', () => {
    const error = toApiError(400, {
      type: 'validation_error',
      status: 400,
      errors: {
        PhoneNumber: ['Số điện thoại phải gồm 10 số, bắt đầu bằng 0.'],
        Password: ['Mật khẩu cần tối thiểu 8 ký tự.'],
      },
    });

    expect(error.isValidation).toBe(true);
    expect(error.fieldError('PhoneNumber')).toBe('Số điện thoại phải gồm 10 số, bắt đầu bằng 0.');
  });

  it('looks field errors up case-insensitively, since the backend sends PascalCase', () => {
    const error = toApiError(400, {
      type: 'validation_error',
      errors: { PhoneNumber: ['bad phone'] },
    });

    expect(error.fieldError('phoneNumber')).toBe('bad phone');
    expect(error.fieldError('Otp')).toBeUndefined();
  });

  it('falls back to a field message when validation has no detail', () => {
    const error = toApiError(400, {
      type: 'validation_error',
      errors: { Otp: ['Mã xác thực gồm 6 chữ số.'] },
    });

    expect(error.message).toBe('Mã xác thực gồm 6 chữ số.');
  });

  it('derives a code from the status when the body has no type', () => {
    expect(toApiError(401, {}).code).toBe('unauthorized');
    expect(toApiError(403, {}).code).toBe('forbidden');
    expect(toApiError(404, {}).code).toBe('not_found');
    expect(toApiError(500, {}).code).toBe('server_error');
  });

  it("shows a Vietnamese line for the API's catch-all 500, not its English detail", () => {
    const error = toApiError(500, {
      status: 500,
      title: 'server_error',
      detail: 'An unexpected error occurred.',
    });
    expect(error.code).toBe('server_error');
    expect(error.message).toBe('Hệ thống đang bận. Vui lòng thử lại sau.');
    expect(toApiError(503, { detail: 'Không liên lạc được MoMo.' }).message).toBe(
      'Không liên lạc được MoMo.',
    );
  });

  it('reports a transport failure as a network error', () => {
    const error = toApiError(undefined, undefined);
    expect(error.code).toBe('network_error');
    expect(error.message).toMatch(/không kết nối được/i);
  });

  it('extracts a message from any thrown value', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('not an error')).toMatch(/hệ thống/i);
  });
});

describe('backend messages are passed through, since the API speaks Vietnamese', () => {
  it('shows the backend detail as-is', () => {
    const error = toApiError(401, {
      type: 'unauthorized',
      detail: 'Số điện thoại hoặc mật khẩu không đúng.',
    });
    expect(error.message).toBe('Số điện thoại hoặc mật khẩu không đúng.');
  });

  it('passes field-level validation messages through too', () => {
    const error = toApiError(400, {
      type: 'validation_error',
      errors: { CurrentPassword: ['Mật khẩu hiện tại không đúng.'] },
    });
    expect(error.fieldError('CurrentPassword')).toBe('Mật khẩu hiện tại không đúng.');
  });

  it('passes the not-editable message through', () => {
    const error = toApiError(422, {
      type: 'domain_rule',
      detail: 'Hồ sơ không thể chỉnh sửa vì đã được duyệt.',
    });
    expect(error.message).toBe('Hồ sơ không thể chỉnh sửa vì đã được duyệt.');
  });

  it('carries the OTP cooldown so the UI can count down', () => {
    const error = toApiError(429, {
      type: 'otp_cooldown',
      detail: 'Vui lòng chờ trước khi yêu cầu mã xác thực mới.',
      retryAfterSeconds: 37,
    });
    expect(error.code).toBe('otp_cooldown');
    expect(error.retryAfterSeconds).toBe(37);
  });
});

describe('isTokenFailure', () => {
  it('treats an empty 401 from the JWT middleware as a token failure', () => {
    expect(isTokenFailure(401, '')).toBe(true);
    expect(isTokenFailure(401, undefined)).toBe(true);
  });

  it('does not refresh for a handler 401 with a ProblemDetails body', () => {
    expect(
      isTokenFailure(401, { type: 'unauthorized', detail: 'The verification code is incorrect.' }),
    ).toBe(false);
    expect(isTokenFailure(403, '')).toBe(false);
  });
});

describe('errorMessageWithWait', () => {
  const locked = 'Tài khoản tạm thời bị khoá do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau.';

  it('says how long an account stays locked', () => {
    const error = toApiError(429, { type: 'otp_cooldown', detail: locked, retryAfterSeconds: 900 });

    expect(errorMessageWithWait(error)).toBe(
      'Tài khoản tạm thời bị khoá do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau 15 phút.',
    );
  });

  it('leaves messages without a wait time, and other statuses, as they were', () => {
    expect(errorMessageWithWait(toApiError(429, { type: 'otp_cooldown', detail: locked }))).toBe(
      locked,
    );
    expect(
      errorMessageWithWait(toApiError(401, { detail: 'Sai mật khẩu.', retryAfterSeconds: 30 })),
    ).toBe('Sai mật khẩu.');
    expect(errorMessageWithWait(new Error('Mất mạng'))).toBe('Mất mạng');
  });

  it('formats short and long waits', () => {
    expect(formatWait(0)).toBe('1 giây');
    expect(formatWait(40)).toBe('40 giây');
    expect(formatWait(125)).toBe('2 phút 5 giây');
    expect(formatWait(899.2)).toBe('15 phút');
  });
});
