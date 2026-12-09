import { expect, type APIRequestContext } from '@playwright/test';

import { E2E } from './env';
import { freshPhone, latestOtp } from './otp';

/**
 * Set-up through the API for the steps a journey is not about, so each journey creates the
 * records it needs instead of depending on seed rows another journey (or an earlier run) has
 * already changed. Whatever a journey is actually testing it does through the UI.
 */

const api = (path: string) => `${E2E.apiUrl}/api${path}`;
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** A tiny but real JPEG: the upload endpoint checks the file signature, not the name. */
export const CCCD_JPEG = {
  name: 'cccd.jpg',
  mimeType: 'image/jpeg',
  buffer: Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////' +
      '////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  ),
};

async function ok<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string) {
  expect(response.ok(), `${what}: HTTP ${response.status()} ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

export async function signInApi(
  request: APIRequestContext,
  phone: string,
  password = E2E.demoPassword,
) {
  const body = await ok<{ accessToken: string }>(
    await request.post(api('/auth/login'), { data: { phoneNumber: phone, password } }),
    `sign in ${phone}`,
  );
  return body.accessToken;
}

export type NewVendor = { phone: string; password: string; token: string };

/** A new VENDOR account in the given ward, registered the way the app does it (OTP first). */
export async function registerVendor(
  request: APIRequestContext,
  wardUnitId: number,
  fullName = 'Hộ Kiểm Thử E2E',
): Promise<NewVendor> {
  const phone = freshPhone();
  const password = 'Str0ng!Pass';
  await ok(
    await request.post(api('/auth/send-otp'), {
      data: { phoneNumber: phone, purpose: 'REGISTRATION' },
    }),
    'send OTP',
  );
  const otp = await latestOtp(phone);
  const body = await ok<{ accessToken: string }>(
    await request.post(api('/auth/register'), {
      data: { phoneNumber: phone, password, fullName, roleCode: 'VENDOR', wardUnitId, otp },
    }),
    'register',
  );
  return { phone, password, token: body.accessToken };
}

/** Owner and business fields every registration needs (RegistrationFieldsValidator). */
const OWNER = {
  ownerDateOfBirth: '1990-01-01',
  ownerGender: 'MALE',
  ownerNationality: 'Việt Nam',
  idType: 'CCCD',
  idIssuedDate: '2021-01-01',
  idIssuedPlace: 'Cục Cảnh sát QLHC về TTXH',
  permanentAddress: '1 Lê Lợi, Đà Nẵng',
  businessLine: 'Bán đồ ăn lưu động',
  capitalAmount: 10_000_000,
  laborCount: 1,
  plannedStartDate: '2027-01-01',
  foodSafetyCommitment: true,
};

async function attachEvidence(
  request: APIRequestContext,
  token: string,
  registrationId: number,
  evidenceType: string,
) {
  const uploaded = await ok<{ fileUrl: string }>(
    await request.post(api('/uploads/evidence'), {
      headers: bearer(token),
      multipart: { file: CCCD_JPEG },
    }),
    'upload evidence',
  );
  await ok(
    await request.post(api(`/vendor/registrations/${registrationId}/evidence`), {
      headers: bearer(token),
      data: { evidenceType, fileUrl: uploaded.fileUrl, ocrExtractedData: null },
    }),
    `attach ${evidenceType}`,
  );
}

/** An itinerant registration with both CCCD sides, filed with the ward (status SUBMITTED). */
export async function fileRegistration(
  request: APIRequestContext,
  vendor: NewVendor,
  wardUnitId: number,
  displayName: string,
): Promise<number> {
  const created = await ok<{ data: { registrationId: number } }>(
    await request.post(api('/vendor/registrations'), {
      headers: bearer(vendor.token),
      data: { vendorType: 'ITINERANT', displayName, declaredAddress: null, wardUnitId, ...OWNER },
    }),
    'create registration',
  );
  const id = created.data.registrationId;
  await attachEvidence(request, vendor.token, id, 'IDENTITY_DOCUMENT');
  await attachEvidence(request, vendor.token, id, 'IDENTITY_DOCUMENT_BACK');
  await ok(
    await request.post(api(`/vendor/registrations/${id}/submit`), {
      headers: bearer(vendor.token),
    }),
    'submit registration',
  );
  return id;
}

/** A registration's status as the ward sees it. */
export async function enrollmentStatus(
  request: APIRequestContext,
  wardToken: string,
  registrationId: number,
): Promise<string> {
  const body = await ok<{ status: string }>(
    await request.get(api(`/ward/enrollments/${registrationId}`), { headers: bearer(wardToken) }),
    'read registration',
  );
  return body.status;
}

/** The ward officer checks the CCCD (BR-41), records the registration fee (here: exempt) and
 * approves the registration, which issues the household business registration certificate. */
export async function approveRegistration(
  request: APIRequestContext,
  wardToken: string,
  registrationId: number,
) {
  await ok(
    await request.post(api(`/ward/enrollments/${registrationId}/confirm-identity`), {
      headers: bearer(wardToken),
      data: { note: 'Đã đối chiếu CCCD gốc (E2E).' },
    }),
    'confirm identity',
  );
  await ok(
    await request.post(api(`/ward/enrollments/${registrationId}/fee`), {
      headers: bearer(wardToken),
      data: { exempt: true, amount: null, receiptNumber: null },
    }),
    'record fee',
  );
  await ok(
    await request.post(api(`/ward/enrollments/${registrationId}/decision`), {
      headers: bearer(wardToken),
      data: { decision: 'APPROVE', reason: 'Đủ điều kiện (E2E).', expectedStatus: 'SUBMITTED' },
    }),
    'approve registration',
  );
}
