// What the app-wide "waiting on this phone" banner says (review 2026-12-25, #2). Pure.
// Red lines first (something needs a person: a PIN, or an entry the server refused), then one quiet
// line with the total still waiting. The screen that owns an outbox already shows its own detail,
// so on that screen its lines are left out here.

export type OutboxFeature = 'finishedGoods' | 'estimates';

export interface OutboxCounts {
  /** Entries waiting on this phone. */
  waiting: number;
  /** Waiting entries can't send until the PIN is entered again. */
  needsPin: boolean;
  /** Entries the server refused (shown until dealt with on their screen). */
  refused: number;
}

export type BannerLine =
  | { kind: 'pin'; feature: OutboxFeature; count: number }
  | { kind: 'refused'; feature: OutboxFeature; count: number }
  | { kind: 'waiting'; count: number };

export const FEATURE_PATH: Record<OutboxFeature, string> = {
  finishedGoods: '/control/finished-goods',
  estimates: '/control/estimates',
};

export function bannerLines(
  counts: Record<OutboxFeature, OutboxCounts>,
  pathname: string,
): BannerLine[] {
  const lines: BannerLine[] = [];
  let waiting = 0;
  for (const feature of ['finishedGoods', 'estimates'] as const) {
    if (pathname.startsWith(FEATURE_PATH[feature])) continue;
    const c = counts[feature];
    if (c.needsPin && c.waiting > 0) lines.push({ kind: 'pin', feature, count: c.waiting });
    else waiting += c.waiting;
    if (c.refused > 0) lines.push({ kind: 'refused', feature, count: c.refused });
  }
  if (waiting > 0) lines.push({ kind: 'waiting', count: waiting });
  return lines;
}
