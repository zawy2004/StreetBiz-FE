import { expect, test, type APIRequestContext } from '@playwright/test';

import { signInApi } from '../support/api';
import { ACCOUNTS, E2E } from '../support/env';
import { signIn } from '../support/ui';

/**
 * The slot editor's map draws zones, its plan (Sơ đồ) draws a zone's stretches inside the zone's
 * area. A zone that exists is extended by redrawing its centre line, never past its own stretches.
 */
const api = (path: string) => `${E2E.apiUrl}/api${path}`;

type Axis = {
  startLatitude: number;
  startLongitude: number;
  endLatitude: number;
  endLongitude: number;
};
type Zone = {
  zoneId: number;
  versionToken: string;
  areaAxis: Axis | null;
  streetSegments: unknown[];
};

// A quiet street west of the seeded zones in Hải Châu, along lng 108.219 (~0.0001° lat ≈ 11 m).
const along = (from: number, to: number): Axis => ({
  startLatitude: from,
  startLongitude: 108.219,
  endLatitude: to,
  endLongitude: 108.219,
});

const zoneRequest = (
  name: string,
  code: string,
  axis: Axis | null,
  versionToken: string | null,
) => ({
  zoneName: name,
  zoneCode: code,
  pricePerDay: 30000,
  availableFrom: '06:00:00',
  availableTo: '21:00:00',
  regulationNumber: null,
  regulationIssuedOn: null,
  regulationIssuer: null,
  segmentFrom: null,
  segmentTo: null,
  applicationDeadline: null,
  feeComponents: [],
  changeReason: versionToken ? 'E2E: đổi vùng khu' : null,
  versionToken,
  priceDisplayUnit: 'DAY',
  pricePerMonth: null,
  rentalMode: 'STANDARD',
  eventStartDate: null,
  eventEndDate: null,
  quarterDiscountPercent: null,
  areaHalfWidthMeters: null,
  areaAxis: axis,
});

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string) {
  expect(response.ok(), `${what}: HTTP ${response.status()} ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

test('a zone is extended by redrawing its centre line, never past one of its stretches', async ({
  request,
}) => {
  const token = await signInApi(request, ACCOUNTS.wardHaiChau);
  const headers = { Authorization: `Bearer ${token}` };
  const run = Date.now().toString().slice(-6);
  const name = `E2E vùng ${run}`;
  const code = `E2E-${run}`;

  let zone = await json<Zone>(
    await request.post(api('/ward/pricing-zones'), {
      headers,
      data: zoneRequest(name, code, along(16.064, 16.0646), null),
    }),
    'create zone',
  );
  try {
    expect(zone.areaAxis).toMatchObject(along(16.064, 16.0646));
    // A stretch inside the area.
    zone = await json<Zone>(
      await request.post(api(`/ward/pricing-zones/${zone.zoneId}/street-segments`), {
        headers,
        data: { axis: along(16.0641, 16.0645), versionToken: zone.versionToken },
      }),
      'add stretch',
    );
    // ...and none past its end yet.
    const tooFar = await request.post(api(`/ward/pricing-zones/${zone.zoneId}/street-segments`), {
      headers,
      data: { axis: along(16.0648, 16.0652), versionToken: zone.versionToken },
    });
    expect(tooFar.status()).toBe(400);
    expect(await tooFar.text()).toContain('street_axis_outside_zone_area');

    // Redrawn off its stretch: refused, and nothing changes.
    const off = await request.put(api(`/ward/pricing-zones/${zone.zoneId}`), {
      headers,
      data: zoneRequest(name, code, along(16.0643, 16.0655), zone.versionToken),
    });
    expect(off.status()).toBe(400);
    expect(await off.text()).toContain('zone_area_leaves_out');

    // Extended north: the stretch still inside.
    zone = await json<Zone>(
      await request.put(api(`/ward/pricing-zones/${zone.zoneId}`), {
        headers,
        data: zoneRequest(name, code, along(16.064, 16.0655), zone.versionToken),
      }),
      'extend zone',
    );
    expect(zone.areaAxis).toMatchObject(along(16.064, 16.0655));

    // A plain edit (no line) keeps the area as it is.
    zone = await json<Zone>(
      await request.put(api(`/ward/pricing-zones/${zone.zoneId}`), {
        headers,
        data: { ...zoneRequest(name, code, null, zone.versionToken), pricePerDay: 31000 },
      }),
      'edit zone',
    );
    expect(zone.areaAxis).toMatchObject(along(16.064, 16.0655));

    // The stretch refused before now fits.
    zone = await json<Zone>(
      await request.post(api(`/ward/pricing-zones/${zone.zoneId}/street-segments`), {
        headers,
        data: { axis: along(16.0648, 16.0652), versionToken: zone.versionToken },
      }),
      'add stretch after extending',
    );
    expect(zone.streetSegments).toHaveLength(2);
  } finally {
    await request.delete(
      api(
        `/ward/pricing-zones/${zone.zoneId}?versionToken=${encodeURIComponent(zone.versionToken)}`,
      ),
      { headers },
    );
  }
});

test('the map draws zones and the plan draws stretches', async ({ page }) => {
  await signIn(page, ACCOUNTS.wardHaiChau);
  await page.goto('/ward/slots/editor');

  await expect(page.getByText(/Chạm hai điểm dọc tim đường để vẽ vùng khu/)).toBeVisible();
  // Nothing on the map adds a stretch to a zone any more.
  await expect(page.getByText('Thêm vào khu có sẵn')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tạo khu vực mới cho đoạn này' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Sơ đồ' }).click();
  await expect(page.getByRole('button', { name: 'Thêm đoạn' })).toBeVisible();
});
