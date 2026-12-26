import { useTranslation } from 'react-i18next';
import { IconReady, IconWarning } from '../washroom/Icons';
import { usePushControl } from './usePushControl';
import { MoreInfo } from '../../lib/MoreInfo';

// "Notifications" card on More (owner and managers): alerts by Web Push (owner 2026-11-04: push
// approved, not SMS). Shows what they get, whether this phone can get it (iPhone: only after "Add to
// Home Screen", iOS 16.4+), and Turn on / Turn off. The push state is shared with Home's
// "Alerts are off on this phone" banner (usePushControl).

export function NotificationsCard({ plantId }: { plantId: string }) {
  const { t } = useTranslation();
  const { support, permission, status, busy, message, vapid, onTurnOn, onTurnOff } =
    usePushControl(plantId);

  if (!vapid) {
    return <p className="hint">{t('notifications.notSetUp')}</p>;
  }

  return (
    <section id="notifications" className="card" aria-labelledby="notif-title">
      <h2 id="notif-title">{t('notifications.title')}</h2>
      <MoreInfo>{t('notifications.what')}</MoreInfo>

      {support === 'ios-install' && (
        <div className="notice">
          <p>
            <strong>{t('notifications.iosInstallTitle')}</strong>
          </p>
          <ol>
            <li>{t('notifications.iosStep1')}</li>
            <li>{t('notifications.iosStep2')}</li>
            <li>{t('notifications.iosStep3')}</li>
          </ol>
        </div>
      )}
      {support === 'ios-update' && <p className="notice">{t('notifications.iosUpdate')}</p>}
      {support === 'unsupported' && <p className="notice">{t('notifications.unsupported')}</p>}

      {support === 'supported' && permission === 'denied' && (
        <div className="notice" role="alert">
          <p>
            <IconWarning /> <strong>{t('notifications.deniedTitle')}</strong>
          </p>
          <p>{t('notifications.deniedIphone')}</p>
          <p>{t('notifications.deniedAndroid')}</p>
        </div>
      )}

      {support === 'supported' && permission !== 'denied' && status !== 'checking' && (
        <>
          <p>
            {status === 'on' ? (
              <>
                <IconReady /> {t('notifications.isOn')}
              </>
            ) : (
              t('notifications.isOff')
            )}
          </p>
          <div className="actions">
            {status === 'off' ? (
              <button type="button" disabled={busy} onClick={() => void onTurnOn()}>
                {busy ? t('notifications.working') : t('notifications.turnOn')}
              </button>
            ) : (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void onTurnOff()}
              >
                {busy ? t('notifications.working') : t('notifications.turnOff')}
              </button>
            )}
          </div>
        </>
      )}
      <p role="status" aria-live="polite" className={message && !message.ok ? 'error' : undefined}>
        {message?.text}
      </p>
    </section>
  );
}
