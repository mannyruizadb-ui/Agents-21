import { describe, expect, it } from 'vitest';
import { draftFromRefused, refusedClearedBySave } from './refusedEstimates';

describe('refused estimate: enter it again', () => {
  it('prefills the row with the refused amount and unit', () => {
    expect(draftFromRefused({ qty: 2.5, unit: 'bin' })).toEqual({ unit: 'bin', text: '2.5' });
    expect(draftFromRefused({ qty: 0, unit: 'load' })).toEqual({ unit: 'load', text: '0' });
  });

  it('clears only the refused estimates whose group was saved again', () => {
    const reentering = { g1: ['r1'], g2: ['r2', 'r3'] };
    expect(refusedClearedBySave(reentering, ['g2', 'g9'], true)).toEqual(['r2', 'r3']);
    expect(refusedClearedBySave(reentering, ['g9'], true)).toEqual([]);
  });

  it('clears nothing when the batch could not be stored on the device', () => {
    expect(refusedClearedBySave({ g1: ['r1'] }, ['g1'], false)).toEqual([]);
  });
});
