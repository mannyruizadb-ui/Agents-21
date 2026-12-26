import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { isSharedDevice } from '../../app/auth/sharedDevice';
import { IconWarning } from '../washroom/Icons';
import { usePushControl } from './usePushControl';

// Home banner for owners and managers (review 2026-12-25): alerts are possible on this phone but not
// on, so tasks and "machine down" would never reach it. Not hideable; it goes away as soon as alerts
// are on. Blocked, or an iPhone not yet added to the Home Screen: a link to the steps on More. Phones
// that can't get alerts at all, and the shared plant iPad, show nothing.

export function AlertsOffBanner({ plantId }: { plantId: string }) {
  const { t } = useTranslation();
  const push = usePushControl(plantId);
  if (!push.vapid || isSharedDevice()) return null;
  const blocked = push.support === 'supported' && push.permission === 'denied';
  const canTurnOn =
    push.support === 'supported' && push.permission !== 'denied' && push.status === 'off';
  const needsInstall = push.support === 'ios-install';
  if (!blocked && !canTurnOn && !needsInstall) return null;
  return (
    <div className="home-banner">
      <p>
        <IconWarning /> {blocked ? t('notifications.bannerBlocked') : t('notifications.bannerOff')}
      </p>
      {canTurnOn ? (
        <button
          type="button"
          className="home-banner-action"
          disabled={push.busy}
          onClick={() => void push.onTurnOn()}
        >
          {push.busy ? t('notifications.working') : t('notifications.turnOn')}
        </button>
      ) : (
        <Link to="/control/more#notifications" className="home-banner-action">
          {blocked ? t('notifications.bannerHowFix') : t('notifications.bannerHowOn')}
        </Link>
      )}
      <p
        role="status"
        aria-live="polite"
        className={push.message && !push.message.ok ? 'error' : undefined}
      >
        {push.message && !push.message.ok ? push.message.text : null}
      </p>
    </div>
  );
}
