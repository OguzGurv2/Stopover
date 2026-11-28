/**
 * Hands the clicked result's rank from the search page to the stay page for the `stay_viewed`
 * event, without putting it in the URL. sessionStorage can throw; then the rank is simply null.
 */
const KEY = 'stopover.result-position';

export function rememberResultPosition(accommodationId: string, position: number): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ accommodationId, position }));
  } catch {
    // Storage blocked: the event records a null position.
  }
}

export function takeResultPosition(accommodationId: string): number | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { accommodationId?: unknown; position?: unknown };
    return value.accommodationId === accommodationId &&
      typeof value.position === 'number' &&
      Number.isInteger(value.position) &&
      value.position >= 1
      ? value.position
      : null;
  } catch {
    return null;
  }
}
