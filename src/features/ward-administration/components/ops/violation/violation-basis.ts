/** Điều 59 Luật XLVPHC: the written verification note, as the server bounds it. */
export const VERIFICATION_NOTE = { min: 30, max: 2000 } as const;

/**
 * What the record rests on (Điều 58, 59 Luật XLVPHC). A citizen's report is only a lead: a record
 * raised from one needs the officer's own QR scan at the slot (made after the report, with GPS,
 * within 12 hours) or a written verification naming each source checked. Returns the reason the
 * record cannot be sent yet, or null.
 */
export function basisProblem(input: {
  sourceReportId: string | undefined;
  scanId: string | undefined;
  verificationNote: string;
}): string | null {
  const note = input.verificationNote.trim();
  if (note && (note.length < VERIFICATION_NOTE.min || note.length > VERIFICATION_NOTE.max)) {
    return `Biên bản xác minh từ ${VERIFICATION_NOTE.min} đến ${VERIFICATION_NOTE.max} ký tự.`;
  }
  if (input.sourceReportId && !input.scanId && !note) {
    return 'Phản ánh của người dân chỉ là nguồn tin: quét mã QR của ô tại hiện trường hoặc ghi biên bản xác minh (Điều 59).';
  }
  return null;
}
