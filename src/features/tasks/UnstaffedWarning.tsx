import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useLocalNames } from '../../lib/seededNames';
import { supabase } from '../../lib/supabase';
import { IconWarning } from '../washroom/Icons';
import { unwrap } from '../washroom/rpcError';
import { unstaffedLines } from './unstaffed';
import './tasks.css';

// Owner Home (owner 2026-12-25): "No manager is set for the Night shift (Washroom). Tasks for it come
// to you. [Set in People]". Compact: one box, one line per shift, nothing at all when every shift of
// the next 24 h has a manager. A failed read shows nothing (the Home's freshness line covers it).

const MAX_LINES = 3;

export function UnstaffedWarning({ plantId }: { plantId: string }) {
  const { t, i18n } = useTranslation();
  const names = useLocalNames();
  const q = useQuery({
    queryKey: ['unstaffed-shifts', plantId],
    queryFn: async () =>
      unwrap(await supabase.rpc('get_unstaffed_shifts', { p_plant_id: plantId, p_hours: 24 })) ??
      [],
    refetchInterval: 5 * 60_000,
  });
  const lines = unstaffedLines(q.data ?? []);
  if (lines.length === 0) return null;
  // Compact: three lines at most (a plant with nobody set yet would list every shift).
  const shown = lines.slice(0, MAX_LINES);
  const more = lines.length - shown.length;
  const time = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  return (
    <section className="unstaffed" aria-labelledby="unstaffed-title">
      <p id="unstaffed-title" className="unstaffed-title">
        <IconWarning /> <strong>{t('tasks.unstaffed.title', { count: lines.length })}</strong>
      </p>
      <ul>
        {shown.map((l) => (
          <li key={l.key}>
            {t(l.runningNow ? 'tasks.unstaffed.lineNow' : 'tasks.unstaffed.lineLater', {
              shift: l.shiftName,
              area: names.area(l.areaName),
              time: time(l.startsAt),
            })}
          </li>
        ))}
        {more > 0 && <li>{t('tasks.unstaffed.more', { count: more })}</li>}
      </ul>
      <p className="unstaffed-foot">
        <span>{t('tasks.unstaffed.comesToYou', { count: lines.length })}</span>{' '}
        <Link to="/control/people" className="unstaffed-link">
          {t('tasks.unstaffed.setInPeople')}
        </Link>
      </p>
    </section>
  );
}
