import { readFileSync } from 'node:fs';

import { E2E } from './env';

/**
 * Every mail the API "sent" to an address so far, oldest first. With Email:Enabled=false in
 * Development the API writes each mail to its log as `[DEV-EMAIL] To <address>: <subject> {values}`
 * instead of sending it (docs/transactional-email.md in StreetBiz-BE), like the dev SMS sender.
 */
export function mailsTo(to: string): string[] {
  let text = '';
  try {
    text = readFileSync(E2E.apiLog, 'utf8');
  } catch {
    return [];
  }
  const prefix = `[DEV-EMAIL] To ${to}: `;
  return text
    .split('\n')
    .filter((line) => line.includes(prefix))
    .map((line) => line.slice(line.indexOf(prefix) + prefix.length));
}

/** The latest mail to `to` whose subject matches, waiting for it to be logged. */
export async function latestMail(
  to: string,
  subject: RegExp,
  timeoutMs = 15_000,
): Promise<{ subject: string; line: string }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const line = mailsTo(to)
      .reverse()
      .find((l) => subject.test(l));
    if (line) return { subject: line.split(' {')[0]!.trim(), line };
    if (Date.now() > deadline) {
      throw new Error(`No mail to ${to} matching ${subject} in ${E2E.apiLog} (e2e/README.md).`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
