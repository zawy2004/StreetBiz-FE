import { readFileSync } from 'node:fs';

import { E2E } from './env';

const OTP_LINE = /\[DEV-SMS\] To (\S+): .*?(\d{6})/g;

/**
 * The latest code the API "sent" to a phone. With Sms__Provider=Logging (Development only) the
 * API logs each SMS instead of sending it, so the test reads the code where a person would
 * read their phone. Polls because the log line can land a moment after the HTTP response.
 */
export async function latestOtp(
  phone: string,
  timeoutMs = 10_000,
  /** How many codes the phone had already been sent: waits for a newer one. */
  after = 0,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const codes = otpsSentTo(phone);
    const code = codes.length > after ? codes.at(-1) : undefined;
    if (code) return code;
    if (Date.now() > deadline) {
      throw new Error(
        `No OTP for ${phone} in ${E2E.apiLog}. Run the API with Sms__Provider=Logging and point ` +
          'E2E_API_LOG at its console output (e2e/README.md).',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Every code the API has "sent" to a phone so far, oldest first. */
export function otpsSentTo(phone: string): string[] {
  let text = '';
  try {
    text = readFileSync(E2E.apiLog, 'utf8');
  } catch {
    // Not written yet.
  }
  return [...text.matchAll(OTP_LINE)].filter((m) => m[1] === phone).map((m) => m[2] ?? '');
}

/** A phone number no seeded account uses, different on every call. */
export function freshPhone(): string {
  const tail = `${Date.now()}${Math.floor(Math.random() * 10)}`.slice(-8);
  return `09${tail}`;
}
