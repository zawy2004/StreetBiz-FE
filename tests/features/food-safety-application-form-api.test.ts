import { describe, expect, it, vi } from 'vitest';

const apiGetBlob = vi.fn();
vi.mock('@/core/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/core/api/client')>()),
  apiGetBlob: (url: string) => apiGetBlob(url),
}));

import { foodSafetyApi } from '@/core/api/food-safety-api';

// Mẫu số 01 (NĐ 155/2018) is fetched for one stall; ASP.NET binds repeated menuItemIds to an array.
describe('ATTP application form download', () => {
  it('names the stall, every picked dish and the format', async () => {
    apiGetBlob.mockResolvedValue(new Blob());
    await foodSafetyApi.applicationForm(3, [7, 8], 'docx');
    expect(apiGetBlob).toHaveBeenCalledWith(
      '/vendor/food-safety/application-form?storefrontId=3&format=docx&menuItemIds=7&menuItemIds=8',
    );
  });

  it('leaves the dishes out when none are picked, so the server lists those needing a certificate', async () => {
    await foodSafetyApi.applicationForm(3, [], 'pdf');
    expect(apiGetBlob).toHaveBeenLastCalledWith('/vendor/food-safety/application-form?storefrontId=3&format=pdf');
  });
});
