import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useLiveRefetch } from '../../lib/useLiveRefetch';
import { useNow } from '../../lib/useNow';
import { NoManagerWarning } from '../../features/admin/NoManagerWarning';
import { AlertsOffBanner } from '../../features/notifications/AlertsOffBanner';
import { useMyAlertCount } from '../../features/alerts/alertsData';
import { HomeTile } from '../../features/home/HomeTiles';
import { useLayoutRole, useMyLayout } from '../../features/home/layoutData';
import { IconBell, IconGear } from '../../features/washroom/Icons';
import { TapAlarmBanner } from '../../features/washroom/TapAlarmBanner';
import '../../lib/forms.css';
import './home.css';

// Home dashboard (owner 2026-11-06, round 2): live summary tiles, each tapping through to its
// screen. Which tiles, their order and size (half or full width) are set per role by the owner in
// Setup → Screen layout (owner 2026-12-25); there is no personal customizing, so every manager sees
// the same Home. Alerts live behind the bell in the header (badge = last 24 h). The late/unsent tap
// alarm always shows on top when present (never hideable).

export function HomePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const now = useNow(5_000);
  const who = useLayoutRole();
  const { plantId, isOwner, isManager } = who;
  const { layout, ready } = useMyLayout(plantId, who.role, who.known);
  const alertCount =
    useMyAlertCount(isOwner || isManager ? plantId : undefined, who.userId).data ?? 0;

  useLiveRefetch(() => qc.refetchQueries({ type: 'active' }), !!plantId);

  const ctx = {
    userId: who.userId,
    plantId,
    washroomId: who.washroomId,
    isOwner,
    isManager,
    now,
  };

  return (
    <main className="form-page home-page">
      <div className="home-header">
        <h1>{t('home.title')}</h1>
        <div className="home-header-actions">
          {(isOwner || isManager) && (
            <Link to="/control/alerts" className="home-icon-button" title={t('nav.alerts')}>
              <IconBell size="1.6em" />
              <span className="visually-hidden">
                {alertCount > 0 ? t('home.bellLabel', { count: alertCount }) : t('nav.alerts')}
              </span>
              {alertCount > 0 && (
                <span className="nav-badge" aria-hidden="true">
                  {alertCount > 99 ? '99+' : alertCount}
                </span>
              )}
            </Link>
          )}
          {isOwner && (
            <Link to="/control/setup/layout" className="home-icon-button" title={t('layout.title')}>
              <IconGear size="1.6em" />
              <span className="visually-hidden">{t('layout.title')}</span>
            </Link>
          )}
        </div>
      </div>
      <TapAlarmBanner />
      {plantId && who.known && (isOwner || isManager) && <AlertsOffBanner plantId={plantId} />}
      {plantId && who.known && isOwner && <NoManagerWarning plantId={plantId} linkToPeople />}
      {(who.areasPending || (plantId && !ready)) && <p role="status">{t('common.loading')}</p>}
      {plantId && ready && (
        <div className="home-grid-wrap">
          <ul className="home-grid">
            {layout.tiles.map((tile) => (
              <HomeTile key={tile.id} id={tile.id} size={tile.size} ctx={ctx} />
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}
