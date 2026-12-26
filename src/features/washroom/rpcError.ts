// Errors from the PlantBoard RPCs. Postgres `raise exception 'CODE' using detail = '...'` reaches the
// client as a PostgREST error whose message is the PRD §5.1 code. Anything else (no network, 5xx,
// an expired token) is treated as temporary. Only a request that never reached the server is called
// a Wi-Fi problem; an expired sign-in says to sign in again; anything else says "not the Wi-Fi".

export const APP_ERROR_CODES = [
  'NOT_AUTHORIZED',
  'VALIDATION_FAILED',
  'QUEUE_VERSION_CONFLICT',
  'COUNT_MODE_MISMATCH',
  'INVALID_STATUS_TRANSITION',
  'OUT_OF_RANGE_TIMESTAMP',
  'RATE_LIMITED',
  'MACHINE_DOWN',
  'STAFF_SESSION_REQUIRED',
  'WASHER_RUNNING',
  'OFF_QUEUE_REASON_REQUIRED',
  'CONVERSION_MISSING',
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

export class RpcError extends Error {
  constructor(
    /** A PRD §5.1 code, or null for a network / unknown failure. */
    readonly code: AppErrorCode | null,
    readonly detail: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'RpcError';
  }
}

interface ErrorLike {
  message?: unknown;
  details?: unknown;
  detail?: unknown;
}

function asErrorLike(e: unknown): ErrorLike | null {
  return typeof e === 'object' && e !== null ? (e as ErrorLike) : null;
}

/** The PRD §5.1 code in an error, or null. */
export function appErrorCode(e: unknown): AppErrorCode | null {
  if (e instanceof RpcError) return e.code;
  const message = asErrorLike(e)?.message;
  if (typeof message !== 'string') return null;
  const code = message.trim();
  return (APP_ERROR_CODES as readonly string[]).includes(code) ? (code as AppErrorCode) : null;
}

/** Wraps a PostgREST error object as an RpcError (keeps the detail for logs, never shown raw). */
export function toRpcError(e: unknown): RpcError {
  if (e instanceof RpcError) return e;
  const like = asErrorLike(e);
  const detail = like?.details ?? like?.detail;
  const message = typeof like?.message === 'string' ? like.message : String(e);
  return new RpcError(appErrorCode(e), typeof detail === 'string' ? detail : null, message);
}

/**
 * Should a write be tried again later? Yes for network/unknown failures and RATE_LIMITED; no for an
 * app error the server will give again (NOT_AUTHORIZED, VALIDATION_FAILED, …).
 */
export function isRetryable(e: unknown): boolean {
  const code = appErrorCode(e);
  return code === null || code === 'RATE_LIMITED';
}

function messageOf(e: unknown): string {
  if (typeof e === 'string') return e;
  const m = asErrorLike(e)?.message;
  return typeof m === 'string' ? m : '';
}

/** The sign-in ran out (expired or refused token): signing in again fixes it, the Wi-Fi doesn't. */
export function isAuthExpired(e: unknown): boolean {
  const like = asErrorLike(e) as (ErrorLike & { code?: unknown; status?: unknown }) | null;
  if (like?.status === 401) return true;
  if (like?.code === 'PGRST301' || like?.code === 'PGRST302' || like?.code === 'PGRST303') {
    return true;
  }
  return /\bJWT\b|jwt expired|invalid jwt|refresh token/i.test(messageOf(e));
}

/** The request never reached the server (no signal, Wi-Fi, a timeout). */
export function isNetworkError(e: unknown): boolean {
  const m = messageOf(e);
  if (m.trim() === 'NETWORK') return true;
  return /failed to fetch|fetch failed|load failed|networkerror|network request failed|network error|offline|timed? ?out|aborted|ERR_INTERNET|ERR_NETWORK|ECONNRE|ENOTFOUND/i.test(
    m,
  );
}

/** i18n key for a user-facing message: what went wrong and how to fix it. */
export function errorMessageKey(e: unknown): string {
  switch (appErrorCode(e)) {
    case 'NOT_AUTHORIZED':
      return 'errors.notAuthorized';
    case 'VALIDATION_FAILED':
    case 'COUNT_MODE_MISMATCH':
      return 'errors.validation';
    case 'QUEUE_VERSION_CONFLICT':
      return 'errors.queueChanged';
    case 'INVALID_STATUS_TRANSITION':
      return 'errors.statusChanged';
    case 'OUT_OF_RANGE_TIMESTAMP':
      return 'errors.tooLate';
    case 'RATE_LIMITED':
      return 'errors.rateLimited';
    case 'MACHINE_DOWN':
      return 'errors.machineDown';
    case 'STAFF_SESSION_REQUIRED':
      return 'errors.pinAgain';
    case 'WASHER_RUNNING':
      return 'errors.washerRunning';
    case 'OFF_QUEUE_REASON_REQUIRED':
      return 'errors.offQueueReason';
    case 'CONVERSION_MISSING':
      return 'errors.conversionMissing';
    default:
      if (isAuthExpired(e)) return 'errors.signInAgain';
      if (isNetworkError(e)) return 'errors.network';
      return 'errors.unknown';
  }
}

/**
 * Message key for a washer start-tap the server refused. A late-synced tap (OUT_OF_RANGE_TIMESTAMP:
 * more than 30 min old) and a down washer get their own wording; the rest share errorMessageKey.
 */
export function tapRejectedKey(code: string): string {
  if (code === 'OUT_OF_RANGE_TIMESTAMP') return 'station.rejectTooLate';
  if (code === 'MACHINE_DOWN') return 'station.rejectDown';
  if (code === 'WASHER_RUNNING') return 'station.rejectRunning';
  if (code === 'OFF_QUEUE_REASON_REQUIRED') return 'station.rejectOffQueue';
  return errorMessageKey({ message: code });
}

/** Throws an RpcError for a supabase-js `{ error }` result; returns data otherwise. */
export function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw toRpcError(result.error);
  return result.data;
}
