import { useEffect, useMemo } from 'react';
import { Link, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRequiredSession } from '../auth/sessionContext';
import { usePinReuseMinutes } from '../../features/estimates/estimatesData';
import { flushEstimates, useEstimateSnapshot } from '../../features/estimates/useEstimateOutbox';
import { flushFinishedGoods, useFgSnapshot } from '../../features/finished-goods/useFgOutbox';
import { IconOffline, IconWarning } from '../../features/washroom/Icons';
import { useMyRoles } from '../../features/washroom/useMyRoles';
import { pickArea, useAreas } from '../../features/washroom/washroomData';
import { bannerLines, FEATURE_PATH, type OutboxCounts } from './outboxBanner';
import './outbox.css';

// App-wide outbox status (review 2026-12-25, #1 and #2), mounted once in the control shell:
//  - sends waiting finished goods and estimates from ANY control screen: on open, when the signal
//    comes back, when the phone wakes up, and every 15 s while something waits (the same single
//    in-flight lock as the entry screens, so nothing is sent twice at once);
//  - one compact line above every screen saying what still waits on this phone, in red with an
//    Open link when a person has to act (a PIN, or an entry the server refused).
// Owners and managers only (the only roles with these outboxes).

const RETRY_EVERY_MS = 15_000;

const countOf = (batches: readonly { entries: readonly unknown[] }[]) =>
  batches.reduce((n, b) => n + b.entries.length, 0);

export function OutboxStatus() {
  const session = useRequiredSession();
  const areas = useAreas();
  const plantId =
    pickArea(areas.data, 'finishing')?.plant_id ??
    pickArea(areas.data, 'washroom')?.plant_id ??
    areas.data?.[0]?.plant_id;
  const roles = useMyRoles(session.user.id).rolesFor(plantId);
  if (!plantId || !(roles.has('owner') || roles.has('manager'))) return null;
  return <OutboxStatusFor userId={session.user.id} plantId={plantId} />;
}

function OutboxStatusFor({ userId, plantId }: { userId: string; plantId: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const reuse = usePinReuseMinutes(plantId);
  const fg = useFgSnapshot(userId);
  const est = useEstimateSnapshot(userId);
  const fgWaiting = countOf(fg.pending);
  const estWaiting = countOf(est.pending);
  const anyWaiting = fgWaiting + estWaiting > 0;
  const ctx = useMemo(
    () => ({ plantId, reuseMinutes: reuse.data ?? 0, qc }),
    [plantId, reuse.data, qc],
  );

  useEffect(() => {
    const run = () => {
      void flushFinishedGoods(userId, ctx);
      void flushEstimates(userId, ctx);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    const id = anyWaiting ? window.setInterval(run, RETRY_EVERY_MS) : undefined;
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
      if (id !== undefined) window.clearInterval(id);
    };
  }, [userId, ctx, anyWaiting]);

  const counts: Record<'finishedGoods' | 'estimates', OutboxCounts> = {
    finishedGoods: { waiting: fgWaiting, needsPin: !!fg.needsPin, refused: fg.rejected.length },
    estimates: { waiting: estWaiting, needsPin: !!est.needsPin, refused: est.rejected.length },
  };
  const lines = bannerLines(counts, pathname);
  if (lines.length === 0) return null;

  return (
    <aside className="outbox-banner" aria-label={t('outbox.label')}>
      <div role="status">
        {lines.map((l) =>
          l.kind === 'waiting' ? (
            <p key="waiting" className="outbox-line">
              <IconOffline /> {t('outbox.waiting', { count: l.count })}
            </p>
          ) : (
            <p key={`${l.kind}-${l.feature}`} className="outbox-line outbox-line-bad">
              <IconWarning /> <span>{t(`outbox.${l.kind}.${l.feature}`, { count: l.count })}</span>{' '}
              <Link to={FEATURE_PATH[l.feature]} className="outbox-open">
                {t('outbox.open')}
                <span className="visually-hidden"> {t(`outbox.screen.${l.feature}`)}</span>
              </Link>
            </p>
          ),
        )}
      </div>
    </aside>
  );
}
