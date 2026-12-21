import { expect, type APIRequestContext } from '@playwright/test';

import { ACCOUNTS, E2E } from './env';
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

/** REG-05: the household withdraws its file (allowed while no rental contract is active). */
export async function withdrawRegistration(
  request: APIRequestContext,
  vendor: NewVendor,
  registrationId: number,
) {
  await ok(
    await request.post(api(`/vendor/registrations/${registrationId}/withdraw`), {
      headers: bearer(vendor.token),
    }),
    'withdraw registration',
  );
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

/**
 * The ward takes a filed registration through Bước 5's four lanes over the API, so specs that
 * only need an approved household need not drive the review screens:
 * the desk receives it, the leader assigns the specialist, the specialist checks the original CCCD
 * (BR-41) -- recording the owner's ID number, since the filing skipped the AI scan and the tax
 * gateway needs it -- and gives an opinion, then the leader records the fee (exempt) and approves.
 * The tax office issues the household code (Bước 6), after which the file is APPROVED.
 * `wardToken` is the leader's (RECEPTION, SPECIALIST and APPROVER of ward 10).
 */
export async function approveRegistration(
  request: APIRequestContext,
  wardToken: string,
  registrationId: number,
) {
  const flow = (path: string) => api(`/ward/cases/registrations/${registrationId}/${path}`);
  const deskToken = await signInApi(request, ACCOUNTS.wardReception);
  const specialistToken = await signInApi(request, ACCOUNTS.wardSpecialist);

  await ok(
    await request.post(flow('receive'), {
      headers: bearer(deskToken),
      data: { complete: true, expectedStatus: 'SUBMITTED' },
    }),
    'desk receives the file',
  );
  const specialist = await ok<{ userId: number }>(
    await request.get(api('/ward/cases/registrations/my-functions'), {
      headers: bearer(specialistToken),
    }),
    'specialist functions',
  );
  await ok(
    await request.post(flow('assign'), {
      headers: bearer(wardToken),
      data: { assigneeId: specialist.userId, expectedStatus: 'RECEIVED' },
    }),
    'leader assigns the specialist',
  );
  await ok(
    await request.post(api(`/ward/enrollments/${registrationId}/confirm-identity`), {
      headers: bearer(specialistToken),
      data: { note: 'Đã đối chiếu CCCD gốc (E2E).', idNumber: uniqueIdNumber() },
    }),
    'specialist confirms the CCCD',
  );
  await ok(
    await request.post(flow('opinion'), {
      headers: bearer(specialistToken),
      data: { opinion: 'APPROVE', reason: 'Đủ điều kiện (E2E).', expectedStatus: 'UNDER_REVIEW' },
    }),
    'specialist opinion',
  );
  await ok(
    await request.post(api(`/ward/enrollments/${registrationId}/fee`), {
      headers: bearer(wardToken),
      data: { exempt: true, amount: null, receiptNumber: null },
    }),
    'leader records the fee',
  );
  await ok(
    await request.post(flow('decide'), {
      headers: bearer(wardToken),
      data: {
        decision: 'APPROVE',
        reason: 'Đủ điều kiện (E2E).',
        expectedStatus: 'PENDING_APPROVAL',
      },
    }),
    'leader approves',
  );
  await expect
    .poll(() => enrollmentStatus(request, wardToken, registrationId), {
      message: 'the tax office issues the household code and the file is approved',
      timeout: 90_000,
      intervals: [2_000],
    })
    .toBe('APPROVED');
}

/** A 12-digit personal ID number no other test run has used (BR-06: one live household each). */
function uniqueIdNumber(): string {
  return `09${String(Date.now()).slice(-7)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
}

export type RentedSlot = {
  contractId: number;
  slotId: number;
  slotCode: string;
  applicationId: number;
};

/**
 * The household applies for a free monthly slot in its ward and the ward approves (contract,
 * permit and fee schedule are issued together) -- journey 02 drives this through the UI; specs
 * that only need a household on a slot use this.
 */
export async function rentSlot(
  request: APIRequestContext,
  vendor: NewVendor,
  registrationId: number,
  wardUnitId: number,
  termDays = 90,
): Promise<RentedSlot> {
  type Slot = {
    slotId: number;
    slotCode: string;
    slotStatus: string;
    rentalMode: string;
    holdExpiresAt: string | null;
  };
  const slots = await ok<Slot[]>(
    await request.get(api(`/sidewalk-slots?wardUnitId=${wardUnitId}&take=200`), {
      headers: bearer(vendor.token),
    }),
    'list slots',
  );
  // Ordinary street slots (BD-06, TP-05...), not event-zone ones (they only let for the event),
  // and not held for someone who opened the slot's page a moment ago.
  const free = slots.filter(
    (s) =>
      s.slotStatus === 'AVAILABLE' &&
      s.rentalMode === 'STANDARD' &&
      /^[A-Z]{2}-\d+$/.test(s.slotCode) &&
      !(s.holdExpiresAt && Date.parse(s.holdExpiresAt) > Date.now()),
  );
  expect(free.length, 'a free monthly slot in the ward').toBeGreaterThan(0);
  // In random order: two journeys (or two runs) then rarely reach for the same slot, and a slot
  // taken in between (409) just moves on to the next.
  free.sort(() => Math.random() - 0.5);

  let slot: Slot | undefined;
  let applied: { data: { applicationId: number } } | undefined;
  for (const candidate of free.slice(0, 5)) {
    const response = await request.post(api('/vendor/rental-applications/open-slot'), {
      headers: bearer(vendor.token),
      data: {
        registrationId,
        slotId: candidate.slotId,
        requestedTermDays: termDays,
        commitmentsAccepted: true,
      },
    });
    if (response.status() === 409) continue;
    applied = await ok(response, 'apply for the slot');
    slot = candidate;
    break;
  }
  expect(slot && applied, 'a slot nobody else took first').toBeTruthy();
  const applicationId = Number(applied!.data.applicationId);
  const wardToken = await signInApi(request, ACCOUNTS.wardHaiChau);
  const detail = await ok<{ status: string }>(
    await request.get(api(`/ward/rental-applications/${applicationId}`), {
      headers: bearer(wardToken),
    }),
    'read the application',
  );
  await ok(
    await request.post(api(`/ward/rental-applications/${applicationId}/decision`), {
      headers: bearer(wardToken),
      data: { decision: 'APPROVE', reason: 'Đủ điều kiện (E2E).', expectedStatus: detail.status },
    }),
    'ward approves the application',
  );
  const contracts = await ok<Array<{ contractId: number; slotId: number; contractStatus: string }>>(
    await request.get(api('/vendor/rental-contracts'), { headers: bearer(vendor.token) }),
    'list contracts',
  );
  const contract = contracts.find((c) => Number(c.slotId) === Number(slot!.slotId));
  expect(contract, 'the contract for the approved application').toBeTruthy();
  return {
    contractId: Number(contract!.contractId),
    slotId: Number(slot!.slotId),
    slotCode: slot!.slotCode,
    applicationId,
  };
}

/** A new household of the ward with an approved registration (journey 01 covers that UI). */
export async function approvedHousehold(
  request: APIRequestContext,
  wardUnitId: number,
  fullName: string,
  shopName: (phone: string) => string,
) {
  const vendor = await registerVendor(request, wardUnitId, fullName);
  const name = shopName(vendor.phone);
  const registrationId = await fileRegistration(request, vendor, wardUnitId, name);
  await approveRegistration(
    request,
    await signInApi(request, ACCOUNTS.wardHaiChau),
    registrationId,
  );
  return { vendor, registrationId, shopName: name };
}

/** Empties the account's cart, so a journey starts from what it adds itself. */
export async function emptyCart(request: APIRequestContext, phone: string) {
  const token = await signInApi(request, phone);
  const response = await request.delete(api('/cart'), { headers: bearer(token) });
  expect(response.ok() || response.status() === 404, `empty cart: HTTP ${response.status()}`).toBe(
    true,
  );
}

export type OpenStall = { storefrontId: number; dishes: { menuItemId: number; name: string }[] };

/**
 * A storefront on the household's contract with dishes that need no food-safety file, so buyers
 * see them at once (journey 12 covers opening a stall and the ATTP path through the UI).
 */
export async function openStall(
  request: APIRequestContext,
  vendor: NewVendor,
  registrationId: number,
  contractId: number,
  name: string,
  dishes: { name: string; unitPrice: number; priceUnit: string }[],
): Promise<OpenStall> {
  const headers = bearer(vendor.token);
  const store = await ok<{ storefrontId: number }>(
    await request.post(api('/seller/storefronts'), {
      headers,
      data: {
        registrationId,
        contractId,
        name,
        description: 'Quầy dựng cho E2E.',
        availabilityStatus: 'OPEN',
      },
    }),
    'open storefront',
  );
  const categories = await ok<{ categoryId: number; name: string }[]>(
    await request.get(api('/seller/storefronts/food-categories'), { headers }),
    'food categories',
  );
  const dessert = categories.find((c) => c.name === 'Chè - Tráng miệng');
  expect(dessert, 'seeded category "Chè - Tráng miệng"').toBeTruthy();
  const made: OpenStall['dishes'] = [];
  for (const dish of dishes) {
    const photo = await ok<{ fileUrl: string }>(
      await request.post(api('/uploads/menu-images'), {
        headers,
        multipart: { file: { ...CCCD_JPEG, name: 'mon.jpg' } },
      }),
      'upload dish photo',
    );
    const item = await ok<{ menuItemId: number }>(
      await request.post(api(`/seller/storefronts/${store.storefrontId}/menu-items`), {
        headers,
        data: {
          ...dish,
          categoryId: dessert!.categoryId,
          description: null,
          nameEn: null,
          availabilityStatus: 'AVAILABLE',
          imageUrl: photo.fileUrl,
        },
      }),
      `add dish ${dish.name}`,
    );
    made.push({ menuItemId: item.menuItemId, name: dish.name });
  }
  return { storefrontId: store.storefrontId, dishes: made };
}

/** The contract's permit: `/q/{qrPayload}` is what its QR code opens (permit and price board). */
export async function permitOf(request: APIRequestContext, vendor: NewVendor, contractId: number) {
  return ok<{ permitId: number; qrPayload: string }>(
    await request.get(api(`/vendor/rental-contracts/${contractId}/permit`), {
      headers: bearer(vendor.token),
    }),
    'permit',
  );
}
