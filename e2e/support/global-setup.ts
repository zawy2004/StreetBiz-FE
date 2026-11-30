import { E2E } from './env';

/** Fails fast, with directions, when the API the journeys need is not running. */
export default async function globalSetup() {
  try {
    const response = await fetch(`${E2E.apiUrl}/health`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    throw new Error(
      `StreetBiz-BE is not answering at ${E2E.apiUrl}/health (${String(error)}). ` +
        'Start it against a throwaway database first -- see e2e/README.md.',
    );
  }
}
