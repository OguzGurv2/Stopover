import { assign, hashedUuid, SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import { test as base, type Page } from '@playwright/test';

export { expect } from '@playwright/test';

const PHOTO_CDN = 'https://images.unsplash.com/**';
export const PARTICIPANT_STORAGE_KEY = 'stopover.participant-id';

/**
 * A participant id that the search-card experiment assigns to `variantKey`, found with the same
 * assignment code the app runs in the browser (so these tests also check that Node and the
 * browser agree).
 */
export function participantIn(variantKey: string, salt = 'e2e'): string {
  for (let i = 0; i < 1_000; i++) {
    const id = hashedUuid(`${salt}-${variantKey}-${i}`);
    const assignment = assign(SEARCH_CARD_EXPERIMENT, id);
    if (assignment.enrolled && assignment.variantKey === variantKey) return id;
  }
  throw new Error(`no participant found for ${variantKey}`);
}

export const CONTROL_PARTICIPANT = participantIn('standard');
export const TREATMENT_PARTICIPANT = participantIn('total-first');

/** Gives every page of the context this participant id, unless the page already has one. */
export async function useParticipant(page: Page, participantId: string): Promise<void> {
  await page.context().addInitScript(
    ([key, id]) => {
      try {
        if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, id);
      } catch {
        // Storage blocked: the app falls back to an in-memory id.
      }
    },
    [PARTICIPANT_STORAGE_KEY, participantId] as const,
  );
}

/**
 * Room photos come from Unsplash's CDN. Tests must not depend on a third-party service, so by
 * default every photo request fails, which exercises the fallback (the building drawing).
 * `useStandInPhotos` swaps in locally generated, clearly labelled placeholder images of the
 * exact requested size, to check framing and cropping without the network.
 *
 * The search-card experiment runs by default, so a fresh browser would land in either variant.
 * Every test starts as a participant assigned to the control (standard cards) unless it sets
 * `participant` itself; experiment tests choose their participant explicitly.
 */
export const test = base.extend<{ photoCdn: 'blocked'; participant: string | null }>({
  participant: [CONTROL_PARTICIPANT, { option: true }],
  photoCdn: [
    async ({ page, participant }, use) => {
      await page.context().route(PHOTO_CDN, (route) => route.abort('blockedbyclient'));
      if (participant) await useParticipant(page, participant);
      await use('blocked');
    },
    { auto: true },
  ],
});

export async function useStandInPhotos(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.context().unroute(PHOTO_CDN);
  await page.context().route(PHOTO_CDN, async (route) => {
    const url = new URL(route.request().url());
    requested.push(url.toString());
    const w = Number(url.searchParams.get('w') ?? 400);
    const h = Number(url.searchParams.get('h') ?? Math.round((w * 3) / 4));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs><pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="14" height="14" fill="#c9c2b6"/><rect width="7" height="14" fill="#bfb7aa"/></pattern></defs>
      <rect width="100%" height="100%" fill="url(#p)"/>
      <rect x="${w / 2 - 70}" y="${h / 2 - 16}" width="140" height="32" fill="#ffffff" opacity="0.85"/>
      <text x="50%" y="50%" dy="5" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#333">photo stand-in ${w}×${h}</text>
    </svg>`;
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
  });
  return requested;
}
