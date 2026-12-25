import { describe, expect, it } from 'vitest';
import { isAlreadySentRetry } from './rewashRetry';

const used = { message: 'VALIDATION_FAILED', details: 'p_client_id: already used' };

describe('isAlreadySentRetry', () => {
  it('treats "already used" on a retry as sent', () => {
    expect(isAlreadySentRetry(used, true)).toBe(true);
  });

  it('keeps it an error on a first try', () => {
    expect(isAlreadySentRetry(used, false)).toBe(false);
  });

  it('keeps every other refusal an error', () => {
    expect(
      isAlreadySentRetry({ message: 'VALIDATION_FAILED', details: 'p_qty: out of range' }, true),
    ).toBe(false);
    expect(
      isAlreadySentRetry({ message: 'NOT_AUTHORIZED', details: 'p_client_id: already used' }, true),
    ).toBe(false);
    expect(isAlreadySentRetry(new Error('Failed to fetch'), true)).toBe(false);
  });
});
