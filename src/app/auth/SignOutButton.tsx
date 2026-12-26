import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import { pendingTotal, signOutWith, type SignOutChoice } from './signOutFlow';
import { signOutDevice, sourcesFor } from './signOutActions';
import { isSharedDevice } from './sharedDevice';

// Guarded sign-out (security review 2026-11-04, H1). With nothing pending it signs out at once.
// With taps, estimates or deliveries waiting in this account's storage it asks: "Send now" (send, then sign out)
// or "Keep for next time" (sign out, leave them for this account). `canSend` is false while the
// account must change its password: the server refuses every write until then.
// Every sign-out first removes this device's push subscription (signOutActions.ts).
// On the shared plant iPad (2026-11-10) the button says "Switch person".

export function SignOutButton({ canSend = true }: { canSend?: boolean }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState<{ userId: string; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  /** After "Send now" on a personal phone: how many still couldn't be sent (we stayed signed in). */
  const [unsent, setUnsent] = useState<number | null>(null);

  async function currentUserId(): Promise<string | null> {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id ?? null;
  }

  async function onSignOut() {
    const userId = await currentUserId();
    const count = userId ? pendingTotal(sourcesFor(userId)) : 0;
    if (!userId || count === 0) {
      await signOutDevice();
      return;
    }
    setUnsent(null);
    setAsking({ userId, count });
  }

  async function choose(choice: SignOutChoice) {
    if (!asking) return;
    setBusy(true);
    try {
      // The shared plant iPad keeps signing out (the next person needs it; what's left stays with
      // this account and shows on the name screen). A personal phone stays signed in instead.
      const r = await signOutWith(choice, sourcesFor(asking.userId), signOutDevice, {
        stayIfUnsent: !isSharedDevice(),
      });
      if (!r.signedOut) {
        setAsking({ userId: asking.userId, count: r.stillPending });
        setUnsent(r.stillPending);
        return;
      }
      setAsking(null);
    } catch {
      setAsking(null);
    } finally {
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <button type="button" className="secondary" onClick={() => void onSignOut()}>
        {isSharedDevice() ? t('auth.switchPerson') : t('auth.signOut')}
      </button>
    );
  }
  return (
    <div className="confirm-box" role="group" aria-labelledby="signout-pending">
      <p id="signout-pending">
        <strong>{t('signOut.pending', { count: asking.count })}</strong>
      </p>
      {!canSend && <p className="hint">{t('signOut.cantSendYet')}</p>}
      {unsent !== null && (
        <p className="error" role="alert">
          {t('signOut.stillUnsent', { count: unsent })}
        </p>
      )}
      <div className="actions">
        {canSend && (
          <button type="button" disabled={busy} onClick={() => void choose('send')}>
            {busy ? t('signOut.sending') : t('signOut.sendNow')}
          </button>
        )}
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => void choose('keep')}
        >
          {t('signOut.keep')}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => {
            setAsking(null);
            setUnsent(null);
          }}
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
