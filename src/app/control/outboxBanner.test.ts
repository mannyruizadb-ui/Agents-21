import { describe, expect, it } from 'vitest';
import { bannerLines, type OutboxCounts } from './outboxBanner';

const none: OutboxCounts = { waiting: 0, needsPin: false, refused: 0 };

describe('bannerLines', () => {
  it('shows nothing when nothing waits', () => {
    expect(bannerLines({ finishedGoods: none, estimates: none }, '/control')).toEqual([]);
  });

  it('adds up what is waiting into one quiet line', () => {
    expect(
      bannerLines(
        { finishedGoods: { ...none, waiting: 2 }, estimates: { ...none, waiting: 1 } },
        '/control',
      ),
    ).toEqual([{ kind: 'waiting', count: 3 }]);
  });

  it('puts a PIN that is needed and refused entries first, in red', () => {
    expect(
      bannerLines(
        {
          finishedGoods: { waiting: 2, needsPin: true, refused: 1 },
          estimates: { ...none, waiting: 4 },
        },
        '/control/queue',
      ),
    ).toEqual([
      { kind: 'pin', feature: 'finishedGoods', count: 2 },
      { kind: 'refused', feature: 'finishedGoods', count: 1 },
      { kind: 'waiting', count: 4 },
    ]);
  });

  it('leaves out the screen that already shows its own entries', () => {
    expect(
      bannerLines(
        {
          finishedGoods: { waiting: 2, needsPin: true, refused: 1 },
          estimates: { ...none, waiting: 4 },
        },
        '/control/finished-goods',
      ),
    ).toEqual([{ kind: 'waiting', count: 4 }]);
  });
});
