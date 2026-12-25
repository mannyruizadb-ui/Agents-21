import { toRpcError } from '../washroom/rpcError';

// Rewash add (owner 2026-12-25 follow-up): a retry with the SAME client_id that the server answers
// "p_client_id: already used" means the first try did arrive (only its answer was lost). It is shown
// as sent, not as an error. A first try with a fresh client_id never matches.

export function isAlreadySentRetry(e: unknown, isRetry: boolean): boolean {
  if (!isRetry) return false;
  const err = toRpcError(e);
  return err.code === 'VALIDATION_FAILED' && /^p_client_id: already used/.test(err.detail ?? '');
}
