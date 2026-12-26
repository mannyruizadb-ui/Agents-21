import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useLocalNames } from '../../lib/seededNames';
import { useRequiredSession } from '../../app/auth/sessionContext';
import { userStore } from '../../lib/scopedStore';
import { supabase } from '../../lib/supabase';
import { useNow } from '../../lib/useNow';
import { IconWarning } from './Icons';
import { unwrap } from './rpcError';
import { ackAlarm, readAcked, tapAlarms } from './tapAlarms';
import { useTapSync } from './useTapSync';
import { useMyRoles } from './useMyRoles';

// Loud, persistent "Tap not recorded" alarm (owner 2026-11-05) on the station, the washer board and
// Control home. Shown until dismissed; dismissing only hides it, the tap is never dropped.
// Owner 2026-12-25: owners and managers fix it themselves: a too-late tap links to "Fix a washer
// load" with the washer, the time and the tap filled in (adding it there hides the alarm). Everyone
// else is told to tell the manager. A tap still waiting to send gets no link: it may still arrive,
// and adding it by hand as well would count the load twice.

function useMachineNames(ids: readonly string[]) {
  const key = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['machine-names', key],
    enabled: key.length > 0,
    queryFn: async (): Promise<Map<string, { name: string; plant_id: string }>> => {
      const rows =
        unwrap(await supabase.from('machines').select('id, name, plant_id').in('id', key)) ?? [];
      return new Map(rows.map((r) => [r.id, { name: r.name, plant_id: r.plant_id }]));
    },
    staleTime: 5 * 60_000,
  });
}

export function TapAlarmBanner({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const { t, i18n } = useTranslation();
  const local = useLocalNames();
  const userId = useRequiredSession().user.id;
  const taps = useTapSync();
  const now = useNow(15_000);
  const [ackVersion, setAckVersion] = useState(0);
  // Re-read the acknowledgements after each dismiss (ackVersion) or account change.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ackVersion is the refresh trigger
  const acked = useMemo(() => readAcked(userStore(userId)), [userId, ackVersion]);
  const alarms = tapAlarms(taps.pending, taps.rejected, acked, now);
  const names = useMachineNames(alarms.map((a) => a.machineId));
  const myRoles = useMyRoles(userId);
  const canFixOn = (machineId: string) => {
    const roles = myRoles.rolesFor(names.data?.get(machineId)?.plant_id);
    return roles.has('owner') || roles.has('manager');
  };
  const anyFixable = alarms.some((a) => canFixOn(a.machineId));

  if (alarms.length === 0) return null;
  const allIds = [...taps.pending.map((p) => p.clientId), ...taps.rejected.map((r) => r.clientId)];
  const time = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' }).format(
      new Date(iso),
    );

  return (
    <div className={`tap-alarm tap-alarm-${variant}`} role="alert">
      <p className="tap-alarm-title">
        <IconWarning size="1.4em" />
        <strong>{anyFixable ? t('tapAlarm.titleFix') : t('tapAlarm.title')}</strong>
      </p>
      <ul>
        {alarms.map((a) => (
          <li key={a.clientId}>
            <p>
              <strong>
                {local.machine(names.data?.get(a.machineId)?.name) || t('tapAlarm.aWasher')}
              </strong>
              {' · '}
              {t('tapAlarm.tappedAt', { time: time(a.tappedAt) })}
            </p>
            <p>
              {a.kind === 'late'
                ? t('tapAlarm.late')
                : t('tapAlarm.stuck', { count: a.waitingMinutes ?? 20 })}
            </p>
            {a.kind === 'late' && canFixOn(a.machineId) && (
              <p>
                <Link
                  className="button-link tap-alarm-fix"
                  to={`/control/washers/fix?${new URLSearchParams({
                    add: '1',
                    washer: a.machineId,
                    at: a.tappedAt,
                    tap: a.clientId,
                  }).toString()}`}
                >
                  {t('tapAlarm.addMissed')}
                </Link>
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                ackAlarm(userStore(userId), a.clientId, allIds);
                setAckVersion((v) => v + 1);
              }}
            >
              {t('tapAlarm.dismiss')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
