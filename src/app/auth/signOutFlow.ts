// Guarded sign-out (security review 2026-11-04, H1). Pending entries and taps live in the signed-in
// account's own storage. Before signing out with something pending, the person chooses:
//  - "Send now": try to send everything, then sign out. On a personal phone (`stayIfUnsent`), when
//    something still can't send (no signal), stay signed in and say so: the person waits for signal
//    or chooses "Keep for next time" knowingly. On the shared plant iPad it still signs out (the next
//    person needs the iPad; what's left stays with this account and shows on the name screen);
//  - "Keep for next time": sign out and leave this account's storage exactly as it is.
// Nothing is ever sent or read for another account. Pure: sources and signOut are injected.

export interface PendingSource {
  /** How many entries/taps are waiting for this account. */
  count(): number;
  /** Try to send them now (must not throw). */
  flush(): Promise<unknown>;
}

export function pendingTotal(sources: readonly PendingSource[]): number {
  return sources.reduce((n, s) => n + s.count(), 0);
}

export type SignOutChoice = 'send' | 'keep';

export async function signOutWith(
  choice: SignOutChoice,
  sources: readonly PendingSource[],
  signOut: () => Promise<unknown>,
  opts: { stayIfUnsent?: boolean } = {},
): Promise<{ stillPending: number; signedOut: boolean }> {
  if (choice === 'send') {
    for (const s of sources) {
      try {
        await s.flush();
      } catch {
        // kept for next time
      }
    }
  }
  const stillPending = pendingTotal(sources);
  if (choice === 'send' && stillPending > 0 && opts.stayIfUnsent) {
    return { stillPending, signedOut: false };
  }
  await signOut();
  return { stillPending, signedOut: true };
}
