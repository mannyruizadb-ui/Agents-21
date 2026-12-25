import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { env } from '../../lib/env';
import {
  currentPermission,
  currentSubscription,
  readPushEnv,
  turnOffPush,
  turnOnPush,
} from './pushClient';
import { pushSupport } from './pushSupport';

// Push state of this phone and Turn on / Turn off, shared by the Notifications card (More) and the
// "Alerts are off on this phone" banner on Home.

export type Status = 'checking' | 'on' | 'off';

/** Push state for this phone + Turn on / Turn off (shared by the card and the Home banner). */
export function usePushControl(plantId: string) {
  const { t } = useTranslation();
  const [support] = useState(() => pushSupport(readPushEnv()));
  const [permission, setPermission] = useState(currentPermission);
  const [status, setStatus] = useState<Status>('checking');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const vapid = env.vapidPublicKey;

  useEffect(() => {
    let alive = true;
    if (support !== 'supported') return;
    void currentSubscription().then((sub) => {
      if (alive) setStatus(sub && currentPermission() === 'granted' ? 'on' : 'off');
    });
    return () => {
      alive = false;
    };
  }, [support]);

  async function onTurnOn() {
    if (!vapid) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await turnOnPush(plantId, vapid);
      setPermission(currentPermission());
      if (r.ok) {
        setStatus('on');
        setMessage({ ok: true, text: t('notifications.turnedOn') });
      } else if (r.reason === 'subscribe-failed') {
        setMessage({ ok: false, text: t('notifications.subscribeFailed') });
      } else if (r.reason === 'save-failed') {
        setMessage({ ok: false, text: t('notifications.saveFailed') });
      } else if (r.reason === 'dismissed') {
        setMessage({ ok: false, text: t('notifications.dismissed') });
      }
    } catch {
      setMessage({ ok: false, text: t('notifications.saveFailed') });
    } finally {
      setBusy(false);
    }
  }

  async function onTurnOff() {
    setBusy(true);
    setMessage(null);
    try {
      await turnOffPush();
      setStatus('off');
      setMessage({ ok: true, text: t('notifications.turnedOff') });
    } catch {
      setMessage({ ok: false, text: t('notifications.offFailed') });
    } finally {
      setBusy(false);
    }
  }

  return { support, permission, status, busy, message, vapid, onTurnOn, onTurnOff };
}
