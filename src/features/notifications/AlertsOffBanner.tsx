import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IconWarning } from '../washroom/Icons';
import { usePushControl } from './usePushControl';

// Home banner for owners and managers (review 2026-12-25, #10): alerts are possible on this phone
// but not on. Not hideable; it disappears as soon as they are on. iPhone not installed: a link to the
// Home Screen steps on More. Phones that can't get alerts at all show nothing here.

export function AlertsOffBanner({ plantId }: { plantId: string }) {
  const { t } = useTranslation();
  const push = usePushControl(plantId);
  if (!push.vapid) return null;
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
        <Link to="/control/more" className="home-banner-action">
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
